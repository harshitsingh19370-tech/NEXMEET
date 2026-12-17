"""
Personal Dashboard & Notifications API Routes.
"""
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    ActionItem,
    AuditEvent,
    Meeting,
    MeetingRecording,
    User,
    WorkspaceNotification,
)
from app.services.workspace_service import list_user_workspaces
from app.utils.security import get_current_user

personal_router = APIRouter(prefix="/api", tags=["Personal Dashboard & Notifications"])


@personal_router.get("/personal/dashboard")
async def get_personal_dashboard(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    total_meetings = int((await db.execute(
        select(func.count(Meeting.id)).where(
            Meeting.host_user_id == current_user.id,
            Meeting.workspace_id.is_(None),
        )
    )).scalar() or 0)

    meetings_res = await db.execute(
        select(Meeting)
        .where(Meeting.host_user_id == current_user.id, Meeting.workspace_id.is_(None))
        .order_by(desc(Meeting.created_at))
        .limit(8)
    )
    recent_meetings = [
        {
            "id": str(m.id),
            "title": m.title,
            "provider": m.provider,
            "status": m.status,
            "lifecycle_state": m.lifecycle_state,
            "created_at": m.created_at.isoformat(),
        }
        for m in meetings_res.scalars().all()
    ]

    rec_res = await db.execute(
        select(MeetingRecording, Meeting)
        .join(Meeting, MeetingRecording.meeting_id == Meeting.id)
        .where(Meeting.host_user_id == current_user.id, Meeting.workspace_id.is_(None))
        .order_by(desc(MeetingRecording.created_at))
        .limit(6)
    )
    recent_recordings = [
        {
            "id": str(r.id),
            "meeting_id": str(r.meeting_id),
            "meeting_title": m.title,
            "status": r.status,
            "duration_seconds": r.duration_seconds,
            "created_at": r.created_at.isoformat(),
        }
        for r, m in rec_res.all()
    ]

    personal_meeting_ids = select(Meeting.id).where(
        Meeting.host_user_id == current_user.id,
        Meeting.workspace_id.is_(None),
    )
    tasks_res = await db.execute(
        select(ActionItem)
        .where(
            ActionItem.meeting_id.in_(personal_meeting_ids),
            ActionItem.status != "completed",
        )
        .order_by(desc(ActionItem.created_at))
        .limit(8)
    )
    pending_tasks = [
        {
            "id": str(t.id),
            "meeting_id": str(t.meeting_id),
            "title": t.title,
            "priority": t.priority,
            "status": t.status,
            "due_date": t.due_date,
        }
        for t in tasks_res.scalars().all()
    ]

    connected_workspaces = await list_user_workspaces(current_user.id, db)

    activity_res = await db.execute(
        select(AuditEvent)
        .where(AuditEvent.actor_id == current_user.id)
        .order_by(desc(AuditEvent.created_at))
        .limit(10)
    )
    recent_activity = [
        {
            "id": str(ev.id),
            "event_type": ev.event_type,
            "meeting_id": str(ev.meeting_id) if ev.meeting_id else None,
            "created_at": ev.created_at.isoformat(),
        }
        for ev in activity_res.scalars().all()
    ]

    notif_res = await db.execute(
        select(WorkspaceNotification)
        .where(WorkspaceNotification.user_id == current_user.id)
        .order_by(desc(WorkspaceNotification.created_at))
        .limit(10)
    )
    notifications = [
        {
            "id": str(n.id),
            "title": n.title,
            "body": n.body,
            "link_url": n.link_url,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in notif_res.scalars().all()
    ]

    return {
        "total_personal_meetings": total_meetings,
        "recent_meetings": recent_meetings,
        "recent_recordings": recent_recordings,
        "pending_tasks": pending_tasks,
        "connected_workspaces": connected_workspaces,
        "recent_activity": recent_activity,
        "notifications": notifications,
    }


@personal_router.get("/notifications")
async def list_notifications(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(WorkspaceNotification)
        .where(WorkspaceNotification.user_id == current_user.id)
        .order_by(desc(WorkspaceNotification.created_at))
        .limit(30)
    )
    return [
        {
            "id": str(n.id),
            "workspace_id": str(n.workspace_id) if n.workspace_id else None,
            "title": n.title,
            "body": n.body,
            "link_url": n.link_url,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in res.scalars().all()
    ]


@personal_router.patch("/notifications/{notification_id}/read")
async def mark_notification_read(
    notification_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    n = (
        await db.execute(
            select(WorkspaceNotification).where(
                WorkspaceNotification.id == notification_id,
                WorkspaceNotification.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    await db.commit()
    return {"ok": True}
