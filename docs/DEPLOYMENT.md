# PACTORA — Deployment Guide

## Quick Start (Development)

### Prerequisites
- Node.js 18+
- Python 3.11+
- Docker & Docker Compose (for PostgreSQL + Redis)

### 1. Start Infrastructure
```bash
docker-compose up postgres redis -d
```

### 2. Backend Setup
```bash
cd pactora-backend
cp .env.example .env
# Edit .env with your API keys (or leave as-is for demo mode)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup
```bash
cd pactora-frontend
cp .env.local.example .env.local
npm install
npm run dev
```

### 4. Access
- Frontend: http://localhost:3000
- Backend API: http://localhost:8000
- API Docs: http://localhost:8000/docs

---

## Production Deployment (Docker Compose)

```bash
# Copy and configure env files
cp pactora-backend/.env.example pactora-backend/.env
# Edit with real credentials

# Build and run all services
docker-compose up -d --build

# Check logs
docker-compose logs -f backend
```

---

## Environment Variables Summary

See `pactora-backend/.env.example` for the full list.

Key variables:
- `DATABASE_URL` — PostgreSQL connection
- `REDIS_URL` — Redis connection
- `SECRET_KEY` — JWT signing key (change in production!)
- `LLM_PROVIDER` — openai | anthropic | mock
- `STT_PROVIDER` — deepgram | whisper | mock
- `TRANSLATION_PROVIDER` — deepl | google | mock
- `MEETING_PROVIDER` — zoom | google_meet | teams | mock

---

## Running Tests

```bash
cd pactora-backend
pytest tests/ -v
```

---

## API Documentation

FastAPI auto-generates interactive docs at:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
