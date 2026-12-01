import type { Vacancy } from '../models/Vacancy.ts';
import type { Profile } from '../models/Profile.ts';
import { analyseRisk } from './riskAnalyzer.ts';
import { classifyMatch } from './recommendationEngine.ts';
import { readFileSync } from 'fs';
import { resolve } from 'path';

interface ModeScoringConfig {
  compatibility: number;
  transferability: number;
  growth: number;
  strategicBonus: number;
  riskPenaltyPerMissing: number;
  seniorityMismatchPenalty: number;
}

interface ScoringConfig {
  activeSearch: ModeScoringConfig;
  idealCareer: ModeScoringConfig;
}

const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  activeSearch: {
    compatibility: 0.45,
    transferability: 0.30,
    growth: 0.25,
    strategicBonus: 15,
    riskPenaltyPerMissing: 10,
    seniorityMismatchPenalty: 15,
  },
  idealCareer: {
    compatibility: 0.55,
    transferability: 0.25,
    growth: 0.20,
    strategicBonus: 15,
    riskPenaltyPerMissing: 15,
    seniorityMismatchPenalty: 15,
  },
};

// Broad/generic concepts that alone do not prove a technical role match
const GENERIC_SKILLS = new Set([
  'kpis',
  'reporting',
  'data analysis',
  'data visualization',
  'scrum / agile',
]);

function loadScoringConfig(): ScoringConfig {
  const configPath = resolve(process.cwd(), 'config', 'scoring.json');
  try {
    const raw = readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<ScoringConfig>;
    return {
      activeSearch: { ...DEFAULT_SCORING_CONFIG.activeSearch, ...parsed.activeSearch },
      idealCareer: { ...DEFAULT_SCORING_CONFIG.idealCareer, ...parsed.idealCareer },
    };
  } catch {
    return DEFAULT_SCORING_CONFIG;
  }
}

const scoringConfig = loadScoringConfig();

function parseSkills(skills: string | string[] | undefined | null): string[] {
  if (!skills) return [];
  if (Array.isArray(skills)) return skills;
  try {
    const parsed: unknown = JSON.parse(skills);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

function getGrowthScore(seniority: string): number {
  if (seniority === 'junior') return 90;
  if (seniority === 'mid') return 70;
  return 50;
}

export function scoreVacancy(v: Vacancy, p: Profile) {
  const profileSkills = Array.isArray(p.skills) ? p.skills : [];
  const profileSkillNames = new Set(profileSkills.map(s => s.name.toLowerCase()));
  const vacancySkills = parseSkills(v.skillsExtracted);

  const matched = vacancySkills.filter(s => profileSkillNames.has(s.toLowerCase()));
  const missing = vacancySkills.filter(s => !profileSkillNames.has(s.toLowerCase()));
  const hardMatchedCount = matched.filter(s => !GENERIC_SKILLS.has(s.toLowerCase())).length;

  // Confidence factor prevents 1-word generic hits (e.g., "indicadores" on a sales job)
  // from inflating compatibility to 100%.
  let confidence = 1;
  if (vacancySkills.length === 1 && hardMatchedCount === 0) {
    confidence = 0.25;
  } else if (vacancySkills.length === 1) {
    confidence = 0.55;
  } else if (vacancySkills.length === 2 && hardMatchedCount === 0) {
    confidence = 0.45;
  } else if (vacancySkills.length === 2) {
    confidence = 0.8;
  }

  const rawCompatibility = vacancySkills.length > 0
    ? (matched.length / vacancySkills.length) * 100
    : 0;
  const compatibility = rawCompatibility * confidence;

  const transfer = vacancySkills.length > 0 && matched.length > 0
    ? Math.min(100, (matched.length / vacancySkills.length) * 60 + 20) * confidence
    : 0;

  // Only award full growth score when the vacancy has genuine role or multi-skill relevance
  const targetRoles = Array.isArray(p.targetRoles) ? p.targetRoles : [];
  const matchType = classifyMatch({ ...v, compatibility }, targetRoles);
  const baseGrowth = getGrowthScore(p.seniority ?? 'junior');
  let growth = baseGrowth;
  if (matchType === 'baja_relacion') {
    growth = hardMatchedCount >= 2 ? Math.round(baseGrowth * 0.4) : 10;
  }

  const { missingMandatory, seniorityMismatch } = analyseRisk(v, p);
  const mode = p.searchMode === 'busqueda_activa' ? 'activeSearch' : 'idealCareer';
  const cfg = scoringConfig[mode];
  const riskPenalty =
    missingMandatory * cfg.riskPenaltyPerMissing +
    seniorityMismatch * cfg.seniorityMismatchPenalty;

  const rawScore =
    compatibility * cfg.compatibility +
    transfer * cfg.transferability +
    growth * cfg.growth;

  const companyName = (v.company ?? '').toLowerCase();
  const strategic = /\b(tech|tecnolog|software|data|analytics|digital)\b/i.test(companyName)
    ? cfg.strategicBonus
    : 0;

  // Cap unrelated roles that don't have strong multi-skill technical overlap
  const relevanceCap = matchType === 'baja_relacion' && hardMatchedCount < 2 ? 35 : 100;
  const finalScore = Math.max(0, Math.min(relevanceCap, rawScore + strategic - riskPenalty));

  return {
    score: Number(finalScore.toFixed(2)),
    breakdown: {
      compatibility: Number(compatibility.toFixed(2)),
      transfer: Number(transfer.toFixed(2)),
      growth,
      strategic,
      riskPenalty,
      matchedSkills: matched,
      missingSkills: missing,
    },
  };
}
