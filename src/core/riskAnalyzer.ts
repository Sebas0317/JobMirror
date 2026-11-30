import type { Vacancy } from '../models/Vacancy.ts';
import type { Profile } from '../models/Profile.ts';

interface VacancyWithOptionalSeniority extends Vacancy {
  seniority?: string;
}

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

export function analyseRisk(vacancy: VacancyWithOptionalSeniority, profile: Profile) {
  let missingMandatory = 0;
  let seniorityMismatch = 0;

  // 1. Skills in requirements/description not in profile
  const textToCheck = `${vacancy.requirements ?? ''} ${vacancy.description ?? ''}`.toLowerCase();
  const extracted = parseExtractedSkills(vacancy.skillsExtracted);
  if (extracted.length > 0) {
    const profileSkills = Array.isArray(profile.skills) ? profile.skills : [];
    const profileSkillNames = new Set(profileSkills.map(s => s.name.toLowerCase()));
    for (const skill of extracted) {
      const lowerSkill = skill.toLowerCase();
      if (textToCheck.includes(lowerSkill) && !profileSkillNames.has(lowerSkill)) {
        missingMandatory += 1;
      }
    }
  }

  // 2. Seniority mismatch
  const exp = vacancy.experienceRequired?.toLowerCase() ?? '';
  const vacSeniority = vacancy.seniority?.toLowerCase() ?? '';
  const titleLower = (vacancy.title ?? '').toLowerCase();
  const senioritySource = exp || vacSeniority || titleLower;
  if (senioritySource.includes('senior') && profile.seniority === 'junior') {
    seniorityMismatch += 1;
  }
  if (senioritySource.includes('junior') && profile.seniority === 'senior') {
    seniorityMismatch += 1;
  }

  return { missingMandatory, seniorityMismatch };
}
