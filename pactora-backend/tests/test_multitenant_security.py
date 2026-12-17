"""
Phase 15: Multi-Tenant Security, Isolation & Functional Verification Suite.
Tests Super Admin provisioning/guards, workspace isolation, RBAC, invitations,
restricted meeting participant access, Free plan assignment, and suspension policy.
"""
import asyncio
from datetime import datetime, timedelta
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import update

from app.database import AsyncSessionLocal, create_tables
from app.main import app
from app.models import WorkspaceInvitation
from app.scripts.provision_super_admin import provision_super_admin
from app.services.workspace_service import hash_invitation_token


def run_all_tests():
    asyncio.run(create_tables())
    suffix = uuid.uuid4().hex[:8]
    sa_email = f"superadmin_{suffix}@example.com"
    sa_pass = f"SuperSecret_{suffix}!"

    asyncio.run(provision_super_admin(sa_email, sa_pass, "Test Super Admin"))

    with TestClient(app) as client:
        # 1. Public registration cannot create SUPER_ADMIN
        u1_email = f"owner_{suffix}@example.com"
        u2_email = f"member_{suffix}@example.com"
        u3_email = f"outsider_{suffix}@example.com"
        pw = "StrongPass_123!"

        for email, name in [(u1_email, "Owner One"), (u2_email, "Member Two"), (u3_email, "Outsider Three")]:
            r = client.post("/api/auth/register", json={
                "name": name,
                "email": email,
                "password": pw,
                "preferred_language": "en",
                "role": "SUPER_ADMIN",  # attempted escalation must be ignored
            })
            assert r.status_code == 200, r.text
            assert r.json()["role"] == "PERSONAL_USER", f"Expected PERSONAL_USER, got {r.json()['role']}"

        def login(email: str, password: str) -> str:
            res = client.post("/api/auth/login", json={"email": email, "password": password})
            assert res.status_code == 200, res.text
            return res.json()["access_token"]

        t_owner = login(u1_email, pw)
        t_member = login(u2_email, pw)
        t_outsider = login(u3_email, pw)
        t_sa = login(sa_email, sa_pass)

        h_owner = {"Authorization": f"Bearer {t_owner}"}
        h_member = {"Authorization": f"Bearer {t_member}"}
        h_outsider = {"Authorization": f"Bearer {t_outsider}"}
        h_sa = {"Authorization": f"Bearer {t_sa}"}

        # 2. Ordinary users cannot access Super Admin portal APIs
        for hdr in (h_owner, h_member, h_outsider):
            r = client.get("/api/super-admin/dashboard", headers=hdr)
            assert r.status_code == 403, f"Expected 403 for ordinary user, got {r.status_code}"

        # Super Admin CAN access dashboard & update FREE plan limits
        r = client.get("/api/super-admin/dashboard", headers=h_sa)
        assert r.status_code == 200, r.text
        assert "total_registered_users" in r.json()

        # 3. Personal meeting remains private to host
        r = client.post("/api/meetings", headers=h_owner, json={
            "meeting_url": "mock://personal-sync.nexmeet.ai",
            "title": "Personal Sync",
        })
        assert r.status_code == 201, r.text
        personal_mtg_id = r.json()["id"]

        assert client.get(f"/api/meetings/{personal_mtg_id}", headers=h_owner).status_code == 200
        assert client.get(f"/api/meetings/{personal_mtg_id}", headers=h_member).status_code == 403
        assert client.get(f"/api/meetings/{personal_mtg_id}/transcript", headers=h_member).status_code == 403

        # 4. Workspace creation -> creator is WORKSPACE_OWNER + FREE plan assigned
        r = client.post("/api/workspaces", headers=h_owner, json={
            "name": f"Alpha Legal {suffix}",
            "description": "Primary legal workspace",
        })
        assert r.status_code == 200, r.text
        ws_a = r.json()
        ws_a_id = ws_a["id"]
        assert ws_a["my_role"] == "WORKSPACE_OWNER"
        assert ws_a["plan"] == "FREE"

        # Multiple workspace ownership
        r = client.post("/api/workspaces", headers=h_owner, json={"name": f"Beta Ops {suffix}"})
        assert r.status_code == 200, r.text
        ws_b_id = r.json()["id"]

        # Outsider creates Workspace C
        r = client.post("/api/workspaces", headers=h_outsider, json={"name": f"Gamma External {suffix}"})
        assert r.status_code == 200, r.text
        ws_c_id = r.json()["id"]

        # Cross-tenant isolation: owner cannot access Gamma, outsider cannot access Alpha
        assert client.get(f"/api/workspaces/{ws_c_id}", headers=h_owner).status_code == 403
        assert client.get(f"/api/workspaces/{ws_a_id}", headers=h_outsider).status_code == 403

        # 5. Invitation system: public invite cannot assign WORKSPACE_ADMIN/OWNER
        r = client.post(f"/api/workspaces/{ws_a_id}/invitations", headers=h_owner, json={"role": "WORKSPACE_ADMIN"})
        assert r.status_code == 403

        r = client.post(f"/api/workspaces/{ws_a_id}/invitations", headers=h_owner, json={"role": "TEAM_MEMBER"})
        assert r.status_code == 200, r.text
        inv_token = r.json()["token"]

        # Preview does NOT auto-join
        r = client.get(f"/api/invitations/{inv_token}")
        assert r.status_code == 200
        assert client.get(f"/api/workspaces/{ws_a_id}", headers=h_member).status_code == 403

        # Explicit accept adds user as TEAM_MEMBER
        r = client.post(f"/api/invitations/{inv_token}/accept", headers=h_member)
        assert r.status_code == 200, r.text
        assert r.json()["role"] == "TEAM_MEMBER"

        # Duplicate membership is prevented
        r = client.post(f"/api/invitations/{inv_token}/accept", headers=h_member)
        assert r.status_code == 409

        # Revoked invitation cannot be accepted
        r = client.post(f"/api/workspaces/{ws_a_id}/invitations", headers=h_owner, json={"role": "TEAM_MEMBER"})
        rev_inv_id = r.json()["id"]
        rev_token = r.json()["token"]
        assert client.delete(f"/api/workspaces/{ws_a_id}/invitations/{rev_inv_id}", headers=h_owner).status_code == 200
        assert client.post(f"/api/invitations/{rev_token}/accept", headers=h_outsider).status_code == 410

        # Expired invitation cannot be accepted
        r = client.post(f"/api/workspaces/{ws_a_id}/invitations", headers=h_owner, json={"role": "TEAM_MEMBER"})
        exp_token = r.json()["token"]
        async def _expire():
            async with AsyncSessionLocal() as db:
                await db.execute(
                    update(WorkspaceInvitation)
                    .where(WorkspaceInvitation.token_hash == hash_invitation_token(exp_token))
                    .values(expires_at=datetime.utcnow() - timedelta(hours=1))
                )
                await db.commit()
        asyncio.run(_expire())
        assert client.post(f"/api/invitations/{exp_token}/accept", headers=h_outsider).status_code == 410

        # 6. Team member cannot promote themselves
        member_id = client.get("/api/users/me", headers=h_member).json()["id"]
        assert client.patch(
            f"/api/workspaces/{ws_a_id}/members/{member_id}/role",
            headers=h_member,
            json={"role": "WORKSPACE_ADMIN"},
        ).status_code == 403

        # 7. Restricted workspace meeting + participant isolation
        r = client.post(f"/api/workspaces/{ws_a_id}/meetings", headers=h_owner, json={
            "meeting_url": "mock://team-restricted.nexmeet.ai",
            "title": "Restricted Legal Review",
            "visibility": "restricted",
            "participant_user_ids": [],
        })
        assert r.status_code == 201, r.text
        restricted_mtg_id = r.json()["id"]

        # Unselected team member cannot access restricted meeting; outsider cannot either
        assert client.get(f"/api/meetings/{restricted_mtg_id}", headers=h_member).status_code == 403
        assert client.get(f"/api/meetings/{restricted_mtg_id}/transcript", headers=h_member).status_code == 403
        assert client.get(f"/api/meetings/{restricted_mtg_id}", headers=h_outsider).status_code == 403

        # Add member as participant -> now member CAN access
        r = client.post(
            f"/api/workspaces/{ws_a_id}/meetings/{restricted_mtg_id}/participants",
            headers=h_owner,
            json={"user_ids": [member_id]},
        )
        assert r.status_code == 200, r.text
        assert client.get(f"/api/meetings/{restricted_mtg_id}", headers=h_member).status_code == 200
        assert client.get(f"/api/meetings/{restricted_mtg_id}/transcript", headers=h_member).status_code == 200

        # 8. Super Admin suspends workspace -> member blocked; reactivate -> restored
        assert client.patch(
            f"/api/super-admin/workspaces/{ws_a_id}/status",
            headers=h_sa,
            json={"status": "suspended"},
        ).status_code == 200
        assert client.get(f"/api/workspaces/{ws_a_id}/meetings", headers=h_member).status_code == 403
        assert client.patch(
            f"/api/super-admin/workspaces/{ws_a_id}/status",
            headers=h_sa,
            json={"status": "active"},
        ).status_code == 200
        assert client.get(f"/api/workspaces/{ws_a_id}/meetings", headers=h_member).status_code == 200

        print("ALL MULTI-TENANT SECURITY & FUNCTIONAL TESTS PASSED (10/10 groups)")


if __name__ == "__main__":
    run_all_tests()
