"""
Mobile Extensions Integration Test:
- Push token registration & revocation (/api/mobile/push-tokens)
- In-person meeting creation (inperson://...) & cross-platform listing (/api/meetings)
- In-person audio ingestion -> Vachana STT -> TranscriptSegment -> Translation
- Automatic DB cleanup
"""
import asyncio
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.database import AsyncSessionLocal, create_tables
from app.main import app
from app.models import (
    AgentSession,
    AuditEvent,
    DevicePushToken,
    Meeting,
    MeetingAccessMember,
    TranscriptSegment,
    User,
)
from app.services.vachana_service import vachana_tts


def run_mobile_tests():
    asyncio.run(create_tables())
    s = uuid.uuid4().hex[:8]
    email = f"mob_{s}@example.com"
    pw = "StrongPass_123!"
    user_id = None
    meeting_id = None

    try:
        tts_res = asyncio.run(vachana_tts("Hello team, mobile meeting test.", "en"))
        assert tts_res["ok"] and tts_res["audio_bytes"][:4] == b"RIFF"

        with TestClient(app) as client:
            r = client.post("/api/auth/register", json={
                "name": "Mobile Tester", "email": email, "password": pw, "preferred_language": "en"
            })
            assert r.status_code == 200, r.text
            user_id = uuid.UUID(r.json()["id"])

            tok = client.post("/api/auth/login", json={"email": email, "password": pw}).json()["access_token"]
            hdr = {"Authorization": f"Bearer {tok}"}

            # 1. Push token registration & revocation
            pt = f"ExponentPushToken[{s}]"
            assert client.post("/api/mobile/push-tokens", headers=hdr, json={
                "platform": "android", "expo_push_token": pt, "device_name": "Pixel 9"
            }).status_code == 200
            assert client.delete("/api/mobile/push-tokens", headers=hdr, params={"expo_push_token": pt}).status_code == 200

            # 2. In-person meeting creation & cross-platform visibility
            m = client.post("/api/meetings", headers=hdr, json={
                "meeting_url": f"inperson://mobile-{s}",
                "title": "Mobile In-Person Sync",
                "target_language": "hi",
            })
            assert m.status_code == 201, m.text
            assert m.json()["provider"] == "in_person"
            meeting_id = uuid.UUID(m.json()["id"])

            listed = client.get("/api/meetings", headers=hdr).json()
            assert any(x["id"] == str(meeting_id) for x in listed)

            # 3. In-person audio upload -> Vachana STT -> TranscriptSegment
            up = client.post(
                f"/api/meetings/{meeting_id}/in-person/audio",
                headers=hdr,
                files={"audio_file": ("clip.wav", tts_res["audio_bytes"], "audio/wav")},
                data={"language_code": "en", "speaker_name": "Mobile Tester", "consent_confirmed": "true"},
            )
            assert up.status_code == 200, up.text
            assert up.json()["ok"] is True
            assert len(up.json()["transcript"]) > 0

            tr = client.get(f"/api/meetings/{meeting_id}/transcript", headers=hdr).json()
            assert len(tr) == 1

            print("ALL MOBILE EXTENSION TESTS PASSED (3/3 groups)")
    finally:
        async def _cleanup():
            async with AsyncSessionLocal() as db:
                if meeting_id:
                    for mdl in (TranscriptSegment, AgentSession, MeetingAccessMember, AuditEvent):
                        await db.execute(delete(mdl).where(mdl.meeting_id == meeting_id))
                    await db.execute(delete(Meeting).where(Meeting.id == meeting_id))
                if user_id:
                    await db.execute(delete(DevicePushToken).where(DevicePushToken.user_id == user_id))
                    await db.execute(delete(AuditEvent).where(AuditEvent.actor_id == user_id))
                    await db.execute(delete(User).where(User.id == user_id))
                await db.commit()
        asyncio.run(_cleanup())


if __name__ == "__main__":
    run_mobile_tests()
