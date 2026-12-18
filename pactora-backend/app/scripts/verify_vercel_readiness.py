"""
Automated Pre-Deployment Readiness Check for NEXMEET Backend.
Verifies imports, SQLAlchemy mappers, MCP SDK compatibility, production guards,
and route registration without exposing secrets.
"""
import os
import subprocess
import sys

# Ensure pactora-backend is importable
_BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_ROOT not in sys.path:
    sys.path.insert(0, _BACKEND_ROOT)


def main() -> int:
    # 1. Core dependency imports
    import email_validator  # noqa: F401
    import firebase_admin  # noqa: F401
    import mcp
    from mcp.client.streamable_http import streamable_http_client  # noqa: F401
    from mcp.server.mcpserver import MCPServer  # noqa: F401

    print("[PASS] Core dependencies (email_validator, firebase_admin, mcp 2.x)")

    # 2. AuditEvent & SQLAlchemy mapper configuration
    from sqlalchemy.orm import configure_mappers
    from app.models import AuditEvent

    assert hasattr(AuditEvent, "event_metadata"), "AuditEvent.event_metadata missing"
    assert AuditEvent.__table__.c["metadata"] is not None, "Physical column audit_events.metadata missing"
    configure_mappers()
    print("[PASS] AuditEvent.event_metadata & SQLAlchemy configure_mappers()")

    # 3. MCP Client Manager
    from app.mcp_client.manager import EXTERNAL_PROVIDER_CATALOG

    assert len(EXTERNAL_PROVIDER_CATALOG) >= 5
    print(f"[PASS] MCP client manager ({len(EXTERNAL_PROVIDER_CATALOG)} catalog providers)")

    # 4. FastAPI application & route registration
    from app.main import app

    paths = set(app.openapi().get("paths", {}).keys())
    for required in ("/health", "/api/auth/login", "/api/auth/register", "/api/workspaces", "/api/meetings"):
        assert required in paths, f"Missing route: {required}"
    print(f"[PASS] FastAPI app imported ({len(paths)} OpenAPI routes registered)")

    # 5. Production config guardrails (never allow SQLite, mock provider, or wildcard CORS)
    from app.config import Settings

    try:
        Settings(
            APP_ENV="production",
            SECRET_KEY="a" * 40,
            DATABASE_URL="sqlite+aiosqlite:///./bad.db",
            RATE_LIMIT_REDIS_FAILURE_MODE_AUTH="fail_closed",
            RATE_LIMIT_REDIS_FAILURE_MODE_AI="fail_closed",
            CORS_ORIGINS="https://app.nexmeet.ai",
            MEETING_PROVIDER="recall",
            RECALL_API_KEY="",
        ).validate_production_settings()
        raise AssertionError("Production validation should reject SQLite")
    except RuntimeError:
        pass

    try:
        Settings(
            APP_ENV="production",
            SECRET_KEY="a" * 40,
            DATABASE_URL="postgresql+asyncpg://u:p@db.example.com:5432/nexmeet",
            RATE_LIMIT_REDIS_FAILURE_MODE_AUTH="fail_closed",
            RATE_LIMIT_REDIS_FAILURE_MODE_AI="fail_closed",
            CORS_ORIGINS="*",
            MEETING_PROVIDER="recall",
            RECALL_API_KEY="",
        ).validate_production_settings()
        raise AssertionError("Production validation should reject wildcard CORS")
    except RuntimeError:
        pass

    print("[PASS] Production config validation guardrails")

    # 6. Secret hygiene check (when git is available)
    repo_root = os.path.dirname(_BACKEND_ROOT)
    try:
        res = subprocess.run(
            [
                "git",
                "ls-files",
                "pactora-backend/.env",
                "pactora-backend/firebase-service-account.json",
                "pactora-backend/pactora_local.db",
                "pactora-frontend/.env.local",
            ],
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=5,
        )
        tracked = [line.strip() for line in (res.stdout or "").splitlines() if line.strip()]
        assert not tracked, f"Sensitive files tracked in Git: {tracked}"
        print("[PASS] No .env, service-account JSON, or SQLite DB tracked in Git")
    except FileNotFoundError:
        print("[SKIP] Git not available in runtime container")

    print("ALL VERCEL PRE-DEPLOYMENT READINESS CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
