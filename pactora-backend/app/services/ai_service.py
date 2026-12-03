"""
AI Service — LLM-powered chat and MoM generation.
Supports OpenAI, Anthropic, and mock mode.
"""
import json
from typing import List, Dict, Any
from app.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)


SYSTEM_PROMPT = (
    "You are NEXMEET AI, a context-aware meeting assistant. "
    "Answer questions strictly based on the provided meeting transcript and authorized historical meeting context. "
    "When asked what was assigned to a specific participant/username (e.g. 'Harshit', 'Ravi', 'msi groupofficial'), "
    "list all tasks, responsibilities, deadlines, and key statements involving that person with exact timestamps. "
    "Never hallucinate decisions, owners, or deadlines. "
    "If information is missing from the transcript, clearly state that it was not mentioned in the meeting."
)

_STOP_WORDS = {
    "the", "a", "an", "is", "are", "was", "were", "what", "who", "when", "where",
    "why", "how", "did", "do", "does", "in", "on", "at", "to", "for", "of", "and",
    "or", "with", "about", "this", "that", "it", "we", "i", "you", "they", "be",
}


def _build_transcript_context(segments: List[Dict]) -> str:
    if not segments:
        return "No transcript available yet."
    lines = []
    for seg in segments[-150:]:
        ts = seg.get("start_time", "")[:19].replace("T", " ") if seg.get("start_time") else ""
        speaker = seg.get("speaker_name") or "Unknown speaker"
        text = seg.get("source_text", "")
        seq = seg.get("sequence_no", "")
        prefix = f"[#{seq} {ts}]" if seq != "" else f"[{ts}]"
        lines.append(f"{prefix} {speaker}: {text}")
    return "\n".join(lines)


def _find_relevant_segments(question: str, segments: List[Dict], top_k: int = 5) -> List[Dict]:
    if not segments:
        return []
    tokens = {
        t.strip("?.!,;:\"'()[]{}").lower()
        for t in (question or "").split()
    }
    keywords = {t for t in tokens if len(t) > 2 and t not in _STOP_WORDS}
    if not keywords:
        return segments[-top_k:]

    scored = []
    for idx, seg in enumerate(segments):
        haystack = f"{seg.get('speaker_name', '')} {seg.get('source_text', '')}".lower()
        hits = sum(1 for kw in keywords if kw in haystack)
        if hits > 0:
            scored.append((hits, idx, seg))

    if not scored:
        return segments[-min(3, len(segments)):]

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    top = [item[2] for item in scored[:top_k]]
    top.sort(key=lambda s: s.get("sequence_no", 0))
    return top


def _llm_config_error() -> str:
    provider = (settings.LLM_PROVIDER or "mock").strip().lower()
    if provider == "openai" and not (settings.OPENAI_API_KEY or "").strip():
        return "OPENAI_API_KEY is not configured in .env."
    if provider == "anthropic" and not (settings.ANTHROPIC_API_KEY or "").strip():
        return "ANTHROPIC_API_KEY is not configured in .env."
    if provider not in ("openai", "anthropic"):
        return (
            f"LLM_PROVIDER is set to '{provider}'. Configure LLM_PROVIDER=openai "
            "(with OPENAI_API_KEY) or LLM_PROVIDER=anthropic (with ANTHROPIC_API_KEY) in .env."
        )
    return ""


async def ask_ai_chat(
    question: str,
    segments: List[Dict],
    history: List[Dict[str, str]] | None = None,
    historical_context: str | None = None,
    meeting_title: str | None = None,
    response_language: str | None = None,
) -> Dict[str, Any]:
    if not segments and not (historical_context and historical_context.strip()):
        return {
            "answer": "No meeting transcript is available yet. Once participants speak, I can answer questions grounded in the transcript.",
            "source_segments": [],
            "has_context": False,
            "error": None,
        }

    cfg_err = _llm_config_error()
    if cfg_err:
        provider = (settings.LLM_PROVIDER or "mock").strip().lower()
        if provider == "mock" and segments:
            def _fmt_seg(s: Dict) -> str:
                ts = (s.get("start_time") or "")[11:19] or f"#{s.get('sequence_no', '')}"
                return f"• [{ts}] {s.get('speaker_name', 'Speaker')}: {s.get('source_text', '')}"

            speakers = list(dict.fromkeys((s.get("speaker_name") or "Speaker") for s in segments))
            q_lower = (question or "").lower()

            # Check if user is asking about a specific participant/username
            matched_speakers = []
            for sp in speakers:
                sp_low = sp.lower()
                parts = [p for p in sp_low.split() if len(p) >= 3]
                if sp_low in q_lower or any(p in q_lower for p in parts):
                    matched_speakers.append(sp)

            is_assignment_q = any(
                w in q_lower
                for w in ("assign", "assigned", "task", "work", "handle", "owner", "responsibility", "sign", "साइन", "असाइन", "काम", "kaam")
            )

            if matched_speakers:
                target_sp = matched_speakers[0]
                target_parts = [p for p in target_sp.lower().split() if len(p) >= 3]
                spoken_by = [s for s in segments if (s.get("speaker_name") or "").lower() == target_sp.lower()]
                mentioning = [
                    s for s in segments
                    if (s.get("speaker_name") or "").lower() != target_sp.lower()
                    and (
                        target_sp.lower() in (s.get("source_text") or "").lower()
                        or any(p in (s.get("source_text") or "").lower() for p in target_parts)
                    )
                ]
                task_keywords = ("assign", "will ", "complete", "handle", "work on", "responsible", "by ", "deadline", "task", "do ", "build", "fix", "check")
                combined = mentioning + spoken_by
                task_segs = [
                    s for s in combined
                    if any(k in (s.get("source_text") or "").lower() for k in task_keywords)
                ]

                sections = []
                if task_segs:
                    sections.append(f"Tasks / Assignments for {target_sp}:\n" + "\n".join(_fmt_seg(s) for s in task_segs[-8:]))
                elif is_assignment_q:
                    sections.append(f"No explicit task assignment was mentioned for {target_sp} in the captured transcript.")
                if spoken_by:
                    sections.append(f"What {target_sp} said ({len(spoken_by)} segments):\n" + "\n".join(_fmt_seg(s) for s in spoken_by[-6:]))

                relevant = (task_segs or spoken_by or mentioning)[-5:]
                answer = "\n\n".join(sections) if sections else f"No transcript segments found for {target_sp}."
                return {
                    "answer": answer,
                    "source_segments": relevant,
                    "has_context": True,
                    "error": None,
                }

            relevant = _find_relevant_segments(question, segments, top_k=5)
            if any(w in q_lower for w in ("summarize", "summary", "missed", "recap", "overview")):
                bullets = "\n".join(_fmt_seg(s) for s in segments[-5:])
                answer = (
                    f"Meeting transcript summary ({len(segments)} segments from {', '.join(speakers[:5])}):\n"
                    f"{bullets}"
                )
            else:
                bullets = "\n".join(_fmt_seg(s) for s in relevant)
                answer = f"Based on the captured transcript:\n{bullets}"
            return {
                "answer": answer,
                "source_segments": relevant,
                "has_context": True,
                "error": None,
            }
        return {
            "answer": f"AI Assistant is not configured for live LLM responses: {cfg_err}",
            "source_segments": [],
            "has_context": False,
            "error": cfg_err,
        }

    transcript_context = _build_transcript_context(segments)
    context_parts = []
    if meeting_title:
        context_parts.append(f"Current meeting: {meeting_title}")
    context_parts.append(f"Current meeting transcript:\n{transcript_context}")
    if historical_context and historical_context.strip():
        context_parts.append(f"Authorized previous meetings context:\n{historical_context.strip()}")
    if response_language and response_language.strip():
        from app.services.translation_service import LANGUAGE_NAMES, normalize_lang_code
        rl = normalize_lang_code(response_language)
        rl_name = LANGUAGE_NAMES.get(rl, rl)
        context_parts.append(
            f"Preferred response language: {rl_name} ({rl}). Answer the user in {rl_name} while preserving exact speaker names, timestamps, and facts from the transcript."
        )
    context_parts.append(f"User question: {question}")
    user_prompt = "\n\n".join(context_parts)

    relevant = _find_relevant_segments(question, segments)

    provider = (settings.LLM_PROVIDER or "").strip().lower()
    if provider == "openai":
        return await _openai_chat(user_prompt, relevant, history or [], has_ctx=bool(segments or historical_context))
    return await _anthropic_chat(user_prompt, relevant, history or [], has_ctx=bool(segments or historical_context))


async def _openai_chat(
    prompt: str,
    relevant_segments: List[Dict],
    history: List[Dict[str, str]],
    has_ctx: bool,
) -> Dict[str, Any]:
    try:
        import httpx
        messages: List[Dict[str, str]] = [{"role": "system", "content": SYSTEM_PROMPT}]
        for turn in history[-10:]:
            role = turn.get("role")
            content = (turn.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": prompt})

        model = (settings.LLM_MODEL or "").strip() or "gpt-4o-mini"
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.OPENAI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": messages,
                    "temperature": 0.2,
                    "max_tokens": 700,
                },
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
        answer = ((data.get("choices") or [{}])[0].get("message", {}).get("content") or "").strip()
        if not answer:
            raise ValueError("OpenAI returned an empty response")
        return {
            "answer": answer,
            "source_segments": relevant_segments,
            "has_context": has_ctx,
            "error": None,
        }
    except Exception as e:
        logger.error(f"OpenAI chat error: {e}")
        return {
            "answer": f"Failed to get AI response from OpenAI: {str(e)}",
            "source_segments": [],
            "has_context": False,
            "error": f"OpenAI error: {str(e)}",
        }


async def _anthropic_chat(
    prompt: str,
    relevant_segments: List[Dict],
    history: List[Dict[str, str]],
    has_ctx: bool,
) -> Dict[str, Any]:
    try:
        import httpx
        messages: List[Dict[str, str]] = []
        for turn in history[-10:]:
            role = turn.get("role")
            content = (turn.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": prompt})

        model = (settings.LLM_MODEL or "").strip() or "claude-3-5-haiku-latest"
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.ANTHROPIC_API_KEY,
                    "anthropic-version": "2023-06-01",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 700,
                    "system": SYSTEM_PROMPT,
                    "messages": messages,
                },
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
        answer = ((data.get("content") or [{}])[0].get("text") or "").strip()
        if not answer:
            raise ValueError("Anthropic returned an empty response")
        return {
            "answer": answer,
            "source_segments": relevant_segments,
            "has_context": has_ctx,
            "error": None,
        }
    except Exception as e:
        logger.error(f"Anthropic chat error: {e}")
        return {
            "answer": f"Failed to get AI response from Anthropic: {str(e)}",
            "source_segments": [],
            "has_context": False,
            "error": f"Anthropic error: {str(e)}",
        }


async def generate_mom(segments: List[Dict]) -> Dict[str, Any]:
    if not segments:
        return {
            "summary": "No transcript segments were recorded for this meeting.",
            "topics": [],
            "decisions": [],
            "action_items": [],
        }

    cfg_err = _llm_config_error()
    if cfg_err:
        return {
            "summary": f"Summary unavailable: {cfg_err}",
            "topics": [],
            "decisions": [],
            "action_items": [],
        }

    transcript_text = _build_transcript_context(segments)
    prompt = f"""Analyze this meeting transcript and generate structured meeting minutes strictly from what was actually said.
Never fabricate or guess missing owners, deadlines, or decisions. If an owner or due_date was not stated in the transcript, set it to null.

{transcript_text}

Return a JSON object with:
- summary: 2-3 sentence factual overview
- topics: list of discussion topics (strings)
- decisions: list of objects with {{decision, rationale, owner}} (only decisions actually made)
- action_items: list of objects with {{title, owner, due_date, priority}} (only tasks actually stated)
"""

    provider = (settings.LLM_PROVIDER or "").strip().lower()
    if provider == "openai":
        return await _openai_mom(prompt)
    return await _anthropic_mom(prompt)


async def _openai_mom(prompt: str) -> Dict[str, Any]:
    try:
        import httpx
        model = (settings.LLM_MODEL or "").strip() or "gpt-4o-mini"
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.OPENAI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                },
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
        return json.loads(data["choices"][0]["message"]["content"])
    except Exception as e:
        logger.error(f"OpenAI MoM error: {e}")
        return {
            "summary": f"Failed to generate AI meeting summary: {str(e)}",
            "topics": [],
            "decisions": [],
            "action_items": [],
        }


async def _anthropic_mom(prompt: str) -> Dict[str, Any]:
    try:
        import httpx
        model = (settings.LLM_MODEL or "").strip() or "claude-3-5-haiku-latest"
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": settings.ANTHROPIC_API_KEY,
                    "anthropic-version": "2023-06-01",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 1024,
                    "system": SYSTEM_PROMPT,
                    "messages": [{"role": "user", "content": prompt}],
                },
                timeout=30,
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["content"][0]["text"]
        start = text.find("{")
        end = text.rfind("}") + 1
        return json.loads(text[start:end])
    except Exception as e:
        logger.error(f"Anthropic MoM error: {e}")
        return {
            "summary": f"Failed to generate AI meeting summary: {str(e)}",
            "topics": [],
            "decisions": [],
            "action_items": [],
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
