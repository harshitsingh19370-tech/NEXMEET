"""
API Routes — Auth, Users, Meetings, Transcript, Chat, MoM, Actions
"""
import uuid
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from app.database import get_db
from app.models import User, Meeting, AgentSession, TranscriptSegment, MoM, ActionItem, AuditEvent
from app.schemas import (
    UserRegister, UserLogin, TokenResponse, RefreshRequest, UserOut, UserUpdate,
    MeetingCreate, MeetingOut, MeetingWithAgentOut, AgentStatusOut,
    TranscriptSegmentOut, ChatRequest, ChatResponse,
    CatchUpRequest, CatchUpOut, MoMOut, MoMUpdate, ActionItemOut, ActionItemUpdate,
)
from app.services.auth_service import AuthService
from app.services.meeting_service import MeetingService
from app.services.ai_service import generate_mom, ask_ai_chat
from app.utils.security import get_current_user, require_admin
from app.utils.logger import get_logger

logger = get_logger(__name__)

# ============================================================
# AUTH ROUTER
# ============================================================
auth_router = APIRouter(prefix="/api/auth", tags=["auth"])


@auth_router.post("/register", response_model=UserOut)
async def register(data: UserRegister, db: AsyncSession = Depends(get_db)):
    user = await AuthService.register(data, db)
    return user


@auth_router.post("/login", response_model=TokenResponse)
async def login(data: UserLogin, db: AsyncSession = Depends(get_db)):
    return await AuthService.login(data, db)


@auth_router.post("/refresh", response_model=TokenResponse)
async def refresh(data: RefreshRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService.refresh(data.refresh_token, db)


# ============================================================
# USER ROUTER
# ============================================================
user_router = APIRouter(prefix="/api/users", tags=["users"])


@user_router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@user_router.patch("/me", response_model=UserOut)
async def update_me(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.name:
        current_user.name = data.name
    if data.preferred_language:
        current_user.preferred_language = data.preferred_language
    await db.commit()
    await db.refresh(current_user)
    return current_user


@user_router.get("/activity")
async def get_user_login_activity(
    current_user: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import func
    users_res = await db.execute(select(User).order_by(desc(User.created_at)))
    all_users = list(users_res.scalars().all())

    login_events_res = await db.execute(
        select(AuditEvent)
        .where(AuditEvent.event_type == "user_login")
        .order_by(desc(AuditEvent.created_at))
    )
    login_events = list(login_events_res.scalars().all())

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    today_logins = sum(1 for ev in login_events if ev.created_at >= today_start)
    last_login_at = login_events[0].created_at.isoformat() if login_events else None

    per_user_counts: dict[str, int] = {}
    per_user_last: dict[str, str] = {}
    unique_actors: set[str] = set()
    for ev in login_events:
        if ev.actor_id:
            uid = str(ev.actor_id)
            unique_actors.add(uid)
            per_user_counts[uid] = per_user_counts.get(uid, 0) + 1
            if uid not in per_user_last:
                per_user_last[uid] = ev.created_at.isoformat()

    return {
        "total_registered_users": len(all_users),
        "total_logins": len(login_events),
        "unique_logged_in_users": len(unique_actors),
        "today_logins": today_logins,
        "last_login_at": last_login_at,
        "recent_logins": [
            {
                "id": str(ev.id),
                "user_id": str(ev.actor_id) if ev.actor_id else None,
                "name": (ev.metadata or {}).get("name", "User"),
                "email": (ev.metadata or {}).get("email", ""),
                "timestamp": ev.created_at.isoformat(),
            }
            for ev in login_events[:15]
        ],
        "users": [
            {
                "id": str(u.id),
                "name": u.name,
                "email": u.email,
                "preferred_language": u.preferred_language,
                "role": u.role,
                "created_at": u.created_at.isoformat(),
                "login_count": per_user_counts.get(str(u.id), 0),
                "last_login_at": per_user_last.get(str(u.id)),
            }
            for u in all_users[:50]
        ],
    }


# ============================================================
# MEETING ROUTER
# ============================================================
meeting_router = APIRouter(prefix="/api/meetings", tags=["meetings"])

# Store running agent tasks
_agent_tasks: dict = {}


@meeting_router.post("", response_model=MeetingOut, status_code=201)
async def create_meeting(
    data: MeetingCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await MeetingService.create_meeting(data, current_user.id, db)
    return meeting


@meeting_router.get("", response_model=List[MeetingOut])
async def list_meetings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await MeetingService.get_meetings(current_user.id, db)


@meeting_router.get("/{meeting_id}", response_model=MeetingWithAgentOut)
async def get_meeting(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await MeetingService.get_meeting(meeting_id, current_user.id, db)
    result = await db.execute(select(AgentSession).where(AgentSession.meeting_id == meeting_id))
    agent = result.scalar_one_or_none()
    return {**meeting.__dict__, "agent": agent}


@meeting_router.post("/{meeting_id}/consent")
async def grant_consent(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    meeting = await MeetingService.grant_consent(meeting_id, current_user.id, db)
    return {"consent_status": meeting.consent_status}


@meeting_router.post("/{meeting_id}/agent/join")
async def request_agent_join(
    meeting_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Meeting).where(Meeting.id == meeting_id, Meeting.host_user_id == current_user.id)
    )
    meeting = result.scalar_one_or_none()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")
    if meeting.consent_status != "granted":
        raise HTTPException(status_code=403, detail="Consent must be granted before agent can join")

    meeting.status = "active"
    meeting.start_time = datetime.utcnow()
    await db.commit()

    # Dispatch via provider connector
    from app.services.provider_service import dispatch_cloud_bot
    dispatch_result = await dispatch_cloud_bot(str(meeting_id), meeting.meeting_url, meeting.provider)

    if dispatch_result["mode"] == "mock":
        import asyncio
        from app.workers.agent_worker import run_agent
        from app.database import AsyncSessionLocal

        task_key = str(meeting_id)
        if task_key not in _agent_tasks or _agent_tasks[task_key].done():
            task = asyncio.create_task(run_agent(str(meeting_id), AsyncSessionLocal))
            _agent_tasks[task_key] = task
        return {"status": "agent_joining", "mode": "mock", "meeting_id": str(meeting_id)}

    if dispatch_result["mode"] == "recall":
        agent_res = await db.execute(select(AgentSession).where(AgentSession.meeting_id == meeting_id))
        agent = agent_res.scalar_one_or_none()
        if agent:
            agent.agent_status = "connecting"
            await db.commit()
        return {"status": "agent_joining", "mode": "recall", "bot_id": dispatch_result.get("bot_id"), "meeting_id": str(meeting_id)}

    # Unconfigured real provider — never pretend a cloud bot is connected
    agent_res = await db.execute(select(AgentSession).where(AgentSession.meeting_id == meeting_id))
    agent = agent_res.scalar_one_or_none()
    if agent:
        agent.agent_status = "disconnected"
        await db.commit()
    return {
        "status": "unconfigured",
        "mode": dispatch_result["mode"],
        "message": dispatch_result.get("message"),
        "meeting_id": str(meeting_id),
    }


@meeting_router.post("/{meeting_id}/webhooks/recall")
async def recall_transcript_webhook(
    meeting_id: uuid.UUID,
    payload: dict,
    db: AsyncSession = Depends(get_db),
):
    """Ingest real-time speaker-diarized transcript chunks from Recall.ai."""
    from sqlalchemy import func
    from app.services.translation_service import translate_to_all
    from app.websocket.manager import manager

    data = payload.get("data", {})
    transcript = data.get("transcript", {})
    words = transcript.get("words", [])
    text = " ".join(w.get("text", "") for w in words).strip() or transcript.get("text", "").strip()
    if not text:
        return {"ok": True}

    speaker = transcript.get("speaker", "Participant")
    translations = await translate_to_all(text, "en", ["hi", "ta", "fr", "es"])
    now = datetime.utcnow()

    seq_res = await db.execute(
        select(func.max(TranscriptSegment.sequence_no)).where(TranscriptSegment.meeting_id == meeting_id)
    )
    next_seq = (seq_res.scalar_one_or_none() or 0) + 1
    seg = TranscriptSegment(
        meeting_id=meeting_id,
        sequence_no=next_seq,
        start_time=now,
        end_time=now,
        speaker_id=f"recall-{speaker.lower().replace(' ', '-')[:16]}",
        speaker_name=speaker,
        source_language="en",
        source_text=text,
        translations=translations,
        confidence=0.96,
        is_final=True,
    )
    db.add(seg)
    await db.commit()
    await db.refresh(seg)

    await manager.broadcast_to_meeting(str(meeting_id), {
        "type": "transcript_segment",
        "id": str(seg.id),
        "sequence_no": next_seq,
        "speaker_id": seg.speaker_id,
        "speaker_name": speaker,
        "source_language": "en",
        "source_text": text,
        "translations": translations,
        "confidence": 0.96,
        "start_time": now.isoformat(),
        "end_time": now.isoformat(),
        "is_final": True,
    })
    return {"ok": True, "sequence_no": next_seq}


@meeting_router.post("/{meeting_id}/end")
async def end_meeting(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Meeting).where(Meeting.id == meeting_id, Meeting.host_user_id == current_user.id)
    )
    meeting = result.scalar_one_or_none()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    meeting.status = "ended"
    meeting.end_time = datetime.utcnow()

    task_key = str(meeting_id)
    if task_key in _agent_tasks and not _agent_tasks[task_key].done():
        _agent_tasks[task_key].cancel()

    await db.commit()
    return {"status": "ended"}


@meeting_router.get("/{meeting_id}/status")
async def get_meeting_status(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Meeting).where(Meeting.id == meeting_id, Meeting.host_user_id == current_user.id)
    )
    meeting = result.scalar_one_or_none()
    if not meeting:
        raise HTTPException(status_code=404, detail="Meeting not found")

    agent_result = await db.execute(select(AgentSession).where(AgentSession.meeting_id == meeting_id))
    agent = agent_result.scalar_one_or_none()

    return {
        "meeting_status": meeting.status,
        "agent_status": agent.agent_status if agent else "unknown",
        "heartbeat_at": agent.heartbeat_at.isoformat() if agent and agent.heartbeat_at else None,
        "capture_gap": agent.capture_gap if agent else False,
    }


# ============================================================
# TRANSCRIPT ROUTER
# ============================================================
transcript_router = APIRouter(prefix="/api/meetings", tags=["transcript"])


@transcript_router.get("/{meeting_id}/transcript", response_model=List[TranscriptSegmentOut])
async def get_transcript(
    meeting_id: uuid.UUID,
    after_sequence: Optional[int] = None,
    limit: int = 100,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(TranscriptSegment).where(TranscriptSegment.meeting_id == meeting_id)
    if after_sequence is not None:
        query = query.where(TranscriptSegment.sequence_no > after_sequence)
    query = query.order_by(TranscriptSegment.sequence_no).limit(limit)
    result = await db.execute(query)
    return list(result.scalars().all())


# ============================================================
# CHAT ROUTER
# ============================================================
chat_router = APIRouter(prefix="/api/meetings", tags=["chat"])


@chat_router.post("/{meeting_id}/chat", response_model=ChatResponse)
async def chat(
    meeting_id: uuid.UUID,
    data: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(TranscriptSegment)
        .where(TranscriptSegment.meeting_id == meeting_id)
        .order_by(desc(TranscriptSegment.sequence_no))
        .limit(80)
    )
    segments = list(result.scalars().all())
    seg_dicts = [
        {"speaker_name": s.speaker_name, "source_text": s.source_text,
         "start_time": s.start_time.isoformat() if s.start_time else ""}
        for s in reversed(segments)
    ]
    response = await ask_ai_chat(data.question, seg_dicts)
    return response


# ============================================================
# MOM ROUTER
# ============================================================
mom_router = APIRouter(prefix="/api/meetings", tags=["mom"])


@mom_router.post("/{meeting_id}/mom/generate", response_model=MoMOut)
async def generate_meeting_mom(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(TranscriptSegment)
        .where(TranscriptSegment.meeting_id == meeting_id)
        .order_by(TranscriptSegment.sequence_no)
    )
    segments = list(result.scalars().all())
    seg_dicts = [
        {"speaker_name": s.speaker_name, "source_text": s.source_text,
         "start_time": s.start_time.isoformat() if s.start_time else ""}
        for s in segments
    ]
    mom_data = await generate_mom(seg_dicts)

    # Save or update MoM
    existing = await db.execute(select(MoM).where(MoM.meeting_id == meeting_id))
    mom = existing.scalar_one_or_none()
    if mom:
        mom.summary = mom_data.get("summary", "")
        mom.topics = mom_data.get("topics", [])
        mom.decisions = mom_data.get("decisions", [])
        mom.action_items = mom_data.get("action_items", [])
    else:
        mom = MoM(
            meeting_id=meeting_id,
            summary=mom_data.get("summary", ""),
            topics=mom_data.get("topics", []),
            decisions=mom_data.get("decisions", []),
            action_items=mom_data.get("action_items", []),
        )
        db.add(mom)

    # Also create individual action items
    for item in mom_data.get("action_items", []):
        ai = ActionItem(
            meeting_id=meeting_id,
            title=item.get("title", ""),
            owner=item.get("owner"),
            due_date=item.get("due_date"),
            status="open",
        )
        db.add(ai)

    await db.commit()
    await db.refresh(mom)
    return mom


@mom_router.get("/{meeting_id}/mom", response_model=MoMOut)
async def get_mom(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(MoM).where(MoM.meeting_id == meeting_id))
    mom = result.scalar_one_or_none()
    if not mom:
        raise HTTPException(status_code=404, detail="MoM not generated yet")
    return mom


@mom_router.patch("/{meeting_id}/mom", response_model=MoMOut)
async def update_mom(
    meeting_id: uuid.UUID,
    data: MoMUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(MoM).where(MoM.meeting_id == meeting_id))
    mom = result.scalar_one_or_none()
    if not mom:
        raise HTTPException(status_code=404, detail="MoM not found")

    for field, value in data.model_dump(exclude_none=True).items():
        setattr(mom, field, value)
    await db.commit()
    await db.refresh(mom)
    return mom


# ============================================================
# ACTION ITEMS ROUTER
# ============================================================
action_router = APIRouter(prefix="/api", tags=["actions"])


@action_router.get("/meetings/{meeting_id}/action-items", response_model=List[ActionItemOut])
async def list_action_items(
    meeting_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ActionItem).where(ActionItem.meeting_id == meeting_id).order_by(ActionItem.created_at)
    )
    return list(result.scalars().all())


@action_router.patch("/action-items/{item_id}", response_model=ActionItemOut)
async def update_action_item(
    item_id: uuid.UUID,
    data: ActionItemUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(ActionItem).where(ActionItem.id == item_id))
    item = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found")

    for field, value in data.model_dump(exclude_none=True).items():
        setattr(item, field, value)
    await db.commit()
    await db.refresh(item)
    return item


# ============================================================
# CATCH-UP ROUTER
# ============================================================
catchup_router = APIRouter(prefix="/api/meetings", tags=["catchup"])


@catchup_router.post("/{meeting_id}/catch-up", response_model=CatchUpOut)
async def request_catchup(
    meeting_id: uuid.UUID,
    data: CatchUpRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.websocket.reconnect import build_catchup
    if data.to_sequence is None:
        result = await db.execute(
            select(TranscriptSegment.sequence_no)
            .where(TranscriptSegment.meeting_id == meeting_id)
            .order_by(desc(TranscriptSegment.sequence_no))
            .limit(1)
        )
        to_seq = result.scalar_one_or_none() or data.from_sequence
    else:
        to_seq = data.to_sequence

    return await build_catchup(meeting_id, current_user.id, data.from_sequence, to_seq, db)
