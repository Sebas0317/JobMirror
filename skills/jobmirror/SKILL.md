---
name: jobmirror
description: >-
  Real-time Colombian & LATAM job intelligence skill powered by JobMirror.
  Use when the user asks to scan live job boards in Colombia (Computrabajo,
  Elempleo, Magneto365, Get on Board, Michael Page, Talent.com, Google Jobs),
  compare today's vacancies against their PDF CV, rank job matches, analyze
  skill gaps for a specific posting, or track application status (INTERESTED,
  APPLIED, DISCARDED).
---

# JobMirror — Real-Time Colombia Job Intelligence Skill

This skill lets any AI coding agent (Claude Code, Cursor, Codex, Antigravity, OpenCode) operate **JobMirror** locally via its structured `--json` CLI and REST/SSE API to discover, score, analyze, and track live vacancies in Colombia and LATAM.

---

## Prerequisites Check

Before running commands, ensure you are inside the JobMirror repository root and that dependencies and the SQLite database exist:

```bash
# First-time setup (only if node_modules or data/jobmonitor.db is missing)
npm install
npx prisma db push
```

> Always prefer `node src/cli/index.ts <command> --json` (Node.js ≥ 20 runs `.ts` natively) or `npx ts-node src/cli/index.ts <command> --json`.

---

## Core Workflows

### 1. Sync the User's PDF CV (Personalize Scoring)

If the user provides a PDF resume path (or places their PDF inside `cv/`):

```bash
npm run cv:sync -- "/path/to/cv.pdf"
# Or auto-detects the PDF placed in ./cv/
npm run cv:sync
```

This extracts name, seniority, experience, skills, target roles, and locations, updates SQLite + `config/search-profile.json`, and **automatically rescores** all existing vacancies.

To inspect the current active profile:

```bash
node src/cli/index.ts profile show
```

### 2. Scan Live Colombian Job Boards

Run all enabled sources in parallel (Computrabajo, Elempleo, Magneto365, Get on Board, Michael Page Colombia, Talent.com Colombia, Arthur J. Gallagher, LinkedIn public guest, and Google Jobs via SerpApi):

```bash
node src/cli/index.ts scan --json
```

Manage enabled sources in `config/sources.json` or via CLI:

```bash
node src/cli/index.ts sources list
node src/cli/index.ts sources enable <source>
node src/cli/index.ts sources disable <source>
```

### 3. Get Today's Top Ranked Matches

Fetch the best matches from the last 24 hours (with automatic fallback to overall top matches if none in the last 24h):

```bash
node src/cli/index.ts today --json
```

Or browse the latest chronological feed (optionally filtered by source):

```bash
node src/cli/index.ts feed --json
node src/cli/index.ts feed computrabajo --json
node src/cli/index.ts feed getonbrd --json
```

### 4. Deep-Dive a Specific Vacancy (Skill Match & Gaps)

When the user asks *"should I apply to #42?"* or *"analyze this role against my CV"*:

```bash
node src/cli/index.ts analyze 42 --json
```

Use the returned `analysis` (`matchType`, `recommendation`, `matchedSkills`, `missingSkills`, `careerPath`) plus `vacancy.description` to give a concrete apply/prepare recommendation and tailored interview or CV advice.

### 5. Track Applications & Check Stats

```bash
node src/cli/index.ts feedback 42 INTERESTED
node src/cli/index.ts feedback 42 APPLIED
node src/cli/index.ts feedback 42 DISCARDED
node src/cli/index.ts stats --json
```

### 6. Start Real-Time Live Dashboard (Optional)

If the user wants the live browser UI with instant Server-Sent Events (`GET /api/events`) and 5-minute background scanning:

```bash
npm run server    # Express API + SSE on http://localhost:3000
npm run dev:web   # React + Vite UI on http://localhost:5173
```

---

## Response Presentation Guidelines

When reporting scan or match results back to the user:

1. Present a concise Markdown table sorted by `score` descending with: **ID**, **Vacante**, **Empresa**, **Fuente**, **Salario**, **Score**, **Tipo** (`Directa` / `Transferible`), **Recomendación** (`APLICAR` / `PREPARAR` / `REVISAR`), and clickable link.
2. Highlight the top 3 `APLICAR` or `PREPARAR` opportunities with their **fortalezas** (matched skills) and **brechas** (missing skills) so the user can act immediately.
3. Ask whether they want a deep analysis (`analyze <id>`), CV tailoring tips, or to mark any vacancy as `INTERESTED` / `APPLIED` / `DISCARDED`.

---

## Safety & Privacy Rules

- **Never** commit or expose `.env`, `SERPAPI_API_KEY`, `data/jobmonitor.db`, or personal PDFs inside `cv/` or `uploads/`.
- **Never** auto-submit applications or bypass anti-bot/CAPTCHA gates on external job boards.
- Respect metered API quotas (`google_jobs` uses `minIntervalMinutes: 180` in `config/sources.json`).

For full CLI flags, config files, and REST/SSE endpoints, read [`references/cli-reference.md`](references/cli-reference.md).
