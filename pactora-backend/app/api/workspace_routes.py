"""
Workspace, Team Management, Invitation, and Subscription API Routes.
"""
from datetime import datetime
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    ActionItem,
    Meeting,
    MoM,
    PlatformAuditEvent,
    SubscriptionPlan,
    User,
    Workspace,
    WorkspaceInvitation,
    WorkspaceJoinRequest,
    WorkspaceMembership,
    WorkspaceNotification,
    WorkspaceSettings,
    WorkspaceSubscription,
)
from app.services.workspace_service import (
    WORKSPACE_ROLES,
    accept_invitation,
    create_invitation,
    create_workspace,
    discover_workspaces,
    get_workspace_usage_summary,
    list_user_workspaces,
    request_or_join_workspace,
    require_workspace_access,
    validate_invitation_token,
)
from app.utils.security import get_current_user

workspace_router = APIRouter(prefix="/api/workspaces", tags=["Workspaces & Teams"])
invitation_router = APIRouter(prefix="/api/invitations", tags=["Workspace Invitations"])
subscription_router = APIRouter(prefix="/api/subscription", tags=["Subscriptions"])


class WorkspaceCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    logo_url: Optional[str] = Field(default=None, max_length=2000)
    industry: Optional[str] = Field(default=None, max_length=100)
    visibility: str = Field(default="private")  # public | private
    join_policy: str = Field(default="invite_only")  # open | approval_required | invite_only


class WorkspaceJoinPayload(BaseModel):
    message: Optional[str] = Field(default=None, max_length=500)


class JoinRequestReviewPayload(BaseModel):
    decision: str  # approve | reject


class WorkspaceUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    logo_url: Optional[str] = Field(default=None, max_length=2000)


class MemberRoleUpdateRequest(BaseModel):
    role: str


class OwnershipTransferRequest(BaseModel):
    new_owner_user_id: uuid.UUID
    confirm: bool = False


class InvitationCreateRequest(BaseModel):
    role: str = "TEAM_MEMBER"
    expires_in_hours: Optional[int] = Field(default=168, ge=1, le=720)
    max_uses: Optional[int] = Field(default=25, ge=1, le=500)


class WorkspaceSettingsUpdateRequest(BaseModel):
    default_meeting_visibility: Optional[str] = None
    allow_external_guests: Optional[bool] = None
    auto_record: Optional[bool] = None
    default_language: Optional[str] = None


@workspace_router.post("")
async def create_workspace_endpoint(
    body: WorkspaceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await create_workspace(
        current_user,
        body.name,
        body.description,
        body.logo_url,
        db,
        industry=body.industry,
        visibility=body.visibility,
        join_policy=body.join_policy,
    )


@workspace_router.get("/discover")
async def discover_workspaces_endpoint(
    q: Optional[str] = None,
    industry: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await discover_workspaces(q=q, industry=industry, user_id=current_user.id, db=db)


@workspace_router.post("/{workspace_id}/join")
async def join_workspace_endpoint(
    workspace_id: uuid.UUID,
    body: Optional[WorkspaceJoinPayload] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await request_or_join_workspace(
        workspace_id=workspace_id,
        user=current_user,
        message=body.message if body else None,
        db=db,
    )


@workspace_router.get("/{workspace_id}/join-requests")
async def list_join_requests_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    res = await db.execute(
        select(WorkspaceJoinRequest, User)
        .join(User, User.id == WorkspaceJoinRequest.user_id)
        .where(WorkspaceJoinRequest.workspace_id == workspace_id, WorkspaceJoinRequest.status == "pending")
        .order_by(desc(WorkspaceJoinRequest.created_at))
    )
    return [
        {
            "id": str(req.id),
            "user_id": str(u.id),
            "name": u.name,
            "email": u.email,
            "message": req.message,
            "status": req.status,
            "created_at": req.created_at.isoformat(),
        }
        for req, u in res.all()
    ]


@workspace_router.post("/{workspace_id}/join-requests/{request_id}/review")
async def review_join_request_endpoint(
    workspace_id: uuid.UUID,
    request_id: uuid.UUID,
    body: JoinRequestReviewPayload,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, _ = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    req = (
        await db.execute(
            select(WorkspaceJoinRequest).where(
                WorkspaceJoinRequest.id == request_id,
                WorkspaceJoinRequest.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not req or req.status != "pending":
        raise HTTPException(status_code=404, detail="Pending join request not found")

    decision = body.decision.strip().lower()
    if decision not in ("approve", "reject"):
        raise HTTPException(status_code=422, detail="decision must be 'approve' or 'reject'")

    req.status = "approved" if decision == "approve" else "rejected"
    req.reviewed_by_user_id = current_user.id
    req.reviewed_at = datetime.utcnow()

    if decision == "approve":
        existing = (
            await db.execute(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == req.user_id,
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.status = "active"
            existing.role = "TEAM_MEMBER"
        else:
            db.add(WorkspaceMembership(
                workspace_id=workspace_id,
                user_id=req.user_id,
                role="TEAM_MEMBER",
                status="active",
            ))
        db.add(WorkspaceNotification(
            workspace_id=workspace_id,
            user_id=req.user_id,
            title=f"Approved: {ws.name}",
            body=f"Your request to join {ws.name} has been approved.",
            link_url="/dashboard",
        ))
    await db.commit()
    return {"ok": True, "status": req.status}


@workspace_router.get("")
async def list_workspaces_endpoint(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await list_user_workspaces(current_user.id, db)


@workspace_router.get("/{workspace_id}")
async def get_workspace_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, mem = await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    cnt_res = await db.execute(
        select(func.count(WorkspaceMembership.id)).where(
            WorkspaceMembership.workspace_id == ws.id,
            WorkspaceMembership.status == "active",
        )
    )
    return {
        "id": str(ws.id),
        "name": ws.name,
        "slug": ws.slug,
        "description": ws.description,
        "logo_url": ws.logo_url,
        "owner_id": str(ws.owner_id) if ws.owner_id else None,
        "status": ws.status,
        "plan": ws.plan,
        "member_count": int(cnt_res.scalar() or 0),
        "my_role": mem.role,
        "created_at": ws.created_at.isoformat(),
    }


@workspace_router.patch("/{workspace_id}")
async def update_workspace_endpoint(
    workspace_id: uuid.UUID,
    body: WorkspaceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, _ = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    if body.name is not None:
        ws.name = body.name.strip()
    if body.description is not None:
        ws.description = body.description.strip() or None
    if body.logo_url is not None:
        ws.logo_url = body.logo_url.strip() or None
    ws.updated_at = datetime.utcnow()
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=ws.id,
        event_type="workspace_updated",
        details={"name": ws.name},
    ))
    await db.commit()
    await db.refresh(ws)
    return {"ok": True, "id": str(ws.id), "name": ws.name, "description": ws.description, "logo_url": ws.logo_url}


@workspace_router.delete("/{workspace_id}")
async def delete_workspace_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, _ = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER",), allow_suspended=True
    )
    ws.status = "suspended"
    # Mark memberships removed so it is cleanly deactivated without breaking FK history
    mem_res = await db.execute(select(WorkspaceMembership).where(WorkspaceMembership.workspace_id == ws.id))
    for m in mem_res.scalars().all():
        m.status = "removed"
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=ws.id,
        event_type="workspace_deleted",
        details={"name": ws.name},
    ))
    await db.commit()
    return {"ok": True, "message": "Workspace deactivated"}


@workspace_router.get("/{workspace_id}/dashboard")
async def get_workspace_dashboard(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, mem = await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    member_count = int((await db.execute(
        select(func.count(WorkspaceMembership.id)).where(
            WorkspaceMembership.workspace_id == ws.id,
            WorkspaceMembership.status == "active",
        )
    )).scalar() or 0)

    meetings_res = await db.execute(
        select(Meeting).where(Meeting.workspace_id == ws.id).order_by(desc(Meeting.created_at)).limit(15)
    )
    meetings = list(meetings_res.scalars().all())

    meeting_ids = [m.id for m in meetings]
    pending_tasks = []
    recent_summaries = []
    if meeting_ids:
        tasks_res = await db.execute(
            select(ActionItem)
            .where(ActionItem.meeting_id.in_(meeting_ids), ActionItem.status != "completed")
            .order_by(desc(ActionItem.created_at))
            .limit(10)
        )
        pending_tasks = [
            {
                "id": str(t.id),
                "meeting_id": str(t.meeting_id),
                "title": t.title,
                "owner": t.owner,
                "priority": t.priority,
                "status": t.status,
                "due_date": t.due_date,
            }
            for t in tasks_res.scalars().all()
        ]
        mom_res = await db.execute(
            select(MoM).where(MoM.meeting_id.in_(meeting_ids)).order_by(desc(MoM.generated_at)).limit(5)
        )
        recent_summaries = [
            {
                "id": str(x.id),
                "meeting_id": str(x.meeting_id),
                "summary": x.summary[:240],
                "generated_at": x.generated_at.isoformat(),
            }
            for x in mom_res.scalars().all()
        ]

    activity_res = await db.execute(
        select(PlatformAuditEvent)
        .where(PlatformAuditEvent.workspace_id == ws.id)
        .order_by(desc(PlatformAuditEvent.created_at))
        .limit(10)
    )
    activity = [
        {
            "id": str(ev.id),
            "event_type": ev.event_type,
            "details": ev.details,
            "created_at": ev.created_at.isoformat(),
        }
        for ev in activity_res.scalars().all()
    ]

    return {
        "workspace": {
            "id": str(ws.id),
            "name": ws.name,
            "slug": ws.slug,
            "description": ws.description,
            "logo_url": ws.logo_url,
            "status": ws.status,
            "plan": ws.plan,
            "my_role": mem.role,
            "member_count": member_count,
        },
        "recent_meetings": [
            {
                "id": str(m.id),
                "title": m.title,
                "provider": m.provider,
                "status": m.status,
                "lifecycle_state": m.lifecycle_state,
                "visibility": m.visibility,
                "created_at": m.created_at.isoformat(),
            }
            for m in meetings[:8]
        ],
        "upcoming_meetings": [
            {
                "id": str(m.id),
                "title": m.title,
                "provider": m.provider,
                "status": m.status,
                "created_at": m.created_at.isoformat(),
            }
            for m in meetings if m.status == "pending"
        ][:5],
        "pending_tasks": pending_tasks,
        "recent_summaries": recent_summaries,
        "team_activity": activity,
    }


@workspace_router.get("/{workspace_id}/members")
async def list_workspace_members(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    res = await db.execute(
        select(WorkspaceMembership, User)
        .join(User, User.id == WorkspaceMembership.user_id)
        .where(WorkspaceMembership.workspace_id == workspace_id, WorkspaceMembership.status == "active")
        .order_by(WorkspaceMembership.joined_at)
    )
    return [
        {
            "user_id": str(u.id),
            "name": u.name,
            "email": u.email,
            "role": mem.role,
            "status": mem.status,
            "joined_at": mem.joined_at.isoformat(),
            "last_active_at": mem.last_active_at.isoformat() if mem.last_active_at else None,
        }
        for mem, u in res.all()
    ]


@workspace_router.patch("/{workspace_id}/members/{target_user_id}/role")
async def update_member_role(
    workspace_id: uuid.UUID,
    target_user_id: uuid.UUID,
    body: MemberRoleUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor_mem = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    new_role = body.role.strip().upper()
    if new_role not in WORKSPACE_ROLES:
        raise HTTPException(status_code=422, detail=f"Invalid role. Must be one of {WORKSPACE_ROLES}")
    if new_role == "WORKSPACE_OWNER":
        raise HTTPException(status_code=400, detail="Use /transfer-ownership to assign WORKSPACE_OWNER")
    if actor_mem.role == "WORKSPACE_ADMIN" and new_role == "WORKSPACE_ADMIN":
        raise HTTPException(status_code=403, detail="Only WORKSPACE_OWNER can promote members to WORKSPACE_ADMIN")

    res = await db.execute(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == target_user_id,
            WorkspaceMembership.status == "active",
        )
    )
    target_mem = res.scalar_one_or_none()
    if not target_mem:
        raise HTTPException(status_code=404, detail="Workspace member not found")
    if target_mem.role == "WORKSPACE_OWNER":
        raise HTTPException(status_code=403, detail="Cannot demote WORKSPACE_OWNER directly; transfer ownership first")

    target_mem.role = new_role
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=workspace_id,
        target_user_id=target_user_id,
        event_type="workspace_member_role_updated",
        details={"new_role": new_role},
    ))
    await db.commit()
    return {"ok": True, "user_id": str(target_user_id), "role": new_role}


@workspace_router.delete("/{workspace_id}/members/{target_user_id}")
async def remove_workspace_member(
    workspace_id: uuid.UUID,
    target_user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor_mem = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    res = await db.execute(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == target_user_id,
            WorkspaceMembership.status == "active",
        )
    )
    target_mem = res.scalar_one_or_none()
    if not target_mem:
        raise HTTPException(status_code=404, detail="Workspace member not found")
    if target_mem.role == "WORKSPACE_OWNER":
        raise HTTPException(status_code=403, detail="Cannot remove the workspace owner. Transfer ownership first.")
    if actor_mem.role == "WORKSPACE_ADMIN" and target_mem.role == "WORKSPACE_ADMIN" and target_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only WORKSPACE_OWNER can remove another WORKSPACE_ADMIN")

    target_mem.status = "removed"
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=workspace_id,
        target_user_id=target_user_id,
        event_type="workspace_member_removed",
    ))
    await db.commit()
    return {"ok": True, "removed_user_id": str(target_user_id)}


@workspace_router.post("/{workspace_id}/transfer-ownership")
async def transfer_workspace_ownership(
    workspace_id: uuid.UUID,
    body: OwnershipTransferRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not body.confirm:
        raise HTTPException(status_code=400, detail="Explicit confirmation (confirm=true) is required")
    ws, actor_mem = await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER",)
    )
    if body.new_owner_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You are already the workspace owner")

    res = await db.execute(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == body.new_owner_user_id,
            WorkspaceMembership.status == "active",
        )
    )
    new_owner_mem = res.scalar_one_or_none()
    if not new_owner_mem:
        raise HTTPException(status_code=404, detail="Target user is not an active member of this workspace")

    actor_mem.role = "WORKSPACE_ADMIN"
    new_owner_mem.role = "WORKSPACE_OWNER"
    ws.owner_id = body.new_owner_user_id
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=workspace_id,
        target_user_id=body.new_owner_user_id,
        event_type="workspace_ownership_transferred",
    ))
    await db.commit()
    return {"ok": True, "new_owner_user_id": str(body.new_owner_user_id)}


@workspace_router.post("/{workspace_id}/invitations")
async def create_workspace_invitation_endpoint(
    workspace_id: uuid.UUID,
    body: InvitationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await create_invitation(
        workspace_id=workspace_id,
        actor=current_user,
        role=body.role,
        expires_in_hours=body.expires_in_hours,
        max_uses=body.max_uses,
        db=db,
    )


@workspace_router.get("/{workspace_id}/invitations")
async def list_workspace_invitations_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    res = await db.execute(
        select(WorkspaceInvitation)
        .where(WorkspaceInvitation.workspace_id == workspace_id)
        .order_by(desc(WorkspaceInvitation.created_at))
    )
    return [
        {
            "id": str(inv.id),
            "token_prefix": inv.token_prefix,
            "role": inv.role,
            "max_uses": inv.max_uses,
            "use_count": inv.use_count,
            "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
            "is_revoked": inv.is_revoked,
            "created_at": inv.created_at.isoformat(),
        }
        for inv in res.scalars().all()
    ]


@workspace_router.delete("/{workspace_id}/invitations/{invitation_id}")
async def revoke_workspace_invitation_endpoint(
    workspace_id: uuid.UUID,
    invitation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    res = await db.execute(
        select(WorkspaceInvitation).where(
            WorkspaceInvitation.id == invitation_id,
            WorkspaceInvitation.workspace_id == workspace_id,
        )
    )
    inv = res.scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found")
    inv.is_revoked = True
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=workspace_id,
        event_type="workspace_invitation_revoked",
        details={"invitation_id": str(inv.id)},
    ))
    await db.commit()
    return {"ok": True, "invitation_id": str(inv.id)}


@invitation_router.get("/{token}")
async def preview_invitation_endpoint(token: str, db: AsyncSession = Depends(get_db)):
    inv, ws = await validate_invitation_token(token, db)
    cnt_res = await db.execute(
        select(func.count(WorkspaceMembership.id)).where(
            WorkspaceMembership.workspace_id == ws.id,
            WorkspaceMembership.status == "active",
        )
    )
    return {
        "valid": True,
        "workspace_id": str(ws.id),
        "workspace_name": ws.name,
        "workspace_slug": ws.slug,
        "workspace_description": ws.description,
        "workspace_logo_url": ws.logo_url,
        "member_count": int(cnt_res.scalar() or 0),
        "assigned_role": inv.role,
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
    }


@invitation_router.post("/{token}/accept")
async def accept_invitation_endpoint(
    token: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await accept_invitation(token, current_user, db)


@workspace_router.get("/{workspace_id}/settings")
async def get_workspace_settings_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    res = await db.execute(select(WorkspaceSettings).where(WorkspaceSettings.workspace_id == workspace_id))
    ws_set = res.scalar_one_or_none()
    if not ws_set:
        return {
            "default_meeting_visibility": "workspace",
            "allow_external_guests": True,
            "auto_record": False,
            "default_language": "en",
        }
    return {
        "default_meeting_visibility": ws_set.default_meeting_visibility,
        "allow_external_guests": ws_set.allow_external_guests,
        "auto_record": ws_set.auto_record,
        "default_language": ws_set.default_language,
    }


@workspace_router.patch("/{workspace_id}/settings")
async def update_workspace_settings_endpoint(
    workspace_id: uuid.UUID,
    body: WorkspaceSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(
        workspace_id, current_user.id, db, allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN")
    )
    res = await db.execute(select(WorkspaceSettings).where(WorkspaceSettings.workspace_id == workspace_id))
    ws_set = res.scalar_one_or_none()
    if not ws_set:
        ws_set = WorkspaceSettings(workspace_id=workspace_id)
        db.add(ws_set)
    if body.default_meeting_visibility in ("workspace", "private", "restricted"):
        ws_set.default_meeting_visibility = body.default_meeting_visibility
    if body.allow_external_guests is not None:
        ws_set.allow_external_guests = body.allow_external_guests
    if body.auto_record is not None:
        ws_set.auto_record = body.auto_record
    if body.default_language is not None:
        ws_set.default_language = body.default_language.strip() or "en"
    await db.commit()
    return {"ok": True}


@workspace_router.get("/{workspace_id}/subscription")
async def get_workspace_subscription_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws, _ = await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    sub_res = await db.execute(
        select(WorkspaceSubscription, SubscriptionPlan)
        .join(SubscriptionPlan, SubscriptionPlan.id == WorkspaceSubscription.plan_id)
        .where(WorkspaceSubscription.workspace_id == workspace_id)
    )
    row = sub_res.first()
    if not row:
        plan_res = await db.execute(select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE"))
        plan = plan_res.scalar_one_or_none()
        return {
            "workspace_id": str(ws.id),
            "plan_code": ws.plan or "FREE",
            "status": "active",
            "billing_cycle": "none",
            "limits": {
                "max_members": plan.max_members if plan else 10,
                "monthly_meeting_minutes": plan.monthly_meeting_minutes if plan else 600,
                "max_storage_mb": plan.max_storage_mb if plan else 1024,
                "max_ai_copilot_requests": plan.max_ai_copilot_requests if plan else 200,
                "max_transcription_minutes": plan.max_transcription_minutes if plan else 600,
                "max_translation_chars": plan.max_translation_chars if plan else 250000,
                "max_crm_connections": plan.max_crm_connections if plan else 1,
                "advanced_integrations_enabled": plan.advanced_integrations_enabled if plan else False,
            },
        }
    sub, plan = row
    return {
        "workspace_id": str(ws.id),
        "plan_code": sub.plan_code,
        "plan_name": plan.name,
        "status": sub.status,
        "billing_cycle": sub.billing_cycle,
        "started_at": sub.started_at.isoformat(),
        "limits": {
            "max_members": plan.max_members,
            "monthly_meeting_minutes": plan.monthly_meeting_minutes,
            "max_storage_mb": plan.max_storage_mb,
            "max_ai_copilot_requests": plan.max_ai_copilot_requests,
            "max_transcription_minutes": plan.max_transcription_minutes,
            "max_translation_chars": plan.max_translation_chars,
            "max_crm_connections": plan.max_crm_connections,
            "advanced_integrations_enabled": plan.advanced_integrations_enabled,
        },
    }


@workspace_router.get("/{workspace_id}/usage")
async def get_workspace_usage_endpoint(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db, allow_suspended=True)
    return await get_workspace_usage_summary(workspace_id, db)


@subscription_router.get("/plans")
async def list_subscription_plans(db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(SubscriptionPlan).order_by(SubscriptionPlan.price_monthly_cents))
    return [
        {
            "id": str(p.id),
            "code": p.code,
            "name": p.name,
            "description": p.description,
            "price_monthly_cents": p.price_monthly_cents,
            "is_active": p.is_active,
            "limits": {
                "max_members": p.max_members,
                "monthly_meeting_minutes": p.monthly_meeting_minutes,
                "max_storage_mb": p.max_storage_mb,
                "max_ai_copilot_requests": p.max_ai_copilot_requests,
                "max_transcription_minutes": p.max_transcription_minutes,
                "max_translation_chars": p.max_translation_chars,
                "max_crm_connections": p.max_crm_connections,
                "advanced_integrations_enabled": p.advanced_integrations_enabled,
            },
        }
        for p in res.scalars().all()
    ]


class WorkspaceMeetingCreateRequest(BaseModel):
    meeting_url: str
    title: Optional[str] = "Team Meeting"
    description: Optional[str] = None
    visibility: Optional[str] = "workspace"
    allow_external_guests: Optional[bool] = True
    participant_user_ids: Optional[list[uuid.UUID]] = None
    source_language: Optional[str] = "auto"
    transcription_language: Optional[str] = "auto"
    target_language: Optional[str] = None


class AddMeetingParticipantsRequest(BaseModel):
    user_ids: list[uuid.UUID]


@workspace_router.post("/{workspace_id}/meetings", status_code=201)
async def create_workspace_meeting(
    workspace_id: uuid.UUID,
    body: WorkspaceMeetingCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.schemas import MeetingCreate
    from app.services.meeting_service import MeetingService

    payload = MeetingCreate(
        meeting_url=body.meeting_url,
        title=body.title,
        description=body.description,
        workspace_id=workspace_id,
        meeting_type="workspace",
        visibility=body.visibility,
        allow_external_guests=body.allow_external_guests,
        participant_user_ids=body.participant_user_ids,
        source_language=body.source_language,
        transcription_language=body.transcription_language,
        target_language=body.target_language,
    )
    meeting = await MeetingService.create_meeting(payload, current_user.id, db)
    return {
        "id": str(meeting.id),
        "title": meeting.title,
        "description": meeting.description,
        "provider": meeting.provider,
        "meeting_url": meeting.meeting_url,
        "workspace_id": str(meeting.workspace_id) if meeting.workspace_id else None,
        "meeting_type": meeting.meeting_type,
        "visibility": meeting.visibility,
        "status": meeting.status,
        "lifecycle_state": meeting.lifecycle_state,
        "created_at": meeting.created_at.isoformat(),
    }


@workspace_router.get("/{workspace_id}/meetings")
async def list_workspace_meetings(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.services.meeting_service import MeetingService

    meetings = await MeetingService.get_meetings(current_user.id, db, workspace_id=workspace_id)
    return [
        {
            "id": str(m.id),
            "title": m.title,
            "description": m.description,
            "provider": m.provider,
            "meeting_url": m.meeting_url,
            "host_user_id": str(m.host_user_id),
            "workspace_id": str(m.workspace_id) if m.workspace_id else None,
            "meeting_type": m.meeting_type,
            "visibility": m.visibility,
            "status": m.status,
            "lifecycle_state": m.lifecycle_state,
            "created_at": m.created_at.isoformat(),
        }
        for m in meetings
    ]


@workspace_router.post("/{workspace_id}/meetings/{meeting_id}/participants")
async def add_workspace_meeting_participants(
    workspace_id: uuid.UUID,
    meeting_id: uuid.UUID,
    body: AddMeetingParticipantsRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.services.meeting_service import MeetingService

    meeting = await MeetingService.authorize_meeting_access(meeting_id, current_user.id, db, require_manage=True)
    if meeting.workspace_id != workspace_id:
        raise HTTPException(status_code=404, detail="Meeting does not belong to this workspace")
    added = await MeetingService._attach_workspace_participants(
        workspace_id=workspace_id,
        meeting_id=meeting_id,
        participant_user_ids=body.user_ids,
        actor_id=current_user.id,
        db=db,
    )
    await db.commit()
    return {"ok": True, "added_user_ids": added}
