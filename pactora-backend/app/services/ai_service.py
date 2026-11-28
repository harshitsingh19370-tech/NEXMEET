"""
AI Service — LLM-powered chat and MoM generation.
Supports OpenAI, Anthropic, and mock mode.
"""
import json
from typing import List, Dict, Any
from app.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)


SYSTEM_PROMPT = """You are PACTORA, an AI meeting assistant. You have access to a live meeting transcript.
Answer questions strictly based on the transcript provided. If the information is not in the transcript,
say clearly: "The available transcript does not contain enough information to answer this question."
Always reference specific speakers and timestamps when possible. Be concise and accurate."""


def _build_transcript_context(segments: List[Dict]) -> str:
    if not segments:
        return "No transcript available yet."
    lines = []
    for seg in segments[-100:]:  # Last 100 segments for context
        ts = seg.get("start_time", "")[:19].replace("T", " ") if seg.get("start_time") else ""
        speaker = seg.get("speaker_name", "Speaker")
        text = seg.get("source_text", "")
        lines.append(f"[{ts}] {speaker}: {text}")
    return "\n".join(lines)


async def ask_ai_chat(question: str, segments: List[Dict]) -> Dict[str, Any]:
    transcript_context = _build_transcript_context(segments)
    prompt = f"""Meeting transcript:\n{transcript_context}\n\nQuestion: {question}"""

    if settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY:
        return await _openai_chat(prompt, segments)
    elif settings.LLM_PROVIDER == "anthropic" and settings.ANTHROPIC_API_KEY:
        return await _anthropic_chat(prompt, segments)
    else:
        return _mock_chat(question, segments)


async def _openai_chat(prompt: str, segments: List[Dict]) -> Dict[str, Any]:
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        resp = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=512,
        )
        answer = resp.choices[0].message.content
        return {"answer": answer, "source_segments": segments[-5:], "has_context": bool(segments)}
    except Exception as e:
        logger.error(f"OpenAI error: {e}")
        return _mock_chat("", segments)


async def _anthropic_chat(prompt: str, segments: List[Dict]) -> Dict[str, Any]:
    try:
        import anthropic
        client = anthropic.AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)
        resp = await client.messages.create(
            model="claude-3-haiku-20240307",
            max_tokens=512,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
        )
        answer = resp.content[0].text
        return {"answer": answer, "source_segments": segments[-5:], "has_context": bool(segments)}
    except Exception as e:
        logger.error(f"Anthropic error: {e}")
        return _mock_chat("", segments)


def _mock_chat(question: str, segments: List[Dict]) -> Dict[str, Any]:
    if not segments:
        return {
            "answer": "No meeting transcript is available yet. The AI agent is still connecting or the meeting hasn't started.",
            "source_segments": [],
            "has_context": False,
        }
    speakers = list({s.get("speaker_name", "Speaker") for s in segments[-20:]})
    answer = (
        f"[DEMO MODE] Based on {len(segments)} transcript segments, the meeting so far has involved "
        f"{', '.join(speakers)}. To get real AI answers, configure OPENAI_API_KEY or ANTHROPIC_API_KEY "
        f"in your .env file."
    )
    return {"answer": answer, "source_segments": segments[-3:], "has_context": True}


async def generate_mom(segments: List[Dict]) -> Dict[str, Any]:
    transcript_text = _build_transcript_context(segments)
    prompt = f"""Analyze this meeting transcript and generate structured meeting minutes:

{transcript_text}

Return a JSON object with:
- summary: 2-3 sentence overview
- topics: list of discussion topics (strings)
- decisions: list of objects with {{decision, rationale, owner}}
- action_items: list of objects with {{title, owner, due_date, priority}}
"""

    if settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY:
        return await _openai_mom(prompt)
    elif settings.LLM_PROVIDER == "anthropic" and settings.ANTHROPIC_API_KEY:
        return await _anthropic_mom(prompt)
    else:
        return _mock_mom(segments)


async def _openai_mom(prompt: str) -> Dict[str, Any]:
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        resp = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            temperature=0.2,
        )
        return json.loads(resp.choices[0].message.content)
    except Exception as e:
        logger.error(f"OpenAI MoM error: {e}")
        return _mock_mom([])


async def _anthropic_mom(prompt: str) -> Dict[str, Any]:
    try:
        import anthropic
        client = anthropic.AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)
        resp = await client.messages.create(
            model="claude-3-haiku-20240307",
            max_tokens=1024,
            messages=[{"role": "user", "content": prompt}],
        )
        text = resp.content[0].text
        start = text.find("{")
        end = text.rfind("}") + 1
        return json.loads(text[start:end])
    except Exception as e:
        logger.error(f"Anthropic MoM error: {e}")
        return _mock_mom([])


def _mock_mom(segments: List[Dict]) -> Dict[str, Any]:
    speakers = list({s.get("speaker_name", "Speaker") for s in segments[-30:]}) or ["Team"]
    return {
        "summary": f"[DEMO] Meeting with {len(segments)} transcript segments involving {', '.join(speakers[:3])}. Configure LLM API key for real AI-generated minutes.",
        "topics": ["Project Status", "Technical Discussion", "Next Steps"],
        "decisions": [
            {"decision": "Continue current approach", "rationale": "Team consensus", "owner": speakers[0] if speakers else "TBD"},
        ],
        "action_items": [
            {"title": "Follow up on discussed items", "owner": "TBD", "due_date": "Next meeting", "priority": "medium"},
        ],
    }


async def generate_catchup_summary(segments: List[Dict]) -> Dict[str, Any]:
    transcript_text = _build_transcript_context(segments)
    prompt = f"""A meeting participant just reconnected after losing internet for a few minutes.
Summarize what they missed from this transcript excerpt:

{transcript_text}

Return JSON with:
- summary: 2-3 sentence quick recap
- topics: list of topics discussed
- decisions: list of key decisions made
- action_items: list of action items assigned
- speaker_timeline: list of {{speaker, from_time, to_time, summary}}
"""

    if settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY:
        return await _openai_catchup(prompt)
    elif settings.LLM_PROVIDER == "anthropic" and settings.ANTHROPIC_API_KEY:
        return await _anthropic_catchup(prompt)
    else:
        return _mock_catchup(segments)


async def _openai_catchup(prompt: str) -> Dict[str, Any]:
    try:
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        resp = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            temperature=0.3,
        )
        return json.loads(resp.choices[0].message.content)
    except Exception as e:
        logger.error(f"OpenAI catch-up error: {e}")
        return _mock_catchup([])


async def _anthropic_catchup(prompt: str) -> Dict[str, Any]:
    try:
        import anthropic
        client = anthropic.AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)
        resp = await client.messages.create(
            model="claude-3-haiku-20240307",
            max_tokens=1024,
            messages=[{"role": "user", "content": prompt}],
        )
        text = resp.content[0].text
        start = text.find("{")
        end = text.rfind("}") + 1
        return json.loads(text[start:end])
    except Exception as e:
        logger.error(f"Anthropic catch-up error: {e}")
        return _mock_catchup([])


def _mock_catchup(segments: List[Dict]) -> Dict[str, Any]:
    speakers = {}
    for s in segments:
        name = s.get("speaker_name", "Speaker")
        if name not in speakers:
            speakers[name] = {"texts": [], "start": s.get("start_time", ""), "end": s.get("end_time", "")}
        speakers[name]["texts"].append(s.get("source_text", ""))
        speakers[name]["end"] = s.get("end_time", "")

    timeline = []
    for name, data in list(speakers.items())[:5]:
        timeline.append({
            "speaker": name,
            "from_time": str(data["start"])[:19],
            "to_time": str(data["end"])[:19],
            "summary": f"{name} discussed {len(data['texts'])} points. " + (data["texts"][0][:80] + "..." if data["texts"] else ""),
        })

    return {
        "summary": f"[DEMO] While you were away, {len(segments)} segments were captured from {len(speakers)} speaker(s). Configure your LLM API key for real AI catch-up.",
        "topics": ["Ongoing discussion"],
        "decisions": [],
        "action_items": [],
        "speaker_timeline": timeline,
    }
