import json
import os
from typing import Any, Dict

import firebase_admin
from firebase_admin import auth as fb_auth, credentials
from fastapi import HTTPException

from app.config import settings

_firebase_app = None


def _get_firebase_app():
    global _firebase_app
    if _firebase_app is not None:
        return _firebase_app
    if firebase_admin._apps:
        _firebase_app = firebase_admin.get_app()
        return _firebase_app

    cred = None
    raw_json = (settings.FIREBASE_SERVICE_ACCOUNT_JSON or "").strip()
    if raw_json:
        cred = credentials.Certificate(json.loads(raw_json))
    else:
        path = (settings.FIREBASE_SERVICE_ACCOUNT_PATH or "").strip()
        if path and not os.path.isabs(path):
            backend_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            path = os.path.join(backend_root, path)
        if path and os.path.exists(path):
            cred = credentials.Certificate(path)

    if cred is None:
        raise HTTPException(
            status_code=503,
            detail="Firebase Admin credentials are not configured on the server.",
        )

    _firebase_app = firebase_admin.initialize_app(cred)
    return _firebase_app


def verify_firebase_id_token(id_token: str) -> Dict[str, Any]:
    app = _get_firebase_app()
    try:
        claims = fb_auth.verify_id_token(id_token, app=app, check_revoked=True)
    except fb_auth.RevokedIdTokenError:
        raise HTTPException(status_code=401, detail="Firebase session revoked. Please sign in again.")
    except fb_auth.ExpiredIdTokenError:
        raise HTTPException(status_code=401, detail="Firebase token expired. Please sign in again.")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Firebase authentication token.")

    project_id = getattr(app, "project_id", None)
    if project_id:
        expected_iss = f"https://securetoken.google.com/{project_id}"
        if claims.get("aud") != project_id or claims.get("iss") != expected_iss:
            raise HTTPException(status_code=401, detail="Firebase token project mismatch.")
    return claims
