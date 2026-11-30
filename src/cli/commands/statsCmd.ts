import { prisma } from '../../db/prisma.ts';
import { bold, dim, green, red, table, divider } from '../renderer.ts';

export async function stats(asJson = false) {
  const [totalVacancies, totalFeedbacks, feedbacksByStatus, bySource, avgScore, profile] =
    await Promise.all([
      prisma.vacancy.count(),
      prisma.feedback.count(),
      prisma.feedback.groupBy({ by: ['status'], _count: true }),
      prisma.vacancy.groupBy({ by: ['source'], _count: true }),
      prisma.vacancy.aggregate({ _avg: { score: true } }),
      prisma.profile.findFirst(),
    ]);

  if (asJson) {
    console.log(JSON.stringify({
      profile: profile ? { name: profile.name, seniority: profile.seniority, experience: profile.experience } : null,
      totalVacancies,
      averageScore: avgScore._avg.score !== null ? Number(avgScore._avg.score.toFixed(1)) : null,
      totalFeedbacks,
      bySource: Object.fromEntries(bySource.map(s => [s.source, s._count])),
      feedbacksByStatus: Object.fromEntries(feedbacksByStatus.map(f => [f.status, f._count])),
    }, null, 2));
    return;
  }

  console.log(`\n${bold('JOBMIRROR — STATS')}`);
  console.log(divider());

  console.log(`  ${dim('Perfil:')}       ${profile ? green(profile.name) : red('Sin perfil')}`);
  console.log(`  ${dim('Vacantes total:')} ${totalVacancies}`);
  console.log(`  ${dim('Score promedio:')} ${avgScore._avg.score?.toFixed(1) ?? '—'}${dim('/100')}`);
  console.log(`  ${dim('Feedbacks:')}     ${totalFeedbacks}`);
  console.log();

  if (bySource.length > 0) {
    console.log(`  ${bold('VACANTES POR FUENTE')}`);
    const rows = bySource.map(s => [s.source, s._count.toString()]);
    console.log(table(['Fuente', 'Count'], rows));
    console.log();
  }

  if (feedbacksByStatus.length > 0) {
    console.log(`  ${bold('FEEDBACKS POR ESTADO')}`);
    const rows = feedbacksByStatus.map(f => [f.status, f._count.toString()]);
    console.log(table(['Estado', 'Count'], rows));
  }

  console.log(divider());
}
