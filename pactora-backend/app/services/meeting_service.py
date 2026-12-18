import re
import uuid
from datetime import datetime
from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import or_, select, desc
from fastapi import HTTPException, status

from app.models import (
    AgentSession,
    AuditEvent,
    Meeting,
    MeetingAccessMember,
    PlatformAuditEvent,
    User,
    WorkspaceMembership,
    WorkspaceSettings,
)
from app.schemas import MeetingCreate
from app.services.workspace_service import require_workspace_access
from app.utils.logger import get_logger

logger = get_logger(__name__)

PROVIDER_PATTERNS = {
    "zoom": r"zoom\.us/j/",
    "google_meet": r"meet\.google\.com/",
    "teams": r"teams\.microsoft\.com/",
    "in_person": r"inperson://",
    "mock": r"mock://|mock\.|localhost|example\.com",
}


def detect_provider(url: str) -> str:
    for provider, pattern in PROVIDER_PATTERNS.items():
        if re.search(pattern, url, re.IGNORECASE):
            return provider
    return "unknown"


class MeetingService:
    @staticmethod
    async def create_meeting(data: MeetingCreate, host_id: uuid.UUID, db: AsyncSession) -> Meeting:
        provider = detect_provider(data.meeting_url)
        if provider == "unknown":
            raise HTTPException(
                status_code=422,
                detail="Unsupported meeting URL. Supported: Zoom, Google Meet, Teams, or mock://",
            )

        workspace_id = data.workspace_id
        meeting_type = "workspace" if workspace_id else "personal"
        visibility = (data.visibility or "").strip().lower()

        if workspace_id:
            await require_workspace_access(workspace_id, host_id, db)
            if visibility not in ("private", "workspace", "restricted"):
                ws_set = (
                    await db.execute(select(WorkspaceSettings).where(WorkspaceSettings.workspace_id == workspace_id))
                ).scalar_one_or_none()
                visibility = ws_set.default_meeting_visibility if ws_set else "workspace"
        else:
            visibility = "private"

        user_res = await db.execute(select(User).where(User.id == host_id))
        host_user = user_res.scalar_one_or_none()
        target_lang = (
            data.target_language
            or (host_user.preferred_language if host_user else None)
            or "en"
        )

        meeting = Meeting(
            provider=provider,
            meeting_url=data.meeting_url,
            title=data.title or "Untitled Meeting",
            description=(data.description or "").strip() or None,
            host_user_id=host_id,
            workspace_id=workspace_id,
            meeting_type=meeting_type,
            visibility=visibility,
            allow_external_guests=True if data.allow_external_guests is None else bool(data.allow_external_guests),
            status="pending",
            consent_status="pending",
            source_language=(data.source_language or "auto").strip().lower(),
            transcription_language=(data.transcription_language or data.source_language or "auto").strip().lower(),
            target_language=target_lang,
        )
        db.add(meeting)
        await db.flush()

        # Always grant host access record and flush before attaching additional participants
        db.add(MeetingAccessMember(
            meeting_id=meeting.id,
            user_id=host_id,
            role="co_host",
            added_by_user_id=host_id,
        ))
        await db.flush()

        if workspace_id and data.participant_user_ids:
            await MeetingService._attach_workspace_participants(
                workspace_id=workspace_id,
                meeting_id=meeting.id,
                participant_user_ids=data.participant_user_ids,
                actor_id=host_id,
                db=db,
            )

        db.add(AgentSession(meeting_id=meeting.id))
        db.add(AuditEvent(
            actor_id=host_id,
            meeting_id=meeting.id,
            event_type="meeting_created",
            event_metadata={
                "provider": provider,
                "url": data.meeting_url,
                "workspace_id": str(workspace_id) if workspace_id else None,
                "visibility": visibility,
            },
        ))
        if workspace_id:
            db.add(PlatformAuditEvent(
                actor_user_id=host_id,
                workspace_id=workspace_id,
                event_type="workspace_meeting_created",
                details={"meeting_id": str(meeting.id), "title": meeting.title, "visibility": visibility},
            ))
        await db.commit()
        await db.refresh(meeting)
        return meeting

    @staticmethod
    async def _attach_workspace_participants(
        workspace_id: uuid.UUID,
        meeting_id: uuid.UUID,
        participant_user_ids: List[uuid.UUID],
        actor_id: uuid.UUID,
        db: AsyncSession,
    ) -> List[str]:
        added: List[str] = []
        seen_uids: set[uuid.UUID] = set()
        for uid in participant_user_ids:
            if uid in seen_uids:
                continue
            seen_uids.add(uid)
            mem_res = await db.execute(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == uid,
                    WorkspaceMembership.status == "active",
                )
            )
            if not mem_res.scalar_one_or_none():
                raise HTTPException(
                    status_code=403,
                    detail=f"User {uid} is not an active member of this workspace",
                )
            exists = (
                await db.execute(
                    select(MeetingAccessMember).where(
                        MeetingAccessMember.meeting_id == meeting_id,
                        MeetingAccessMember.user_id == uid,
                    )
                )
            ).scalar_one_or_none()
            if not exists:
                db.add(MeetingAccessMember(
                    meeting_id=meeting_id,
                    user_id=uid,
                    role="participant",
                    added_by_user_id=actor_id,
                ))
                added.append(str(uid))
        return added

    @staticmethod
    async def authorize_meeting_access(
        meeting_id: uuid.UUID,
        user_id: uuid.UUID,
        db: AsyncSession,
        require_manage: bool = False,
    ) -> Meeting:
        res = await db.execute(select(Meeting).where(Meeting.id == meeting_id))
        meeting = res.scalar_one_or_none()
        if not meeting:
            raise HTTPException(status_code=404, detail="Meeting not found")

        if meeting.workspace_id is None:
            # Personal meeting isolation
            if meeting.host_user_id == user_id:
                return meeting
            if not require_manage:
                access = (
                    await db.execute(
                        select(MeetingAccessMember).where(
                            MeetingAccessMember.meeting_id == meeting_id,
                            MeetingAccessMember.user_id == user_id,
                        )
                    )
                ).scalar_one_or_none()
                if access:
                    return meeting
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to access this personal meeting")

        # Workspace meeting isolation
        _, mem = await require_workspace_access(meeting.workspace_id, user_id, db)

        if require_manage:
            if meeting.host_user_id == user_id or mem.role in ("WORKSPACE_OWNER", "WORKSPACE_ADMIN"):
                return meeting
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions to manage this meeting")

        if meeting.visibility == "workspace":
            return meeting

        if meeting.host_user_id == user_id or mem.role in ("WORKSPACE_OWNER", "WORKSPACE_ADMIN"):
            return meeting

        access = (
            await db.execute(
                select(MeetingAccessMember).where(
                    MeetingAccessMember.meeting_id == meeting_id,
                    MeetingAccessMember.user_id == user_id,
                )
            )
        ).scalar_one_or_none()
        if access:
            return meeting

        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this restricted meeting")

    @staticmethod
    async def get_meetings(
        user_id: uuid.UUID,
        db: AsyncSession,
        workspace_id: Optional[uuid.UUID] = None,
    ) -> list[Meeting]:
        if workspace_id is None:
            result = await db.execute(
                select(Meeting)
                .where(Meeting.host_user_id == user_id, Meeting.workspace_id.is_(None))
                .order_by(desc(Meeting.created_at))
                .limit(50)
            )
            return list(result.scalars().all())

        _, mem = await require_workspace_access(workspace_id, user_id, db)
        result = await db.execute(
            select(Meeting)
            .where(Meeting.workspace_id == workspace_id)
            .order_by(desc(Meeting.created_at))
            .limit(50)
        )
        all_ws_meetings = list(result.scalars().all())
        if mem.role in ("WORKSPACE_OWNER", "WORKSPACE_ADMIN"):
            return all_ws_meetings

        access_res = await db.execute(
            select(MeetingAccessMember.meeting_id).where(MeetingAccessMember.user_id == user_id)
        )
        allowed_ids = {row[0] for row in access_res.all()}
        return [
            m for m in all_ws_meetings
            if m.visibility == "workspace" or m.host_user_id == user_id or m.id in allowed_ids
        ]

    @staticmethod
    async def get_meeting(meeting_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> Meeting:
        return await MeetingService.authorize_meeting_access(meeting_id, user_id, db, require_manage=False)

    @staticmethod
    async def grant_consent(meeting_id: uuid.UUID, user_id: uuid.UUID, db: AsyncSession) -> Meeting:
        meeting = await MeetingService.authorize_meeting_access(meeting_id, user_id, db, require_manage=True)
        meeting.consent_status = "granted"
        db.add(AuditEvent(actor_id=user_id, meeting_id=meeting_id, event_type="consent_granted"))
        await db.commit()
        await db.refresh(meeting)
        return meeting
