import { prisma } from '../../db/prisma.ts';
import { getRecommendation, classifyMatch } from '../../core/recommendationEngine.ts';
import { bold, dim, red, yellow, cyan, table, divider, scoreColor, recommendationBadge, matchTypeBadge } from '../renderer.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function today() {
  const profile = await prisma.profile.findFirst();
  if (!profile) {
    console.log(red('No hay perfil. Crea uno con: job-monitor profile upload <cv.pdf>'));
    return;
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  let vacancies = await prisma.vacancy.findMany({
    where: {
      OR: [
        { publishedAt: { gte: since } },
        { AND: [{ publishedAt: null }, { createdAt: { gte: since } }] },
      ],
    },
    orderBy: { score: 'desc' },
    take: 10,
  });

  let showingFallback = false;
  if (vacancies.length === 0) {
    vacancies = await prisma.vacancy.findMany({
      orderBy: { score: 'desc' },
      take: 10,
    });
    showingFallback = vacancies.length > 0;
  }

  if (vacancies.length === 0) {
    console.log(dim('No hay vacantes. Corre job-monitor scan primero.'));
    return;
  }

  const profileSkills = safeJsonParse<{ name: string; rating: number }[]>(profile.skills, []);
  const profileSeniority = profile.seniority;
  const avoidKeywords = safeJsonParse<string[]>(profile.avoidKeywords, []);
  const targetRoles = safeJsonParse<string[]>(profile.targetRoles, []);
  const searchMode = profile.searchMode ?? 'busqueda_activa';

  console.log(`\n${bold('JOBMIRROR — TODAY')}`);
  console.log(divider());
  console.log(`${dim('Última actualización:')} ${new Date().toLocaleString()}`);
  if (showingFallback) {
    console.log(yellow('Sin vacantes nuevas en las últimas 24h — mostrando top general:'));
  }
  console.log(`${dim('Vacantes mostradas:')}  ${vacancies.length}`);
  console.log(`${dim('Modo:')}                ${searchMode === 'busqueda_activa' ? cyan('Búsqueda Activa') : yellow('Carrera Ideal')}`);
  console.log();

  const headers = ['ID', 'Vacante', 'Empresa', 'Tipo', 'Match', 'Recomendación'];
  const rows = vacancies.map((v) => {
    const rec = getRecommendation(v, profileSkills, profileSeniority, avoidKeywords, targetRoles, searchMode);
    const mtype = classifyMatch(v, targetRoles);
    const title = v.title.length > 30 ? v.title.slice(0, 28) + '..' : v.title;
    const company = (v.company || '').length > 18 ? v.company.slice(0, 16) + '..' : (v.company || '—');
    return [
      v.id.toString(),
      title,
      company,
      matchTypeBadge(mtype),
      scoreColor(Math.round(v.score ?? 0)) + dim('/100'),
      recommendationBadge(rec),
    ];
  });

  console.log(table(headers, rows));
  console.log(divider());
  console.log(dim('job-monitor analyze <id> — para ver análisis detallado'));
  console.log(dim('job-monitor feedback <id> <status> — para dar feedback'));
}
