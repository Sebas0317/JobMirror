import { loadEnv } from './config/loadEnv.ts';
loadEnv();

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import cors from 'cors';
import { unlink } from 'fs/promises';
import { resolve, sep } from 'path';
import { prisma } from './db/prisma.ts';
import { rescoreAllVacancies, runPipeline, type PipelineResult } from './core/scheduler.ts';
import { parseCV } from './core/profileParser.ts';
import { computeVacancyInsights } from './core/recommendationEngine.ts';
import type { SkillEntry } from './models/Profile.ts';

const UPLOADS_DIR = resolve(process.cwd(), 'uploads');
const VALID_FEEDBACK_STATUSES = new Set(['PENDING', 'INTERESTED', 'APPLIED', 'DISCARDED']);

const parsedInterval = Number(process.env.LIVE_SCAN_INTERVAL_MINUTES);
const LIVE_SCAN_INTERVAL_MINUTES = Number.isFinite(parsedInterval) && parsedInterval >= 1
  ? parsedInterval
  : 5;

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') return cb(null, true);
    cb(new Error('Solo archivos PDF'));
  },
});

const app = express();
app.use(cors());
app.use(express.json());

let scanning = false;
let lastScanResult: PipelineResult | null = null;
let lastScanAt: string | null = null;
const sseClients = new Set<Response>();

function broadcastEvent(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

async function triggerScan(mode: 'manual' | 'live' | 'startup'): Promise<PipelineResult | null> {
  if (scanning) return null;
  scanning = true;
  broadcastEvent('scan:start', { mode, startedAt: new Date().toISOString() });

  try {
    const result = await runPipeline({
      respectCooldown: mode === 'live',
      skipKnownUrls: true,
      onVacancyStored: (vacancy) => {
        broadcastEvent('vacancy:new', vacancy);
      },
      onSourceDone: (source, added, error) => {
        broadcastEvent('scan:source', { source, added, error });
      },
    });
    lastScanResult = result;
    lastScanAt = new Date().toISOString();
    broadcastEvent('scan:complete', { ...result, completedAt: lastScanAt });
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    broadcastEvent('scan:error', { error: message });
    throw e;
  } finally {
    scanning = false;
  }
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function serializeProfile(profile: {
  id: number;
  name: string;
  seniority: string;
  skills: string;
  experience: number;
  targetRoles: string;
  preferredLocations: string;
  avoidKeywords: string;
  education: string | null;
  cvPath: string | null;
  searchMode: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...profile,
    skills: safeJsonParse<SkillEntry[]>(profile.skills, []),
    targetRoles: safeJsonParse<string[]>(profile.targetRoles, []),
    preferredLocations: safeJsonParse<string[]>(profile.preferredLocations, []),
    avoidKeywords: safeJsonParse<string[]>(profile.avoidKeywords, []),
  };
}

function parsePositiveInt(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function sanitizeCvPath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return null;
  const resolved = resolve(rawPath);
  if (!resolved.startsWith(UPLOADS_DIR + sep)) return null;
  return resolved;
}

async function getParsedProfile() {
  const profile = await prisma.profile.findFirst();
  return profile ? serializeProfile(profile) : null;
}

// Server-Sent Events stream for instant vacancy updates in the browser
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  sseClients.add(res);
  res.write(
    `event: connected\ndata: ${JSON.stringify({
      scanning,
      lastResult: lastScanResult,
      lastScanAt,
      liveIntervalMinutes: LIVE_SCAN_INTERVAL_MINUTES,
    })}\n\n`
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

app.get('/api/profile', async (_req, res) => {
  try {
    const profile = await getParsedProfile();
    res.json(profile);
  } catch (e) {
    console.error('[profile]', e);
    res.status(500).json({ error: 'Error al cargar el perfil' });
  }
});

app.post('/api/profile/upload', (req, res, next) => {
  upload.single('cv')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Archivo inválido';
      return res.status(400).json({ error: msg });
    }
    next();
  });
}, async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No se subió ningún archivo' });

  try {
    const result = await parseCV(file.path);
    res.json({
      preview: {
        name: result.name,
        seniority: result.seniority,
        skills: result.skills,
        experience: result.experience,
        targetRoles: result.targetRoles,
        education: result.education,
        preferredLocations: result.preferredLocations,
        avoidKeywords: result.avoidKeywords,
      },
      filePath: file.path,
    });
  } catch (e) {
    await unlink(file.path).catch(() => undefined);
    console.error('[profile/upload]', e);
    res.status(500).json({ error: 'Error al procesar el PDF' });
  }
});

app.post('/api/profile/save', async (req, res) => {
  try {
    const {
      name,
      seniority,
      skills,
      experience,
      targetRoles,
      education,
      preferredLocations,
      avoidKeywords,
      cvPath,
      searchMode,
    } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'El nombre es obligatorio' });
    }

    const validSeniority = ['junior', 'mid', 'senior'].includes(seniority) ? seniority : 'junior';
    const validSearchMode = searchMode === 'carrera_ideal' ? 'carrera_ideal' : 'busqueda_activa';
    const numericExperience = Number.isFinite(Number(experience)) ? Math.max(0, Math.round(Number(experience))) : 0;

    const existing = await prisma.profile.findFirst();
    const data = {
      name: name.trim(),
      seniority: validSeniority,
      skills: JSON.stringify(Array.isArray(skills) ? skills : []),
      experience: numericExperience,
      targetRoles: JSON.stringify(Array.isArray(targetRoles) ? targetRoles : []),
      preferredLocations: JSON.stringify(Array.isArray(preferredLocations) ? preferredLocations : []),
      avoidKeywords: JSON.stringify(Array.isArray(avoidKeywords) ? avoidKeywords : []),
      education: typeof education === 'string' ? education : null,
      cvPath: sanitizeCvPath(cvPath) ?? existing?.cvPath ?? null,
      searchMode: validSearchMode,
    };

    const updated = existing
      ? await prisma.profile.update({ where: { id: existing.id }, data })
      : await prisma.profile.create({ data });

    // Re-score existing vacancies against the updated profile and notify connected browsers
    await rescoreAllVacancies();
    broadcastEvent('vacancies:rescored', { updatedAt: new Date().toISOString() });

    res.json(serializeProfile(updated));
  } catch (e) {
    console.error('[profile/save]', e);
    res.status(500).json({ error: 'Error al guardar el perfil' });
  }
});

app.get('/api/vacancies', async (_req, res) => {
  try {
    const [vacancies, profile] = await Promise.all([
      prisma.vacancy.findMany({ orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }] }),
      getParsedProfile(),
    ]);
    const enriched = vacancies.map(v => ({
      ...v,
      ...computeVacancyInsights(v, profile),
    }));
    res.json(enriched);
  } catch (e) {
    console.error('[vacancies]', e);
    res.status(500).json({ error: 'Error al obtener vacantes' });
  }
});

app.get('/api/vacancies/:id', async (req, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'ID de vacante inválido' });
    }
    const [vacancy, profile] = await Promise.all([
      prisma.vacancy.findUnique({ where: { id }, include: { feedbacks: true } }),
      getParsedProfile(),
    ]);
    if (!vacancy) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }
    res.json({
      ...vacancy,
      ...computeVacancyInsights(vacancy, profile),
    });
  } catch (e) {
    console.error('[vacancies/:id]', e);
    res.status(500).json({ error: 'Error al obtener la vacante' });
  }
});

app.post('/api/scan', async (_req, res) => {
  if (scanning) return res.json({ status: 'scanning' });
  try {
    const result = await triggerScan('manual');
    res.json({ status: 'ok', result });
  } catch (e) {
    console.error('[scan]', e);
    res.status(500).json({ status: 'error', error: 'Error al ejecutar el escaneo' });
  }
});

app.get('/api/scan/status', (_req, res) => {
  res.json({
    scanning,
    lastResult: lastScanResult,
    lastScanAt,
    liveIntervalMinutes: LIVE_SCAN_INTERVAL_MINUTES,
    connectedClients: sseClients.size,
  });
});

app.get('/api/feedback/:vacancyId', async (req, res) => {
  try {
    const vacancyId = parsePositiveInt(req.params.vacancyId);
    if (!vacancyId) {
      return res.status(400).json({ error: 'ID de vacante inválido' });
    }
    const feedback = await prisma.feedback.findFirst({ where: { vacancyId } });
    res.json(feedback);
  } catch (e) {
    console.error('[feedback GET]', e);
    res.status(500).json({ error: 'Error al consultar feedback' });
  }
});

app.patch('/api/feedback/:vacancyId', async (req, res) => {
  try {
    const vacancyId = parsePositiveInt(req.params.vacancyId);
    if (!vacancyId) {
      return res.status(400).json({ error: 'ID de vacante inválido' });
    }
    const { status, notes } = req.body ?? {};
    if (status !== undefined && !VALID_FEEDBACK_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Estado de feedback inválido' });
    }

    const vacancyExists = await prisma.vacancy.findUnique({ where: { id: vacancyId }, select: { id: true } });
    if (!vacancyExists) {
      return res.status(404).json({ error: 'Vacancy not found' });
    }

    const existing = await prisma.feedback.findFirst({ where: { vacancyId } });
    if (existing) {
      const updated = await prisma.feedback.update({
        where: { id: existing.id },
        data: {
          ...(status !== undefined ? { status } : {}),
          ...(notes !== undefined ? { notes: typeof notes === 'string' ? notes : null } : {}),
        },
      });
      res.json(updated);
    } else {
      const created = await prisma.feedback.create({
        data: {
          vacancyId,
          status: status ?? 'PENDING',
          notes: typeof notes === 'string' ? notes : null,
        },
      });
      res.json(created);
    }
  } catch (e) {
    console.error('[feedback PATCH]', e);
    res.status(500).json({ error: 'Error al guardar feedback' });
  }
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[server]', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log(`[live] Auto-scan en vivo cada ${LIVE_SCAN_INTERVAL_MINUTES} min (SSE en /api/events)`);
});

// Startup scan so fresh vacancies stream in immediately on launch
const startupTimer = setTimeout(() => {
  triggerScan('startup')
    .then((res) => {
      if (res) console.log(`[live] Scan inicial completado: ${res.newCount} nuevas`);
    })
    .catch((e) => console.error('[live] Startup scan error:', e));
}, 1500);

// Live auto-scan every N minutes (free boards frequent, metered sources respect minIntervalMinutes)
const SCAN_INTERVAL_MS = LIVE_SCAN_INTERVAL_MINUTES * 60 * 1000;
const intervalId = setInterval(() => {
  triggerScan('live')
    .then((res) => {
      if (res) console.log(`[live] Auto-scan completado: ${res.newCount} nuevas`);
    })
    .catch((e) => console.error('[live] Auto-scan error:', e));
}, SCAN_INTERVAL_MS);

async function shutdown() {
  clearTimeout(startupTimer);
  clearInterval(intervalId);
  for (const client of sseClients) {
    client.end();
  }
  sseClients.clear();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
