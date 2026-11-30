import { prisma } from '../../db/prisma.ts';
import { loadActiveProfile } from '../../core/scheduler.ts';
import { getRecommendation, classifyMatch } from '../../core/recommendationEngine.ts';
import { bold, dim, cyan, table, divider, scoreColor, recommendationBadge, matchTypeBadge } from '../renderer.ts';

export async function feed(args: string[], asJson = false) {
  const sourceFilter = args[0]?.toLowerCase();
  const profile = await loadActiveProfile();

  const where = sourceFilter ? { source: sourceFilter } : {};
  const [total, vacancies] = await Promise.all([
    prisma.vacancy.count({ where }),
    prisma.vacancy.findMany({
      where,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: 25,
    }),
  ]);

  const enriched = vacancies.map(v => ({
    id: v.id,
    title: v.title,
    company: v.company,
    location: v.location,
    source: v.source,
    salary: v.salary,
    url: v.url,
    publishedAt: v.publishedAt,
    score: v.score,
    matchType: classifyMatch(v, profile.targetRoles),
    recommendation: getRecommendation(
      v,
      profile.skills,
      profile.seniority,
      profile.avoidKeywords,
      profile.targetRoles,
      profile.searchMode,
    ),
  }));

  if (asJson) {
    console.log(JSON.stringify({ total, filter: sourceFilter ?? null, vacancies: enriched }, null, 2));
    return;
  }

  if (enriched.length === 0) {
    console.log(dim(sourceFilter
      ? `No hay vacantes de "${sourceFilter}". Corre job-monitor scan primero.`
      : 'No hay vacantes. Corre job-monitor scan primero.'));
    return;
  }

  const validSources = [...new Set(enriched.map(v => v.source).filter(Boolean))];

  console.log(`\n${bold('JOBMIRROR — FEED')}`);
  console.log(divider());
  console.log(`${dim('Total en DB:')} ${total} vacantes`);
  if (sourceFilter) {
    console.log(`${dim('Filtro:')}     ${cyan(sourceFilter)}`);
  } else {
    console.log(`${dim('Fuentes:')}    ${validSources.map(s => cyan(s)).join(', ')}`);
  }
  console.log(`${dim('Mostrando:')}  ${enriched.length} más recientes`);
  console.log();

  const headers = ['ID', 'Vacante', 'Empresa', 'Fuente', 'Tipo', 'Score', 'Recom.'];
  const rows = enriched.map((v) => {
    const title = v.title.length > 30 ? v.title.slice(0, 28) + '..' : v.title;
    const company = (v.company || '').length > 16 ? v.company.slice(0, 14) + '..' : (v.company || '—');
    return [
      v.id.toString(),
      title,
      company,
      v.source || '—',
      matchTypeBadge(v.matchType),
      scoreColor(Math.round(v.score ?? 0)) + dim('/100'),
      recommendationBadge(v.recommendation),
    ];
  });

  console.log(table(headers, rows));
  console.log();
  console.log(dim('  Usa: job-monitor feed <fuente>   — filtrar por fuente'));
  console.log(dim('       job-monitor analyze <id>    — ver detalle'));
  console.log(divider());
}
