import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { Vacancy } from '../models/Vacancy.ts';

export type Recommendation = 'APLICAR' | 'PREPARAR' | 'REVISAR' | 'IGNORAR';

export type MatchType = 'directa' | 'transferible' | 'baja_relacion';

interface MatchRulesConfig {
  directaKeywords: string[];
  transferibleKeywords: string[];
}

const DEFAULT_MATCH_RULES: MatchRulesConfig = {
  directaKeywords: [
    'data analyst', 'analista de datos', 'bi analyst', 'analista bi',
    'business intelligence', 'data engineer', 'data scientist',
  ],
  transferibleKeywords: [
    'analista de sistemas', 'analista de procesos', 'analista funcional',
    'business analyst', 'desarrollador', 'developer', 'soporte ti',
  ],
};

function loadMatchRules(): MatchRulesConfig {
  const rulesPath = resolve(process.cwd(), 'config', 'match-rules.json');
  try {
    const raw = readFileSync(rulesPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<MatchRulesConfig>;
    return {
      directaKeywords: Array.isArray(parsed.directaKeywords)
        ? parsed.directaKeywords.map(k => k.toLowerCase())
        : DEFAULT_MATCH_RULES.directaKeywords,
      transferibleKeywords: Array.isArray(parsed.transferibleKeywords)
        ? parsed.transferibleKeywords.map(k => k.toLowerCase())
        : DEFAULT_MATCH_RULES.transferibleKeywords,
    };
  } catch {
    return DEFAULT_MATCH_RULES;
  }
}

const matchRules = loadMatchRules();

function parseExtractedSkills(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function classifyMatch(vacancy: Vacancy, targetRoles: string[]): MatchType {
  const title = (vacancy.title ?? '').toLowerCase();

  // 1. User's own target roles always take priority (domain-agnostic)
  const targetMatch = targetRoles.some(r => r.trim().length > 0 && title.includes(r.toLowerCase()));
  if (targetMatch) return 'directa';

  // 2. Fallback to configured match rules
  const directaHit = matchRules.directaKeywords.some(kw => title.includes(kw));
  if (directaHit) return 'directa';

  const transferibleHit = matchRules.transferibleKeywords.some(kw => title.includes(kw));
  if (transferibleHit) return 'transferible';

  // 3. Skill overlap fallback for non-data roles only when there are >= 2 real skills extracted
  const extractedSkills = parseExtractedSkills(vacancy.skillsExtracted);
  const compatibility = vacancy.compatibility ?? 0;
  if (extractedSkills.length >= 2 && compatibility >= 50) return 'transferible';

  return 'baja_relacion';
}

export function getCareerPath(profileTargetRoles: string[], matchType: MatchType): string[] {
  if (matchType === 'directa') return profileTargetRoles;
  if (matchType === 'transferible') {
    return ['Rol Transferible', ...profileTargetRoles];
  }
  return ['Entrada', ...profileTargetRoles];
}

export function getRecommendation(
  vacancy: Vacancy,
  profileSkills: { name: string; rating: number }[],
  profileSeniority: string,
  avoidKeywords: string[],
  targetRoles: string[] = [],
  searchMode = 'busqueda_activa',
): Recommendation {
  const titleLower = (vacancy.title ?? '').toLowerCase();
  for (const kw of avoidKeywords) {
    if (kw && titleLower.includes(kw.toLowerCase())) {
      return 'IGNORAR';
    }
  }

  if (profileSeniority === 'junior' && /\b(senior|sr\.?|lead|principal|director)\b/i.test(titleLower)) {
    return 'IGNORAR';
  }

  const score = vacancy.score ?? 0;
  const matchType = classifyMatch(vacancy, targetRoles);

  const extractedSkills = parseExtractedSkills(vacancy.skillsExtracted);
  const profileSkillNames = new Set(profileSkills.map(s => s.name.toLowerCase()));
  const missingCritical = extractedSkills.filter(
    s => !profileSkillNames.has(s.toLowerCase())
  );

  if (searchMode === 'carrera_ideal') {
    if (matchType === 'baja_relacion') return 'IGNORAR';
    if (score >= 80 && missingCritical.length <= 1 && matchType === 'directa') return 'APLICAR';
    if (score >= 60 && missingCritical.length <= 2) return 'PREPARAR';
    if (score >= 40 && missingCritical.length <= 4) return 'REVISAR';
    return 'IGNORAR';
  }

  if (matchType === 'baja_relacion' && score < 50) return 'IGNORAR';
  if (score >= 75 && missingCritical.length <= 1) return 'APLICAR';
  if (score >= 55 && missingCritical.length <= 2) return 'PREPARAR';
  if (score >= 35 && missingCritical.length <= 4) return 'REVISAR';
  return 'IGNORAR';
}

export interface VacancyInsights {
  matchType: MatchType;
  recommendation: Recommendation;
  careerPath: string[];
}

export function computeVacancyInsights(
  vacancy: Vacancy,
  profile: {
    skills: { name: string; rating: number }[];
    seniority: string;
    avoidKeywords: string[];
    targetRoles: string[];
    searchMode: string;
  } | null,
): VacancyInsights {
  const targetRoles = profile?.targetRoles ?? [];
  const matchType = classifyMatch(vacancy, targetRoles);
  const careerPath = getCareerPath(targetRoles, matchType);
  const recommendation = profile
    ? getRecommendation(
        vacancy,
        profile.skills,
        profile.seniority,
        profile.avoidKeywords,
        targetRoles,
        profile.searchMode,
      )
    : 'REVISAR';

  return { matchType, recommendation, careerPath };
}
