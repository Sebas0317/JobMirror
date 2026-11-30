import { loadEnv } from '../config/loadEnv.ts';
loadEnv();

import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { prisma } from '../db/prisma.ts';
import { rescoreAllVacancies } from '../core/scheduler.ts';

async function main() {
  const filePath = resolve(process.cwd(), 'profile.json');
  if (!existsSync(filePath)) {
    console.error('profile.json not found in project root.');
    process.exitCode = 1;
    return;
  }
  const raw = readFileSync(filePath, 'utf-8');
  const data = JSON.parse(raw) as {
    name: string;
    seniority?: string;
    skills?: unknown[];
    experience?: number;
    targetRoles?: string[];
    preferredLocations?: string[];
    avoidKeywords?: string[];
    education?: string | null;
  };

  const existing = await prisma.profile.findFirst();
  const payload = {
    name: data.name,
    seniority: data.seniority ?? 'junior',
    skills: JSON.stringify(data.skills ?? []),
    experience: data.experience ?? 0,
    targetRoles: JSON.stringify(data.targetRoles ?? []),
    preferredLocations: JSON.stringify(data.preferredLocations ?? []),
    avoidKeywords: JSON.stringify(data.avoidKeywords ?? []),
    education: data.education ?? null,
  };

  if (existing) {
    await prisma.profile.update({ where: { id: existing.id }, data: payload });
  } else {
    await prisma.profile.create({ data: payload });
  }

  const rescored = await rescoreAllVacancies();
  console.log(`Profile saved. Rescored ${rescored} vacancies.`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
