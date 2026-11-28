"""
WebSocket Reconnect & Catch-up logic.
Fetches missed segments and generates catch-up summary for a reconnected user.
"""
import uuid
from typing import List, Dict
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from datetime import datetime

from app.models import TranscriptSegment, CatchUpSummary, Meeting, AgentSession
from app.services.ai_service import generate_catchup_summary
from app.utils.logger import get_logger

logger = get_logger(__name__)


async def get_missed_segments(
    meeting_id: uuid.UUID,
    after_sequence: int,
    db: AsyncSession,
) -> List[TranscriptSegment]:
    result = await db.execute(
        select(TranscriptSegment)
        .where(
            TranscriptSegment.meeting_id == meeting_id,
            TranscriptSegment.sequence_no > after_sequence,
            TranscriptSegment.is_final == True,
        )
        .order_by(TranscriptSegment.sequence_no)
    )
    return list(result.scalars().all())


async def build_catchup(
    meeting_id: uuid.UUID,
    user_id: uuid.UUID,
    from_sequence: int,
    to_sequence: int,
    db: AsyncSession,
) -> CatchUpSummary:
    # Fetch the segments in the gap
    result = await db.execute(
        select(TranscriptSegment)
        .where(
            TranscriptSegment.meeting_id == meeting_id,
            TranscriptSegment.sequence_no >= from_sequence,
            TranscriptSegment.sequence_no <= to_sequence,
        )
        .order_by(TranscriptSegment.sequence_no)
    )
    segments = list(result.scalars().all())

    if not segments:
        missed_secs = 0
        ai_result = {
            "summary": "No transcript segments were captured during your absence.",
            "topics": [],
            "decisions": [],
            "action_items": [],
            "speaker_timeline": [],
        }
    else:
        # Calculate missed duration
        try:
            start = segments[0].start_time
            end = segments[-1].end_time
            missed_secs = int((end - start).total_seconds())
        except Exception:
            missed_secs = len(segments) * 5  # estimate 5s per segment

        seg_dicts = [
            {
                "sequence_no": s.sequence_no,
                "speaker_name": s.speaker_name,
                "source_text": s.source_text,
                "start_time": s.start_time.isoformat() if s.start_time else "",
                "end_time": s.end_time.isoformat() if s.end_time else "",
            }
            for s in segments
        ]
        ai_result = await generate_catchup_summary(seg_dicts)

    catchup = CatchUpSummary(
        meeting_id=meeting_id,
        user_id=user_id,
        from_sequence=from_sequence,
        to_sequence=to_sequence,
        missed_duration_seconds=missed_secs,
        summary=ai_result.get("summary", ""),
        topics=ai_result.get("topics", []),
        decisions=ai_result.get("decisions", []),
        action_items=ai_result.get("action_items", []),
        speaker_timeline=ai_result.get("speaker_timeline", []),
    )
    db.add(catchup)
    await db.commit()
    await db.refresh(catchup)
    return catchup
