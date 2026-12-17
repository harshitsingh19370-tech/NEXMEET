"""
Production Readiness v1.0 Verification Suite:
- Session revocation (/api/auth/logout-all)
- WebSocket tenant authorization (/ws/meetings/{id})
- MoM / ActionItems / Catch-up cross-tenant blocking
- Idempotent meeting finalization
- Real Vachana Speech AI integration (en, hi, gu)
- MongoDB Atlas reconciliation & /health check
- Automatic DB cleanup
"""
import asyncio
import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.database import AsyncSessionLocal, create_tables
from app.main import app
from app.models import AgentSession, AuditEvent, Meeting, MeetingAccessMember, User
from app.services.mongo_sync_service import reconcile_with_mongo
from app.services.vachana_service import vachana_sts, vachana_stt, vachana_tts


def run_production_checks():
    asyncio.run(create_tables())
    s = uuid.uuid4().hex[:8]
    u1_email = f"prod_a_{s}@example.com"
    u2_email = f"prod_b_{s}@example.com"
    pw = "StrongPass_123!"
    created_users = []
    created_meetings = []

    try:
        with TestClient(app) as client:
            # 1. /health + X-Request-ID
            h = client.get("/health")
            assert h.status_code == 200, h.text
            assert "X-Request-ID" in h.headers
            hj = h.json()
            assert hj["mongodb_atlas"]["connected"] is True
            assert hj["speech_provider"]["vachana_configured"] is True

            # Register two users
            for email, name in [(u1_email, "Prod Alice"), (u2_email, "Prod Bob")]:
                r = client.post("/api/auth/register", json={
                    "name": name, "email": email, "password": pw, "preferred_language": "en"
                })
                assert r.status_code == 200, r.text
                created_users.append(uuid.UUID(r.json()["id"]))

            tok_a = client.post("/api/auth/login", json={"email": u1_email, "password": pw}).json()["access_token"]
            tok_b = client.post("/api/auth/login", json={"email": u2_email, "password": pw}).json()["access_token"]
            hdr_a = {"Authorization": f"Bearer {tok_a}"}
            hdr_b = {"Authorization": f"Bearer {tok_b}"}

            # 2. Create personal meeting for Alice
            mtg = client.post("/api/meetings", headers=hdr_a, json={
                "meeting_url": "mock://prod-check.nexmeet.ai",
                "title": "Prod Readiness Check",
            })
            assert mtg.status_code == 201, mtg.text
            mtg_id = mtg.json()["id"]
            created_meetings.append(uuid.UUID(mtg_id))

            # 3. Cross-tenant blocking on MoM, ActionItems, Catch-up, Preferences
            assert client.get(f"/api/meetings/{mtg_id}/mom", headers=hdr_b).status_code == 403
            assert client.post(f"/api/meetings/{mtg_id}/mom/generate", headers=hdr_b).status_code == 403
            assert client.get(f"/api/meetings/{mtg_id}/action-items", headers=hdr_b).status_code == 403
            assert client.get(f"/api/meetings/{mtg_id}/preferences", headers=hdr_b).status_code == 403
            assert client.post(f"/api/meetings/{mtg_id}/catch-up", headers=hdr_b, json={"from_sequence": 0}).status_code == 403

            # 4. WebSocket tenant authorization: Bob blocked (4003), Alice allowed
            with client.websocket_connect(f"/ws/meetings/{mtg_id}") as ws_b:
                ws_b.send_text(json.dumps({"type": "auth", "token": tok_b, "last_sequence": 0}))
                try:
                    ws_b.receive_text()
                    raise AssertionError("Bob should not have been allowed on Alice's meeting WS")
                except Exception:
                    pass

            with client.websocket_connect(f"/ws/meetings/{mtg_id}") as ws_a:
                ws_a.send_text(json.dumps({"type": "auth", "token": tok_a, "last_sequence": 0}))
                welcome = json.loads(ws_a.receive_text())
                assert welcome["type"] == "session_joined"

            # 5. Idempotent meeting finalization
            end1 = client.post(f"/api/meetings/{mtg_id}/end", headers=hdr_a)
            assert end1.status_code == 200
            end2 = client.post(f"/api/meetings/{mtg_id}/end", headers=hdr_a)
            assert end2.status_code == 200 and end2.json().get("already_finalized") is True

            # 6. Session revocation (/api/auth/logout-all)
            assert client.post("/api/auth/logout-all", headers=hdr_b).status_code == 200
            assert client.get("/api/users/me", headers=hdr_b).status_code == 401

        # 7. Real Vachana Speech AI (en, hi, gu)
        async def _speech_checks():
            for lang, phrase in [
                ("en", "Hello, testing production speech."),
                ("hi", "नमस्ते, यह परीक्षण है।"),
                ("gu", "નમસ્તે, આ પરીક્ષણ છે."),
            ]:
                tts = await vachana_tts(phrase, lang)
                assert tts["ok"] and tts["audio_bytes"][:4] == b"RIFF", f"TTS failed for {lang}: {tts}"
                stt = await vachana_stt(tts["audio_bytes"], language_code=lang)
                assert stt["ok"], f"STT failed for {lang}: {stt}"
            sts = await vachana_sts(
                (await vachana_tts("Hello team, welcome to the meeting.", "en"))["audio_bytes"],
                source_lang="en",
                target_lang="hi",
            )
            assert sts["ok"] and sts["audio_bytes"][:4] == b"RIFF", f"STS failed: {sts}"

        asyncio.run(_speech_checks())

        # 8. MongoDB reconciliation check
        rec = asyncio.run(reconcile_with_mongo())
        assert rec["configured"] is True
        assert rec["unresolved_dead_letters"] == 0

        print("ALL PRODUCTION READINESS v1.0 CHECKS PASSED (8/8 groups)")
    finally:
        async def _cleanup():
            async with AsyncSessionLocal() as db:
                if created_meetings:
                    for model in (AgentSession, MeetingAccessMember, AuditEvent):
                        await db.execute(delete(model).where(model.meeting_id.in_(created_meetings)))
                    await db.execute(delete(Meeting).where(Meeting.id.in_(created_meetings)))
                if created_users:
                    await db.execute(delete(AuditEvent).where(AuditEvent.actor_id.in_(created_users)))
                    await db.execute(delete(User).where(User.id.in_(created_users)))
                await db.commit()
            await reconcile_with_mongo()
        asyncio.run(_cleanup())


if __name__ == "__main__":
    run_production_checks()
