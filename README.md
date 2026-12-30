# MBCT Marine Biodiversity Conservation Platform

Full-stack marine biodiversity showcase, authenticated bulk media library, and bilingual (English & Tamil) AI knowledge assistant built for Azure Static Web Apps and Azure Functions.

## Architecture

- **`services/mbct-web/`** — Strict TypeScript + React + Vite SPA hosted via Azure Static Web Apps (`public/staticwebapp.config.json`).
  - `src/pages/`: `HomePage`, `MediaLibraryPage`, `AIAssistantPage`
  - `src/components/`: Reusable UI primitives, `AppHeader`, `SiteFooter`, `ErrorBoundary`
  - `src/services/api.ts`: Typed API client
  - `src/utils/format.ts`: Pure formatting, URL safety (`isSafeHttpUrl`), and Tamil/English detection helpers
- **`services/mbct-api/`** — Python Azure Functions v2 API:
  - `function_app.py`: HTTP triggers (`/api/health`, `/api/media`, `/api/media/bulk`, `/api/media/thumbnail`, `/api/ai/chat`) with `X-Request-Id` correlation headers, latency logging, and EasyAuth `x-ms-client-principal` enforcement on mutating endpoints.
  - `db.py`: Thread-safe `ThreadedConnectionPool` with connection and statement timeouts.
  - `media_service.py`: Bulk upload orchestration (parallel Cloudinary uploads + compensating cleanup on PostgreSQL failure), pagination, metadata/URL validation, and thumbnail management.
  - `ai_service.py`: Bilingual English/Tamil marine biodiversity assistant via Groq or OpenAI with request validation and timeouts.

## Environment Variables

Copy `.env.example` to `.env` at the repository root and configure:

- `DATABASE_URL` — PostgreSQL connection string
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloudinary media storage
- `GROQ_API_KEY` (or `OPENAI_API_KEY`) — AI assistant provider key

## Local Development

```bash
# 1. Start the frontend + SWA proxy + Azure Functions API together
cd services/mbct-web
npm run dev:connected
```

Or run services individually:
- Frontend: `cd services/mbct-web && npm run dev` (`http://localhost:5176`)
- Backend: `cd services/mbct-api && func start --cors * --port 7071` (`http://127.0.0.1:7071`)
  password
  username :admin
password:Mbct@Admin2026!
## Testing & Verification

```bash
# Backend unit tests (from services/mbct-api)
python -m unittest discover -s tests -v

# Frontend unit tests & strict TypeScript build (from services/mbct-web)
npm test
npm run build
```
