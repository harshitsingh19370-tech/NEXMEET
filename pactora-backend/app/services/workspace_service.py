"""
Multi-Tenant Workspace, Membership, Invitation, and Subscription Service.
Enforces tenant isolation, role hierarchy, secure hashed invitations, and plan limits.
"""
from datetime import datetime, timedelta
import hashlib
import re
import secrets
from typing import Any, Dict, List, Optional
import uuid

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    ActionItem,
    Meeting,
    MoM,
    PlatformAuditEvent,
    SubscriptionEvent,
    SubscriptionPlan,
    TeamChannel,
    UsageRecord,
    User,
    Workspace,
    WorkspaceInvitation,
    WorkspaceJoinRequest,
    WorkspaceMembership,
    WorkspaceNotification,
    WorkspaceSettings,
    WorkspaceSubscription,
)

WORKSPACE_ROLES = ("WORKSPACE_OWNER", "WORKSPACE_ADMIN", "TEAM_MEMBER")
PUBLIC_INVITE_ALLOWED_ROLES = ("TEAM_MEMBER",)


def hash_invitation_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (name or "workspace").lower()).strip("-")
    return base[:60] or "workspace"


async def _unique_slug(name: str, db: AsyncSession) -> str:
    base = _slugify(name)
    candidate = base
    for _ in range(10):
        res = await db.execute(select(Workspace.id).where(Workspace.slug == candidate))
        if not res.scalar_one_or_none():
            return candidate
        candidate = f"{base}-{secrets.token_hex(2)}"
    return f"{base}-{secrets.token_hex(4)}"


async def get_active_membership(
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
) -> Optional[WorkspaceMembership]:
    res = await db.execute(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.user_id == user_id,
            WorkspaceMembership.status == "active",
        )
    )
    return res.scalar_one_or_none()


async def require_workspace_access(
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
    allowed_roles: tuple[str, ...] = WORKSPACE_ROLES,
    allow_suspended: bool = False,
) -> tuple[Workspace, WorkspaceMembership]:
    ws_res = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    ws = ws_res.scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")

    if ws.status == "suspended" and not allow_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This workspace is suspended. Contact platform Super Admin.",
        )

    membership = await get_active_membership(workspace_id, user_id, db)
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not an active member of this workspace",
        )

    if membership.role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Insufficient workspace permissions. Required: {', '.join(allowed_roles)}",
        )

    membership.last_active_at = datetime.utcnow()
    return ws, membership


async def _get_or_create_free_plan(db: AsyncSession) -> SubscriptionPlan:
    res = await db.execute(select(SubscriptionPlan).where(SubscriptionPlan.code == "FREE"))
    plan = res.scalar_one_or_none()
    if plan:
        return plan
    plan = SubscriptionPlan(
        code="FREE",
        name="Free",
        description="Free workspace tier",
        price_monthly_cents=0,
        is_active=True,
    )
    db.add(plan)
    await db.flush()
    return plan


async def create_workspace(
    owner: User,
    name: str,
    description: Optional[str],
    logo_url: Optional[str],
    db: AsyncSession,
    industry: Optional[str] = None,
    visibility: str = "private",
    join_policy: str = "invite_only",
) -> Dict[str, Any]:
    cleaned_name = (name or "").strip()
    if len(cleaned_name) < 2:
        raise HTTPException(status_code=422, detail="Workspace name must be at least 2 characters")

    vis = (visibility or "private").strip().lower()
    if vis not in ("public", "private"):
        vis = "private"
    jp = (join_policy or "invite_only").strip().lower()
    if jp not in ("open", "approval_required", "invite_only"):
        jp = "invite_only"

    slug = await _unique_slug(cleaned_name, db)
    free_plan = await _get_or_create_free_plan(db)

    ws = Workspace(
        name=cleaned_name,
        slug=slug,
        description=(description or "").strip() or None,
        logo_url=(logo_url or "").strip() or None,
        owner_id=owner.id,
        industry=(industry or "").strip() or None,
        visibility=vis,
        join_policy=jp,
        status="active",
        plan="FREE",
    )
    db.add(ws)
    await db.flush()

    membership = WorkspaceMembership(
        workspace_id=ws.id,
        user_id=owner.id,
        role="WORKSPACE_OWNER",
        status="active",
        last_active_at=datetime.utcnow(),
    )
    db.add(membership)

    # Default #general team chat channel
    db.add(TeamChannel(
        workspace_id=ws.id,
        name="general",
        channel_type="channel",
        is_private=False,
        created_by_user_id=owner.id,
    ))

    ws_settings = WorkspaceSettings(
        workspace_id=ws.id,
        default_meeting_visibility="workspace",
        allow_external_guests=True,
        auto_record=False,
        default_language=owner.preferred_language or "en",
    )
    db.add(ws_settings)

    ws_sub = WorkspaceSubscription(
        workspace_id=ws.id,
        plan_id=free_plan.id,
        plan_code="FREE",
        status="active",
        billing_cycle="none",
    )
    db.add(ws_sub)

    db.add(SubscriptionEvent(
        workspace_id=ws.id,
        actor_user_id=owner.id,
        event_type="workspace_created_free_plan",
        from_plan=None,
        to_plan="FREE",
    ))

    db.add(PlatformAuditEvent(
        actor_user_id=owner.id,
        workspace_id=ws.id,
        event_type="workspace_created",
        details={"name": ws.name, "slug": ws.slug},
    ))

    await db.commit()
    await db.refresh(ws)
    return {
        "id": str(ws.id),
        "name": ws.name,
        "slug": ws.slug,
        "description": ws.description,
        "logo_url": ws.logo_url,
        "industry": ws.industry,
        "visibility": ws.visibility,
        "join_policy": ws.join_policy,
        "owner_id": str(ws.owner_id),
        "status": ws.status,
        "plan": ws.plan,
        "member_count": 1,
        "my_role": "WORKSPACE_OWNER",
        "created_at": ws.created_at.isoformat(),
    }


async def discover_workspaces(
    q: Optional[str],
    industry: Optional[str],
    user_id: uuid.UUID,
    db: AsyncSession,
) -> List[Dict[str, Any]]:
    """Return ONLY public, active workspaces (never private workspaces or member emails)."""
    res = await db.execute(
        select(Workspace)
        .where(Workspace.visibility == "public", Workspace.status == "active")
        .order_by(desc(Workspace.created_at))
        .limit(100)
    )
    q_low = (q or "").strip().lower()
    ind_low = (industry or "").strip().lower()

    my_ws_ids = {
        row[0]
        for row in (
            await db.execute(
                select(WorkspaceMembership.workspace_id).where(
                    WorkspaceMembership.user_id == user_id,
                    WorkspaceMembership.status == "active",
                )
            )
        ).all()
    }
    pending_req_ids = {
        row[0]
        for row in (
            await db.execute(
                select(WorkspaceJoinRequest.workspace_id).where(
                    WorkspaceJoinRequest.user_id == user_id,
                    WorkspaceJoinRequest.status == "pending",
                )
            )
        ).all()
    }

    out: List[Dict[str, Any]] = []
    for ws in res.scalars().all():
        if q_low and q_low not in ws.name.lower() and q_low not in (ws.description or "").lower():
            continue
        if ind_low and ind_low not in (ws.industry or "").lower():
            continue
        cnt = int((await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
            )
        )).scalar() or 0)
        out.append({
            "id": str(ws.id),
            "name": ws.name,
            "slug": ws.slug,
            "description": ws.description,
            "logo_url": ws.logo_url,
            "industry": ws.industry,
            "visibility": ws.visibility,
            "join_policy": ws.join_policy,
            "member_count": cnt,
            "is_member": ws.id in my_ws_ids,
            "pending_request": ws.id in pending_req_ids,
        })
    return out


async def request_or_join_workspace(
    workspace_id: uuid.UUID,
    user: User,
    message: Optional[str],
    db: AsyncSession,
) -> Dict[str, Any]:
    ws = (await db.execute(select(Workspace).where(Workspace.id == workspace_id))).scalar_one_or_none()
    if not ws or ws.status != "active":
        raise HTTPException(status_code=404, detail="Workspace not found or inactive")

    existing = await get_active_membership(ws.id, user.id, db)
    if existing:
        raise HTTPException(status_code=409, detail="You are already a member of this workspace")

    if ws.visibility != "public":
        raise HTTPException(status_code=403, detail="Private workspaces require an authorized invitation link")

    if ws.join_policy == "invite_only":
        raise HTTPException(status_code=403, detail="This workspace is invitation-only")

    if ws.join_policy == "open":
        # Enforce plan member cap
        sub_res = await db.execute(
            select(SubscriptionPlan)
            .join(WorkspaceSubscription, WorkspaceSubscription.plan_id == SubscriptionPlan.id)
            .where(WorkspaceSubscription.workspace_id == ws.id)
        )
        plan = sub_res.scalar_one_or_none()
        if plan and plan.max_members:
            cnt = int((await db.execute(
                select(func.count(WorkspaceMembership.id)).where(
                    WorkspaceMembership.workspace_id == ws.id,
                    WorkspaceMembership.status == "active",
                )
            )).scalar() or 0)
            if cnt >= plan.max_members:
                raise HTTPException(status_code=403, detail="Workspace member limit reached")

        db.add(WorkspaceMembership(
            workspace_id=ws.id,
            user_id=user.id,
            role="TEAM_MEMBER",
            status="active",
            last_active_at=datetime.utcnow(),
        ))
        db.add(PlatformAuditEvent(
            actor_user_id=user.id,
            workspace_id=ws.id,
            event_type="workspace_open_joined",
            details={"workspace_name": ws.name},
        ))
        await db.commit()
        return {"ok": True, "status": "joined", "workspace_id": str(ws.id), "role": "TEAM_MEMBER"}

    # approval_required
    pending = (
        await db.execute(
            select(WorkspaceJoinRequest).where(
                WorkspaceJoinRequest.workspace_id == ws.id,
                WorkspaceJoinRequest.user_id == user.id,
                WorkspaceJoinRequest.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if pending:
        return {"ok": True, "status": "requested", "request_id": str(pending.id)}

    req = WorkspaceJoinRequest(
        workspace_id=ws.id,
        user_id=user.id,
        message=(message or "").strip() or None,
        status="pending",
    )
    db.add(req)
    # Notify workspace owner/admins
    admins = (
        await db.execute(
            select(WorkspaceMembership.user_id).where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
                WorkspaceMembership.role.in_(("WORKSPACE_OWNER", "WORKSPACE_ADMIN")),
            )
        )
    ).all()
    for (admin_uid,) in admins:
        db.add(WorkspaceNotification(
            workspace_id=ws.id,
            user_id=admin_uid,
            title=f"Join Request: {ws.name}",
            body=f"{user.name} requested to join {ws.name}.",
            link_url=f"/workspaces/{ws.id}/team",
        ))
    await db.commit()
    await db.refresh(req)
    return {"ok": True, "status": "requested", "request_id": str(req.id)}


async def list_user_workspaces(user_id: uuid.UUID, db: AsyncSession) -> List[Dict[str, Any]]:
    res = await db.execute(
        select(Workspace, WorkspaceMembership)
        .join(WorkspaceMembership, WorkspaceMembership.workspace_id == Workspace.id)
        .where(
            WorkspaceMembership.user_id == user_id,
            WorkspaceMembership.status == "active",
        )
        .order_by(desc(Workspace.created_at))
    )
    rows = res.all()
    out: List[Dict[str, Any]] = []
    for ws, mem in rows:
        cnt_res = await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
            )
        )
        member_count = int(cnt_res.scalar() or 0)
        out.append({
            "id": str(ws.id),
            "name": ws.name,
            "slug": ws.slug,
            "description": ws.description,
            "logo_url": ws.logo_url,
            "owner_id": str(ws.owner_id) if ws.owner_id else None,
            "status": ws.status,
            "plan": ws.plan,
            "member_count": member_count,
            "my_role": mem.role,
            "created_at": ws.created_at.isoformat(),
        })
    return out


async def create_invitation(
    workspace_id: uuid.UUID,
    actor: User,
    role: str,
    expires_in_hours: Optional[int],
    max_uses: Optional[int],
    db: AsyncSession,
) -> Dict[str, Any]:
    ws, _ = await require_workspace_access(
        workspace_id,
        actor.id,
        db,
        allowed_roles=("WORKSPACE_OWNER", "WORKSPACE_ADMIN"),
    )

    # Prevent unauthorized role escalation: public invitation links cannot assign WORKSPACE_OWNER or WORKSPACE_ADMIN
    requested_role = (role or "TEAM_MEMBER").strip().upper()
    if requested_role not in PUBLIC_INVITE_ALLOWED_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Invitation links can only assign TEAM_MEMBER role. Promote members explicitly after joining.",
        )

    # Check Free/current plan member cap
    sub_res = await db.execute(
        select(SubscriptionPlan)
        .join(WorkspaceSubscription, WorkspaceSubscription.plan_id == SubscriptionPlan.id)
        .where(WorkspaceSubscription.workspace_id == workspace_id)
    )
    plan = sub_res.scalar_one_or_none()
    if plan and plan.max_members:
        cnt_res = await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.workspace_id == workspace_id,
                WorkspaceMembership.status == "active",
            )
        )
        if int(cnt_res.scalar() or 0) >= plan.max_members:
            raise HTTPException(
                status_code=403,
                detail=f"Workspace member limit ({plan.max_members}) reached for {plan.code} plan.",
            )

    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_invitation_token(raw_token)
    expires_at = datetime.utcnow() + timedelta(hours=expires_in_hours) if expires_in_hours else datetime.utcnow() + timedelta(days=7)

    inv = WorkspaceInvitation(
        workspace_id=ws.id,
        invited_by_user_id=actor.id,
        token_hash=token_hash,
        token_prefix=raw_token[:10],
        role="TEAM_MEMBER",
        max_uses=max_uses if (max_uses and max_uses > 0) else None,
        use_count=0,
        expires_at=expires_at,
        is_revoked=False,
    )
    db.add(inv)
    db.add(PlatformAuditEvent(
        actor_user_id=actor.id,
        workspace_id=ws.id,
        event_type="workspace_invitation_created",
        details={"invitation_id": str(inv.id), "role": inv.role, "max_uses": inv.max_uses},
    ))
    await db.commit()
    await db.refresh(inv)
    return {
        "id": str(inv.id),
        "workspace_id": str(ws.id),
        "workspace_name": ws.name,
        "token": raw_token,
        "invite_path": f"/invite/{raw_token}",
        "token_prefix": inv.token_prefix,
        "role": inv.role,
        "max_uses": inv.max_uses,
        "use_count": inv.use_count,
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "is_revoked": inv.is_revoked,
        "created_at": inv.created_at.isoformat(),
    }


async def validate_invitation_token(raw_token: str, db: AsyncSession) -> tuple[WorkspaceInvitation, Workspace]:
    token_hash = hash_invitation_token(raw_token.strip())
    res = await db.execute(select(WorkspaceInvitation).where(WorkspaceInvitation.token_hash == token_hash))
    inv = res.scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation link not found or invalid")
    if inv.is_revoked:
        raise HTTPException(status_code=410, detail="This invitation has been revoked")
    if inv.expires_at and inv.expires_at < datetime.utcnow():
        raise HTTPException(status_code=410, detail="This invitation has expired")
    if inv.max_uses is not None and inv.use_count >= inv.max_uses:
        raise HTTPException(status_code=410, detail="This invitation has reached its maximum usage limit")

    ws_res = await db.execute(select(Workspace).where(Workspace.id == inv.workspace_id))
    ws = ws_res.scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    if ws.status != "active":
        raise HTTPException(status_code=403, detail="Workspace is suspended and cannot accept new members")
    return inv, ws


async def accept_invitation(raw_token: str, user: User, db: AsyncSession) -> Dict[str, Any]:
    inv, ws = await validate_invitation_token(raw_token, db)

    # Prevent duplicate membership
    existing = await db.execute(
        select(WorkspaceMembership).where(
            WorkspaceMembership.workspace_id == ws.id,
            WorkspaceMembership.user_id == user.id,
        )
    )
    mem = existing.scalar_one_or_none()
    if mem and mem.status == "active":
        raise HTTPException(status_code=409, detail="You are already a member of this workspace")

    # Enforce plan member cap
    sub_res = await db.execute(
        select(SubscriptionPlan)
        .join(WorkspaceSubscription, WorkspaceSubscription.plan_id == SubscriptionPlan.id)
        .where(WorkspaceSubscription.workspace_id == ws.id)
    )
    plan = sub_res.scalar_one_or_none()
    if plan and plan.max_members:
        cnt_res = await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
            )
        )
        if int(cnt_res.scalar() or 0) >= plan.max_members:
            raise HTTPException(status_code=403, detail="Workspace has reached its plan member limit")

    assigned_role = inv.role if inv.role in PUBLIC_INVITE_ALLOWED_ROLES else "TEAM_MEMBER"
    if mem:
        mem.status = "active"
        mem.role = assigned_role
        mem.joined_at = datetime.utcnow()
        mem.last_active_at = datetime.utcnow()
    else:
        mem = WorkspaceMembership(
            workspace_id=ws.id,
            user_id=user.id,
            role=assigned_role,
            status="active",
            last_active_at=datetime.utcnow(),
        )
        db.add(mem)

    inv.use_count = (inv.use_count or 0) + 1
    db.add(PlatformAuditEvent(
        actor_user_id=user.id,
        workspace_id=ws.id,
        event_type="workspace_invitation_accepted",
        details={"invitation_id": str(inv.id), "role": assigned_role},
    ))
    await db.commit()
    return {
        "ok": True,
        "workspace_id": str(ws.id),
        "workspace_name": ws.name,
        "role": assigned_role,
    }


async def get_workspace_usage_summary(workspace_id: uuid.UUID, db: AsyncSession) -> Dict[str, Any]:
    period_month = datetime.utcnow().strftime("%Y-%m")
    res = await db.execute(
        select(UsageRecord.metric, func.sum(UsageRecord.amount))
        .where(UsageRecord.workspace_id == workspace_id, UsageRecord.period_month == period_month)
        .group_by(UsageRecord.metric)
    )
    metrics = {row[0]: int(row[1] or 0) for row in res.all()}
    cnt_res = await db.execute(
        select(func.count(WorkspaceMembership.id)).where(
            WorkspaceMembership.workspace_id == workspace_id,
            WorkspaceMembership.status == "active",
        )
    )
    metrics["members"] = int(cnt_res.scalar() or 0)
    return {"period_month": period_month, "usage": metrics}


async def record_workspace_usage(
    workspace_id: uuid.UUID,
    metric: str,
    amount: int,
    user_id: Optional[uuid.UUID],
    db: AsyncSession,
) -> None:
    if amount <= 0:
        return
    period_month = datetime.utcnow().strftime("%Y-%m")
    db.add(UsageRecord(
        workspace_id=workspace_id,
        metric=metric,
        amount=amount,
        period_month=period_month,
        recorded_by_user_id=user_id,
    ))


async def enforce_workspace_quota(
    workspace_id: uuid.UUID,
    metric: str,
    limit_field: str,
    db: AsyncSession,
) -> None:
    sub_res = await db.execute(
        select(SubscriptionPlan)
        .join(WorkspaceSubscription, WorkspaceSubscription.plan_id == SubscriptionPlan.id)
        .where(WorkspaceSubscription.workspace_id == workspace_id)
    )
    plan = sub_res.scalar_one_or_none()
    if not plan:
        return
    limit_val = getattr(plan, limit_field, None)
    if not limit_val or limit_val <= 0:
        return

    period_month = datetime.utcnow().strftime("%Y-%m")
    used = int((
        await db.execute(
            select(func.coalesce(func.sum(UsageRecord.amount), 0)).where(
                UsageRecord.workspace_id == workspace_id,
                UsageRecord.metric == metric,
                UsageRecord.period_month == period_month,
            )
        )
    ).scalar() or 0)
    if used >= limit_val:
        raise HTTPException(
            status_code=403,
            detail=f"Monthly {metric} limit ({limit_val}) reached on {plan.code} plan. Upgrade plan to continue.",
        )
