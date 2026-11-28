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
from app.models import Meeting, AgentSession, TranscriptSegment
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
                speaker_name = msg.get("speaker_name", "You (Live Mic)")
                source_lang = msg.get("source_language", "en")
                target_lang = msg.get("target_language", "hi")
                if text:
                    from sqlalchemy import func
                    from app.services.translation_service import translate_to_all
                    target_langs = list({target_lang, "en", "hi", "ta", "fr", "es"})
                    translations = await translate_to_all(text, source_lang, target_langs)
                    now = datetime.utcnow()
                    async with AsyncSessionLocal() as db:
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
                            source_text=text,
                            translations=translations,
                            confidence=0.95,
                            is_final=True,
                        )
                        db.add(seg)
                        await db.commit()
                        await db.refresh(seg)

                    await manager.broadcast_to_meeting(meeting_id, {
                        "type": "transcript_segment",
                        "id": str(seg.id),
                        "sequence_no": next_seq,
                        "speaker_id": seg.speaker_id,
                        "speaker_name": speaker_name,
                        "source_language": source_lang,
                        "source_text": text,
                        "translations": translations,
                        "confidence": 0.95,
                        "start_time": now.isoformat(),
                        "end_time": now.isoformat(),
                        "is_final": True,
                    })

            elif msg_type == "chat_question":
                question = msg.get("question", "").strip()
                if question:
                    async with AsyncSessionLocal() as db:
                        # Fetch recent transcript for context
                        result = await db.execute(
                            select(TranscriptSegment)
                            .where(TranscriptSegment.meeting_id == meeting_uuid)
                            .order_by(TranscriptSegment.sequence_no.desc())
                            .limit(80)
                        )
                        segments = list(result.scalars().all())
                        seg_dicts = [
                            {
                                "sequence_no": s.sequence_no,
                                "speaker_name": s.speaker_name,
                                "source_text": s.source_text,
                                "start_time": s.start_time.isoformat() if s.start_time else "",
                            }
                            for s in reversed(segments)
                        ]

                    ai_resp = await ask_ai_chat(question, seg_dicts)
                    await manager.send_personal(websocket, {
                        "type": "chat_answer",
                        "question": question,
                        "answer": ai_resp["answer"],
                        "source_segments": ai_resp.get("source_segments", []),
                        "has_context": ai_resp.get("has_context", False),
                        "timestamp": datetime.utcnow().isoformat(),
                    })

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: user={user_id} meeting={meeting_id}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
    finally:
        manager.disconnect(websocket)
