import { readFile, writeFile } from 'fs/promises';
import { join } from 'path';
import { bold, dim, green, red, table, divider } from '../renderer.ts';

interface SourceEntry {
  enabled: boolean;
  city?: string;
  keywords?: string[];
  pages?: number;
  note?: string;
}

type SourcesFile = Record<string, SourceEntry | number | string | boolean>;

const configPath = join(process.cwd(), 'config', 'sources.json');

function isSourceEntry(value: unknown): value is SourceEntry {
  return typeof value === 'object' && value !== null && 'enabled' in value;
}

async function loadSources(): Promise<SourcesFile> {
  return JSON.parse(await readFile(configPath, 'utf-8')) as SourcesFile;
}

async function saveSources(sources: SourcesFile): Promise<void> {
  await writeFile(configPath, JSON.stringify(sources, null, 2) + '\n');
}

export async function sourcesCmd(args: string[]) {
  const sub = args[0];

  if (!sub || sub === 'list') {
    await listSources();
    return;
  }

  if (sub === 'enable' || sub === 'disable') {
    const name = args[1];
    if (!name) {
      console.log(red('Error:') + ' Especifica la fuente. Ej: ' + dim('job-monitor sources enable indeed'));
      return;
    }
    await toggleSource(name, sub === 'enable');
    return;
  }

  console.log(red(`Subcomando desconocido: ${sub}`));
  console.log(dim('Uso: job-monitor sources list | enable <name> | disable <name>'));
}

async function listSources() {
  const sources = await loadSources();
  console.log(`\n${bold('JOBMIRROR — SOURCES')}`);
  console.log(divider());
  console.log(`  ${dim('Config:')} config/sources.json\n`);

  const rows = Object.entries(sources)
    .filter((entry): entry is [string, SourceEntry] => isSourceEntry(entry[1]))
    .map(([name, cfg]) => [
      name,
      cfg.enabled ? green('✓ enabled') : red('✗ disabled'),
      cfg.city ?? '—',
      cfg.keywords?.join(', ') || '—',
    ]);

  console.log(table(['Fuente', 'Estado', 'Ciudad', 'Keywords'], rows));
  console.log(divider());
  console.log(dim('job-monitor sources enable <name> — para activar'));
  console.log(dim('job-monitor sources disable <name> — para desactivar'));
}

async function toggleSource(name: string, enable: boolean) {
  const sources = await loadSources();
  const entry = sources[name];
  if (!isSourceEntry(entry)) {
    const available = Object.entries(sources)
      .filter(([, v]) => isSourceEntry(v))
      .map(([k]) => k);
    console.log(red(`Fuente desconocida: ${name}`));
    console.log(dim('Disponibles: ' + available.join(', ')));
    return;
  }
  entry.enabled = enable;
  await saveSources(sources);
  console.log(enable ? green(`✓ ${name} habilitado`) : red(`✗ ${name} deshabilitado`));
}
