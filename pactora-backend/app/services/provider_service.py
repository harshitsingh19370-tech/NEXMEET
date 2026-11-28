"""
Meeting Provider Connector — handles real cloud bot admission (Recall.ai) and explicit disclosure for unconfigured providers.
"""
import httpx
from typing import Dict, Any, Optional
from app.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)


async def dispatch_cloud_bot(meeting_id: str, meeting_url: str, provider: str) -> Dict[str, Any]:
    """
    Dispatch a cloud bot to join a live meeting URL.
    - If provider == 'mock': runs local demo dialogue worker.
    - If RECALL_API_KEY is configured: dispatches a real Recall.ai bot to Zoom / Google Meet / Teams.
    - Otherwise: returns an explicit 'unconfigured' status so the UI never fakes a live bot connection.
    """
    if provider == "mock":
        return {"mode": "mock", "bot_id": None, "message": "Running in Demo Mode"}

    if settings.RECALL_API_KEY:
        return await _dispatch_recall_bot(meeting_id, meeting_url)

    return {
        "mode": "unconfigured",
        "bot_id": None,
        "message": (
            f"Live {provider.replace('_', ' ').title()} cloud bot requires RECALL_API_KEY "
            f"(or provider OAuth credentials). You can still use the Local Mic Bridge in the workspace."
        ),
    }


async def _dispatch_recall_bot(meeting_id: str, meeting_url: str) -> Dict[str, Any]:
    base_url = f"https://{settings.RECALL_REGION}.recall.ai/api/v1/bot/"
    payload: Dict[str, Any] = {
        "meeting_url": meeting_url,
        "bot_name": "PACTORA AI Companion",
    }
    if settings.PUBLIC_WEBHOOK_BASE_URL:
        payload["real_time_transcription"] = {
            "destination_url": f"{settings.PUBLIC_WEBHOOK_BASE_URL.rstrip('/')}/api/webhooks/recall/{meeting_id}",
            "partial_results": False,
        }

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                base_url,
                headers={
                    "Authorization": f"Token {settings.RECALL_API_KEY}",
                    "Content-Type": "application/json",
                },
                json=payload,
                timeout=15,
            )
            resp.raise_for_status()
            data = resp.json()
            logger.info(f"Dispatched Recall.ai bot {data.get('id')} for meeting {meeting_id}")
            return {"mode": "recall", "bot_id": data.get("id"), "status": data.get("status_changes", [])}
    except Exception as e:
        logger.error(f"Recall.ai dispatch failed: {e}")
        return {"mode": "error", "bot_id": None, "message": f"Recall.ai bot failed: {e}"}
