import { prisma } from '../../db/prisma.ts';
import { getRecommendation, classifyMatch, getCareerPath } from '../../core/recommendationEngine.ts';
import { bold, dim, green, red, yellow, cyan, divider, scoreColor, recommendationBadge, matchTypeBadge } from '../renderer.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatAge(date: Date): string {
  const diff = Math.max(0, Date.now() - date.getTime());
  const min = Math.floor(diff / 60000);
  const hrs = Math.floor(min / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d`;
  if (hrs > 0) return `${hrs}h`;
  return `${min}min`;
}

export async function analyze(id: string) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    console.log(red(`ID inválido: ${id}`));
    return;
  }

  const vacancy = await prisma.vacancy.findUnique({
    where: { id: numericId },
    include: { feedbacks: true },
  });

  if (!vacancy) {
    console.log(red(`Vacante ${id} no encontrada`));
    return;
  }

  const profile = await prisma.profile.findFirst();
  const profileSkills = safeJsonParse<{ name: string; rating: number }[]>(profile?.skills, []);
  const profileSeniority = profile?.seniority ?? 'junior';
  const avoidKeywords = safeJsonParse<string[]>(profile?.avoidKeywords, []);
  const targetRoles = safeJsonParse<string[]>(profile?.targetRoles, []);
  const searchMode = profile?.searchMode ?? 'busqueda_activa';

  const rec = getRecommendation(vacancy, profileSkills, profileSeniority, avoidKeywords, targetRoles, searchMode);
  const mtype = classifyMatch(vacancy, targetRoles);
  const careerPath = getCareerPath(targetRoles, mtype);
  const skillsExtracted = safeJsonParse<string[]>(vacancy.skillsExtracted, []);
  const feedback = vacancy.feedbacks?.[0];

  console.log(`\n${bold('JOBMIRROR — ANÁLISIS')} ${dim('#' + id)}`);
  console.log(divider());

  console.log(`  ${bold(vacancy.title)}`);
  console.log(`  ${dim('Empresa:')}   ${vacancy.company}`);
  console.log(`  ${dim('Fuente:')}    ${vacancy.source}`);
  console.log(`  ${dim('Ubicación:')} ${vacancy.location ?? '—'}`);
  console.log(`  ${dim('Tipo:')}      ${matchTypeBadge(mtype)}`);
  const pubDate = vacancy.publishedAt ?? vacancy.createdAt;
  if (pubDate) {
    console.log(`  ${dim('Publicado:')} Hace ${formatAge(new Date(pubDate))}`);
  }
  console.log();

  console.log(`  ${bold('COMPATIBILIDAD')} ${scoreColor(Math.round(vacancy.score ?? 0))}${dim('/100')}`);
  console.log(`  ${bold('RECOMENDACIÓN')}  ${recommendationBadge(rec)}`);
  console.log();

  console.log(`  ${bold('CAMINO DE CARRERA')}`);
  console.log(`    ${cyan('→')} ${careerPath.join(` ${cyan('→')} `)}`);
  console.log();

  if (vacancy.compatibility !== null && vacancy.compatibility !== undefined) {
    console.log(`  ${dim('Skills Match:')}     ${vacancy.compatibility.toFixed(1)}%`);
  }
  if (vacancy.growth !== null && vacancy.growth !== undefined) {
    console.log(`  ${dim('Crecimiento:')}      ${vacancy.growth}/100`);
  }
  if (vacancy.strategic !== null && vacancy.strategic !== undefined) {
    console.log(`  ${dim('Valor Estrat.:')}    ${vacancy.strategic}/100`);
  }
  console.log(`  ${dim('Modo:')}             ${searchMode === 'busqueda_activa' ? cyan('Búsqueda Activa') : yellow('Carrera Ideal')}`);
  console.log();

  if (skillsExtracted.length > 0) {
    const profileSkillNames = new Set(profileSkills.map(s => s.name.toLowerCase()));
    const matched = skillsExtracted.filter(s => profileSkillNames.has(s.toLowerCase()));
    const missing = skillsExtracted.filter(s => !profileSkillNames.has(s.toLowerCase()));

    console.log(`  ${bold('FORTALEZAS')} ${green('✓')}`);
    for (const s of matched) {
      const entry = profileSkills.find(ps => ps.name.toLowerCase() === s.toLowerCase());
      const rating = entry ? entry.rating : '?';
      console.log(`    ${green('✓')} ${s} ${dim('(rating: ' + rating + '/10)')}`);
    }
    console.log();

    if (missing.length > 0) {
      console.log(`  ${bold('BRECHAS')} ${yellow('⚠')}`);
      for (const s of missing) {
        console.log(`    ${yellow('⚠')} ${s}`);
      }
      console.log();
    }
  }

  if (vacancy.description) {
    console.log(`  ${bold('DESCRIPCIÓN')}`);
    console.log(`  ${dim(vacancy.description.slice(0, 500))}${vacancy.description.length > 500 ? '...' : ''}`);
    console.log();
  }

  if (vacancy.requirements) {
    console.log(`  ${bold('REQUISITOS')}`);
    console.log(`  ${dim(vacancy.requirements.slice(0, 300))}${vacancy.requirements.length > 300 ? '...' : ''}`);
    console.log();
  }

  if (feedback) {
    console.log(`  ${bold('FEEDBACK')}`);
    console.log(`  Estado: ${feedback.status}`);
    if (feedback.notes) console.log(`  Notas: ${feedback.notes}`);
  }
  console.log(divider());
  console.log(dim('job-monitor feedback ' + id + ' INTERESTED|DISCARDED|APPLIED'));
}
