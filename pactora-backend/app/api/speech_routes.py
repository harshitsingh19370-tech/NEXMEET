"""
Unified Speech API Routes (TTS, STT, STS) powered by Vachana (Gnani.ai).
"""
import base64
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from app.utils.security import get_current_user
from app.config import settings
from app.models import User
from app.services.vachana_service import (
    VACHANA_LOCALE_MAP,
    is_vachana_configured,
    vachana_sts,
    vachana_stt,
    vachana_tts,
)

speech_router = APIRouter(prefix="/api/speech", tags=["Speech (TTS / STT / STS)"])


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    language: str = Field(default="en")
    voice: Optional[str] = None
    model: Optional[str] = None


@speech_router.get("/status")
async def get_speech_status():
    return {
        "vachana_configured": is_vachana_configured(),
        "tts_provider": settings.TTS_PROVIDER,
        "tts_model": settings.VACHANA_TTS_MODEL,
        "tts_voice": settings.VACHANA_TTS_VOICE,
        "stt_model": settings.VACHANA_STT_MODEL,
        "supported_languages": sorted(VACHANA_LOCALE_MAP.keys()),
    }


@speech_router.post("/tts")
async def synthesize_speech(
    body: TTSRequest,
    current_user: User = Depends(get_current_user),
):
    res = await vachana_tts(
        text=body.text,
        target_lang=body.language,
        voice=body.voice,
        model=body.model,
    )
    if not res.get("ok") or not res.get("audio_bytes"):
        raise HTTPException(status_code=502, detail=res.get("error") or "Vachana TTS failed")
    return Response(content=res["audio_bytes"], media_type=res.get("media_type", "audio/wav"))


@speech_router.post("/stt")
async def transcribe_speech(
    audio_file: UploadFile = File(...),
    language_code: str = Form("en"),
    current_user: User = Depends(get_current_user),
):
    audio_bytes = await audio_file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio_file is empty")
    res = await vachana_stt(
        audio_bytes=audio_bytes,
        filename=audio_file.filename or "audio.wav",
        content_type=audio_file.content_type or "audio/wav",
        language_code=language_code,
    )
    if not res.get("ok"):
        raise HTTPException(status_code=502, detail=res.get("error") or "Vachana STT failed")
    return res


@speech_router.post("/sts")
async def speech_to_speech(
    audio_file: UploadFile = File(...),
    source_language: str = Form("en"),
    target_language: str = Form("hi"),
    voice: Optional[str] = Form(None),
    response_format: str = Form("json"),
    current_user: User = Depends(get_current_user),
):
    audio_bytes = await audio_file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio_file is empty")
    res = await vachana_sts(
        audio_bytes=audio_bytes,
        source_lang=source_language,
        target_lang=target_language,
        filename=audio_file.filename or "audio.wav",
        content_type=audio_file.content_type or "audio/wav",
        voice=voice,
    )
    if not res.get("ok") or not res.get("audio_bytes"):
        raise HTTPException(status_code=502, detail=res.get("error") or "Vachana STS failed")

    if response_format.lower() == "audio":
        return Response(content=res["audio_bytes"], media_type=res.get("media_type", "audio/wav"))

    return {
        "ok": True,
        "source_text": res["source_text"],
        "translated_text": res["translated_text"],
        "source_language": res["source_language"],
        "target_language": res["target_language"],
        "media_type": res["media_type"],
        "audio_base64": base64.b64encode(res["audio_bytes"]).decode("ascii"),
        "stt_latency_ms": res["stt_latency_ms"],
        "translation_latency_ms": res["translation_latency_ms"],
        "tts_latency_ms": res["tts_latency_ms"],
        "total_latency_ms": res["total_latency_ms"],
    }
