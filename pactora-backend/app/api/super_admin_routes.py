"""
Protected Super Admin Portal APIs (/api/super-admin/*).
Strictly enforces require_super_admin on every route and records PlatformAuditEvent logs.
Does not expose or mutate private meeting transcript/media content.
"""
from datetime import datetime, timedelta
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import (
    Meeting,
    MeetingRecording,
    PlatformAuditEvent,
    SubscriptionPlan,
    UsageRecord,
    User,
    Workspace,
    WorkspaceMembership,
    WorkspaceSubscription,
)
from app.utils.security import require_super_admin

super_admin_router = APIRouter(prefix="/api/super-admin", tags=["Super Admin"])


class UserStatusPatch(BaseModel):
    is_active: bool


class WorkspaceStatusPatch(BaseModel):
    status: str  # active | suspended


class PlanLimitsPatch(BaseModel):
    max_members: Optional[int] = None
    monthly_meeting_minutes: Optional[int] = None
    max_storage_mb: Optional[int] = None
    max_ai_copilot_requests: Optional[int] = None
    max_transcription_minutes: Optional[int] = None
    max_translation_chars: Optional[int] = None
    max_crm_connections: Optional[int] = None
    advanced_integrations_enabled: Optional[bool] = None


@super_admin_router.get("/dashboard")
async def get_super_admin_dashboard(
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    total_users = int((await db.execute(select(func.count(User.id)))).scalar() or 0)
    active_users = int((await db.execute(select(func.count(User.id)).where(User.is_active == True))).scalar() or 0)
    total_workspaces = int((await db.execute(select(func.count(Workspace.id)))).scalar() or 0)
    active_workspaces = int((await db.execute(select(func.count(Workspace.id)).where(Workspace.status == "active"))).scalar() or 0)
    total_memberships = int((await db.execute(select(func.count(WorkspaceMembership.id)).where(WorkspaceMembership.status == "active"))).scalar() or 0)
    total_meetings = int((await db.execute(select(func.count(Meeting.id)))).scalar() or 0)
    total_recordings = int((await db.execute(select(func.count(MeetingRecording.id)))).scalar() or 0)
    total_duration_seconds = int((await db.execute(select(func.coalesce(func.sum(MeetingRecording.duration_seconds), 0)))).scalar() or 0)

    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    new_workspaces_7d = int((await db.execute(
        select(func.count(Workspace.id)).where(Workspace.created_at >= seven_days_ago)
    )).scalar() or 0)

    sub_rows = (await db.execute(
        select(Workspace.plan, func.count(Workspace.id)).group_by(Workspace.plan)
    )).all()
    subscription_distribution = {str(plan or "FREE").upper(): int(cnt) for plan, cnt in sub_rows}

    usage_rows = (await db.execute(
        select(UsageRecord.metric, func.coalesce(func.sum(UsageRecord.amount), 0)).group_by(UsageRecord.metric)
    )).all()
    usage_analytics = {metric: int(total) for metric, total in usage_rows}

    return {
        "total_registered_users": total_users,
        "active_users": active_users,
        "total_workspaces": total_workspaces,
        "active_workspaces": active_workspaces,
        "total_active_teams": total_memberships,
        "total_meetings": total_meetings,
        "total_meeting_duration_seconds": total_duration_seconds,
        "total_recordings": total_recordings,
        "new_workspace_registrations_7d": new_workspaces_7d,
        "subscription_distribution": subscription_distribution,
        "usage_analytics": usage_analytics,
    }


@super_admin_router.get("/users")
async def list_platform_users(
    q: Optional[str] = None,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).order_by(desc(User.created_at)).limit(200)
    users = list((await db.execute(stmt)).scalars().all())
    q_low = (q or "").strip().lower()
    out = []
    for u in users:
        if q_low and q_low not in u.name.lower() and q_low not in u.email.lower():
            continue
        ws_count = int((await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.user_id == u.id,
                WorkspaceMembership.status == "active",
            )
        )).scalar() or 0)
        out.append({
            "id": str(u.id),
            "name": u.name,
            "email": u.email,
            "role": u.role,
            "is_active": u.is_active,
            "workspace_count": ws_count,
            "created_at": u.created_at.isoformat(),
        })
    return out


@super_admin_router.patch("/users/{user_id}/status")
async def toggle_user_status(
    user_id: uuid.UUID,
    body: UserStatusPatch,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == current_user.id and not body.is_active:
        raise HTTPException(status_code=400, detail="Super Admin cannot deactivate their own account")
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = body.is_active
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        target_user_id=user.id,
        event_type="super_admin_user_status_updated",
        details={"is_active": body.is_active, "email": user.email},
    ))
    await db.commit()
    return {"ok": True, "user_id": str(user.id), "is_active": user.is_active}


@super_admin_router.post("/users/{user_id}/revoke-sessions")
async def revoke_user_sessions(
    user_id: uuid.UUID,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.token_version = int(getattr(user, "token_version", 1) or 1) + 1
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        target_user_id=user.id,
        event_type="super_admin_user_sessions_revoked",
        details={"token_version": user.token_version},
    ))
    await db.commit()
    return {"ok": True, "user_id": str(user.id), "token_version": user.token_version}


@super_admin_router.get("/workspaces")
async def list_platform_workspaces(
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    workspaces = list((await db.execute(select(Workspace).order_by(desc(Workspace.created_at)).limit(200))).scalars().all())
    out = []
    for ws in workspaces:
        member_count = int((await db.execute(
            select(func.count(WorkspaceMembership.id)).where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
            )
        )).scalar() or 0)
        meeting_count = int((await db.execute(
            select(func.count(Meeting.id)).where(Meeting.workspace_id == ws.id)
        )).scalar() or 0)
        admins_res = await db.execute(
            select(User.email, WorkspaceMembership.role)
            .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
            .where(
                WorkspaceMembership.workspace_id == ws.id,
                WorkspaceMembership.status == "active",
                WorkspaceMembership.role.in_(("WORKSPACE_OWNER", "WORKSPACE_ADMIN")),
            )
        )
        out.append({
            "id": str(ws.id),
            "name": ws.name,
            "slug": ws.slug,
            "status": ws.status,
            "plan": ws.plan,
            "member_count": member_count,
            "meeting_count": meeting_count,
            "admins": [{"email": row[0], "role": row[1]} for row in admins_res.all()],
            "created_at": ws.created_at.isoformat(),
        })
    return out


@super_admin_router.patch("/workspaces/{workspace_id}/status")
async def update_workspace_status(
    workspace_id: uuid.UUID,
    body: WorkspaceStatusPatch,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    new_status = body.status.strip().lower()
    if new_status not in ("active", "suspended"):
        raise HTTPException(status_code=422, detail="Status must be 'active' or 'suspended'")
    res = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    ws = res.scalar_one_or_none()
    if not ws:
        raise HTTPException(status_code=404, detail="Workspace not found")
    ws.status = new_status
    ws.updated_at = datetime.utcnow()
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        workspace_id=ws.id,
        event_type="super_admin_workspace_status_updated",
        details={"status": new_status, "workspace_name": ws.name},
    ))
    await db.commit()
    return {"ok": True, "workspace_id": str(ws.id), "status": ws.status}


@super_admin_router.patch("/plans/{plan_code}")
async def update_plan_limits(
    plan_code: str,
    body: PlanLimitsPatch,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    code = plan_code.strip().upper()
    res = await db.execute(select(SubscriptionPlan).where(SubscriptionPlan.code == code))
    plan = res.scalar_one_or_none()
    if not plan:
        raise HTTPException(status_code=404, detail="Subscription plan not found")

    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        setattr(plan, k, v)
    plan.updated_at = datetime.utcnow()

    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        event_type="super_admin_plan_limits_updated",
        details={"plan_code": code, "updates": updates},
    ))
    await db.commit()
    await db.refresh(plan)
    return {"ok": True, "code": plan.code, "limits": updates}


@super_admin_router.get("/audit-logs")
async def list_platform_audit_logs(
    limit: int = 100,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(PlatformAuditEvent).order_by(desc(PlatformAuditEvent.created_at)).limit(min(limit, 250))
    )
    return [
        {
            "id": str(ev.id),
            "actor_user_id": str(ev.actor_user_id) if ev.actor_user_id else None,
            "workspace_id": str(ev.workspace_id) if ev.workspace_id else None,
            "target_user_id": str(ev.target_user_id) if ev.target_user_id else None,
            "event_type": ev.event_type,
            "details": ev.details,
            "created_at": ev.created_at.isoformat(),
        }
        for ev in res.scalars().all()
    ]


@super_admin_router.get("/integrations/health")
async def get_integration_health(
    current_user: User = Depends(require_super_admin),
):
    from app.services.mongo_sync_service import is_mongo_configured, ping_mongo

    return {
        "database": "healthy",
        "mongodb_atlas_configured": is_mongo_configured(),
        "mongodb_atlas_connected": ping_mongo(),
        "recall_ai_configured": bool((settings.RECALL_API_KEY or "").strip()),
        "openai_configured": bool((settings.OPENAI_API_KEY or "").strip()),
        "vachana_speech_configured": bool((settings.VACHANA_API_KEY or "").strip()),
        "elevenlabs_configured": bool((settings.ELEVENLABS_API_KEY or "").strip()),
        "tts_provider": settings.TTS_PROVIDER,
        "stt_provider": settings.STT_PROVIDER,
    }


@super_admin_router.post("/sync/reconcile")
async def trigger_mongo_reconcile(
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.services.mongo_sync_service import reconcile_with_mongo

    result = await reconcile_with_mongo()
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        event_type="super_admin_mongo_reconcile",
        details={"configured": result.get("configured", False)},
    ))
    await db.commit()
    return result


class MfaVerifyRequest(BaseModel):
    code: str


@super_admin_router.post("/mfa/enroll")
async def enroll_super_admin_mfa(
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.services.mfa_service import build_otpauth_uri, generate_totp_secret

    secret = generate_totp_secret()
    current_user.mfa_secret = secret
    current_user.mfa_enabled = False
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        event_type="super_admin_mfa_enrolled",
        details={"email": current_user.email},
    ))
    await db.commit()
    return {
        "secret": secret,
        "otpauth_uri": build_otpauth_uri(current_user.email, secret),
        "mfa_enabled": False,
    }


@super_admin_router.post("/mfa/verify-enable")
async def verify_enable_super_admin_mfa(
    body: MfaVerifyRequest,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.services.mfa_service import generate_recovery_codes, verify_totp_code

    if not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA enrollment not started. Call /mfa/enroll first.")
    if not verify_totp_code(current_user.mfa_secret, body.code):
        raise HTTPException(status_code=400, detail="Invalid TOTP verification code")

    plaintext_codes, hashes = generate_recovery_codes()
    current_user.mfa_enabled = True
    current_user.mfa_recovery_hashes = hashes
    current_user.token_version = int(getattr(current_user, "token_version", 1) or 1) + 1
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        event_type="super_admin_mfa_enabled",
        details={"email": current_user.email},
    ))
    await db.commit()
    return {
        "ok": True,
        "mfa_enabled": True,
        "recovery_codes": plaintext_codes,
        "note": "Store these one-time recovery codes securely. Old sessions were revoked.",
    }


@super_admin_router.post("/mfa/disable")
async def disable_super_admin_mfa(
    body: MfaVerifyRequest,
    current_user: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    from app.services.mfa_service import consume_recovery_code, verify_totp_code

    if not current_user.mfa_enabled or not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA is not enabled")
    valid = verify_totp_code(current_user.mfa_secret, body.code)
    if not valid:
        valid, _ = consume_recovery_code(list(current_user.mfa_recovery_hashes or []), body.code)
    if not valid:
        raise HTTPException(status_code=400, detail="Invalid TOTP or recovery code")

    current_user.mfa_enabled = False
    current_user.mfa_secret = None
    current_user.mfa_recovery_hashes = []
    current_user.token_version = int(getattr(current_user, "token_version", 1) or 1) + 1
    db.add(PlatformAuditEvent(
        actor_user_id=current_user.id,
        event_type="super_admin_mfa_disabled",
        details={"email": current_user.email},
    ))
    await db.commit()
    return {"ok": True, "mfa_enabled": False}
