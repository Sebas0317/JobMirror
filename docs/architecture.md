# Architecture Overview

**JobMirror** uses a **local-first, parallel streaming pipeline** designed to surface fresh Colombian job postings in seconds while keeping all personal data and feedback in a local SQLite database.

```text
Adapters (7 parallel) ──▶ Normalizer ──▶ SkillExtractor ──▶ Scoring & Risk
                                                                 │
                                                                 ▼
React Live UI (SSE) ◀── Express REST + /api/events ◀── Prisma / SQLite
```

## Core Layers

### 1. Adapters (`src/adapters/`)
Every job board extends [`BaseAdapter`](../src/adapters/BaseAdapter.ts), which provides:
- Random User-Agent rotation + exponential backoff retries on HTTP `429` / `5xx`.
- Concurrency limiting (`p-limit`) for detail-page fetches.
- `knownUrls` deduplication so live polling skips already-stored vacancies and only enriches brand-new listings.
- Per-vacancy streaming callback (`onVacancy`) so results reach SQLite and the UI immediately.

Active adapters registered in `src/adapters/index.ts`:
`computrabajo`, `elempleo`, `magneto`, `getonbrd`, `michaelpage`, `talent`, `ajg`, `linkedin`, `google_jobs`.

### 2. Core Pipeline (`src/core/`)
- `normalizer.ts`: Converts raw adapter payloads into canonical `Vacancy` records with validated dates.
- `skillExtractor.ts`: Matches canonical skills from `resources/skillSynonyms.json` (43+ multi-role skills).
- `riskAnalyzer.ts`: Detects missing mandatory skills and seniority mismatches.
- `scoringEngine.ts`: Produces a 0–100 score and detailed breakdown.
- `recommendationEngine.ts`: Classifies `matchType` (`directa`, `transferible`, `baja_relacion`), `recommendation` (`APLICAR`, `PREPARAR`, `REVISAR`, `IGNORAR`), and `careerPath` using `config/match-rules.json` + the user's `targetRoles`.
- `scheduler.ts`: Orchestrates parallel adapter execution, per-source cooldowns (`minIntervalMinutes`), instant persistence (updating existing URLs in place to preserve `Feedback`), and `rescoreAllVacancies()`.

### 3. Persistence (`src/db/`)
Prisma ORM + SQLite (`src/db/schema.prisma`) with a shared client singleton (`src/db/prisma.ts`). Models: `Profile`, `Vacancy`, and `Feedback` (`onDelete: Cascade`).

### 4. API & Real-Time Streaming (`src/server.ts`)
- `GET /api/events` — Server-Sent Events stream emitting `connected`, `scan:start`, `vacancy:new`, `scan:source`, `scan:complete`, and `vacancies:rescored`.
- `GET /api/vacancies` & `GET /api/vacancies/:id` — Returns vacancies enriched with server-computed `matchType`, `recommendation`, and `careerPath`.
- `GET /api/profile`, `POST /api/profile/upload`, `POST /api/profile/save` — CV upload/parsing and automatic rescoring.
- `POST /api/scan` & `GET /api/scan/status` — Manual scan trigger and status.
- `GET/PATCH /api/feedback/:vacancyId` — Application tracking (`PENDING`, `INTERESTED`, `APPLIED`, `DISCARDED`) and notes.

### 5. Interfaces
- **Web UI (`web/`)**: React 18 + Vite 5 + strict TypeScript (`Dashboard`, `VacancyDetail`, `Profile`, `ProfileUpload`), subscribed live to `/api/events`.
- **CLI (`src/cli/`)**: Terminal commands (`scan`, `today`, `feed`, `analyze`, `profile`, `sources`, `feedback`, `stats`) and `npm run cv:sync`.
