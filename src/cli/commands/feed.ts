import { prisma } from '../../db/prisma.ts';
import { getRecommendation, classifyMatch } from '../../core/recommendationEngine.ts';
import { bold, dim, red, cyan, table, divider, scoreColor, recommendationBadge, matchTypeBadge } from '../renderer.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function feed(args: string[]) {
  const sourceFilter = args[0]?.toLowerCase();

  const profile = await prisma.profile.findFirst();
  if (!profile) {
    console.log(red('No hay perfil. Crea uno con: job-monitor profile upload <cv.pdf>'));
    return;
  }

  const profileSkills = safeJsonParse<{ name: string; rating: number }[]>(profile.skills, []);
  const profileSeniority = profile.seniority;
  const avoidKeywords = safeJsonParse<string[]>(profile.avoidKeywords, []);
  const targetRoles = safeJsonParse<string[]>(profile.targetRoles, []);
  const searchMode = profile.searchMode ?? 'busqueda_activa';

  const where = sourceFilter ? { source: sourceFilter } : {};
  const total = await prisma.vacancy.count({ where });

  const vacancies = await prisma.vacancy.findMany({
    where,
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    take: 25,
  });

  if (vacancies.length === 0) {
    console.log(dim(sourceFilter
      ? `No hay vacantes de "${sourceFilter}". Corre job-monitor scan primero.`
      : 'No hay vacantes. Corre job-monitor scan primero.'));
    return;
  }

  const validSources = [...new Set(vacancies.map(v => v.source).filter(Boolean))];

  console.log(`\n${bold('JOBMIRROR — FEED')}`);
  console.log(divider());
  console.log(`${dim('Total en DB:')} ${total} vacantes`);
  if (sourceFilter) {
    console.log(`${dim('Filtro:')}     ${cyan(sourceFilter)}`);
  } else {
    console.log(`${dim('Fuentes:')}    ${validSources.map(s => cyan(s)).join(', ')}`);
  }
  console.log(`${dim('Mostrando:')}  ${vacancies.length} más recientes`);
  console.log();

  const headers = ['ID', 'Vacante', 'Empresa', 'Fuente', 'Tipo', 'Score', 'Recom.'];
  const rows = vacancies.map((v) => {
    const rec = getRecommendation(v, profileSkills, profileSeniority, avoidKeywords, targetRoles, searchMode);
    const mtype = classifyMatch(v, targetRoles);
    const title = v.title.length > 30 ? v.title.slice(0, 28) + '..' : v.title;
    const company = (v.company || '').length > 16 ? v.company.slice(0, 14) + '..' : (v.company || '—');
    return [
      v.id.toString(),
      title,
      company,
      v.source || '—',
      matchTypeBadge(mtype),
      scoreColor(Math.round(v.score ?? 0)) + dim('/100'),
      recommendationBadge(rec),
    ];
  });

  console.log(table(headers, rows));
  console.log();
  console.log(dim('  Usa: job-monitor feed <fuente>   — filtrar por fuente'));
  console.log(dim('       job-monitor analyze <id>    — ver detalle'));
  console.log(divider());
}
