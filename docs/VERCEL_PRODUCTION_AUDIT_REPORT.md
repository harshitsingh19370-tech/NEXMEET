# NEXMEET – Vercel Production Audit & Stabilization Report

## 1. Repository Findings
- **Web Frontend (`pactora-frontend/`)**: Next.js 16.4.6 + React + TypeScript + Tailwind CSS. Built and type-checked cleanly (`npx tsc --noEmit`, `npm run build`).
- **Backend (`pactora-backend/`)**: Python FastAPI (`v2.1.0`) + SQLAlchemy 2.0 + Alembic + MCP Server/Client + WebSockets + Redis rate limiter + Firebase Admin + Recall.ai + Vachana/ElevenLabs/OpenAI.
- **Mobile (`nexmeet-mobile/`)**: React Native + Expo SDK 52 (`npx tsc --noEmit` and Android/iOS Hermes exports pass).
- **CI/CD**: `.github/workflows/ci-cd.yml` runs `backend-tests`, `frontend-build`, `mobile-checks`, `docker-build`, and manual `deploy-production` approval gate.

## 2. All Identified Deployment Risks
1. Vercel Serverless Functions are stateless and ephemeral: local `./recordings`, `./logs`, and `/tmp/nexmeet.db` are non-persistent.
2. Vercel Functions do not support persistent WebSockets (`/ws/meetings/{id}`, `/ws/workspaces/{id}/chat`) or post-response background tasks (`asyncio.create_task`, `ThreadPoolExecutor`).
3. Unbounded `mcp>=1.2.0` caused SDK API mismatch on Vercel (`streamablehttp_client` vs `streamable_http_client`).
4. `email-validator` was missing from `pactora-backend/requirements.txt` despite `EmailStr` usage.
5. `AuditEvent.metadata` triggered SQLAlchemy Declarative API `InvalidRequestError` on Vercel.
6. `pytesseract` in `requirements.txt` depends on the OS `tesseract-ocr` binary (not present on Vercel Python runtime; not imported at startup).

## 3. Confirmed Runtime Root Causes (Historical Vercel 500s)
1. **`sqlalchemy.exc.InvalidRequestError`**: `AuditEvent.metadata` conflicted with SQLAlchemy Declarative `Base.metadata`. Fixed by renaming the ORM attribute to `event_metadata = mapped_column("metadata", JSON, default={})` while keeping the physical DB column `"metadata"`.
2. **`ModuleNotFoundError: No module named 'email_validator'`**: Fixed by adding `email-validator>=2.2.0` to `pactora-backend/requirements.txt`.
3. **`ImportError: cannot import name 'streamable_http_client' from 'mcp.client.streamable_http'`**: Fixed by pinning `mcp>=2.3.0,<3.0.0` in `requirements.txt` and adding a v1/v2 compatibility shim in `app/mcp_client/manager.py`.
4. **Startup `RuntimeError` on missing production env vars**: `lifespan()` crashed before `/health` could respond. Hardened `main.py` on `VERCEL` to record `config_errors` and report `status: "degraded"` on `/health` without exposing secrets.

## 4. Dependency Changes
- `pactora-backend/requirements.txt`:
  - Added `email-validator>=2.2.0`
  - Pinned `mcp>=2.3.0,<3.0.0` (was `mcp>=1.2.0`)
  - Added `firebase-admin>=6.0.0`
- `pactora-backend/.python-version`: Added `3.12`.

## 5. MCP Compatibility Result
- **PASS**: Installed SDK `mcp==2.3.0` exports `streamable_http_client` and `MCPServer`.
- `from app.mcp_client.manager import EXTERNAL_PROVIDER_CATALOG` → **PASS** (`5` catalog providers).
- `_open_streamable_http` supports both `mcp 2.x` (`streamable_http_client`) and `mcp 1.x` (`streamablehttp_client`) without crashing `app.main` at import time.

## 6. FastAPI Import Result
- **PASS**: `from app.main import app` and `sqlalchemy.orm.configure_mappers()` succeed with exit code `0` (`115` OpenAPI routes registered).

## 7. Database Readiness & 8. PostgreSQL / Redis Requirements
- **Local Development**: `sqlite+aiosqlite` (`pactora_local.db`) — **PASS**.
- **Production PostgreSQL**: **BLOCKED (External Infrastructure)** — No managed PostgreSQL instance is provisioned locally; `APP_ENV=production` explicitly rejects `sqlite` and `localhost` `DATABASE_URL` values.
- **Redis**: **NOT RUNNING LOCALLY (Local Fallback Active)** — Local dev uses in-memory `degraded_fallback`; production requires managed Redis (`REDIS_URL`) with `RATE_LIMIT_REDIS_FAILURE_MODE_AUTH=fail_closed` and `RATE_LIMIT_REDIS_FAILURE_MODE_AI=fail_closed`.

## 9. MongoDB Status
- **BLOCKED (External Network Access)** — `cluster0.vpocfim.mongodb.net` rejects TLS handshake (`tlsv1 alert internal error`) from the current IP. TLS certificate verification (`certifi.where()`) remains enabled. Bounded timeouts (`2.5s`/`5s`) and local DLQ fallback (`mongo_sync_dlq.jsonl`) are active so API startup and `/health` are non-blocking.

## 10. WebSocket, 11. Background Worker & 12. Recording Storage Decisions
- **Classification**:
  - **Safe for Vercel Functions**: Stateless REST endpoints (auth, workspaces, meetings CRUD, MoM, AI Copilot REST, `/health`).
  - **Requires Persistent Backend Host (Render / Railway / Fly.io / Cloud Run)**:
    - WebSockets (`/ws/meetings/{meeting_id}`, `/ws/workspaces/{workspace_id}/chat`)
    - Background `asyncio.create_task` jobs (`run_agent`, `_bg_sync_recording`, `_maybe_broadcast_suggestions`, moderation alerts, `ThreadPoolExecutor` MongoDB sync)
    - Durable recording storage (replace local `./recordings` with S3/R2/GCS object storage in production).
- **Recommended Production Topology**: Host **Next.js (`pactora-frontend/`) on Vercel** and **FastAPI (`pactora-backend/`) on a persistent container host** with HTTPS + WSS.

## 13. Security Findings
- `firebase-service-account.json`, `.env`, `.env.local`, and `pactora_local.db` are gitignored and untracked (`git ls-files` empty).
- Production config rejects weak `SECRET_KEY`, `sqlite`/`localhost` `DATABASE_URL`, wildcard `CORS_ORIGINS`, `fail_open`/`local_fallback` auth/AI rate limiting, and `MEETING_PROVIDER=mock`.
- **Action Required**: Rotate the Firebase service account private key in Firebase Console before production launch.

## 14. Exact Files Modified / Added (Audit & Stabilization)
- `pactora-backend/.python-version` *(added: `3.12`)*
- `pactora-backend/requirements.txt` *(added `email-validator>=2.2.0`, `firebase-admin>=6.0.0`, pinned `mcp>=2.3.0,<3.0.0`)*
- `pactora-backend/app/mcp_client/manager.py` *(added `_open_streamable_http` compatibility shim)*
- `pactora-backend/app/scripts/verify_vercel_readiness.py` *(added automated pre-deployment check)*
- `.github/workflows/ci-cd.yml` *(added `verify_vercel_readiness.py` step)*
- Previously committed in `74721cc`: `AuditEvent.event_metadata` across 15 backend files, `api/index.py`, `vercel.json`, `database.py`, `main.py`, `config.py`, `mongo_sync_service.py`, `team_chat_routes.py`.

## 15. Test Commands & Results
- `python app/scripts/verify_vercel_readiness.py` → **PASS**
- `python -c "from app.main import app; print('FASTAPI IMPORT SUCCESS')"` → **PASS**
- `python -m compileall -q app` → **PASS**
- `python tests/test_launch_v1_1.py` → **PASS** (3/3 groups)
- `python tests/test_multitenant_security.py` → **PASS** (10/10 groups)
- `pactora-frontend` `npx tsc --noEmit` → **PASS**
- `nexmeet-mobile` `npx tsc --noEmit` → **PASS**
- `tests/test_mcp_e2e.py` → **FAIL** (line 29: unauth `/mcp` returned `403` vs expected `401`)
- Live public Vercel endpoint → **NOT TESTED** (latest `requirements.txt` + `manager.py` fixes not yet pushed to `main`)

## 16. Required Vercel & 17. Backend Hosting Settings
- **Frontend Vercel Project**: Root Directory = `pactora-frontend`, Framework = Next.js, `NEXT_PUBLIC_API_URL=https://<backend-domain>`, `NEXT_PUBLIC_WS_URL=wss://<backend-domain>`, `NEXT_PUBLIC_FIREBASE_*`.
- **Backend Host (Persistent Container recommended; or Vercel Root Directory = `pactora-backend`)**: Python `3.12`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

## 18. Missing Environment Variables (Production Checklist)
`APP_ENV=production`, `SECRET_KEY` (>=32 chars), `DATABASE_URL` (`postgresql+asyncpg://...`), `REDIS_URL`, `RATE_LIMIT_REDIS_FAILURE_MODE_AUTH=fail_closed`, `RATE_LIMIT_REDIS_FAILURE_MODE_AI=fail_closed`, `CORS_ORIGINS` (explicit `https://` origin), `MEETING_PROVIDER=recall`, `RECALL_API_KEY`, `RECALL_WEBHOOK_SECRET`, `PUBLIC_WEBHOOK_BASE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `SUPER_ADMIN_EMAILS`, `OPENAI_API_KEY`, `VACHANA_API_KEY`, `GOOGLE_TRANSLATE_API_KEY` (or `DEEPL_API_KEY`), `MONGODB_URI`.

## 19. Remaining External Blockers
1. Push latest fixes (`requirements.txt`, `manager.py`, `.python-version`, `verify_vercel_readiness.py`) to `main` and redeploy.
2. Provision managed **PostgreSQL** and **Redis** and configure production env vars.
3. Whitelist backend outbound IP in **MongoDB Atlas Network Access**.
4. Top up **Recall.ai** credits (`402 insufficient_credit_balance`) and configure paid Translation API key (`429` on public GTX).
5. Rotate **Firebase** service account private key before production launch.

## 20. Step-by-Step Deployment Instructions
1. Run `PYTHONPATH=. python app/scripts/verify_vercel_readiness.py` inside `pactora-backend/`.
2. Commit and push to `main`:
   ```powershell
   git add pactora-backend/requirements.txt pactora-backend/app/mcp_client/manager.py pactora-backend/.python-version pactora-backend/app/scripts/verify_vercel_readiness.py .github/workflows/ci-cd.yml docs/VERCEL_PRODUCTION_AUDIT_REPORT.md
   git commit -m "fix(deploy): complete Vercel dependency audit, MCP shim, and pre-deploy checks"
   git push origin main
   ```
3. Deploy `pactora-backend` to your persistent container host (or redeploy on Vercel with Root Directory `pactora-backend`) with all production env vars set.
4. Verify `GET https://<backend-domain>/health` returns `200 OK` (`database.connected: true`, `config_valid: true`) and test `POST /api/auth/login`.
5. Deploy `pactora-frontend` on Vercel (Root Directory `pactora-frontend`) pointing to `https://<backend-domain>` and `wss://<backend-domain>`.
