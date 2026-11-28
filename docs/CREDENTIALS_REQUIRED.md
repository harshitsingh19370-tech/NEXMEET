# PACTORA — External Credentials Required

This document lists all external service credentials needed for full PACTORA functionality.

## Current State

All services run in **DEMO / MOCK MODE** by default.
Features are fully functional with simulated data. Add real credentials to enable production integrations.

---

## 1. Meeting Provider (Choose one for MVP)

### Option A: Zoom Bot
```
ZOOM_CLIENT_ID=        # From Zoom Marketplace App
ZOOM_CLIENT_SECRET=    # From Zoom Marketplace App
ZOOM_BOT_TOKEN=        # Bot User access token
```
- Requires: Zoom Marketplace App, Bot permissions, host admission
- Docs: https://developers.zoom.us/docs/meeting-sdk/

### Option B: Google Meet (via Google Meet API)
```
GOOGLE_MEET_CREDENTIALS=  # Path to service account JSON
```
- Requires: Google Workspace subscription, Meet API enabled, Space permissions
- Docs: https://developers.google.com/meet/api

### Option C: Microsoft Teams Bot
```
TEAMS_BOT_ID=
TEAMS_BOT_PASSWORD=
```
- Requires: Azure Bot Service registration, Teams app deployment
- Docs: https://learn.microsoft.com/en-us/microsoftteams/platform/bots/

> **Note:** A meeting URL alone does not guarantee bot access. Provider-specific OAuth apps,
> admin approval, host admission, and paid API tiers may be required.

---

## 2. Speech-to-Text (STT)

### Deepgram (Recommended)
```
DEEPGRAM_API_KEY=   # From console.deepgram.com
STT_PROVIDER=deepgram
```
- Supports: Real-time streaming, Hindi, Tamil, 30+ languages, speaker diarization
- Free tier: 200 hours/month

### OpenAI Whisper (Self-hosted or via API)
```
STT_PROVIDER=whisper
```
- Run: `pip install openai-whisper` for local inference
- Or use OpenAI's transcription API with OPENAI_API_KEY

---

## 3. Translation

### DeepL (Recommended — best quality)
```
DEEPL_API_KEY=        # From deepl.com/pro-api
TRANSLATION_PROVIDER=deepl
```
- Free tier: 500,000 characters/month

### Google Cloud Translate
```
GOOGLE_TRANSLATE_KEY=
TRANSLATION_PROVIDER=google
```

### LibreTranslate (Free, self-hosted)
- No API key required for self-hosted
- `TRANSLATION_PROVIDER=libretranslate`

---

## 4. AI / LLM (Chat + MoM Generation)

### OpenAI (Recommended)
```
OPENAI_API_KEY=sk-...
LLM_PROVIDER=openai
```

### Anthropic
```
ANTHROPIC_API_KEY=sk-ant-...
LLM_PROVIDER=anthropic
```

### Google Gemini
```
GEMINI_API_KEY=...
LLM_PROVIDER=gemini
```

---

## 5. Database (Required for production)

```
DATABASE_URL=postgresql+asyncpg://user:password@host:5432/dbname
```
- Local dev: Use `docker-compose up postgres` (included)

---

## 6. Redis (Required for production)

```
REDIS_URL=redis://host:6379/0
```
- Local dev: Use `docker-compose up redis` (included)

---

## Demo Mode Features (No credentials needed)

| Feature | Demo Behavior |
|---------|--------------|
| AI Meeting Agent | Streams pre-scripted 20-line conversation with 4 speakers |
| STT | Transcript comes from scripted mock dialogue |
| Translation | Wraps text with language tag: `[Hindi] original text` |
| AI Chat | Returns count-based response with LLM provider info |
| MoM | Generates template summary with mock decisions |
| Meeting Continuity | Fully functional — disconnect/reconnect with real sequence buffers |
| Catch-up | Real AI summarization of buffered mock transcript |
