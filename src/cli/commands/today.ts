import { prisma } from '../../db/prisma.ts';
import { loadActiveProfile } from '../../core/scheduler.ts';
import { getRecommendation, classifyMatch } from '../../core/recommendationEngine.ts';
import { bold, dim, yellow, cyan, table, divider, scoreColor, recommendationBadge, matchTypeBadge } from '../renderer.ts';

export async function today(asJson = false) {
  const profile = await loadActiveProfile();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  let vacancies = await prisma.vacancy.findMany({
    where: {
      OR: [
        { publishedAt: { gte: since } },
        { AND: [{ publishedAt: null }, { createdAt: { gte: since } }] },
      ],
    },
    orderBy: { score: 'desc' },
    take: 15,
  });

  let showingFallback = false;
  if (vacancies.length === 0) {
    vacancies = await prisma.vacancy.findMany({
      orderBy: { score: 'desc' },
      take: 15,
    });
    showingFallback = vacancies.length > 0;
  }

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
    console.log(JSON.stringify({
      profile: profile.name,
      searchMode: profile.searchMode,
      showingFallback,
      count: enriched.length,
      vacancies: enriched,
    }, null, 2));
    return;
  }

  if (enriched.length === 0) {
    console.log(dim('No hay vacantes. Corre job-monitor scan primero.'));
    return;
  }

  console.log(`\n${bold('JOBMIRROR — TODAY')}`);
  console.log(divider());
  console.log(`${dim('Última actualización:')} ${new Date().toLocaleString()}`);
  if (showingFallback) {
    console.log(yellow('Sin vacantes nuevas en las últimas 24h — mostrando top general:'));
  }
  console.log(`${dim('Vacantes mostradas:')}  ${enriched.length}`);
  console.log(`${dim('Modo:')}                ${profile.searchMode === 'busqueda_activa' ? cyan('Búsqueda Activa') : yellow('Carrera Ideal')}`);
  console.log();

  const headers = ['ID', 'Vacante', 'Empresa', 'Tipo', 'Match', 'Recomendación'];
  const rows = enriched.slice(0, 10).map((v) => {
    const title = v.title.length > 30 ? v.title.slice(0, 28) + '..' : v.title;
    const company = (v.company || '').length > 18 ? v.company.slice(0, 16) + '..' : (v.company || '—');
    return [
      v.id.toString(),
      title,
      company,
      matchTypeBadge(v.matchType),
      scoreColor(Math.round(v.score ?? 0)) + dim('/100'),
      recommendationBadge(v.recommendation),
    ];
  });

  console.log(table(headers, rows));
  console.log(divider());
  console.log(dim('job-monitor analyze <id> — para ver análisis detallado'));
  console.log(dim('job-monitor feedback <id> <status> — para dar feedback'));
}
