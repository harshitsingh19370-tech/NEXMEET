"""
Controlled Super Admin provisioning CLI.
Reads credentials from environment variables or CLI flags — never hardcodes default credentials.

Usage:
  python -m app.scripts.provision_super_admin --email admin@example.com --name "Platform Admin" --password "..."
  or via env:
  SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SUPER_ADMIN_NAME=... python -m app.scripts.provision_super_admin
"""
import argparse
import asyncio
import os
import sys

from sqlalchemy import select

from app.database import AsyncSessionLocal, create_tables
from app.models import AuditEvent, User
from app.utils.security import get_password_hash


async def provision_super_admin(email: str, password: str, name: str) -> None:
    if not email or not email.strip():
        raise ValueError("A valid Super Admin email or login ID is required.")
    if not password or len(password) < 10:
        raise ValueError("Super Admin password must be at least 10 characters.")

    await create_tables()
    async with AsyncSessionLocal() as db:
        normalized_email = email.strip().lower()
        res = await db.execute(select(User).where(User.email == normalized_email))
        existing = res.scalar_one_or_none()
        if existing:
            existing.role = "SUPER_ADMIN"
            existing.is_active = True
            existing.hashed_password = get_password_hash(password)
            if name:
                existing.name = name.strip()
            db.add(AuditEvent(
                actor_id=existing.id,
                event_type="super_admin_updated",
                event_metadata={"email": normalized_email},
            ))
            await db.commit()
            print(f"Updated Super Admin account: {normalized_email} ({existing.id})")
            return

        user = User(
            name=(name or "Super Admin").strip(),
            email=normalized_email,
            hashed_password=get_password_hash(password),
            preferred_language="en",
            role="SUPER_ADMIN",
            is_active=True,
        )
        db.add(user)
        await db.flush()
        db.add(AuditEvent(
            actor_id=user.id,
            event_type="super_admin_provisioned",
            event_metadata={"email": normalized_email},
        ))
        await db.commit()
        print(f"Provisioned Super Admin account: {normalized_email} ({user.id})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Provision a NEXMEET Super Admin account")
    parser.add_argument("--email", default=os.environ.get("SUPER_ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("SUPER_ADMIN_PASSWORD", ""))
    parser.add_argument("--name", default=os.environ.get("SUPER_ADMIN_NAME", "Platform Super Admin"))
    args = parser.parse_args()

    try:
        asyncio.run(provision_super_admin(args.email, args.password, args.name))
        return 0
    except Exception as exc:
        print(f"Super Admin provisioning failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
