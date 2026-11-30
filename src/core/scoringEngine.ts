import type { Vacancy } from '../models/Vacancy.ts';
import type { Profile } from '../models/Profile.ts';
import { analyseRisk } from './riskAnalyzer.ts';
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

  const compatibility = vacancySkills.length > 0
    ? (matched.length / vacancySkills.length) * 100
    : 0;

  // Transferability rewards partial overlap (you already have a base to bridge remaining skills).
  // Matching 0 skills yields 0 transferability instead of artificially inflating unrelated jobs.
  const transfer = vacancySkills.length > 0 && matched.length > 0
    ? Math.min(100, (matched.length / vacancySkills.length) * 60 + 20)
    : 0;

  const growth = getGrowthScore(p.seniority ?? 'junior');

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

  const finalScore = Math.max(0, Math.min(100, rawScore + strategic - riskPenalty));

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
