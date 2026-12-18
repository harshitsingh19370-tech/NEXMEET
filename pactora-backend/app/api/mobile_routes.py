"""
Mobile-Specific Backend Extensions (Push Token Registration & In-Person Audio Ingestion).
Reuses existing User, Meeting, TranscriptSegment, Vachana STT, and Language Bridge services.
"""
from datetime import datetime
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import AuditEvent, DevicePushToken, TranscriptSegment, User
from app.services.language_bridge_service import route_segment_for_participants
from app.services.meeting_service import MeetingService
from app.services.vachana_service import vachana_stt
from app.utils.security import get_current_user
from app.websocket.manager import manager

mobile_router = APIRouter(prefix="/api", tags=["Mobile Extensions"])


class PushTokenRegisterRequest(BaseModel):
    platform: str = Field(..., pattern="^(ios|android)$")
    expo_push_token: str = Field(..., min_length=10, max_length=255)
    device_name: Optional[str] = Field(default=None, max_length=120)


@mobile_router.post("/mobile/push-tokens")
async def register_push_token(
    body: PushTokenRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = (
        await db.execute(
            select(DevicePushToken).where(DevicePushToken.expo_push_token == body.expo_push_token.strip())
        )
    ).scalar_one_or_none()
    if existing:
        existing.user_id = current_user.id
        existing.platform = body.platform
        existing.device_name = body.device_name
        existing.is_active = True
        existing.updated_at = datetime.utcnow()
    else:
        db.add(DevicePushToken(
            user_id=current_user.id,
            platform=body.platform,
            expo_push_token=body.expo_push_token.strip(),
            device_name=body.device_name,
            is_active=True,
        ))
    await db.commit()
    return {"ok": True}


@mobile_router.delete("/mobile/push-tokens")
async def revoke_push_token(
    expo_push_token: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    tok = (
        await db.execute(
            select(DevicePushToken).where(
                DevicePushToken.expo_push_token == expo_push_token.strip(),
                DevicePushToken.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if tok:
        tok.is_active = False
        await db.commit()
    return {"ok": True}


@mobile_router.post("/meetings/{meeting_id}/in-person/audio")
async def upload_in_person_audio(
    meeting_id: uuid.UUID,
    audio_file: UploadFile = File(...),
    language_code: str = Form("en"),
    speaker_name: Optional[str] = Form(None),
    consent_confirmed: bool = Form(False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not consent_confirmed:
        raise HTTPException(status_code=400, detail="Explicit participant recording consent is required")

    meeting = await MeetingService.authorize_meeting_access(meeting_id, current_user.id, db, require_manage=False)
    audio_bytes = await audio_file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio_file is empty")

    stt = await vachana_stt(
        audio_bytes=audio_bytes,
        filename=audio_file.filename or "in_person.wav",
        content_type=audio_file.content_type or "audio/wav",
        language_code=language_code,
    )
    if not stt.get("ok"):
        raise HTTPException(status_code=502, detail=stt.get("error") or "Speech transcription failed")

    transcript_text = (stt.get("transcript") or "").strip()
    if not transcript_text:
        return {"ok": True, "transcript": "", "segment_id": None}

    max_seq = int((
        await db.execute(
            select(func.coalesce(func.max(TranscriptSegment.sequence_no), 0)).where(
                TranscriptSegment.meeting_id == meeting_id
            )
        )
    ).scalar() or 0)

    now = datetime.utcnow()
    seg = TranscriptSegment(
        meeting_id=meeting_id,
        sequence_no=max_seq + 1,
        start_time=now,
        end_time=now,
        speaker_id=str(current_user.id),
        speaker_name=(speaker_name or current_user.name or "Speaker").strip(),
        source_language=language_code.split("-")[0].lower(),
        language_detected=stt.get("language_code"),
        source_text=transcript_text,
        is_final=True,
    )
    db.add(seg)
    meeting.status = "active"
    meeting.lifecycle_state = "CAPTURING_AUDIO"
    db.add(AuditEvent(
        actor_id=current_user.id,
        meeting_id=meeting_id,
        event_type="in_person_audio_transcribed",
        event_metadata={"sequence_no": seg.sequence_no, "language": seg.source_language},
    ))
    await db.commit()
    await db.refresh(seg)

    await manager.broadcast_to_meeting(str(meeting_id), {
        "type": "transcript_segment",
        "segment": {
            "id": str(seg.id),
            "sequence_no": seg.sequence_no,
            "speaker_name": seg.speaker_name,
            "source_language": seg.source_language,
            "source_text": seg.source_text,
            "start_time": seg.start_time.isoformat(),
            "is_final": True,
        },
    })

    bridge = await route_segment_for_participants(meeting, seg, db)
    return {
        "ok": True,
        "segment_id": str(seg.id),
        "sequence_no": seg.sequence_no,
        "transcript": transcript_text,
        "translations": bridge.get("translations", {}),
    }
