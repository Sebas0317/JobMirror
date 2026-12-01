export type MatchType = 'directa' | 'transferible' | 'baja_relacion';
export type Recommendation = 'APLICAR' | 'PREPARAR' | 'REVISAR' | 'IGNORAR';

export interface SkillEntry {
  name: string;
  rating: number;
}

export interface ProfileData {
  id: number;
  name: string;
  seniority: string;
  skills: SkillEntry[];
  experience: number;
  targetRoles: string[];
  preferredLocations: string[];
  avoidKeywords: string[];
  education?: string | null;
  cvPath?: string | null;
  searchMode?: string;
}

export const MATCH_LABELS: Record<MatchType, string> = {
  directa: 'Directa',
  transferible: 'Transferible',
  baja_relacion: 'Baja',
};

export const MATCH_CLASSES: Record<MatchType, string> = {
  directa: 'badge-directa',
  transferible: 'badge-transferible',
  baja_relacion: 'badge-baja',
};

export const RECOMMENDATION_STYLES: Record<Recommendation, { background: string; color: string }> = {
  APLICAR: { background: 'var(--success-light)', color: '#15803d' },
  PREPARAR: { background: 'var(--warning-light)', color: '#92400e' },
  REVISAR: { background: '#f1f5f9', color: 'var(--text-secondary)' },
  IGNORAR: { background: 'var(--danger-light)', color: '#dc2626' },
};

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function safeParseStringArray(raw: string[] | string | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function timeAgo(dateStr: string | Date | null | undefined, nowMs = Date.now()): string {
  if (!dateStr) return '—';
  const parsedMs = new Date(dateStr).getTime();
  if (Number.isNaN(parsedMs)) return '—';
  const diff = nowMs - parsedMs;
  if (diff < 0) return 'Hoy';
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return `Hace ${sec} seg`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `Hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `Hace ${days} d`;
  return new Date(parsedMs).toLocaleDateString('es-CO');
}
