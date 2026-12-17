"""
Phase 15: Dual Experience, Personal Dashboard, Workspace Discovery, Join Requests,
and Team Chat Isolation Tests (with automatic DB cleanup).
"""
import asyncio
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.database import AsyncSessionLocal, create_tables
from app.main import app
from app.models import (
    AuditEvent,
    PlatformAuditEvent,
    SubscriptionEvent,
    TeamChannel,
    TeamChannelMember,
    TeamChatMessage,
    User,
    Workspace,
    WorkspaceJoinRequest,
    WorkspaceMembership,
    WorkspaceNotification,
    WorkspaceSettings,
    WorkspaceSubscription,
)


def run_tests():
    asyncio.run(create_tables())
    s = uuid.uuid4().hex[:8]
    u1_email = f"dual_a_{s}@example.com"
    u2_email = f"dual_b_{s}@example.com"
    u3_email = f"dual_c_{s}@example.com"
    pw = "StrongPass_123!"

    created_user_ids = []
    created_ws_ids = []

    try:
        with TestClient(app) as client:
            for email, name in [(u1_email, "Dual Alice"), (u2_email, "Dual Bob"), (u3_email, "Dual Carol")]:
                r = client.post("/api/auth/register", json={
                    "name": name,
                    "email": email,
                    "password": pw,
                    "preferred_language": "en",
                })
                assert r.status_code == 200, r.text
                created_user_ids.append(uuid.UUID(r.json()["id"]))

            def tok(email: str) -> str:
                res = client.post("/api/auth/login", json={"email": email, "password": pw})
                assert res.status_code == 200, res.text
                return res.json()["access_token"]

            h_a = {"Authorization": f"Bearer {tok(u1_email)}"}
            h_b = {"Authorization": f"Bearer {tok(u2_email)}"}
            h_c = {"Authorization": f"Bearer {tok(u3_email)}"}

            # 1. Personal Dashboard API
            r = client.get("/api/personal/dashboard", headers=h_a)
            assert r.status_code == 200, r.text
            assert r.json()["total_personal_meetings"] == 0

            # 2. Create Public Open-Join Workspace + Public Approval-Required + Private Invite-Only
            ws_open = client.post("/api/workspaces", headers=h_a, json={
                "name": f"Open Legal {s}",
                "industry": "Legal",
                "visibility": "public",
                "join_policy": "open",
            }).json()
            created_ws_ids.append(uuid.UUID(ws_open["id"]))

            ws_approval = client.post("/api/workspaces", headers=h_a, json={
                "name": f"Approval Tech {s}",
                "industry": "Technology",
                "visibility": "public",
                "join_policy": "approval_required",
            }).json()
            created_ws_ids.append(uuid.UUID(ws_approval["id"]))

            ws_private = client.post("/api/workspaces", headers=h_a, json={
                "name": f"Secret Stealth {s}",
                "visibility": "private",
                "join_policy": "invite_only",
            }).json()
            created_ws_ids.append(uuid.UUID(ws_private["id"]))

            # 3. Discover returns public workspaces ONLY (never private, never member emails)
            disc = client.get("/api/workspaces/discover", headers=h_b, params={"q": s})
            assert disc.status_code == 200, disc.text
            disc_ids = {w["id"] for w in disc.json()}
            assert ws_open["id"] in disc_ids
            assert ws_approval["id"] in disc_ids
            assert ws_private["id"] not in disc_ids

            # Private workspace cannot be open-joined
            assert client.post(f"/api/workspaces/{ws_private['id']}/join", headers=h_b).status_code == 403

            # 4. Open-join creates TEAM_MEMBER immediately
            jr = client.post(f"/api/workspaces/{ws_open['id']}/join", headers=h_b)
            assert jr.status_code == 200 and jr.json()["status"] == "joined"

            # 5. Approval-required creates pending request -> Owner approves -> Bob becomes member
            req_res = client.post(
                f"/api/workspaces/{ws_approval['id']}/join",
                headers=h_b,
                json={"message": "Please let me join"},
            )
            assert req_res.status_code == 200 and req_res.json()["status"] == "requested"
            req_id = req_res.json()["request_id"]
            assert client.get(f"/api/workspaces/{ws_approval['id']}", headers=h_b).status_code == 403

            rev = client.post(
                f"/api/workspaces/{ws_approval['id']}/join-requests/{req_id}/review",
                headers=h_a,
                json={"decision": "approve"},
            )
            assert rev.status_code == 200 and rev.json()["status"] == "approved"
            assert client.get(f"/api/workspaces/{ws_approval['id']}", headers=h_b).status_code == 200

            # 6. Team Chat: channels, messages, edit, search, delete, and cross-workspace isolation
            ch_res = client.get(f"/api/workspaces/{ws_open['id']}/chat/channels", headers=h_b)
            assert ch_res.status_code == 200 and len(ch_res.json()) >= 1
            general_id = ch_res.json()[0]["id"]

            # Carol (not in ws_open) is blocked from Team Chat
            assert client.get(f"/api/workspaces/{ws_open['id']}/chat/channels", headers=h_c).status_code == 403
            assert client.post(
                f"/api/workspaces/{ws_open['id']}/chat/channels/{general_id}/messages",
                headers=h_c,
                json={"content": "Unauthorized message"},
            ).status_code == 403

            # Bob sends, edits, searches, and deletes his message
            msg = client.post(
                f"/api/workspaces/{ws_open['id']}/chat/channels/{general_id}/messages",
                headers=h_b,
                json={"content": "Hello legal team!"},
            )
            assert msg.status_code == 201, msg.text
            msg_id = msg.json()["id"]

            ed = client.patch(
                f"/api/workspaces/{ws_open['id']}/chat/messages/{msg_id}",
                headers=h_b,
                json={"content": "Hello updated legal team!"},
            )
            assert ed.status_code == 200 and ed.json()["is_edited"] is True

            search = client.get(
                f"/api/workspaces/{ws_open['id']}/chat/channels/{general_id}/messages",
                headers=h_a,
                params={"q": "updated"},
            )
            assert search.status_code == 200 and len(search.json()) == 1

            dl = client.delete(f"/api/workspaces/{ws_open['id']}/chat/messages/{msg_id}", headers=h_b)
            assert dl.status_code == 200

            print("ALL DUAL EXPERIENCE, DISCOVERY & TEAM CHAT TESTS PASSED (6/6 groups)")
    finally:
        async def _cleanup():
            async with AsyncSessionLocal() as db:
                if created_ws_ids:
                    for model in (TeamChatMessage, TeamChannelMember, TeamChannel, WorkspaceJoinRequest, WorkspaceNotification, WorkspaceMembership, WorkspaceSettings, WorkspaceSubscription, SubscriptionEvent, PlatformAuditEvent):
                        if hasattr(model, "workspace_id"):
                            await db.execute(delete(model).where(model.workspace_id.in_(created_ws_ids)))
                        elif model is TeamChannelMember:
                            ch_ids = select_ch = (await db.execute(TeamChannel.__table__.select().where(TeamChannel.workspace_id.in_(created_ws_ids)))).scalars().all()
                            if ch_ids:
                                await db.execute(delete(TeamChannelMember).where(TeamChannelMember.channel_id.in_(ch_ids)))
                    await db.execute(delete(Workspace).where(Workspace.id.in_(created_ws_ids)))
                if created_user_ids:
                    await db.execute(delete(AuditEvent).where(AuditEvent.actor_id.in_(created_user_ids)))
                    await db.execute(delete(WorkspaceNotification).where(WorkspaceNotification.user_id.in_(created_user_ids)))
                    await db.execute(delete(User).where(User.id.in_(created_user_ids)))
                await db.commit()
        asyncio.run(_cleanup())


if __name__ == "__main__":
    run_tests()
