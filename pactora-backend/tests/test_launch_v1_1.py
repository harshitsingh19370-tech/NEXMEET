"""
Production Launch v1.1 Validation:
- Production settings guard (rejects SQLite / weak secret / local_fallback in production)
- Security headers & Request-ID middleware
- Super Admin TOTP MFA enroll, verify-enable, login enforcement, recovery code, disable
"""
import asyncio
import time
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.config import Settings
from app.database import AsyncSessionLocal, create_tables
from app.main import app
from app.models import AuditEvent, PlatformAuditEvent, User
from app.scripts.provision_super_admin import provision_super_admin
from app.services.mfa_service import _totp_at


def run_launch_checks():
    # 1. Production config validation
    bad_cfg = Settings(
        APP_ENV="production",
        SECRET_KEY="short",
        DATABASE_URL="sqlite+aiosqlite:///./bad.db",
        RATE_LIMIT_REDIS_FAILURE_MODE_AUTH="local_fallback",
        RATE_LIMIT_REDIS_FAILURE_MODE_AI="local_fallback",
        CORS_ORIGINS="*",
    )
    try:
        bad_cfg.validate_production_settings()
        raise AssertionError("Expected validate_production_settings to fail on insecure config")
    except RuntimeError:
        pass

    good_cfg = Settings(
        APP_ENV="production",
        SECRET_KEY="A_very_strong_random_production_secret_key_over_32_chars",
        DATABASE_URL="postgresql+asyncpg://u:p@db.example.com:5432/nexmeet",
        RATE_LIMIT_REDIS_FAILURE_MODE_AUTH="fail_closed",
        RATE_LIMIT_REDIS_FAILURE_MODE_AI="fail_closed",
        RECALL_API_KEY="recall-prod-key",
        PUBLIC_WEBHOOK_BASE_URL="https://api.example.com",
        RECALL_WEBHOOK_SECRET="whsec_prod_secret",
        CORS_ORIGINS="https://app.example.com",
    )
    good_cfg.validate_production_settings()

    # 2. Security headers & MFA lifecycle
    asyncio.run(create_tables())
    s = uuid.uuid4().hex[:8]
    sa_email = f"mfa_sa_{s}@example.com"
    sa_pass = f"StrongSuperAdmin_{s}!"
    asyncio.run(provision_super_admin(sa_email, sa_pass, "MFA Test Admin"))

    try:
        with TestClient(app) as client:
            h = client.get("/health")
            assert h.status_code == 200
            assert h.headers.get("X-Content-Type-Options") == "nosniff"
            assert h.headers.get("X-Frame-Options") == "DENY"
            assert "X-Request-ID" in h.headers

            # Login before MFA
            r = client.post("/api/auth/login", json={"email": sa_email, "password": sa_pass})
            assert r.status_code == 200, r.text
            tok = r.json()["access_token"]
            hdr = {"Authorization": f"Bearer {tok}"}

            # Enroll MFA
            en = client.post("/api/super-admin/mfa/enroll", headers=hdr)
            assert en.status_code == 200, en.text
            secret = en.json()["secret"]
            assert en.json()["otpauth_uri"].startswith("otpauth://totp/")

            # Verify & enable MFA
            code = _totp_at(secret, int(time.time() // 30))
            ve = client.post("/api/super-admin/mfa/verify-enable", headers=hdr, json={"code": code})
            assert ve.status_code == 200, ve.text
            recovery_codes = ve.json()["recovery_codes"]
            assert len(recovery_codes) == 6

            # Old session must be revoked after MFA enable
            assert client.get("/api/users/me", headers=hdr).status_code == 401

            # Login without TOTP rejected (401)
            assert client.post("/api/auth/login", json={"email": sa_email, "password": sa_pass}).status_code == 401

            # Login with valid TOTP succeeds
            code2 = _totp_at(secret, int(time.time() // 30))
            r2 = client.post("/api/auth/login", json={"email": sa_email, "password": sa_pass, "totp_code": code2})
            assert r2.status_code == 200, r2.text

            # Login with one-time recovery code succeeds
            r3 = client.post("/api/auth/login", json={"email": sa_email, "password": sa_pass, "totp_code": recovery_codes[0]})
            assert r3.status_code == 200, r3.text
            hdr3 = {"Authorization": f"Bearer {r3.json()['access_token']}"}

            # Disable MFA
            dis = client.post("/api/super-admin/mfa/disable", headers=hdr3, json={"code": recovery_codes[1]})
            assert dis.status_code == 200 and dis.json()["mfa_enabled"] is False

        print("ALL PRODUCTION LAUNCH v1.1 CHECKS PASSED (3/3 groups)")
    finally:
        async def _cleanup():
            async with AsyncSessionLocal() as db:
                u = (await db.execute(User.__table__.select().where(User.email == sa_email))).first()
                if u:
                    uid = u[0]
                    await db.execute(delete(AuditEvent).where(AuditEvent.actor_id == uid))
                    await db.execute(delete(PlatformAuditEvent).where(PlatformAuditEvent.actor_user_id == uid))
                    await db.execute(delete(User).where(User.id == uid))
                    await db.commit()
        asyncio.run(_cleanup())


if __name__ == "__main__":
    run_launch_checks()
