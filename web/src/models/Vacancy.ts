import type { MatchType, Recommendation } from './types';

export interface Vacancy {
  id: number;
  title: string;
  company: string;
  location?: string | null;
  source: string;
  url: string;
  description: string;
  requirements?: string | null;
  publishedAt?: string | null;
  salary?: string | null;
  contractType?: string | null;
  experienceRequired?: string | null;
  skillsExtracted?: string[] | string | null;
  score?: number | null;
  compatibility?: number | null;
  growth?: number | null;
  strategic?: number | null;
  createdAt?: string;
  matchType?: MatchType;
  recommendation?: Recommendation;
  careerPath?: string[];
}
