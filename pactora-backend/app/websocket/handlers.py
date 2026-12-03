"""
WebSocket handlers — main WS endpoint for live meeting communication.
"""
import uuid
import json
from datetime import datetime
from fastapi import WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.websocket.manager import manager
from app.websocket.reconnect import get_missed_segments, build_catchup
from app.services.ai_service import ask_ai_chat
from app.models import (
    Meeting,
    AgentSession,
    TranscriptSegment,
    MeetingChatMessage,
    MeetingParticipantPreference,
    User,
)
from app.utils.security import decode_token
from app.database import AsyncSessionLocal
from app.utils.logger import get_logger

logger = get_logger(__name__)


async def meeting_ws_handler(websocket: WebSocket, meeting_id: str):
    """Main WebSocket handler for a meeting session."""
    await websocket.accept()
    # Expect first message to be auth
    try:
        raw = await websocket.receive_text()
        auth_msg = json.loads(raw)
    except Exception:
        await websocket.close(code=4001, reason="Auth message required")
        return

    if auth_msg.get("type") != "auth":
        await websocket.close(code=4001, reason="First message must be auth")
        return

    # Validate token
    token = auth_msg.get("token", "")
    last_sequence = int(auth_msg.get("last_sequence", 0))
    try:
        payload = decode_token(token)
        user_id = payload.get("sub")
    except Exception:
        await websocket.close(code=4003, reason="Invalid token")
        return

    meeting_uuid = uuid.UUID(meeting_id)
    user_uuid = uuid.UUID(user_id)

    async with AsyncSessionLocal() as db:
        # Verify meeting exists
        result = await db.execute(select(Meeting).where(Meeting.id == meeting_uuid))
        meeting = result.scalar_one_or_none()
        if not meeting:
            await websocket.close(code=4004, reason="Meeting not found")
            return

        # Connect the websocket
        await manager.connect(websocket, meeting_id, user_id, last_sequence)

        # Determine if this is a reconnection
        is_reconnect = last_sequence > 0

        # Get current agent status
        result = await db.execute(select(AgentSession).where(AgentSession.meeting_id == meeting_uuid))
        agent = result.scalar_one_or_none()
        agent_status = agent.agent_status if agent else "unknown"

        # Send welcome / reconnect info
        await manager.send_personal(websocket, {
            "type": "session_joined",
            "meeting_id": meeting_id,
            "user_id": user_id,
            "agent_status": agent_status,
            "is_reconnect": is_reconnect,
            "timestamp": datetime.utcnow().isoformat(),
        })

        if is_reconnect:
            # Fetch and send missed segments
            missed = await get_missed_segments(meeting_uuid, last_sequence, db)
            if missed:
                # Send missed segments
                for seg in missed:
                    await manager.send_personal(websocket, {
                        "type": "transcript_segment",
                        "id": str(seg.id),
                        "sequence_no": seg.sequence_no,
                        "speaker_id": seg.speaker_id,
                        "speaker_name": seg.speaker_name,
                        "source_language": seg.source_language,
                        "source_text": seg.source_text,
                        "translations": seg.translations or {},
                        "confidence": seg.confidence,
                        "start_time": seg.start_time.isoformat(),
                        "end_time": seg.end_time.isoformat(),
                        "is_final": seg.is_final,
                        "is_catchup": True,
                    })

                # Generate catch-up summary
                to_sequence = missed[-1].sequence_no
                catchup = await build_catchup(meeting_uuid, user_uuid, last_sequence + 1, to_sequence, db)
                await manager.send_personal(websocket, {
                    "type": "catch_up_ready",
                    "id": str(catchup.id),
                    "from_sequence": catchup.from_sequence,
                    "to_sequence": catchup.to_sequence,
                    "missed_duration_seconds": catchup.missed_duration_seconds,
                    "summary": catchup.summary,
                    "topics": catchup.topics,
                    "decisions": catchup.decisions,
                    "action_items": catchup.action_items,
                    "speaker_timeline": catchup.speaker_timeline,
                    "generated_at": catchup.generated_at.isoformat(),
                })

    # Main message loop
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            msg_type = msg.get("type")

            if msg_type == "heartbeat_ack":
                # Update last_sequence acknowledgement
                meta = manager.get_meta(websocket)
                seq = msg.get("last_sequence", meta.get("last_sequence", 0))
                if websocket in manager.connection_meta:
                    manager.connection_meta[websocket]["last_sequence"] = seq

            elif msg_type == "live_utterance":
                text = msg.get("text", "").strip()
                speaker_name = (msg.get("speaker_name") or "").strip() or "Unknown speaker"
                source_lang = msg.get("source_language", "en")
                if text:
                    from sqlalchemy import func
                    from app.services.language_bridge_service import route_segment_for_participants
                    now = datetime.utcnow()
                    async with AsyncSessionLocal() as db:
                        m_res = await db.execute(select(Meeting).where(Meeting.id == meeting_uuid))
                        meeting_obj = m_res.scalar_one_or_none()
                        if not meeting_obj:
                            continue
                        seq_res = await db.execute(
                            select(func.max(TranscriptSegment.sequence_no))
                            .where(TranscriptSegment.meeting_id == meeting_uuid)
                        )
                        next_seq = (seq_res.scalar_one_or_none() or 0) + 1
                        seg = TranscriptSegment(
                            meeting_id=meeting_uuid,
                            sequence_no=next_seq,
                            start_time=now,
                            end_time=now,
                            speaker_id=f"mic-{user_id[:8]}",
                            speaker_name=speaker_name,
                            source_language=source_lang,
                            language_detected=source_lang,
                            source_text=text,
                            translations={},
                            target_language=meeting_obj.target_language or "en",
                            translated_text=None,
                            translation_status="translating",
                            translation_error=None,
                            confidence=0.95,
                            is_final=True,
                        )
                        db.add(seg)
                        await db.commit()
                        await db.refresh(seg)
                        await route_segment_for_participants(meeting_obj, seg, db)

                    await manager.broadcast_to_meeting(meeting_id, {
                        "type": "transcript_segment",
                        "meeting_id": meeting_id,
                        "segment_id": str(seg.id),
                        "id": str(seg.id),
                        "sequence_no": next_seq,
                        "speaker": speaker_name,
                        "speaker_id": seg.speaker_id,
                        "speaker_name": speaker_name,
                        "original_text": text,
                        "source_text": text,
                        "original_language": source_lang,
                        "source_language": source_lang,
                        "translated_text": seg.translated_text,
                        "target_language": seg.target_language,
                        "translations": seg.translations or {},
                        "translation_status": seg.translation_status,
                        "translation_error": seg.translation_error,
                        "translation_latency_ms": seg.translation_latency_ms,
                        "tts_latency_ms": seg.tts_latency_ms,
                        "audio_languages": seg.audio_languages or [],
                        "confidence": 0.95,
                        "timestamp": now.isoformat(),
                        "start_time": now.isoformat(),
                        "end_time": now.isoformat(),
                        "is_final": True,
                    })

            elif msg_type in ("audio_playback_started", "audio_playback_completed"):
                await manager.send_personal(websocket, {
                    "type": msg_type,
                    "meeting_id": meeting_id,
                    "participant_id": user_id,
                    "segment_id": msg.get("segment_id"),
                    "target_language": msg.get("target_language"),
                    "timestamp": datetime.utcnow().isoformat(),
                    "status": "playing" if msg_type == "audio_playback_started" else "completed",
                })

            elif msg_type == "chat_question":
                question = msg.get("question", "").strip()
                if question:
                    from app.api import _build_authorized_historical_context
                    async with AsyncSessionLocal() as db:
                        m_res = await db.execute(
                            select(Meeting).where(Meeting.id == meeting_uuid, Meeting.host_user_id == uuid.UUID(user_id))
                        )
                        meeting_obj = m_res.scalar_one_or_none()
                        if not meeting_obj:
                            await manager.send_personal(websocket, {
                                "type": "chat_answer",
                                "question": question,
                                "answer": "Unauthorized: you do not have access to this meeting.",
                                "source_segments": [],
                                "has_context": False,
                                "error": "Unauthorized",
                                "timestamp": datetime.utcnow().isoformat(),
                            })
                            continue

                        result = await db.execute(
                            select(TranscriptSegment)
                            .where(TranscriptSegment.meeting_id == meeting_uuid)
                            .order_by(TranscriptSegment.sequence_no.desc())
                            .limit(150)
                        )
                        segments = list(result.scalars().all())
                        seg_dicts = [
                            {
                                "id": str(s.id),
                                "sequence_no": s.sequence_no,
                                "speaker_name": s.speaker_name,
                                "source_text": s.source_text,
                                "start_time": s.start_time.isoformat() if s.start_time else "",
                            }
                            for s in reversed(segments)
                        ]

                        hist_res = await db.execute(
                            select(MeetingChatMessage)
                            .where(
                                MeetingChatMessage.meeting_id == meeting_uuid,
                                MeetingChatMessage.user_id == uuid.UUID(user_id),
                            )
                            .order_by(MeetingChatMessage.created_at.desc())
                            .limit(10)
                        )
                        history = [
                            {"role": m.role, "content": m.content}
                            for m in reversed(list(hist_res.scalars().all()))
                        ]
                        historical_context = await _build_authorized_historical_context(
                            uuid.UUID(user_id), meeting_uuid, db
                        )
                        pref_res = await db.execute(
                            select(MeetingParticipantPreference).where(
                                MeetingParticipantPreference.meeting_id == meeting_uuid,
                                MeetingParticipantPreference.user_id == uuid.UUID(user_id),
                            )
                        )
                        pref = pref_res.scalar_one_or_none()
                        u_res = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
                        u_obj = u_res.scalar_one_or_none()
                        resp_lang = (
                            (pref.caption_language if pref else None)
                            or (u_obj.preferred_language if u_obj else None)
                            or meeting_obj.target_language
                            or "en"
                        )

                        ai_resp = await ask_ai_chat(
                            question,
                            seg_dicts,
                            history=history,
                            historical_context=historical_context,
                            meeting_title=meeting_obj.title,
                            response_language=resp_lang,
                        )

                        user_msg = MeetingChatMessage(
                            meeting_id=meeting_uuid,
                            user_id=uuid.UUID(user_id),
                            role="user",
                            content=question,
                            has_context=True,
                            source_segments=[],
                        )
                        assistant_msg = MeetingChatMessage(
                            meeting_id=meeting_uuid,
                            user_id=uuid.UUID(user_id),
                            role="assistant",
                            content=ai_resp["answer"],
                            has_context=ai_resp.get("has_context", False),
                            source_segments=ai_resp.get("source_segments", []),
                            error_message=ai_resp.get("error"),
                        )
                        db.add(user_msg)
                        db.add(assistant_msg)
                        await db.commit()
                        await db.refresh(assistant_msg)

                    await manager.send_personal(websocket, {
                        "type": "chat_answer",
                        "message_id": str(assistant_msg.id),
                        "question": question,
                        "answer": ai_resp["answer"],
                        "source_segments": ai_resp.get("source_segments", []),
                        "has_context": ai_resp.get("has_context", False),
                        "error": ai_resp.get("error"),
                        "timestamp": datetime.utcnow().isoformat(),
                    })

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: user={user_id} meeting={meeting_id}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
    finally:
        manager.disconnect(websocket)
