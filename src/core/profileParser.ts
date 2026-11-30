import { readFile } from 'fs/promises';
import { extractSkills } from './skillExtractor.ts';
import type { Profile, SkillEntry } from '../models/Profile.ts';

const MONTH_INDEX: Record<string, number> = {
  january: 0, enero: 0,
  february: 1, febrero: 1,
  march: 2, marzo: 2,
  april: 3, abril: 3,
  may: 4, mayo: 4,
  june: 5, junio: 5,
  july: 6, julio: 6,
  august: 7, agosto: 7,
  september: 8, septiembre: 8,
  october: 9, octubre: 9,
  november: 10, noviembre: 10,
  december: 11, diciembre: 11,
};

const SKILL_DISPLAY_NAMES: Record<string, string> = {
  sql: 'SQL',
  mysql: 'MySQL',
  postgresql: 'PostgreSQL',
  mongodb: 'MongoDB',
  redis: 'Redis',
  'power bi': 'Power BI',
  tableau: 'Tableau',
  looker: 'Looker',
  excel: 'Excel',
  dax: 'DAX',
  'power query': 'Power Query',
  python: 'Python',
  r: 'R',
  pandas: 'Pandas',
  etl: 'ETL',
  reporting: 'Reporting',
  'data analysis': 'Data Analysis',
  'data visualization': 'Data Visualization',
  kpis: 'KPIs',
  'machine learning': 'Machine Learning',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  react: 'React',
  'next.js': 'Next.js',
  vue: 'Vue',
  angular: 'Angular',
  'html/css': 'HTML/CSS',
  'node.js': 'Node.js',
  java: 'Java',
  'c#': 'C#',
  go: 'Go',
  php: 'PHP',
  'rest api': 'REST API',
  git: 'Git',
  docker: 'Docker',
  kubernetes: 'Kubernetes',
  aws: 'AWS',
  azure: 'Azure',
  gcp: 'GCP',
  linux: 'Linux',
  'ci/cd': 'CI/CD',
  'qa / testing': 'QA / Testing',
  'scrum / agile': 'Scrum / Agile',
};

interface PdfPage {
  text: string;
}

interface PdfParseResult {
  pages?: PdfPage[];
}

async function extractTextFromPDF(filePath: string): Promise<string> {
  const buffer = await readFile(filePath);
  const uint8 = new Uint8Array(buffer);
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: uint8 });
  const result = (await parser.getText()) as PdfParseResult | undefined;
  return result?.pages?.map(p => p.text).join('\n') ?? '';
}

function extractName(text: string): string {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 10)) {
    if (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3}$/.test(line) && line.length < 50) {
      return line;
    }
  }
  return 'Unknown';
}

function extractSeniority(text: string): 'junior' | 'mid' | 'senior' {
  const lower = text.toLowerCase();
  if (/\b(junior|jr\.?|trainee|practicante)\b/.test(lower)) return 'junior';
  if (/\b(senior|sr\.?|lead|principal|architect)\b/.test(lower)) return 'senior';
  if (/\b(mid|semi-senior|intermediate|middle)\b/.test(lower)) return 'mid';
  return 'junior';
}

export function parseDateRange(text: string): number {
  const monthsPat = Object.keys(MONTH_INDEX).join('|');
  const datePattern = new RegExp(
    `(${monthsPat})\\s+(\\d{4})\\s*[-–]\\s*(?:(${monthsPat})\\s+(\\d{4})|(present|actualidad|now|current))`,
    'gi'
  );
  let totalMonths = 0;
  for (const m of text.matchAll(datePattern)) {
    const startMonth = MONTH_INDEX[m[1].toLowerCase()];
    const startYear = Number.parseInt(m[2], 10);
    if (startMonth === undefined || Number.isNaN(startYear)) continue;

    let endMonth: number;
    let endYear: number;
    if (m[5]) {
      const now = new Date();
      endMonth = now.getMonth();
      endYear = now.getFullYear();
    } else if (m[3] && m[4]) {
      const parsedEndMonth = MONTH_INDEX[m[3].toLowerCase()];
      const parsedEndYear = Number.parseInt(m[4], 10);
      if (parsedEndMonth === undefined || Number.isNaN(parsedEndYear)) continue;
      endMonth = parsedEndMonth;
      endYear = parsedEndYear;
    } else {
      continue;
    }

    const diff = (endYear - startYear) * 12 + (endMonth - startMonth);
    if (diff > 0) {
      totalMonths += diff;
    }
  }
  return Math.round(totalMonths / 12);
}

function formatSkillName(canonical: string): string {
  return SKILL_DISPLAY_NAMES[canonical.toLowerCase()]
    ?? canonical.charAt(0).toUpperCase() + canonical.slice(1);
}

function extractSkillsFromSection(text: string): SkillEntry[] {
  const lower = text.toLowerCase();
  const sectionIdx = lower.search(/\b(habilidades|skills|tecnolog[ií]as|competencias)\b/);
  const skillsSectionText = sectionIdx >= 0 ? text.slice(sectionIdx) : '';

  const inSkillsSection = new Set(
    skillsSectionText ? extractSkills(skillsSectionText).map(s => s.toLowerCase()) : []
  );
  const allFound = extractSkills(text);

  const seen = new Set<string>();
  const entries: SkillEntry[] = [];
  for (const canonical of allFound) {
    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      name: formatSkillName(canonical),
      rating: inSkillsSection.has(key) ? 7 : 5,
    });
  }

  return entries;
}

function extractEducation(text: string): string | undefined {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let capture = false;
  const eduLines: string[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes('educación') || lower.includes('education') || lower.includes('educacion')) {
      capture = true;
      continue;
    }
    if (capture) {
      if (
        lower.includes('certificaciones') ||
        lower.includes('certifications') ||
        lower.includes('habilidades') ||
        lower.includes('skills') ||
        lower.includes('proyectos') ||
        lower.includes('projects') ||
        lower.includes('experiencia') ||
        lower.includes('experience') ||
        lower.includes('idiomas') ||
        lower.includes('languages')
      ) {
        break;
      }
      eduLines.push(line);
    }
  }

  return eduLines.length > 0
    ? eduLines.join('\n').replace(/\n{2,}/g, '\n').trim()
    : undefined;
}

function titleCaseRole(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map(w => (w.toLowerCase() === 'bi' || w.toLowerCase() === 'qa' || w.toLowerCase() === 'ti'
      ? w.toUpperCase()
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function extractTargetRoles(text: string): string[] {
  const roles = new Set<string>();
  const existingLower = new Set<string>();

  const rolePatterns = [
    /\b(?:junior\s+)?(?:data|business|bi|reporting|analytics|qa|product|systems)\s+(?:analyst|engineer|scientist|developer|specialist|manager|consultant)\b/gi,
    /\b(?:frontend|front-end|backend|back-end|full[\s-]?stack|software|web|mobile|cloud|devops)\s+(?:developer|engineer|architect)\b/gi,
    /\b(?:desarrollador(?:a)?|ingenier[oa]|analista|científic[oa]|consultor(?:a)?)\s+(?:de\s+)?(?:datos|negocios|bi|reporting|inteligencia|software|sistemas|frontend|backend|full[\s-]?stack|qa|calidad|procesos)\b/gi,
  ];

  for (const pattern of rolePatterns) {
    for (const match of text.matchAll(pattern)) {
      const formatted = titleCaseRole(match[0]);
      const key = formatted.toLowerCase();
      if (!existingLower.has(key)) {
        existingLower.add(key);
        roles.add(formatted);
      }
    }
  }

  return Array.from(roles);
}

function extractLocations(text: string): string[] {
  const lower = text.toLowerCase();
  const knownLocations = ['bogotá', 'bogota', 'medellín', 'medellin', 'cali', 'barranquilla', 'cartagena', 'remoto', 'remote', 'hibrido', 'hybrid'];
  const found = knownLocations.filter(l => lower.includes(l));
  return found.map(l => l.charAt(0).toUpperCase() + l.slice(1));
}

function extractAvoidKeywords(seniority: 'junior' | 'mid' | 'senior'): string[] {
  if (seniority === 'senior') {
    return ['practicante', 'trainee', 'pasante'];
  }
  if (seniority === 'mid') {
    return ['director', 'principal', 'staff', 'practicante'];
  }
  return ['senior', 'lead', 'manager', 'director', 'architect', 'principal', 'staff'];
}

export async function parseCV(filePath: string): Promise<Partial<Profile>> {
  const text = await extractTextFromPDF(filePath);
  const parsed = await parseCVFromText(text);
  return { ...parsed, cvPath: filePath };
}

export async function parseCVFromText(text: string): Promise<Partial<Profile>> {
  const seniority = extractSeniority(text);
  return {
    name: extractName(text),
    seniority,
    experience: parseDateRange(text),
    skills: extractSkillsFromSection(text),
    targetRoles: extractTargetRoles(text),
    preferredLocations: extractLocations(text),
    avoidKeywords: extractAvoidKeywords(seniority),
    education: extractEducation(text),
    searchMode: 'busqueda_activa',
  };
}
