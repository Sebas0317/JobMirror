# JobMirror CLI, Config & API Reference

## CLI Commands (`node src/cli/index.ts <cmd>`)

| Command | Flags | Output |
| :--- | :--- | :--- |
| `scan` | `--json` | `{ total, newCount, bySource, errors, elapsedSec }` |
| `today` | `--json` | `{ profile, searchMode, showingFallback, count, vacancies[] }` |
| `feed [source]` | `--json` | `{ total, filter, vacancies[] }` |
| `analyze <id>` | `--json` | `{ vacancy, analysis: { matchType, recommendation, careerPath, matchedSkills, missingSkills, searchMode }, feedback }` |
| `stats` | `--json` | `{ profile, totalVacancies, averageScore, totalFeedbacks, bySource, feedbacksByStatus }` |
| `profile show` | — | Displays active profile from SQLite |
| `profile upload <pdf>` | — | Parses and saves CV into SQLite |
| `sources list\|enable\|disable` | — | Reads/updates `config/sources.json` |
| `feedback <id> <status>` | — | Updates status (`INTERESTED`, `APPLIED`, `DISCARDED`) |

## Key Config Files

- `config/sources.json`: Enable/disable sources (`computrabajo`, `elempleo`, `magneto`, `getonbrd`, `michaelpage`, `talent`, `google_jobs`), city, keywords, pages, `maxAgeDays`, and per-source `minIntervalMinutes`.
- `config/match-rules.json`: Configurable `directaKeywords` and `transferibleKeywords`.
- `config/search-profile.json`: Local fallback profile synced by `npm run cv:sync`.
- `resources/skillSynonyms.json`: Canonical multi-role skill taxonomy (43+ skills).

## REST & Live SSE API (`http://localhost:3000`)

- `GET /api/events` — Server-Sent Events stream (`connected`, `scan:start`, `vacancy:new`, `scan:source`, `scan:complete`, `vacancies:rescored`).
- `GET /api/vacancies` — All vacancies enriched with `matchType`, `recommendation`, and `careerPath`.
- `GET /api/vacancies/:id` — Single vacancy detail + feedback records.
- `POST /api/scan` — Triggers immediate parallel scan.
- `GET /api/scan/status` — Current scan state and connected SSE client count.
- `GET /api/profile`, `POST /api/profile/upload`, `POST /api/profile/save` — Profile management (saving triggers automatic rescoring).
- `GET/PATCH /api/feedback/:vacancyId` — Read/update feedback status and notes.
