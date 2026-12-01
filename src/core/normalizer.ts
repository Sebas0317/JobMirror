import type { Vacancy } from '../models/Vacancy.ts';
import type { RawVacancy } from '../adapters/types.ts';

function parseValidDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return undefined;
  const now = new Date();
  return date > now ? now : date;
}

/**
 * Normalizes raw adapter payloads into the canonical Vacancy shape used
 * across scoring, persistence, CLI, and API layers.
 */
export function normalize(raw: Partial<RawVacancy> & { publishedAt?: string | Date }): Vacancy {
  return {
    title: (raw.title ?? '').trim(),
    company: (raw.company ?? '').trim(),
    location: raw.location?.trim() || undefined,
    description: raw.description ?? '',
    requirements: raw.requirements ?? undefined,
    url: (raw.url ?? '').trim(),
    source: raw.source ?? 'mock',
    salary: raw.salary?.trim() || undefined,
    contractType: raw.contractType?.trim() || undefined,
    experienceRequired: raw.experienceRequired?.trim() || undefined,
    publishedAt: parseValidDate(raw.datePosted ?? raw.publishedAt),
  };
}
