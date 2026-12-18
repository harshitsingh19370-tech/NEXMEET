"""
NAXMEET Backend — FastAPI Main Application
"""
import os
from contextlib import asynccontextmanager
import asyncio
import uuid
from fastapi import FastAPI, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import ACTIVE_DB_SCHEME, AsyncSessionLocal, create_tables, ping_database
from app.api import (
    auth_router, user_router, meeting_router, transcript_router,
    chat_router, mom_router, action_router, catchup_router
)
from app.api.mcp_routes import mcp_router
from app.api.recording_routes import recording_router
from app.api.rate_limit_routes import admin_rate_limit_router
from app.api.ip_whitelist_routes import admin_ip_whitelist_router
from app.api.moderation_routes import moderation_router
from app.api.speech_routes import speech_router
from app.api.workspace_routes import workspace_router, invitation_router, subscription_router
from app.api.super_admin_routes import super_admin_router
from app.api.personal_routes import personal_router
from app.api.team_chat_routes import team_chat_router, workspace_chat_ws_handler
from app.api.mobile_routes import mobile_router
from app.services.ip_whitelist_service import check_http_ip_access
from app.mcp_server.context import current_mcp_token, current_mcp_user
from app.mcp_server.security import authenticate_mcp_bearer
from app.mcp_server.server import mcp as nexmeet_mcp
from app.websocket.handlers import meeting_ws_handler
from app.utils.logger import get_logger
from app.utils.redis_client import close_redis
from app.utils.security import decode_token
from app.services.rate_limiter import (
    build_rate_limit_headers,
    check_rate_limit,
    get_client_ip,
    get_rate_limiter_health,
    rate_limit_429_response,
    record_rate_limit_violation,
)

logger = get_logger(__name__)

mcp_http_app = nexmeet_mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("NAXMEET backend starting up...")
    app.state.config_errors = []
    try:
        settings.validate_production_settings()
    except RuntimeError as cfg_exc:
        if os.environ.get("VERCEL"):
            logger.critical(f"Vercel startup configuration error: {cfg_exc}")
            app.state.config_errors = [str(cfg_exc)]
        else:
            raise
    try:
        await asyncio.wait_for(create_tables(), timeout=8.0)
        logger.info("Database tables verified.")
    except Exception as db_exc:
        if os.environ.get("VERCEL"):
            logger.error(f"Database init skipped/deferred on serverless startup: {db_exc}")
        else:
            raise

    async def _background_startup_mongo_sync():
        try:
            from app.services.mongo_sync_service import is_mongo_configured, sync_all_tables_to_mongo
            if is_mongo_configured():
                counts = await asyncio.to_thread(lambda: None)  # yield control before sync
                counts = await sync_all_tables_to_mongo()
                logger.info(f"MongoDB Atlas sync complete ({sum(counts.values())} records across {len(counts)} collections).")
        except Exception as exc:
            logger.warning(f"MongoDB Atlas startup sync skipped (API remains healthy): {exc}")

    sync_task = asyncio.create_task(_background_startup_mongo_sync())
    async with nexmeet_mcp.session_manager.run():
        yield
    if not sync_task.done():
        sync_task.cancel()
    logger.info("NAXMEET backend shutting down...")
    await close_redis()


app = FastAPI(
    title="NAXMEET API",
    description="Multilingual AI Meeting Companion — Backend API",
    version="2.1.0",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request.state.request_id = req_id

    content_len = request.headers.get("content-length")
    if content_len:
        try:
            if int(content_len) > settings.MAX_REQUEST_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload exceeds maximum allowed size", "request_id": req_id},
                )
        except ValueError:
            pass

    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=()"
    if (settings.APP_ENV or "").strip().lower() == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    req_id = getattr(request.state, "request_id", None)
    logger.error(f"Unhandled exception [request_id={req_id} path={request.url.path}]: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "request_id": req_id},
    )

# REST Routers
app.include_router(auth_router)
app.include_router(user_router)
app.include_router(meeting_router)
app.include_router(transcript_router)
app.include_router(chat_router)
app.include_router(mom_router)
app.include_router(action_router)
app.include_router(catchup_router)
app.include_router(mcp_router)
app.include_router(recording_router)
app.include_router(admin_rate_limit_router)
app.include_router(speech_router)
app.include_router(workspace_router)
app.include_router(invitation_router)
app.include_router(subscription_router)
app.include_router(super_admin_router)
app.include_router(personal_router)
app.include_router(team_chat_router)
app.include_router(mobile_router)
app.include_router(admin_ip_whitelist_router)
app.include_router(moderation_router)


@app.middleware("http")
async def global_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    # Skip docs, health, Recall.ai webhooks (protected by signature+idempotency), and /mcp (handled by mcp_auth_middleware)
    if (
        path in ("/", "/health", "/docs", "/openapi.json", "/redoc")
        or path.startswith("/mcp")
        or path.endswith("/webhooks/recall")
        or request.method == "OPTIONS"
    ):
        return await call_next(request)

    ip = get_client_ip(request)
    user_id = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        try:
            payload = decode_token(auth_header.removeprefix("Bearer ").strip())
            if payload.get("sub"):
                user_id = str(payload["sub"])
                request.state.rate_limit_user_id = user_id
        except Exception:
            user_id = None

    subject = f"user:{user_id}" if user_id else f"ip:{ip}"
    try:
        result = await check_rate_limit("api_default", subject, settings.RATE_LIMIT_API_DEFAULT, tier="api")
    except Exception as exc:
        status_code = getattr(exc, "status_code", 503)
        detail = getattr(exc, "detail", "Service temporarily unavailable")
        return JSONResponse(status_code=status_code, content={"detail": detail})

    if not result.allowed:
        await record_rate_limit_violation(path, "api_default", ip, user_id, result.current_count)
        return rate_limit_429_response(result)

    response = await call_next(request)
    active_result = getattr(request.state, "rate_limit_result", None) or result
    for k, v in build_rate_limit_headers(active_result).items():
        response.headers[k] = v
    return response


@app.middleware("http")
async def mcp_auth_middleware(request: Request, call_next):
    if request.url.path.startswith("/mcp"):
        auth_header = request.headers.get("Authorization", "")
        token = auth_header.removeprefix("Bearer ").strip() if auth_header.startswith("Bearer ") else ""
        try:
            async with AsyncSessionLocal() as db:
                user, mcp_tok = await authenticate_mcp_bearer(token, db)
                if user.role not in ("admin", "developer"):
                    return JSONResponse(status_code=403, content={"detail": "Developer or Administrator privileges required"})
        except Exception as exc:
            status_code = getattr(exc, "status_code", 401)
            detail = getattr(exc, "detail", "Unauthorized MCP request")
            return JSONResponse(status_code=status_code, content={"detail": detail})

        ip = get_client_ip(request)
        # Enforce per-token AND per-user limits independently for MCP Streamable HTTP
        tok_res = await check_rate_limit("mcp_token", f"tok:{mcp_tok.id}", settings.RATE_LIMIT_MCP, tier="api")
        if not tok_res.allowed:
            await record_rate_limit_violation(request.url.path, "mcp_token", ip, str(user.id), tok_res.current_count)
            return rate_limit_429_response(tok_res)

        usr_res = await check_rate_limit("mcp_user", f"user:{user.id}", settings.RATE_LIMIT_MCP, tier="api")
        if not usr_res.allowed:
            await record_rate_limit_violation(request.url.path, "mcp_user", ip, str(user.id), usr_res.current_count)
            return rate_limit_429_response(usr_res)

        u_tok = current_mcp_user.set(user)
        t_tok = current_mcp_token.set(mcp_tok)
        try:
            response = await call_next(request)
            for k, v in build_rate_limit_headers(tok_res).items():
                response.headers[k] = v
            return response
        finally:
            current_mcp_user.reset(u_tok)
            current_mcp_token.reset(t_tok)
    return await call_next(request)


@app.middleware("http")
async def ip_whitelist_middleware(request: Request, call_next):
    async with AsyncSessionLocal() as db:
        allowed, _mode, _ip = await check_http_ip_access(request, db)
    if not allowed:
        return JSONResponse(
            status_code=403,
            content={
                "detail": "Access denied: IP address is not whitelisted",
                "error_code": "IP_NOT_WHITELISTED",
            },
        )
    return await call_next(request)


# WebSocket endpoints
@app.websocket("/ws/meetings/{meeting_id}")
async def websocket_meeting(websocket: WebSocket, meeting_id: str):
    await meeting_ws_handler(websocket, meeting_id)


@app.websocket("/ws/workspaces/{workspace_id}/chat")
async def websocket_workspace_chat(websocket: WebSocket, workspace_id: str):
    await workspace_chat_ws_handler(websocket, workspace_id)


@app.get("/")
async def root():
    return {"status": "ok", "service": "NAXMEET API", "version": "2.1.0", "health": "/health", "docs": "/docs"}


@app.get("/health")
async def health(request: Request):
    from app.services.mongo_sync_service import get_local_dead_letter_count, is_mongo_configured, ping_mongo
    from app.services.vachana_service import is_vachana_configured

    db_connected = False
    try:
        db_connected = await asyncio.wait_for(ping_database(), timeout=2.5)
    except Exception:
        db_connected = False

    rl_health = await get_rate_limiter_health()
    mongo_configured = is_mongo_configured()
    mongo_connected = False
    if mongo_configured:
        try:
            mongo_connected = await asyncio.wait_for(asyncio.to_thread(ping_mongo), timeout=2.5)
        except Exception:
            mongo_connected = False

    config_errors = getattr(request.app.state, "config_errors", [])
    return {
        "status": "ok" if (db_connected and not config_errors) else "degraded",
        "service": "NAXMEET API",
        "version": "2.1.0",
        "database": {
            "status": "ok" if db_connected else "unavailable",
            "connected": db_connected,
            "source_of_truth": ACTIVE_DB_SCHEME,
        },
        "mongodb_atlas": {
            "configured": mongo_configured,
            "connected": mongo_connected,
            "local_dlq_pending": get_local_dead_letter_count(),
        },
        "redis": {"connected": rl_health["redis_connected"], "latency_ms": rl_health["redis_latency_ms"]},
        "speech_provider": {"vachana_configured": is_vachana_configured(), "tts_provider": settings.TTS_PROVIDER},
        "recall_ai_configured": bool((settings.RECALL_API_KEY or "").strip()),
        "rate_limiter": rl_health,
        "config_valid": len(config_errors) == 0,
        "config_errors": config_errors,
    }


# Mount NAXMEET MCP Server (Streamable HTTP at /mcp)
app.mount("/", mcp_http_app)
