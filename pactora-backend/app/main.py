"""
PACTORA Backend — FastAPI Main Application
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import create_tables
from app.api import (
    auth_router, user_router, meeting_router, transcript_router,
    chat_router, mom_router, action_router, catchup_router
)
from app.websocket.handlers import meeting_ws_handler
from app.utils.logger import get_logger
from app.utils.redis_client import close_redis

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("PACTORA backend starting up...")
    await create_tables()
    logger.info("Database tables verified.")
    yield
    logger.info("PACTORA backend shutting down...")
    await close_redis()


app = FastAPI(
    title="PACTORA API",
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


# WebSocket endpoint
@app.websocket("/ws/meetings/{meeting_id}")
async def websocket_meeting(websocket: WebSocket, meeting_id: str):
    await meeting_ws_handler(websocket, meeting_id)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "PACTORA API", "version": "2.1.0"}
