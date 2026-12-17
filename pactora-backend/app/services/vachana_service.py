"""
Vachana (Gnani.ai) Speech Service — TTS, STT, and Speech-to-Speech (STS).
Uses Vachana REST APIs at https://api.vachana.ai with X-API-Key-ID authentication.
"""
import asyncio
import time
from typing import Any, Dict, Optional

import httpx

from app.config import settings
from app.services.translation_service import normalize_lang_code, translate_segment_text
from app.utils.logger import get_logger

logger = get_logger(__name__)

VACHANA_LOCALE_MAP: Dict[str, str] = {
    "en": "en-IN",
    "hi": "hi-IN",
    "ta": "ta-IN",
    "te": "te-IN",
    "ml": "ml-IN",
    "kn": "kn-IN",
    "bn": "bn-IN",
    "mr": "mr-IN",
    "gu": "gu-IN",
    "pa": "pa-IN",
    "or": "or-IN",
    "as": "as-IN",
}


def to_vachana_locale(lang: Optional[str]) -> str:
    """Map short ISO language code (or locale) to Vachana locale code (e.g. hi -> hi-IN)."""
    raw = (lang or "en").strip()
    if "-" in raw:
        return raw
    code = normalize_lang_code(raw)
    return VACHANA_LOCALE_MAP.get(code, "en-IN")


def is_vachana_configured() -> bool:
    return bool((settings.VACHANA_API_KEY or "").strip())


def is_vachana_language_supported(lang: Optional[str]) -> bool:
    code = normalize_lang_code(lang or "en")
    return code in VACHANA_LOCALE_MAP


async def vachana_tts(
    text: str,
    target_lang: str = "en",
    voice: Optional[str] = None,
    model: Optional[str] = None,
    sample_rate: int = 24000,
) -> Dict[str, Any]:
    """
    Synthesize text to WAV audio via Vachana Timbre TTS (/api/v1/tts/inference).
    Returns {ok, audio_bytes, media_type, latency_ms, error}.
    """
    if not text or not text.strip():
        return {"ok": False, "audio_bytes": None, "media_type": "audio/wav", "latency_ms": 0, "error": "Empty text"}
    if len(text.strip()) > 5000:
        return {"ok": False, "audio_bytes": None, "media_type": "audio/wav", "latency_ms": 0, "error": "Text exceeds 5000 character limit"}

    api_key = (settings.VACHANA_API_KEY or "").strip()
    if not api_key:
        return {
            "ok": False,
            "audio_bytes": None,
            "media_type": "audio/wav",
            "latency_ms": 0,
            "error": "VACHANA_API_KEY is not configured.",
        }

    base_url = (settings.VACHANA_BASE_URL or "https://api.vachana.ai").rstrip("/")
    chosen_voice = (voice or settings.VACHANA_TTS_VOICE or "Shivani").strip()
    chosen_model = (model or settings.VACHANA_TTS_MODEL or "timbre-v3.0").strip()
    locale = to_vachana_locale(target_lang)

    payload: Dict[str, Any] = {
        "text": text.strip(),
        "voice": chosen_voice,
        "model": chosen_model,
        "language": locale,
        "audio_config": {
            "sample_rate": sample_rate,
            "encoding": "linear_pcm",
            "container": "wav",
        },
    }

    t0 = time.perf_counter()
    last_exc: Optional[Exception] = None
    try:
        async with httpx.AsyncClient() as client:
            for delay in (0.0, 0.5, 1.5):
                if delay > 0:
                    await asyncio.sleep(delay)
                try:
                    resp = await client.post(
                        f"{base_url}/api/v1/tts/inference",
                        headers={
                            "X-API-Key-ID": api_key,
                            "Content-Type": "application/json",
                        },
                        json=payload,
                        timeout=20.0,
                    )
                    if resp.status_code >= 500:
                        last_exc = httpx.HTTPStatusError(
                            f"HTTP {resp.status_code}", request=resp.request, response=resp
                        )
                        continue
                    resp.raise_for_status()
                    audio_bytes = resp.content
                    if not audio_bytes:
                        raise ValueError("Vachana TTS returned empty audio payload")
                    latency_ms = int((time.perf_counter() - t0) * 1000)
                    return {
                        "ok": True,
                        "audio_bytes": audio_bytes,
                        "media_type": "audio/wav",
                        "latency_ms": latency_ms,
                        "error": None,
                    }
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    last_exc = exc
        raise last_exc or RuntimeError("Vachana TTS failed after retries")
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        logger.error(f"Vachana TTS failed (lang={locale}): {exc}")
        return {
            "ok": False,
            "audio_bytes": None,
            "media_type": "audio/wav",
            "latency_ms": latency_ms,
            "error": f"Vachana TTS error: {exc}",
        }


async def vachana_stt(
    audio_bytes: bytes,
    filename: str = "audio.wav",
    content_type: str = "audio/wav",
    language_code: str = "en",
) -> Dict[str, Any]:
    """
    Transcribe audio bytes to text via Vachana Prisma STT (/stt/v3).
    Returns {ok, transcript, literal, model, language_code, request_id, latency_ms, error}.
    """
    if not audio_bytes:
        return {
            "ok": False,
            "transcript": "",
            "literal": "",
            "model": None,
            "language_code": language_code,
            "request_id": None,
            "latency_ms": 0,
            "error": "Empty audio payload",
        }
    if len(audio_bytes) > 10 * 1024 * 1024:
        return {
            "ok": False,
            "transcript": "",
            "literal": "",
            "model": None,
            "language_code": language_code,
            "request_id": None,
            "latency_ms": 0,
            "error": "Audio file exceeds 10MB limit",
        }

    api_key = (settings.VACHANA_API_KEY or "").strip()
    if not api_key:
        return {
            "ok": False,
            "transcript": "",
            "literal": "",
            "model": None,
            "language_code": language_code,
            "request_id": None,
            "latency_ms": 0,
            "error": "VACHANA_API_KEY is not configured.",
        }

    base_url = (settings.VACHANA_BASE_URL or "https://api.vachana.ai").rstrip("/")
    locale = to_vachana_locale(language_code)

    t0 = time.perf_counter()
    last_exc: Optional[Exception] = None
    try:
        async with httpx.AsyncClient() as client:
            data = None
            for delay in (0.0, 0.5, 1.5):
                if delay > 0:
                    await asyncio.sleep(delay)
                try:
                    resp = await client.post(
                        f"{base_url}/stt/v3",
                        headers={"X-API-Key-ID": api_key},
                        files={"audio_file": (filename or "audio.wav", audio_bytes, content_type or "audio/wav")},
                        data={"language_code": locale},
                        timeout=30.0,
                    )
                    if resp.status_code >= 500:
                        last_exc = httpx.HTTPStatusError(
                            f"HTTP {resp.status_code}", request=resp.request, response=resp
                        )
                        continue
                    resp.raise_for_status()
                    data = resp.json()
                    break
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    last_exc = exc
            if data is None:
                raise last_exc or RuntimeError("Vachana STT failed after retries")
        latency_ms = int((time.perf_counter() - t0) * 1000)
        transcript = (data.get("transcript") or "").strip()
        literal = ((data.get("output") or {}).get("literal") or transcript).strip()
        return {
            "ok": bool(data.get("success", True)),
            "transcript": transcript,
            "literal": literal,
            "model": data.get("model") or settings.VACHANA_STT_MODEL,
            "language_code": locale,
            "request_id": data.get("request_id"),
            "latency_ms": latency_ms,
            "error": None,
        }
    except Exception as exc:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        logger.error(f"Vachana STT failed (lang={locale}): {exc}")
        return {
            "ok": False,
            "transcript": "",
            "literal": "",
            "model": None,
            "language_code": locale,
            "request_id": None,
            "latency_ms": latency_ms,
            "error": f"Vachana STT error: {exc}",
        }


async def vachana_sts(
    audio_bytes: bytes,
    source_lang: str = "en",
    target_lang: str = "hi",
    filename: str = "audio.wav",
    content_type: str = "audio/wav",
    voice: Optional[str] = None,
) -> Dict[str, Any]:
    """
    End-to-end Speech-to-Speech (STS):
    1) Vachana STT transcribes input audio
    2) Translation service translates source_text -> target_lang (skipped if same language)
    3) Vachana TTS synthesizes target_lang audio
    """
    t0 = time.perf_counter()
    src = normalize_lang_code(source_lang)
    tgt = normalize_lang_code(target_lang)

    stt_res = await vachana_stt(
        audio_bytes=audio_bytes,
        filename=filename,
        content_type=content_type,
        language_code=src,
    )
    if not stt_res.get("ok") or not stt_res.get("transcript"):
        return {
            "ok": False,
            "source_text": stt_res.get("transcript") or "",
            "translated_text": "",
            "source_language": src,
            "target_language": tgt,
            "audio_bytes": None,
            "media_type": "audio/wav",
            "stt_latency_ms": stt_res.get("latency_ms", 0),
            "translation_latency_ms": 0,
            "tts_latency_ms": 0,
            "total_latency_ms": int((time.perf_counter() - t0) * 1000),
            "error": stt_res.get("error") or "No speech detected in audio",
        }

    source_text = stt_res["transcript"]
    tr_latency = 0
    if src == tgt:
        translated_text = source_text
    else:
        tr_t0 = time.perf_counter()
        tr = await translate_segment_text(source_text, src, tgt)
        tr_latency = int((time.perf_counter() - tr_t0) * 1000)
        if tr.get("translation_status") != "completed" or not tr.get("translated_text"):
            return {
                "ok": False,
                "source_text": source_text,
                "translated_text": "",
                "source_language": src,
                "target_language": tgt,
                "audio_bytes": None,
                "media_type": "audio/wav",
                "stt_latency_ms": stt_res.get("latency_ms", 0),
                "translation_latency_ms": tr_latency,
                "tts_latency_ms": 0,
                "total_latency_ms": int((time.perf_counter() - t0) * 1000),
                "error": tr.get("error") or "Translation failed during STS",
            }
        translated_text = tr["translated_text"]

    tts_res = await vachana_tts(
        text=translated_text,
        target_lang=tgt,
        voice=voice,
    )
    total_latency = int((time.perf_counter() - t0) * 1000)

    return {
        "ok": bool(tts_res.get("ok")),
        "source_text": source_text,
        "translated_text": translated_text,
        "source_language": src,
        "target_language": tgt,
        "audio_bytes": tts_res.get("audio_bytes"),
        "media_type": tts_res.get("media_type", "audio/wav"),
        "stt_latency_ms": stt_res.get("latency_ms", 0),
        "translation_latency_ms": tr_latency,
        "tts_latency_ms": tts_res.get("latency_ms", 0),
        "total_latency_ms": total_latency,
        "error": tts_res.get("error"),
    }
