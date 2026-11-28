"""
PACTORA Backend Unit & Integration Tests.
Covers SRS v2.1 test scenarios:
- Provider link detection & validation
- Auth password hashing & JWT tokens
- Translation service (preserving source text)
- AI chat grounding & missing-context handling
- Catch-up summary generation
"""
import unittest
import asyncio
from app.services.meeting_service import detect_provider
from app.services.translation_service import translate_text
from app.services.ai_service import ask_ai_chat, generate_mom, generate_catchup_summary
from app.utils.security import get_password_hash, verify_password, create_access_token, decode_token


def test_detect_provider():
    assert detect_provider("https://us02web.zoom.us/j/123456789") == "zoom"
    assert detect_provider("https://meet.google.com/abc-defg-hij") == "google_meet"
    assert detect_provider("https://teams.microsoft.com/l/meetup-join/123") == "teams"
    assert detect_provider("mock://demo.pactora.ai") == "mock"
    assert detect_provider("https://unsupported-video-site.xyz/room") == "unknown"


def test_password_and_jwt():
    hashed = get_password_hash("StrongPass123!")
    assert verify_password("StrongPass123!", hashed) is True
    assert verify_password("WrongPass", hashed) is False

    token = create_access_token({"sub": "user-uuid-123"})
    payload = decode_token(token)
    assert payload["sub"] == "user-uuid-123"
    assert payload["type"] == "access"


def test_translation_preserves_source():
    text = "Let's finalize the API integration by Friday."
    same = asyncio.run(translate_text(text, "en", "en"))
    assert same == text

    hi = asyncio.run(translate_text(text, "en", "hi"))
    assert text in hi
    assert "[Hindi]" in hi

    ta = asyncio.run(translate_text(text, "en", "ta"))
    assert text in ta
    assert "[Tamil]" in ta


def test_ai_chat_no_context():
    resp = asyncio.run(ask_ai_chat("What did Rahul say?", []))
    assert resp["has_context"] is False
    assert "No meeting transcript" in resp["answer"] or "not contain enough" in resp["answer"]


def test_ai_chat_with_context():
    segments = [
        {"speaker_name": "Rahul", "source_text": "We should finish API integration first.", "start_time": "2026-11-28T10:00:00"},
        {"speaker_name": "Priya", "source_text": "Agreed, I will deploy staging.", "start_time": "2026-11-28T10:00:10"},
    ]
    resp = asyncio.run(ask_ai_chat("Who spoke?", segments))
    assert resp["has_context"] is True
    assert len(resp["source_segments"]) > 0


def test_mom_and_catchup_generation():
    segments = [
        {"speaker_name": "Rahul", "source_text": "Explained dashboard design.", "start_time": "2026-11-28T12:05:00", "end_time": "2026-11-28T12:05:40"},
        {"speaker_name": "Priya", "source_text": "Reported backend API integration delay.", "start_time": "2026-11-28T12:06:00", "end_time": "2026-11-28T12:06:30"},
    ]
    mom = asyncio.run(generate_mom(segments))
    assert "summary" in mom
    assert isinstance(mom["topics"], list)
    assert isinstance(mom["decisions"], list)
    assert isinstance(mom["action_items"], list)

    catchup = asyncio.run(generate_catchup_summary(segments))
    assert "summary" in catchup
    assert len(catchup["speaker_timeline"]) == 2
