import uuid
from datetime import datetime
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import AuditEvent, User, Workspace
from app.schemas import UserRegister, UserLogin, TokenResponse
from app.utils.security import verify_password, get_password_hash, create_access_token, create_refresh_token, decode_token
from fastapi import HTTPException, status


class AuthService:
    @staticmethod
    async def register(data: UserRegister, db: AsyncSession) -> User:
        result = await db.execute(select(User).where(User.email == data.email))
        if result.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Email already registered")

        # Public registration always creates a PERSONAL_USER (never SUPER_ADMIN).
        # Personal users are not forced to create a workspace at signup.
        user = User(
            name=data.name.strip(),
            email=data.email.lower().strip(),
            hashed_password=get_password_hash(data.password),
            preferred_language=data.preferred_language,
            role="PERSONAL_USER",
            workspace_id=None,
        )
        db.add(user)
        await db.flush()
        db.add(AuditEvent(
            actor_id=user.id,
            event_type="user_registered",
            event_metadata={"user_id": str(user.id), "email": user.email, "name": user.name},
        ))
        await db.commit()
        await db.refresh(user)
        return user

    @staticmethod
    async def login(data: UserLogin, db: AsyncSession) -> TokenResponse:
        result = await db.execute(select(User).where(User.email == data.email.lower().strip()))
        user = result.scalar_one_or_none()
        if not user or not verify_password(data.password, user.hashed_password):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Account disabled")

        if getattr(user, "mfa_enabled", False) and user.mfa_secret:
            from app.services.mfa_service import consume_recovery_code, verify_totp_code

            code = (getattr(data, "totp_code", None) or "").strip()
            if not code:
                raise HTTPException(status_code=401, detail="MFA_REQUIRED: TOTP or recovery code required")
            valid_totp = verify_totp_code(user.mfa_secret, code)
            if not valid_totp:
                used_rec, remaining = consume_recovery_code(list(user.mfa_recovery_hashes or []), code)
                if not used_rec:
                    raise HTTPException(status_code=401, detail="Invalid MFA TOTP or recovery code")
                user.mfa_recovery_hashes = remaining

        db.add(AuditEvent(
            actor_id=user.id,
            event_type="user_login",
            event_metadata={"user_id": str(user.id), "email": user.email, "name": user.name},
        ))
        await db.commit()

        access_token = create_access_token({"sub": str(user.id), "tv": int(getattr(user, "token_version", 1) or 1)})
        refresh_token = create_refresh_token({"sub": str(user.id), "tv": int(getattr(user, "token_version", 1) or 1)})
        return TokenResponse(access_token=access_token, refresh_token=refresh_token, user=user)

    @staticmethod
    async def refresh(refresh_token: str, db: AsyncSession) -> TokenResponse:
        payload = decode_token(refresh_token)
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid refresh token")
        user_id = payload.get("sub")
        result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
        user = result.scalar_one_or_none()
        if not user or not user.is_active:
            raise HTTPException(status_code=401, detail="User not found or inactive")
        token_tv = payload.get("tv")
        if token_tv is not None and int(token_tv) != int(getattr(user, "token_version", 1) or 1):
            raise HTTPException(status_code=401, detail="Refresh token has been revoked")
        tv = int(getattr(user, "token_version", 1) or 1)
        access_token = create_access_token({"sub": str(user.id), "tv": tv})
        new_refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})
        return TokenResponse(access_token=access_token, refresh_token=new_refresh_token, user=user)

    @staticmethod
    async def super_admin_firebase_login(
        id_token: str,
        totp_code: str | None,
        db: AsyncSession,
    ) -> TokenResponse:
        import secrets
        from app.config import settings
        from app.models import PlatformAuditEvent
        from app.services.firebase_auth_service import verify_firebase_id_token

        claims = verify_firebase_id_token(id_token)
        email = (claims.get("email") or "").lower().strip()
        if not email:
            raise HTTPException(status_code=401, detail="Firebase account has no email address")

        allowed_emails = settings.super_admin_emails_list
        if not allowed_emails or email not in allowed_emails:
            raise HTTPException(
                status_code=403,
                detail="Access denied: This Firebase account is not authorized for Super Admin.",
            )

        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if user:
            if user.role != "SUPER_ADMIN":
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: Existing account is not a Super Admin.",
                )
            if not user.is_active:
                raise HTTPException(status_code=403, detail="Account disabled")
        else:
            display_name = (claims.get("name") or "Super Admin").strip() or "Super Admin"
            user = User(
                name=display_name,
                email=email,
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                preferred_language="en",
                role="SUPER_ADMIN",
                workspace_id=None,
                is_active=True,
            )
            db.add(user)
            await db.flush()

        if getattr(user, "mfa_enabled", False) and user.mfa_secret:
            from app.services.mfa_service import consume_recovery_code, verify_totp_code

            code = (totp_code or "").strip()
            if not code:
                raise HTTPException(status_code=401, detail="MFA_REQUIRED: TOTP or recovery code required")
            valid_totp = verify_totp_code(user.mfa_secret, code)
            if not valid_totp:
                used_rec, remaining = consume_recovery_code(list(user.mfa_recovery_hashes or []), code)
                if not used_rec:
                    raise HTTPException(status_code=401, detail="Invalid MFA TOTP or recovery code")
                user.mfa_recovery_hashes = remaining

        db.add(AuditEvent(
            actor_id=user.id,
            event_type="super_admin_firebase_login",
            event_metadata={"user_id": str(user.id), "email": user.email, "firebase_uid": claims.get("uid")},
        ))
        db.add(PlatformAuditEvent(
            actor_user_id=user.id,
            event_type="super_admin_firebase_login",
            target_user_id=user.id,
            details={"email": user.email, "firebase_uid": claims.get("uid")},
        ))
        await db.commit()
        await db.refresh(user)

        tv = int(getattr(user, "token_version", 1) or 1)
        access_token = create_access_token({"sub": str(user.id), "tv": tv})
        refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})
        return TokenResponse(access_token=access_token, refresh_token=refresh_token, user=user)

    @staticmethod
    async def firebase_google_login(id_token: str, db: AsyncSession) -> TokenResponse:
        import secrets
        from app.services.firebase_auth_service import verify_firebase_id_token

        claims = verify_firebase_id_token(id_token)
        email = (claims.get("email") or "").lower().strip()
        if not email or not claims.get("email_verified", False):
            raise HTTPException(status_code=401, detail="Verified Google email is required")

        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if user:
            if user.role == "SUPER_ADMIN":
                raise HTTPException(
                    status_code=403,
                    detail="Super Admin accounts must sign in through the protected Super Admin portal.",
                )
            if not user.is_active:
                raise HTTPException(status_code=403, detail="Account disabled")
        else:
            display_name = (claims.get("name") or email.split("@")[0] or "NEXMEET User").strip()
            user = User(
                name=display_name,
                email=email,
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                preferred_language="en",
                role="PERSONAL_USER",
                workspace_id=None,
                is_active=True,
            )
            db.add(user)
            await db.flush()
            db.add(AuditEvent(
                actor_id=user.id,
                event_type="user_registered",
                event_metadata={"user_id": str(user.id), "email": user.email, "provider": "google_firebase"},
            ))

        db.add(AuditEvent(
            actor_id=user.id,
            event_type="user_login",
            event_metadata={"user_id": str(user.id), "email": user.email, "provider": "google_firebase"},
        ))
        await db.commit()
        await db.refresh(user)

        tv = int(getattr(user, "token_version", 1) or 1)
        access_token = create_access_token({"sub": str(user.id), "tv": tv})
        refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})
        return TokenResponse(access_token=access_token, refresh_token=refresh_token, user=user)
