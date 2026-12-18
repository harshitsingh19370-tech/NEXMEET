"""
Workspace Team Chat REST & WebSocket Broadcasts.
Strictly isolated per workspace and separate from Meeting AI Copilot.
"""
from datetime import datetime
from typing import Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal, get_db
from app.models import TeamChannel, TeamChannelMember, TeamChatMessage, User, WorkspaceMembership
from app.services.workspace_service import require_workspace_access
from app.utils.security import decode_token, get_current_user
from app.websocket.manager import manager

team_chat_router = APIRouter(prefix="/api/workspaces/{workspace_id}/chat", tags=["Workspace Team Chat"])


class ChannelCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    channel_type: str = Field(default="channel")  # channel | dm
    is_private: bool = False
    target_user_id: Optional[uuid.UUID] = None


class ChatMessageCreateRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)
    attachment_url: Optional[str] = Field(default=None, max_length=2000)
    attachment_name: Optional[str] = Field(default=None, max_length=255)


class ChatMessageUpdateRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)


async def _ensure_general_channel(workspace_id: uuid.UUID, creator_id: uuid.UUID, db: AsyncSession) -> TeamChannel:
    ch = (
        await db.execute(
            select(TeamChannel).where(
                TeamChannel.workspace_id == workspace_id,
                TeamChannel.name == "general",
                TeamChannel.channel_type == "channel",
            )
        )
    ).scalar_one_or_none()
    if ch:
        return ch
    ch = TeamChannel(
        workspace_id=workspace_id,
        name="general",
        channel_type="channel",
        is_private=False,
        created_by_user_id=creator_id,
    )
    db.add(ch)
    await db.commit()
    await db.refresh(ch)
    return ch


async def _authorize_channel(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
) -> TeamChannel:
    ch = (
        await db.execute(
            select(TeamChannel).where(
                TeamChannel.id == channel_id,
                TeamChannel.workspace_id == workspace_id,
            )
        )
    ).scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="Channel not found in this workspace")
    if ch.is_private or ch.channel_type == "dm":
        mem = (
            await db.execute(
                select(TeamChannelMember).where(
                    TeamChannelMember.channel_id == ch.id,
                    TeamChannelMember.user_id == user_id,
                )
            )
        ).scalar_one_or_none()
        if not mem and ch.created_by_user_id != user_id:
            raise HTTPException(status_code=403, detail="You are not a member of this private channel or DM")
    return ch


@team_chat_router.get("/channels")
async def list_channels(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db)
    await _ensure_general_channel(workspace_id, current_user.id, db)

    channels = list(
        (
            await db.execute(
                select(TeamChannel)
                .where(TeamChannel.workspace_id == workspace_id)
                .order_by(asc(TeamChannel.created_at))
            )
        )
        .scalars()
        .all()
    )
    my_ch_ids = {
        row[0]
        for row in (
            await db.execute(
                select(TeamChannelMember.channel_id).where(TeamChannelMember.user_id == current_user.id)
            )
        ).all()
    }
    return [
        {
            "id": str(c.id),
            "workspace_id": str(c.workspace_id),
            "name": c.name,
            "channel_type": c.channel_type,
            "is_private": c.is_private,
            "created_at": c.created_at.isoformat(),
        }
        for c in channels
        if (not c.is_private and c.channel_type == "channel")
        or c.id in my_ch_ids
        or c.created_by_user_id == current_user.id
    ]


@team_chat_router.post("/channels", status_code=201)
async def create_channel(
    workspace_id: uuid.UUID,
    body: ChannelCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db)
    ctype = body.channel_type.strip().lower()
    if ctype not in ("channel", "dm"):
        raise HTTPException(status_code=422, detail="channel_type must be 'channel' or 'dm'")

    if ctype == "dm":
        if not body.target_user_id:
            raise HTTPException(status_code=422, detail="target_user_id is required for direct messages")
        target_mem = (
            await db.execute(
                select(WorkspaceMembership).where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.user_id == body.target_user_id,
                    WorkspaceMembership.status == "active",
                )
            )
        ).scalar_one_or_none()
        if not target_mem:
            raise HTTPException(status_code=403, detail="Target user is not an active member of this workspace")

    ch = TeamChannel(
        workspace_id=workspace_id,
        name=body.name.strip()[:80],
        channel_type=ctype,
        is_private=True if ctype == "dm" else bool(body.is_private),
        created_by_user_id=current_user.id,
    )
    db.add(ch)
    await db.flush()
    db.add(TeamChannelMember(channel_id=ch.id, user_id=current_user.id))
    if ctype == "dm" and body.target_user_id and body.target_user_id != current_user.id:
        db.add(TeamChannelMember(channel_id=ch.id, user_id=body.target_user_id))
    await db.commit()
    await db.refresh(ch)
    return {
        "id": str(ch.id),
        "workspace_id": str(ch.workspace_id),
        "name": ch.name,
        "channel_type": ch.channel_type,
        "is_private": ch.is_private,
        "created_at": ch.created_at.isoformat(),
    }


@team_chat_router.get("/channels/{channel_id}/messages")
async def list_channel_messages(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    q: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db)
    await _authorize_channel(workspace_id, channel_id, current_user.id, db)

    res = await db.execute(
        select(TeamChatMessage, User)
        .join(User, User.id == TeamChatMessage.sender_user_id)
        .where(
            TeamChatMessage.workspace_id == workspace_id,
            TeamChatMessage.channel_id == channel_id,
            TeamChatMessage.is_deleted == False,
        )
        .order_by(asc(TeamChatMessage.created_at))
        .limit(200)
    )
    q_low = (q or "").strip().lower()
    out = []
    for msg, sender in res.all():
        if q_low and q_low not in msg.content.lower():
            continue
        out.append({
            "id": str(msg.id),
            "workspace_id": str(msg.workspace_id),
            "channel_id": str(msg.channel_id),
            "sender_user_id": str(msg.sender_user_id),
            "sender_name": sender.name,
            "content": msg.content,
            "attachment_url": msg.attachment_url,
            "attachment_name": msg.attachment_name,
            "is_edited": msg.is_edited,
            "created_at": msg.created_at.isoformat(),
        })
    return out


@team_chat_router.post("/channels/{channel_id}/messages", status_code=201)
async def send_channel_message(
    workspace_id: uuid.UUID,
    channel_id: uuid.UUID,
    body: ChatMessageCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db)
    await _authorize_channel(workspace_id, channel_id, current_user.id, db)

    msg = TeamChatMessage(
        workspace_id=workspace_id,
        channel_id=channel_id,
        sender_user_id=current_user.id,
        content=body.content.strip(),
        attachment_url=(body.attachment_url or "").strip() or None,
        attachment_name=(body.attachment_name or "").strip() or None,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    payload = {
        "id": str(msg.id),
        "workspace_id": str(msg.workspace_id),
        "channel_id": str(msg.channel_id),
        "sender_user_id": str(msg.sender_user_id),
        "sender_name": current_user.name,
        "content": msg.content,
        "attachment_url": msg.attachment_url,
        "attachment_name": msg.attachment_name,
        "is_edited": msg.is_edited,
        "created_at": msg.created_at.isoformat(),
    }
    await manager.broadcast_to_meeting(f"ws_chat:{workspace_id}", {"type": "team_chat_message", "message": payload})
    return payload


@team_chat_router.patch("/messages/{message_id}")
async def edit_channel_message(
    workspace_id: uuid.UUID,
    message_id: uuid.UUID,
    body: ChatMessageUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_workspace_access(workspace_id, current_user.id, db)
    msg = (
        await db.execute(
            select(TeamChatMessage).where(
                TeamChatMessage.id == message_id,
                TeamChatMessage.workspace_id == workspace_id,
                TeamChatMessage.is_deleted == False,
            )
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.sender_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages")
    msg.content = body.content.strip()
    msg.is_edited = True
    msg.updated_at = datetime.utcnow()
    await db.commit()
    return {"ok": True, "id": str(msg.id), "content": msg.content, "is_edited": True}


@team_chat_router.delete("/messages/{message_id}")
async def delete_channel_message(
    workspace_id: uuid.UUID,
    message_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, mem = await require_workspace_access(workspace_id, current_user.id, db)
    msg = (
        await db.execute(
            select(TeamChatMessage).where(
                TeamChatMessage.id == message_id,
                TeamChatMessage.workspace_id == workspace_id,
                TeamChatMessage.is_deleted == False,
            )
        )
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.sender_user_id != current_user.id and mem.role not in ("WORKSPACE_OWNER", "WORKSPACE_ADMIN"):
        raise HTTPException(status_code=403, detail="Insufficient permissions to delete this message")
    msg.is_deleted = True
    msg.updated_at = datetime.utcnow()
    await db.commit()
    return {"ok": True, "id": str(msg.id)}


async def workspace_chat_ws_handler(websocket: WebSocket, workspace_id: str):
    token = websocket.query_params.get("token", "")
    if not token:
        await websocket.close(code=4001)
        return
    try:
        payload = decode_token(token)
        user_id = uuid.UUID(str(payload.get("sub")))
        ws_uuid = uuid.UUID(workspace_id)
    except Exception:
        await websocket.close(code=4001)
        return

    async with AsyncSessionLocal() as db:
        try:
            from app.models import User
            ws_user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
            token_tv = payload.get("tv")
            if not ws_user or not ws_user.is_active or (
                token_tv is not None and int(token_tv) != int(getattr(ws_user, "token_version", 1) or 1)
            ):
                await websocket.close(code=4001)
                return
            await require_workspace_access(ws_uuid, user_id, db)
        except Exception:
            await websocket.close(code=4003)
            return

    room = f"ws_chat:{workspace_id}"
    await websocket.accept()
    await manager.connect(websocket, room, str(user_id))
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket, room, str(user_id))
