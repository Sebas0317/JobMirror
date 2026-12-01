<div align="center">

# JobMirror

**Motor local-first de inteligencia laboral en tiempo real para Colombia y LATAM.**

Escanea múltiples portales en paralelo, transmite vacantes nuevas al navegador vía SSE en segundos, las puntúa contra tu CV (0–100) y te dice exactamente dónde vale la pena aplicar.

[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React + Vite](https://img.shields.io/badge/React_18-Vite_5-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Prisma + SQLite](https://img.shields.io/badge/Prisma-SQLite-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Biome](https://img.shields.io/badge/Lint-Biome-60A5FA?style=flat-square&logo=biome&logoColor=white)](https://biomejs.dev/)
[![Tests](https://img.shields.io/badge/Tests-10_Suites_%E2%9C%93-10b981?style=flat-square)](tests/unit/)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)

</div>

---

## ¿Por qué JobMirror?

Buscar trabajo en Colombia significa revisar 6 o 7 portales distintos todos los días, lidiar con ofertas repetidas y perder horas leyendo vacantes que no encajan con tu perfil. **JobMirror** convierte ese caos en un radar personal en vivo corriendo 100% en tu máquina:

- **Streaming en tiempo real (SSE)**: Los adaptadores corren en paralelo y cada vacante nueva aparece al instante en el Dashboard (`GET /api/events`) con badge `NUEVA` — sin recargar la página ni esperar ciclos de horas.
- **9 fuentes enfocadas en Colombia**: Computrabajo, Elempleo, Magneto365, Get on Board, Michael Page Colombia, Talent.com Colombia, Arthur J. Gallagher (AJG), LinkedIn (búsqueda pública sin login) y Google Jobs Colombia (vía SerpApi).
- **Motor de scoring anti-falsos positivos (0–100)**: Evalúa compatibilidad de skills (catálogo multi-rol de 45+ tecnologías con factor de confianza por cantidad y especificidad), transferabilidad, crecimiento, valor estratégico y penalizaciones por brechas o desajuste de seniority.
- **Recomendación accionable**: Clasifica cada vacante en `Directa`, `Transferible` o `Baja Relación` y recomienda `APLICAR`, `PREPARAR`, `REVISAR` o `IGNORAR`.
- **Sincronización inteligente con tu CV en PDF**: Sube tu CV desde la web o déjalo en `cv/` y ejecuta `npm run cv:sync`; JobMirror infiere el nivel real (`4–9/10`) de cada skill según tu experiencia laboral, certificaciones y calificadores (*avanzado* / *básico*), te deja ajustarlo desde la UI y **re-calcula automáticamente el score** de todas las vacantes.
- **Local-first y extensible**: Base de datos SQLite local (cero cuentas en la nube), CLI completa para terminal y arquitectura modular `BaseAdapter` para conectar nuevos portales en minutos.

---

## Fuentes soportadas (Mercado Colombiano)

| Fuente | Tipo | Enfoque | Estado por defecto |
| :--- | :--- | :--- | :---: |
| **Computrabajo** (`computrabajo`) | HTML SSR | Masivo Colombia (ordenado por publicación) | Activa |
| **Elempleo** (`elempleo`) | HTML SSR | Corporativo y masivo Colombia | Activa |
| **Magneto365** (`magneto`) | HTML + JSON-LD | Empresas colombianas y retail/tech | Activa |
| **Get on Board** (`getonbrd`) | API REST `v0` | Tech, Data, BI, Software y Remoto LATAM | Activa |
| **Michael Page CO** (`michaelpage`) | HTML SSR | Roles profesionales, ingeniería y gerencia | Activa |
| **Talent.com CO** (`talent`) | HTML SSR | Agregador multi-sector en Colombia | Activa |
| **Arthur J. Gallagher** (`ajg`) | API JSON (iCIMS) | Portal corporativo directo de Gallagher Colombia | Activa |
| **LinkedIn** (`linkedin`) | Public Guest HTML | Ofertas recientes Colombia sin login (`cooldown 25m`) | Activa |
| **Google Jobs CO** (`google_jobs`) | SerpApi (`gl=co`) | Agrega LinkedIn, Indeed, Jooble y portales directos | Activa *(requiere `SERPAPI_API_KEY`)* |

> **Control de cuota inteligente**: En el auto-escaneo en vivo (cada 5 min por defecto), las fuentes con `minIntervalMinutes` (como `google_jobs`, configurado a `180` min) respetan su enfriamiento automáticamente para no consumir créditos de más, y `BaseAdapter` omite re-descargar detalles de URLs ya guardadas en SQLite.

---

## Arquitectura

```text
┌──────────────────────────────────────────────────────────────────────┐
│  9 Adapters en paralelo (BaseAdapter + retry + dedup knownUrls)      │
│  Computrabajo · Elempleo · Magneto · GetOnBoard · MichaelPage ·      │
│  Talent.com · AJG (Gallagher) · LinkedIn Guest · Google Jobs SerpApi │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ streaming por vacante (onVacancy)
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Pipeline Core (src/core/)                                           │
│  Normalizer ─▶ SkillExtractor (43+ skills) ─▶ Scoring & Risk Engine │
│  ─▶ RecommendationEngine (config/match-rules.json) ─▶ Prisma/SQLite  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ REST + SSE (/api/events)
                    ┌──────────────┴──────────────┐
                    ▼                             ▼
      ┌──────────────────────────┐   ┌──────────────────────────┐
      │  React + Vite Dashboard  │   │  Terminal CLI            │
      │  Live Feed · Filtros ·   │   │  scan · today · feed ·   │
      │  Detalle · Perfil · CV   │   │  analyze · stats · ...   │
      └──────────────────────────┘   └──────────────────────────┘
```

Más detalles técnicos en [`docs/architecture.md`](docs/architecture.md), [`docs/scoring.md`](docs/scoring.md) y [`docs/adding-new-adapter.md`](docs/adding-new-adapter.md).

---

## Inicio Rápido

### Requisitos previos
- **Node.js** ≥ 20
- **npm** ≥ 9

### 1. Instalación

```bash
git clone https://github.com/Sebas0317/JobMirror.git
cd JobMirror

# Instalar dependencias (backend y frontend)
npm install
npm --prefix web install

# Crear configuración local
cp .env.example .env

# Inicializar base de datos SQLite y cliente Prisma
npx prisma db push
```

### 2. Variables de entorno (`.env`)

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `3000` | Puerto del servidor API + SSE |
| `DATABASE_URL` | `file:../data/jobmonitor.db` | Ruta local de la base de datos SQLite |
| `LIVE_SCAN_INTERVAL_MINUTES` | `5` | Intervalo de auto-escaneo en vivo (en minutos) |
| `SERPAPI_API_KEY` | *(opcional)* | Clave de [SerpApi](https://serpapi.com/) para habilitar Google Jobs Colombia |

### 3. Cargar tu CV (PDF)

Tienes dos formas:

- **Opción A — Carpeta dedicada `cv/` (recomendada)**:
  Coloca tu hoja de vida en `cv/mi-cv.pdf` (ignorada automáticamente por `.gitignore` para proteger tu privacidad) y ejecuta:
  ```bash
  npm run cv:sync
  ```
- **Opción B — Interfaz Web**:
  Abre `http://localhost:5173/profile/upload` y arrastra tu PDF. Al guardar, el sistema re-evalúa todas las vacantes existentes al instante.

### 4. Arrancar en modo En Vivo

Abre **dos terminales**:

```bash
# Terminal 1 — Servidor API + Streaming SSE + Auto-escaneo en vivo
npm run server
```

```bash
# Terminal 2 — Dashboard Web (React + Vite)
npm run dev:web
```

Abre `http://localhost:5173`. Al iniciar, el servidor dispara un escaneo inicial en paralelo y las vacantes irán apareciendo en vivo en tu pantalla.

---

## Usar como Agent Skill (Claude Code, Cursor, Codex, Antigravity)

JobMirror incluye una **Agent Skill estándar** en [`skills/jobmirror/SKILL.md`](skills/jobmirror/SKILL.md) con soporte de salida estructurada `--json` en la CLI. Así puedes operar todo el flujo conversando con tu agente de IA favorito:

- *"Sincroniza mi CV en `cv/mi-cv.pdf` y escanea vacantes en Colombia hoy"*
- *"Muéstrame el top 5 de vacantes `APLICAR` de las últimas 24h y dime qué skills me faltan"*
- *"Analiza la vacante #42 contra mi perfil y márcala como `APPLIED`"*

### Instalación rápida de la Skill

```bash
# Opción 1: Copiar/enlazar la carpeta skills/jobmirror a tu agente
# Claude Code / Cursor / Codex / Antigravity leen directamente skills/jobmirror/SKILL.md
cp -r skills/jobmirror ~/.claude/skills/jobmirror
```

O usarla directamente al abrir este repositorio en **Antigravity**, **Claude Code**, **Cursor** o **Codex** (detectan automáticamente `skills/jobmirror/SKILL.md`).

---

## Scripts y CLI

### Scripts npm (raíz)

| Comando | Descripción |
| :--- | :--- |
| `npm run server` | Inicia API Express (`:3000`), SSE `/api/events` y auto-escaneo en vivo |
| `npm run dev:web` | Inicia frontend React + Vite (`:5173`) |
| `npm run build:web` | Compila el bundle de producción del frontend |
| `npm run cv:sync` | Lee tu PDF de `cv/`, actualiza el perfil y re-calcula scores |
| `npm run lint` | Ejecuta Biome linter en backend, frontend y tests |
| `npm run typecheck` | Verifica TypeScript estricto en backend y frontend |
| `npm test` | Ejecuta las 10 suites de pruebas unitarias (Jest) |

### Comandos CLI

```bash
npx ts-node src/cli/index.ts scan                    # Escanear fuentes habilitadas
npx ts-node src/cli/index.ts today                   # Mejores matches de las últimas 24h
npx ts-node src/cli/index.ts feed [fuente]           # Últimas vacantes (opcional: filtrar por fuente)
npx ts-node src/cli/index.ts analyze <id>            # Análisis profundo de una vacante
npx ts-node src/cli/index.ts feedback <id> <status>  # Marcar INTERESTED | APPLIED | DISCARDED
npx ts-node src/cli/index.ts profile [show|upload]   # Ver o subir perfil desde PDF
npx ts-node src/cli/index.ts sources [list|enable|disable <nombre>]
npx ts-node src/cli/index.ts stats                   # Estadísticas globales de SQLite
```

---

## Sistema de Scoring (0–100)

Cada vacante se puntúa contra tu perfil usando cuatro dimensiones configurables (`config/scoring.json` opcional con defaults incorporados):

| Dimensión | Búsqueda Activa | Carrera Ideal | Descripción |
| :--- | :---: | :---: | :--- |
| **Compatibilidad** | `45%` | `55%` | Porcentaje de skills de la vacante que ya dominas |
| **Transferabilidad** | `30%` | `25%` | Crédito por base compartida cuando hay coincidencia parcial |
| **Crecimiento** | `25%` | `20%` | Potencial según tu nivel (`junior`, `mid`, `senior`) |
| **Bonus Estratégico** | `+15` | `+15` | Empresas del sector tecnología / datos / software |
| **Penalización de Riesgo** | `-10` / `-15` | `-15` / `-15` | Por skill obligatorio faltante y desajuste de seniority |

---

## Estructura del Proyecto

```text
JobMirror/
├── config/
│   ├── sources.json           # Configuración y cooldowns de las 9 fuentes
│   ├── match-rules.json       # Reglas de clasificación directa / transferible
│   └── search-profile.json    # Perfil base de respaldo (sincronizable desde cv/)
├── cv/                        # Espacio privado para tu CV en PDF (ignorado en git)
│   └── README.md
├── docs/
│   ├── architecture.md        # Arquitectura del sistema
│   ├── adding-new-adapter.md  # Guía para agregar nuevos portales
│   ├── scoring.md             # Detalle del motor de scoring
│   └── design/                # Notas históricas de diseño inicial
├── resources/
│   └── skillSynonyms.json     # Diccionario multi-rol de 45+ skills y sinónimos
├── skills/
│   └── jobmirror/
│       ├── SKILL.md           # Agent Skill estándar (Claude Code, Cursor, Codex, Antigravity)
│       └── references/        # Referencia CLI, config y API REST/SSE
├── src/
│   ├── adapters/              # BaseAdapter + 9 scrapers/APIs de Colombia
│   ├── cli/                   # Interfaz de terminal (--json + tablas ANSI)
│   ├── config/                # Cargador de JSON y .env
│   ├── core/                  # Pipeline paralelo, parser CV inteligente, scoring, riesgo
│   ├── db/                    # Esquema Prisma (SQLite) y singleton de cliente
│   ├── models/                # Tipos de dominio (Profile, Vacancy)
│   ├── scripts/               # syncCV.ts y createProfile.ts
│   └── server.ts              # Express REST API + SSE (/api/events) + Live Scheduler
├── tests/unit/                # 10 suites Jest + nock (22+ tests)
├── web/                       # Frontend React 18 + Vite 5 + TypeScript estricto
├── biome.json                 # Configuración de linter Biome
├── .env.example               # Plantilla de variables de entorno
└── README.md
```

---

## Autor y Licencia

**Juan Sebastián Sandoval** ([@Sebas0317](https://github.com/Sebas0317)) — Bogotá, Colombia.

Distribuido bajo licencia [MIT](LICENSE).
