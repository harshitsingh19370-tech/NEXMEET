"""
NAXMEET Backend — FastAPI Main Application
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import AsyncSessionLocal, create_tables
from app.api import (
    auth_router, user_router, meeting_router, transcript_router,
    chat_router, mom_router, action_router, catchup_router
)
from app.api.mcp_routes import mcp_router
from app.mcp_server.context import current_mcp_token, current_mcp_user
from app.mcp_server.security import authenticate_mcp_bearer
from app.mcp_server.server import mcp as nexmeet_mcp
from app.websocket.handlers import meeting_ws_handler
from app.utils.logger import get_logger
from app.utils.redis_client import close_redis

logger = get_logger(__name__)

mcp_http_app = nexmeet_mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("NAXMEET backend starting up...")
    await create_tables()
    logger.info("Database tables verified.")
    async with nexmeet_mcp.session_manager.run():
        yield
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

        u_tok = current_mcp_user.set(user)
        t_tok = current_mcp_token.set(mcp_tok)
        try:
            return await call_next(request)
        finally:
            current_mcp_user.reset(u_tok)
            current_mcp_token.reset(t_tok)
    return await call_next(request)


# WebSocket endpoint
@app.websocket("/ws/meetings/{meeting_id}")
async def websocket_meeting(websocket: WebSocket, meeting_id: str):
    await meeting_ws_handler(websocket, meeting_id)


@app.get("/")
async def root():
    return {"status": "ok", "service": "NAXMEET API", "version": "2.1.0", "health": "/health", "docs": "/docs"}


@app.get("/health")
async def health():
    return {"status": "ok", "service": "NAXMEET API", "version": "2.1.0"}


# Mount NAXMEET MCP Server (Streamable HTTP at /mcp)
app.mount("/", mcp_http_app)
