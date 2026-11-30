import { existsSync } from 'fs';
import { prisma } from '../../db/prisma.ts';
import { parseCV } from '../../core/profileParser.ts';
import { bold, dim, green, red, yellow, cyan, table, divider } from '../renderer.ts';
import type { SkillEntry } from '../../models/Profile.ts';

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function profileCmd(args: string[]) {
  const sub = args[0];

  if (!sub || sub === 'show') {
    await showProfile();
    return;
  }

  if (sub === 'upload') {
    const filePath = args[1];
    if (!filePath) {
      console.log(red('Error:') + ' Especifica la ruta del CV. Ej: ' + dim('job-monitor profile upload ./cv.pdf'));
      return;
    }
    if (!existsSync(filePath)) {
      console.log(red('Error:') + ` Archivo no encontrado: ${filePath}`);
      return;
    }
    await uploadCV(filePath);
    return;
  }

  console.log(red(`Subcomando desconocido: ${sub}`));
  console.log(dim('Uso: job-monitor profile show | upload <path>'));
}

async function showProfile() {
  const profile = await prisma.profile.findFirst();
  if (!profile) {
    console.log(yellow('No hay perfil. Crea uno con: job-monitor profile upload <cv.pdf>'));
    return;
  }

  const skills = safeJsonParse<SkillEntry[]>(profile.skills, []);
  const targetRoles = safeJsonParse<string[]>(profile.targetRoles, []);
  const locations = safeJsonParse<string[]>(profile.preferredLocations, []);
  const avoid = safeJsonParse<string[]>(profile.avoidKeywords, []);

  console.log(`\n${bold('JOBMIRROR — PROFILE')}`);
  console.log(divider());
  console.log(`  ${dim('Nombre:')}     ${profile.name}`);
  console.log(`  ${dim('Seniority:')}  ${profile.seniority}`);
  console.log(`  ${dim('Exp (años):')} ${profile.experience}`);
  if (profile.education) console.log(`  ${dim('Educación:')}  ${profile.education}`);
  console.log();

  if (skills.length > 0) {
    console.log(`  ${bold('SKILLS')}`);
    const rows = [...skills]
      .sort((a, b) => b.rating - a.rating)
      .map(s => {
        const filled = Math.max(0, Math.min(5, Math.round(s.rating / 2)));
        return [s.name, '█'.repeat(filled) + dim('░'.repeat(5 - filled)), `${s.rating}/10`];
      });
    console.log(table(['Skill', 'Nivel', 'Rating'], rows));
    console.log();
  }

  if (targetRoles.length > 0) {
    console.log(`  ${bold('ROLES OBJETIVO')}`);
    for (const r of targetRoles) console.log(`    • ${r}`);
    console.log();
  }

  if (locations.length > 0) {
    console.log(`  ${bold('UBICACIONES')}`);
    for (const l of locations) console.log(`    • ${l}`);
    console.log();
  }

  if (avoid.length > 0) {
    console.log(`  ${bold('EVITAR')}`);
    for (const k of avoid) console.log(`    ✗ ${k}`);
    console.log();
  }

  console.log(`  ${bold('MODO BÚSQUEDA')}`);
  const searchMode = profile.searchMode ?? 'busqueda_activa';
  console.log(`    ${searchMode === 'busqueda_activa' ? cyan('Búsqueda Activa') : yellow('Carrera Ideal')}`);
  console.log();

  console.log(divider());
  console.log(dim('Para actualizar: job-monitor profile upload <nuevo-cv.pdf>'));
}

async function uploadCV(filePath: string) {
  console.log(`\n${bold('JOBMIRROR — PROFILE UPLOAD')}`);
  console.log(divider());
  console.log(`  ${dim('Leyendo CV:')} ${filePath}`);

  try {
    const parsed = await parseCV(filePath);

    console.log(`  ${dim('Nombre:')}     ${parsed.name ?? '?'}`);
    console.log(`  ${dim('Seniority:')}  ${parsed.seniority ?? '?'}`);
    console.log(`  ${dim('Exp (años):')} ${parsed.experience ?? 0}`);
    if (parsed.education) {
      console.log(`  ${dim('Educación:')}  ${parsed.education.slice(0, 100)}`);
    }
    console.log();

    if (parsed.skills && parsed.skills.length > 0) {
      console.log(`  ${bold('SKILLS DETECTADOS')} ${green(parsed.skills.length.toString())}`);
      const rows = parsed.skills.map(s => [s.name, `${s.rating}/10`]);
      console.log(table(['Skill', 'Rating'], rows));
    }
    console.log(`  ${dim('Modo:')} ${parsed.searchMode === 'carrera_ideal' ? yellow('Carrera Ideal') : cyan('Búsqueda Activa')}`);
    console.log();

    const existing = await prisma.profile.findFirst();
    const data = {
      name: parsed.name ?? existing?.name ?? 'Unknown',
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
      console.log(green('✓ Perfil actualizado'));
    } else {
      await prisma.profile.create({ data });
      console.log(green('✓ Perfil creado'));
    }

    console.log(divider());
    console.log(dim('Corre job-monitor profile show para ver el perfil completo'));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(red('Error al procesar CV:'), message);
  }
}
