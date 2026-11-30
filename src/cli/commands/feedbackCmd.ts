import { prisma } from '../../db/prisma.ts';
import { green, red } from '../renderer.ts';

const VALID_STATUSES = ['INTERESTED', 'DISCARDED', 'APPLIED'];

export async function feedbackCmd(id: string, status: string) {
  const upper = status.toUpperCase();
  if (!VALID_STATUSES.includes(upper)) {
    console.log(red('Error:') + ` Estado inválido: ${status}. Usa: INTERESTED, DISCARDED o APPLIED`);
    return;
  }

  const vacancyId = Number(id);
  if (!Number.isInteger(vacancyId) || vacancyId <= 0) {
    console.log(red(`ID inválido: ${id}`));
    return;
  }

  const vacancy = await prisma.vacancy.findUnique({ where: { id: vacancyId } });
  if (!vacancy) {
    console.log(red(`Vacante ${id} no encontrada`));
    return;
  }

  const existing = await prisma.feedback.findFirst({ where: { vacancyId } });
  if (existing) {
    await prisma.feedback.update({ where: { id: existing.id }, data: { status: upper } });
  } else {
    await prisma.feedback.create({ data: { vacancyId, status: upper } });
  }

  console.log(green(`✓ Feedback guardado: ${vacancy.title} → ${upper}`));
}
