import { loadEnv } from '../config/loadEnv.ts';
loadEnv();

import { loadConfig, loadSources } from '../config/configLoader.ts';
import { getAllAdapters } from '../adapters/index.ts';
import { normalize } from './normalizer.ts';
import { scoreVacancy } from './scoringEngine.ts';
import { extractSkills } from './skillExtractor.ts';
import { computeVacancyInsights, type MatchType, type Recommendation } from './recommendationEngine.ts';
import { prisma } from '../db/prisma.ts';
import type { Profile, SearchMode, SkillEntry } from '../models/Profile.ts';
import type { AdapterConfig, RawVacancy } from '../adapters/types.ts';

export interface StoredVacancyEvent {
  id: number;
  title: string;
  company: string;
  location: string | null;
  description: string;
  requirements: string | null;
  url: string;
  source: string;
  salary: string | null;
  contractType: string | null;
  experienceRequired: string | null;
  publishedAt: Date | null;
  skillsExtracted: string | null;
  score: number | null;
  compatibility: number | null;
  growth: number | null;
  strategic: number | null;
  createdAt: Date;
  matchType: MatchType;
  recommendation: Recommendation;
  careerPath: string[];
  isNew: boolean;
}

export interface PipelineOptions {
  /** Skip sources whose minIntervalMinutes cooldown hasn't elapsed (used by live auto-scan). */
  respectCooldown?: boolean;
  /** Skip detail fetches for URLs already stored in DB (default: true for fast live updates). */
  skipKnownUrls?: boolean;
  /** Fired immediately whenever a vacancy is persisted so SSE can stream it to the UI instantly. */
  onVacancyStored?: (vacancy: StoredVacancyEvent) => void;
  /** Fired whenever an individual source finishes scanning. */
  onSourceDone?: (source: string, added: number, error?: string) => void;
}

export interface PipelineResult {
  total: number;
  newCount: number;
  bySource: Record<string, number>;
  errors: number;
}

const lastRunBySource = new Map<string, number>();

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parsePositiveNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

async function loadFallbackProfile(): Promise<Profile> {
  try {
    const raw = await loadConfig<{
      preferredLocations?: string[];
      targetRoles?: string[];
      skills?: string[];
    }>('search-profile.json');
    return {
      id: 0,
      name: 'Perfil por defecto',
      seniority: 'junior',
      skills: (raw.skills ?? ['SQL', 'Python', 'Excel', 'Power BI']).map(name => ({ name, rating: 6 })),
      experience: 1,
      targetRoles: raw.targetRoles ?? ['Data Analyst', 'Analista de datos'],
      preferredLocations: raw.preferredLocations ?? ['Bogotá', 'Remoto'],
      avoidKeywords: ['senior', 'director', 'architect'],
      searchMode: 'busqueda_activa',
    };
  } catch {
    return {
      id: 0,
      name: 'Perfil por defecto',
      seniority: 'junior',
      skills: [{ name: 'SQL', rating: 6 }, { name: 'Excel', rating: 6 }],
      experience: 1,
      targetRoles: ['Data Analyst', 'Analista de datos'],
      preferredLocations: ['Bogotá', 'Remoto'],
      avoidKeywords: [],
      searchMode: 'busqueda_activa',
    };
  }
}

export async function loadActiveProfile(): Promise<Profile> {
  const profile = await prisma.profile.findFirst();
  if (!profile) {
    return loadFallbackProfile();
  }
  const seniority = (['junior', 'mid', 'senior'].includes(profile.seniority)
    ? profile.seniority
    : 'junior') as Profile['seniority'];
  const searchMode = (profile.searchMode === 'carrera_ideal'
    ? 'carrera_ideal'
    : 'busqueda_activa') as SearchMode;

  return {
    id: profile.id,
    name: profile.name,
    seniority,
    skills: safeJsonParse<SkillEntry[]>(profile.skills, []),
    experience: profile.experience,
    targetRoles: safeJsonParse<string[]>(profile.targetRoles, []),
    preferredLocations: safeJsonParse<string[]>(profile.preferredLocations, []),
    avoidKeywords: safeJsonParse<string[]>(profile.avoidKeywords, []),
    education: profile.education ?? undefined,
    cvPath: profile.cvPath ?? undefined,
    searchMode,
  };
}

export async function rescoreAllVacancies(): Promise<number> {
  const profile = await loadActiveProfile();
  const vacancies = await prisma.vacancy.findMany();
  let updated = 0;

  for (const v of vacancies) {
    const skillText = `${v.title} ${v.description ?? ''} ${v.requirements ?? ''}`;
    const skillsExtracted = JSON.stringify(extractSkills(skillText));
    const refreshed = { ...v, skillsExtracted };
    const { score, breakdown } = scoreVacancy(refreshed, profile);
    await prisma.vacancy.update({
      where: { id: v.id },
      data: {
        skillsExtracted,
        score,
        compatibility: breakdown.compatibility,
        growth: breakdown.growth,
        strategic: breakdown.strategic,
      },
    });
    updated++;
  }
  return updated;
}

export async function runPipeline(options: PipelineOptions = {}): Promise<PipelineResult> {
  const bySource: Record<string, number> = {};
  let errors = 0;
  let stored = 0;
  let newCount = 0;
  let skipped = 0;

  try {
    const [profile, sourcesRaw, existingRows] = await Promise.all([
      loadActiveProfile(),
      loadSources(),
      options.skipKnownUrls === false
        ? Promise.resolve([] as { url: string }[])
        : prisma.vacancy.findMany({ select: { url: true } }),
    ]);

    const maxAgeDays = parsePositiveNumber(sourcesRaw.maxAgeDays, 7);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);
    const knownUrls = options.skipKnownUrls === false
      ? undefined
      : new Set(existingRows.map(r => r.url));

    const persistRawVacancy = async (raw: RawVacancy): Promise<boolean> => {
      try {
        const vacancy = normalize(raw);
        if (!vacancy.title || !vacancy.url) {
          skipped++;
          return false;
        }

        const pubDate = vacancy.publishedAt ? new Date(vacancy.publishedAt) : null;
        if (pubDate && !Number.isNaN(pubDate.getTime()) && pubDate < cutoffDate) {
          skipped++;
          return false;
        }

        const skillText = `${vacancy.title} ${vacancy.description ?? ''} ${vacancy.requirements ?? ''}`;
        const extracted = extractSkills(skillText);
        vacancy.skillsExtracted = JSON.stringify(extracted);

        const { score, breakdown } = scoreVacancy(vacancy, profile);
        const payload = {
          title: vacancy.title,
          company: vacancy.company,
          location: vacancy.location ?? null,
          description: vacancy.description,
          requirements: vacancy.requirements ?? null,
          url: vacancy.url,
          publishedAt: vacancy.publishedAt ?? null,
          source: vacancy.source,
          salary: vacancy.salary ?? null,
          contractType: vacancy.contractType ?? null,
          experienceRequired: vacancy.experienceRequired ?? null,
          skillsExtracted: vacancy.skillsExtracted,
          score,
          compatibility: breakdown.compatibility,
          growth: breakdown.growth,
          strategic: breakdown.strategic,
        };

        const existing = await prisma.vacancy.findFirst({ where: { url: vacancy.url } });
        const saved = existing
          ? await prisma.vacancy.update({ where: { id: existing.id }, data: payload })
          : await prisma.vacancy.create({ data: payload });

        const isNew = !existing;
        stored++;
        if (isNew) {
          newCount++;
          knownUrls?.add(vacancy.url);
        }

        if (options.onVacancyStored) {
          const insights = computeVacancyInsights(saved, profile);
          options.onVacancyStored({ ...saved, ...insights, isNew });
        }
        return true;
      } catch (e) {
        console.warn('Error storing vacancy:', e, { title: raw.title, url: raw.url });
        errors++;
        return false;
      }
    };

    const now = Date.now();
    const enabledAdapters = getAllAdapters().filter(adapter => {
      const cfg = sourcesRaw[adapter.name] as AdapterConfig | undefined;
      if (!cfg || typeof cfg !== 'object' || !cfg.enabled) return false;

      if (options.respectCooldown) {
        const minInterval = Number(cfg.minIntervalMinutes);
        if (Number.isFinite(minInterval) && minInterval > 0) {
          const lastRun = lastRunBySource.get(adapter.name) ?? 0;
          if (now - lastRun < minInterval * 60 * 1000) {
            return false;
          }
        }
      }
      return true;
    });

    // Run all enabled adapters in parallel; stream each vacancy to DB & SSE as soon as it arrives
    await Promise.allSettled(
      enabledAdapters.map(async adapter => {
        const cfg = sourcesRaw[adapter.name] as AdapterConfig;
        let sourceStored = 0;
        try {
          await adapter.run(cfg, {
            knownUrls,
            onVacancy: async (raw) => {
              const ok = await persistRawVacancy(raw);
              if (ok) sourceStored++;
            },
          });
          lastRunBySource.set(adapter.name, Date.now());
          bySource[adapter.name] = sourceStored;
          console.log(`  ${adapter.name}: +${sourceStored} nuevas`);
          options.onSourceDone?.(adapter.name, sourceStored);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.warn(`  ${adapter.name}: error — ${msg}`);
          errors++;
          options.onSourceDone?.(adapter.name, sourceStored, msg);
        }
      })
    );

    console.log(`\n  Almacenadas: ${stored} (${newCount} nuevas) | Saltadas: ${skipped}`);
    return { total: stored, newCount, bySource, errors };
  } catch (err) {
    console.error('Error in pipeline:', err);
    return { total: 0, newCount: 0, bySource: {}, errors: 1 };
  }
}

const isDirectRun = process.argv[1]?.includes('scheduler');
if (isDirectRun) {
  runPipeline()
    .then(async ({ total, newCount }) => {
      console.log(`\nPipeline completado — ${total} almacenadas (${newCount} nuevas)`);
      await prisma.$disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
