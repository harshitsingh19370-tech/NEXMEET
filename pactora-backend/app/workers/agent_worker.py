"""
Agent Worker — simulates/manages the cloud AI meeting agent.
In production, replace the mock with the real meeting provider SDK (Zoom, Teams, Google Meet).
"""
import asyncio
import uuid
import random
from datetime import datetime
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Meeting, AgentSession, TranscriptSegment
from app.services.translation_service import translate_to_all
from app.websocket.manager import manager
from app.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)

# Speaker mock data for demo
MOCK_SPEAKERS = [
    {"id": "spk-001", "name": "Rahul Sharma"},
    {"id": "spk-002", "name": "Priya Patel"},
    {"id": "spk-003", "name": "Amit Kumar"},
    {"id": "spk-004", "name": "Team"},
]

MOCK_DIALOGUE = [
    ("spk-001", "Rahul Sharma", "Good morning everyone. Let's start with the dashboard design updates."),
    ("spk-002", "Priya Patel", "I've completed the backend API integration for the user authentication module."),
    ("spk-001", "Rahul Sharma", "Great. What's the current status of the UI components?"),
    ("spk-003", "Amit Kumar", "We're about 70% done with the React components. Should be ready by Friday."),
    ("spk-002", "Priya Patel", "I noticed some performance issues with the database queries. Looking into indexing."),
    ("spk-001", "Rahul Sharma", "Let's make sure we have proper error handling as well."),
    ("spk-003", "Amit Kumar", "Agreed. I'll add comprehensive error boundaries to the frontend."),
    ("spk-002", "Priya Patel", "The translation service is now integrated. Testing with Hindi and Tamil."),
    ("spk-001", "Rahul Sharma", "Excellent. Can we do a quick demo after this meeting?"),
    ("spk-004", "Team", "That works for everyone."),
    ("spk-003", "Amit Kumar", "I'll prepare the demo environment. Should take about 30 minutes."),
    ("spk-002", "Priya Patel", "Let's also discuss the deployment pipeline for staging."),
    ("spk-001", "Rahul Sharma", "Good point. We need to set up CI/CD before the end of this sprint."),
    ("spk-003", "Amit Kumar", "I can handle the Docker configuration and GitHub Actions workflow."),
    ("spk-002", "Priya Patel", "And I'll set up the database migration scripts for production."),
    ("spk-001", "Rahul Sharma", "Perfect. Let's schedule a review meeting for Thursday to check progress."),
    ("spk-004", "Team", "Thursday works. 10 AM IST?"),
    ("spk-001", "Rahul Sharma", "Confirmed. Thursday 10 AM. Amit, can you send the meeting invite?"),
    ("spk-003", "Amit Kumar", "Sure, I'll send it out right after this meeting."),
    ("spk-002", "Priya Patel", "One more thing — we need to finalize the multilingual caption UI design."),
]


async def run_agent(meeting_id: str, db_session_factory, target_languages: list = None):
    """Main agent loop — connects to meeting and streams transcription."""
    meeting_uuid = uuid.UUID(meeting_id)
    target_languages = target_languages or ["en", "hi", "ta", "te", "fr", "de", "es", "zh", "ja", "ko", "ar", "pt"]

    logger.info(f"Agent starting for meeting {meeting_id}")

    async with db_session_factory() as db:
        # Update agent status to connecting
        result = await db.execute(
            select(AgentSession).where(AgentSession.meeting_id == meeting_uuid)
        )
        agent = result.scalar_one_or_none()
        if not agent:
            logger.error(f"No agent session for meeting {meeting_id}")
            return

        agent.agent_status = "connecting"
        await db.commit()

    # Simulate connection delay
    await asyncio.sleep(2)

    async with db_session_factory() as db:
        result = await db.execute(
            select(AgentSession).where(AgentSession.meeting_id == meeting_uuid)
        )
        agent = result.scalar_one_or_none()
        agent.agent_status = "connected"
        agent.heartbeat_at = datetime.utcnow()
        await db.commit()

    # Broadcast connected status
    await manager.broadcast_to_meeting(meeting_id, {
        "type": "agent_status",
        "status": "connected",
        "timestamp": datetime.utcnow().isoformat(),
    })

    sequence_no = 0
    dialogue_index = 0

    # Heartbeat + transcript loop
    heartbeat_counter = 0
    while True:
        try:
            await asyncio.sleep(settings.AGENT_HEARTBEAT_INTERVAL_SECONDS // 2)  # check every 5s
            heartbeat_counter += 1

            # Send heartbeat every full interval
            if heartbeat_counter % 2 == 0:
                async with db_session_factory() as db:
                    result = await db.execute(
                        select(AgentSession).where(AgentSession.meeting_id == meeting_uuid)
                    )
                    agent = result.scalar_one_or_none()
                    if agent:
                        agent.heartbeat_at = datetime.utcnow()
                        await db.commit()

                await manager.broadcast_to_meeting(meeting_id, {
                    "type": "heartbeat",
                    "timestamp": datetime.utcnow().isoformat(),
                    "agent_status": "connected",
                })

            # Generate mock transcript segment every ~8 seconds
            if heartbeat_counter % 1 == 0 and dialogue_index < len(MOCK_DIALOGUE):
                speaker_id, speaker_name, text = MOCK_DIALOGUE[dialogue_index % len(MOCK_DIALOGUE)]
                dialogue_index += 1
                sequence_no += 1
                now = datetime.utcnow()
                end_time = datetime.utcnow()

                # Translate to all target languages
                translations = {}
                for lang in target_languages:
                    if lang != "en":
                        from app.services.translation_service import translate_text
                        translations[lang] = await translate_text(text, "en", lang)

                async with db_session_factory() as db:
                    result = await db.execute(
                        select(Meeting).where(Meeting.id == meeting_uuid)
                    )
                    meeting = result.scalar_one_or_none()
                    if not meeting or meeting.status == "ended":
                        break

                    segment = TranscriptSegment(
                        meeting_id=meeting_uuid,
                        sequence_no=sequence_no,
                        start_time=now,
                        end_time=end_time,
                        speaker_id=speaker_id,
                        speaker_name=speaker_name,
                        source_language="en",
                        source_text=text,
                        translations=translations,
                        confidence=round(0.90 + random.random() * 0.09, 2),
                        is_final=True,
                    )
                    db.add(segment)
                    await db.commit()
                    await db.refresh(segment)

                # Broadcast to all connected clients
                await manager.broadcast_to_meeting(meeting_id, {
                    "type": "transcript_segment",
                    "id": str(segment.id),
                    "sequence_no": sequence_no,
                    "speaker_id": speaker_id,
                    "speaker_name": speaker_name,
                    "source_language": "en",
                    "source_text": text,
                    "translations": translations,
                    "confidence": segment.confidence,
                    "start_time": now.isoformat(),
                    "end_time": end_time.isoformat(),
                    "is_final": True,
                })

                # Reset dialogue loop
                if dialogue_index >= len(MOCK_DIALOGUE):
                    dialogue_index = 0

        except asyncio.CancelledError:
            logger.info(f"Agent task cancelled for meeting {meeting_id}")
            break
        except Exception as e:
            logger.error(f"Agent error for meeting {meeting_id}: {e}")
            await asyncio.sleep(5)
            continue

    # Mark agent as ended
    async with db_session_factory() as db:
        result = await db.execute(
            select(AgentSession).where(AgentSession.meeting_id == meeting_uuid)
        )
        agent = result.scalar_one_or_none()
        if agent:
            agent.agent_status = "ended"
            await db.commit()

    await manager.broadcast_to_meeting(meeting_id, {
        "type": "agent_status",
        "status": "ended",
        "timestamp": datetime.utcnow().isoformat(),
    })
    logger.info(f"Agent ended for meeting {meeting_id}")
