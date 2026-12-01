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
  duckdb: 'DuckDB',
  django: 'Django',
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

const LOWERCASE_CONNECTORS = new Set(['de', 'del', 'y', 'en', 'e', 'of', 'and']);
const UPPERCASE_ACRONYMS = new Set(['bi', 'qa', 'ti', 'it', 'ai', 'ml', 'etl', 'sql']);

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

function extractSectionText(text: string, startHeaders: RegExp, stopHeaders: RegExp): string {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let capturing = false;
  const collected: string[] = [];

  for (const line of lines) {
    if (!capturing) {
      if (startHeaders.test(line)) {
        capturing = true;
      }
      continue;
    }
    if (stopHeaders.test(line) && line.length < 60) {
      break;
    }
    collected.push(line);
  }
  return collected.join('\n');
}

function escapeRegex(s: string): string {
  return s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
}

function countOccurrences(text: string, term: string): number {
  const regex = new RegExp(`(?<![\\p{L}])${escapeRegex(term)}(?![\\p{L}])`, 'giu');
  return Array.from(text.matchAll(regex)).length;
}

function isQualifiedNear(text: string, term: string, qualifierPattern: RegExp): boolean {
  const regex = new RegExp(`.{0,40}(?<![\\p{L}])${escapeRegex(term)}(?![\\p{L}]).{0,45}`, 'giu');
  for (const m of text.matchAll(regex)) {
    if (qualifierPattern.test(m[0])) return true;
  }
  return false;
}

function extractSkillsFromSection(text: string): SkillEntry[] {
  const allFound = extractSkills(text);
  if (allFound.length === 0) return [];

  const skillsSection = extractSectionText(
    text,
    /^(habilidades|skills|tecnolog[ií]as|competencias)/i,
    /^(experiencia|experience|proyectos|projects|educaci[óo]n|education|certificaciones|certifications)/i,
  );
  const experienceSection = extractSectionText(
    text,
    /^(experiencia|experience)/i,
    /^(proyectos|projects|educaci[óo]n|education|certificaciones|certifications|habilidades|skills)/i,
  );
  const certsSection = extractSectionText(
    text,
    /^(certificaciones|certifications)/i,
    /^(experiencia|experience|proyectos|projects|educaci[óo]n|education|habilidades|skills|idiomas|languages)/i,
  );

  const inSkills = new Set(extractSkills(skillsSection).map(s => s.toLowerCase()));
  const inExperience = new Set(extractSkills(experienceSection).map(s => s.toLowerCase()));
  const inCerts = new Set(extractSkills(certsSection).map(s => s.toLowerCase()));

  const seen = new Set<string>();
  const entries: SkillEntry[] = [];

  for (const canonical of allFound) {
    const key = canonical.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const displayName = formatSkillName(canonical);
    let rating = 5;

    if (inSkills.has(key)) rating += 1;
    if (inExperience.has(key)) {
      rating += 1;
      const expHits = countOccurrences(experienceSection, canonical);
      if (expHits >= 2) rating += 1;
    }
    if (inCerts.has(key)) rating += 1;

    // Respect explicit proficiency hints in the CV ("Avanzado" vs "básico")
    const markedAdvanced = isQualifiedNear(text, canonical, /\b(avanzad[oa]|advanced|expert[oa]?)\b/i);
    const markedBasic = isQualifiedNear(text, canonical, /\b(b[áa]sic[oa]|basic|inicial|fundamentos)\b/i);

    if (markedAdvanced) rating += 1;
    if (markedBasic) rating = Math.min(rating - 1, 5);

    const clamped = Math.max(4, Math.min(9, rating));
    entries.push({ name: displayName, rating: clamped });
  }

  return entries.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
}

function extractEducation(text: string): string | undefined {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let capture = false;
  const eduLines: string[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/^(educación|education|educacion|formaci[óo]n)/i.test(lower)) {
      capture = true;
      continue;
    }
    if (capture) {
      if (
        /^(certificaciones|certifications|habilidades|skills|proyectos|projects|experiencia|experience|idiomas|languages)/i.test(lower)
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
    .map((w, idx) => {
      const lower = w.toLowerCase();
      if (UPPERCASE_ACRONYMS.has(lower)) return lower.toUpperCase();
      if (idx > 0 && LOWERCASE_CONNECTORS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function extractTargetRoles(text: string): string[] {
  const roles = new Set<string>();
  const existingLower = new Set<string>();

  const addRole = (raw: string) => {
    const formatted = titleCaseRole(raw);
    const key = formatted.toLowerCase();
    if (!existingLower.has(key)) {
      existingLower.add(key);
      roles.add(formatted);
    }
  };

  const rolePatterns = [
    /\b(?:junior\s+)?(?:data|business|bi|reporting|analytics|qa|product|systems)\s+(?:analyst|engineer|scientist|developer|specialist|manager|consultant)\b/gi,
    /\b(?:frontend|front-end|backend|back-end|full[\s-]?stack|software|web|mobile|cloud|devops)\s+(?:developer|engineer|architect)\b/gi,
    /\b(?:desarrollador(?:a)?|ingenier[oa]|analista|científic[oa]|consultor(?:a)?)\s+(?:de\s+)?(?:datos|negocios|bi|reporting|inteligencia|software|sistemas|frontend|backend|full[\s-]?stack|qa|calidad|procesos)\b/gi,
  ];

  for (const pattern of rolePatterns) {
    for (const match of text.matchAll(pattern)) {
      addRole(match[0]);
    }
  }

  // Enrich with adjacent target roles when strongly supported by CV keywords
  const lower = text.toLowerCase();
  if ((lower.includes('power bi') || lower.includes('business intelligence')) && (lower.includes('analista de datos') || lower.includes('data analyst'))) {
    addRole('BI Analyst');
    addRole('Analista BI');
  }
  if (lower.includes('reportes') || lower.includes('reporting')) {
    if (lower.includes('analista de datos') || lower.includes('data analyst')) {
      addRole('Reporting Analyst');
    }
  }

  return Array.from(roles);
}

function extractLocations(text: string): string[] {
  const knownLocations = ['bogotá', 'bogota', 'medellín', 'medellin', 'cali', 'barranquilla', 'cartagena', 'ibagué', 'ibague', 'remoto', 'remote', 'hibrido', 'hybrid'];
  const found = knownLocations.filter(l => new RegExp(`(?<![\\p{L}])${l}(?![\\p{L}])`, 'iu').test(text));
  return Array.from(new Set(found.map(l => l.charAt(0).toUpperCase() + l.slice(1))));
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
