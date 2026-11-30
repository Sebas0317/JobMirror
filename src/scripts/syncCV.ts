import { loadEnv } from '../config/loadEnv.ts';
loadEnv();

import { existsSync, readdirSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { parseCV } from '../core/profileParser.ts';
import { rescoreAllVacancies } from '../core/scheduler.ts';
import { prisma } from '../db/prisma.ts';

function resolveCvFile(argPath?: string): string | null {
  if (argPath) {
    const abs = resolve(argPath);
    return existsSync(abs) ? abs : null;
  }

  const cvDir = resolve(process.cwd(), 'cv');
  if (!existsSync(cvDir)) return null;

  const pdfs = readdirSync(cvDir)
    .filter(name => name.toLowerCase().endsWith('.pdf'))
    .sort();

  return pdfs.length > 0 ? join(cvDir, pdfs[0]) : null;
}

async function main() {
  const filePath = resolveCvFile(process.argv[2]);
  if (!filePath) {
    console.error('No se encontró ningún PDF en ./cv/ ni en la ruta proporcionada.');
    console.error('Coloca tu hoja de vida en cv/mi-cv.pdf y vuelve a ejecutar: npm run cv:sync');
    process.exitCode = 1;
    return;
  }

  console.log(`Leyendo CV: ${filePath}`);
  const parsed = await parseCV(filePath);
  const existing = await prisma.profile.findFirst();

  const data = {
    name: parsed.name && parsed.name !== 'Unknown' ? parsed.name : (existing?.name ?? 'Unknown'),
    seniority: parsed.seniority ?? existing?.seniority ?? 'junior',
    skills: JSON.stringify(parsed.skills ?? []),
    experience: parsed.experience ?? existing?.experience ?? 0,
    targetRoles: JSON.stringify(parsed.targetRoles ?? []),
    preferredLocations: JSON.stringify(parsed.preferredLocations ?? []),
    avoidKeywords: JSON.stringify(parsed.avoidKeywords ?? []),
    education: parsed.education ?? existing?.education ?? null,
    cvPath: filePath,
    searchMode: parsed.searchMode ?? existing?.searchMode ?? 'busqueda_activa',
  };

  if (existing) {
    await prisma.profile.update({ where: { id: existing.id }, data });
  } else {
    await prisma.profile.create({ data });
  }

  // Keep config/search-profile.json aligned as local fallback
  const searchProfilePath = resolve(process.cwd(), 'config', 'search-profile.json');
  writeFileSync(
    searchProfilePath,
    JSON.stringify(
      {
        preferredLocations: parsed.preferredLocations ?? ['Bogotá'],
        targetRoles: parsed.targetRoles ?? [],
        skills: (parsed.skills ?? []).map(s => s.name),
        experience: `${parsed.experience ?? 0} años`,
        education: parsed.education ?? '',
        careerGoals: parsed.targetRoles ?? [],
      },
      null,
      2
    ) + '\n',
    'utf-8'
  );

  const rescored = await rescoreAllVacancies();

  console.log(`\n✓ Perfil actualizado: ${data.name} (${data.seniority}, ${data.experience} años exp.)`);
  console.log(`  Skills detectados: ${(parsed.skills ?? []).length}`);
  console.log(`  Roles objetivo:    ${(parsed.targetRoles ?? []).join(', ') || '—'}`);
  console.log(`  Vacantes re-evaluadas: ${rescored}`);
}

main()
  .catch((err: unknown) => {
    console.error('Error sincronizando CV:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
