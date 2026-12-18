import os
import tempfile
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import settings

_db_url = settings.DATABASE_URL
_is_vercel = bool(os.environ.get("VERCEL"))
if _is_vercel and (settings.APP_ENV or "").strip().lower() != "production" and (
    "localhost" in _db_url or "127.0.0.1" in _db_url or not _db_url
):
    _tmp_db = os.path.join(tempfile.gettempdir(), "nexmeet.db").replace("\\", "/")
    _db_url = f"sqlite+aiosqlite:///{_tmp_db}"

_is_sqlite = _db_url.startswith("sqlite")
ACTIVE_DB_SCHEME = _db_url.split("://")[0] if "://" in _db_url else "unknown"
_engine_kwargs = {"echo": settings.APP_ENV == "development"}
if not _is_sqlite:
    _engine_kwargs.update({
        "pool_pre_ping": True,
        "pool_size": 2 if _is_vercel else 10,
        "max_overflow": 3 if _is_vercel else 20,
    })

engine = create_async_engine(
    _db_url,
    **_engine_kwargs,
)


async def ping_database() -> bool:
    from sqlalchemy import text
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def create_tables():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if _is_sqlite:
            from sqlalchemy import text
            migrations = [
                ("meetings", "lifecycle_state", "VARCHAR(50) DEFAULT 'CREATED'"),
                ("meetings", "failure_reason", "TEXT"),
                ("meetings", "source_language", "VARCHAR(16) DEFAULT 'auto'"),
                ("meetings", "transcription_language", "VARCHAR(16) DEFAULT 'auto'"),
                ("meetings", "target_language", "VARCHAR(16) DEFAULT 'en'"),
                ("meetings", "transcript_finalized", "BOOLEAN DEFAULT 0"),
                ("agent_sessions", "provider_bot_id", "VARCHAR(255)"),
                ("agent_sessions", "last_error", "TEXT"),
                ("transcript_segments", "language_detected", "VARCHAR(20)"),
                ("transcript_segments", "provider_event_id", "VARCHAR(255)"),
                ("transcript_segments", "target_language", "VARCHAR(16)"),
                ("transcript_segments", "translated_text", "TEXT"),
                ("transcript_segments", "translation_status", "VARCHAR(32) DEFAULT 'pending'"),
                ("transcript_segments", "translation_error", "TEXT"),
                ("transcript_segments", "translation_latency_ms", "INTEGER"),
                ("action_items", "description", "TEXT"),
                ("action_items", "assigned_by", "VARCHAR(255)"),
                ("action_items", "assignee_user_id", "CHAR(32)"),
                ("action_items", "priority", "VARCHAR(20) DEFAULT 'medium'"),
                ("action_items", "completed_at", "DATETIME"),
                ("transcript_segments", "tts_latency_ms", "INTEGER"),
                ("transcript_segments", "audio_languages", "JSON DEFAULT '[]'"),
                ("workspaces", "slug", "VARCHAR(255)"),
                ("workspaces", "description", "TEXT"),
                ("workspaces", "logo_url", "TEXT"),
                ("workspaces", "owner_id", "CHAR(32)"),
                ("workspaces", "status", "VARCHAR(32) DEFAULT 'active'"),
                ("workspaces", "industry", "VARCHAR(100)"),
                ("workspaces", "visibility", "VARCHAR(32) DEFAULT 'private'"),
                ("workspaces", "join_policy", "VARCHAR(32) DEFAULT 'invite_only'"),
                ("workspaces", "updated_at", "DATETIME"),
                ("users", "token_version", "INTEGER DEFAULT 1"),
                ("users", "mfa_enabled", "BOOLEAN DEFAULT 0"),
                ("users", "mfa_secret", "VARCHAR(64)"),
                ("users", "mfa_recovery_hashes", "JSON DEFAULT '[]'"),
                ("meetings", "description", "TEXT"),
                ("meetings", "meeting_type", "VARCHAR(32) DEFAULT 'personal'"),
                ("meetings", "visibility", "VARCHAR(32) DEFAULT 'private'"),
                ("meetings", "allow_external_guests", "BOOLEAN DEFAULT 1"),
                ("meeting_recordings", "workspace_id", "CHAR(32)"),
            ]
            for table, col, col_type in migrations:
                cols = await conn.execute(text(f"PRAGMA table_info({table})"))
                existing = {row[1] for row in cols.fetchall()}
                if col not in existing:
                    await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {col_type}"))

    # Seed default subscription plans idempotently (FREE, PRO, TEAM, ENTERPRISE)
    await seed_default_plans()

    # Enable real-time MongoDB Atlas persistence listeners
    from app.services.mongo_sync_service import register_mongo_sync_listeners
    register_mongo_sync_listeners()


async def seed_default_plans():
    from sqlalchemy import select
    from app.models import SubscriptionPlan

    defaults = [
        {
            "code": "FREE",
            "name": "Free",
            "description": "Free workspace tier for getting started with team meetings and AI notes.",
            "price_monthly_cents": 0,
            "is_active": True,
            "max_members": 10,
            "monthly_meeting_minutes": 600,
            "max_storage_mb": 1024,
            "max_ai_copilot_requests": 200,
            "max_transcription_minutes": 600,
            "max_translation_chars": 250000,
            "max_crm_connections": 1,
            "advanced_integrations_enabled": False,
        },
        {
            "code": "PRO",
            "name": "Pro",
            "description": "Future paid plan for growing teams.",
            "price_monthly_cents": 2900,
            "is_active": False,
            "max_members": 25,
            "monthly_meeting_minutes": 3000,
            "max_storage_mb": 10240,
            "max_ai_copilot_requests": 2000,
            "max_transcription_minutes": 3000,
            "max_translation_chars": 1500000,
            "max_crm_connections": 5,
            "advanced_integrations_enabled": True,
        },
        {
            "code": "TEAM",
            "name": "Team",
            "description": "Future paid plan for multi-team organizations.",
            "price_monthly_cents": 7900,
            "is_active": False,
            "max_members": 100,
            "monthly_meeting_minutes": 10000,
            "max_storage_mb": 51200,
            "max_ai_copilot_requests": 10000,
            "max_transcription_minutes": 10000,
            "max_translation_chars": 5000000,
            "max_crm_connections": 20,
            "advanced_integrations_enabled": True,
        },
        {
            "code": "ENTERPRISE",
            "name": "Enterprise",
            "description": "Future enterprise plan with custom limits and compliance.",
            "price_monthly_cents": 0,
            "is_active": False,
            "max_members": 1000,
            "monthly_meeting_minutes": 100000,
            "max_storage_mb": 512000,
            "max_ai_copilot_requests": 100000,
            "max_transcription_minutes": 100000,
            "max_translation_chars": 50000000,
            "max_crm_connections": 100,
            "advanced_integrations_enabled": True,
        },
    ]
    async with AsyncSessionLocal() as db:
        for item in defaults:
            res = await db.execute(select(SubscriptionPlan).where(SubscriptionPlan.code == item["code"]))
            if not res.scalar_one_or_none():
                db.add(SubscriptionPlan(**item))
        await db.commit()
