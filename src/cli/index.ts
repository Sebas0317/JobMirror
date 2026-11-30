import { loadEnv } from '../config/loadEnv.ts';
loadEnv();

import { scan } from './commands/scan.ts';
import { today } from './commands/today.ts';
import { analyze } from './commands/analyze.ts';
import { profileCmd } from './commands/profileCmd.ts';
import { sourcesCmd } from './commands/sourcesCmd.ts';
import { feedbackCmd } from './commands/feedbackCmd.ts';
import { stats } from './commands/statsCmd.ts';
import { feed } from './commands/feed.ts';
import { bold, cyan, dim, red } from './renderer.ts';
import { prisma } from '../db/prisma.ts';

const USAGE = `
${bold('JOBMIRROR')} ${dim('v1.0.0 — Personal Job Intelligence')}

${bold('USO')}
  job-monitor ${dim('<comando>')} [${dim('args')}] [${dim('--json')}]

${bold('COMANDOS')}
  ${cyan('scan')}              ${dim('Ejecutar pipeline completo (scrape + score + store)')}
  ${cyan('today')}             ${dim('Mejores matches del día (últimas 24h)')}
  ${cyan('feed')}   [${dim('fuente')}]    ${dim('Últimas vacantes sin filtro de score')}
  ${cyan('analyze')} ${dim('<id>')}       ${dim('Análisis profundo de una vacante')}
  ${cyan('profile')}           ${dim('Gestión del perfil (show, upload)')}
  ${cyan('sources')}           ${dim('Listar y configurar fuentes')}
  ${cyan('feedback')} ${dim('<id> <status>')} ${dim('Dar feedback a una vacante')}
  ${cyan('stats')}             ${dim('Estadísticas del sistema')}
  ${cyan('help')}              ${dim('Mostrar esta ayuda')}

${bold('FLAGS')}
  ${cyan('--json')}            ${dim('Salida estructurada JSON (ideal para agentes IA)')}

${bold('EJEMPLOS')}
  ${dim('job-monitor scan --json')}
  ${dim('job-monitor today --json')}
  ${dim('job-monitor feed computrabajo --json')}
  ${dim('job-monitor analyze 42 --json')}
  ${dim('job-monitor profile upload ./cv/mi-cv.pdf')}
  ${dim('job-monitor sources enable google_jobs')}
  ${dim('job-monitor feedback 42 APPLIED')}
`;

async function main() {
  const rawArgs = process.argv.slice(2);
  const asJson = rawArgs.includes('--json');
  const cleanArgs = rawArgs.filter(a => a !== '--json');
  const [command, ...args] = cleanArgs;

  if (!command || command === 'help') {
    console.log(USAGE);
    return;
  }

  try {
    switch (command) {
      case 'scan':
        await scan(asJson);
        break;
      case 'today':
        await today(asJson);
        break;
      case 'analyze':
        if (!args[0]) {
          console.log(red('Error:') + ' Especifica el ID de la vacante. Ej: ' + dim('job-monitor analyze 42'));
          return;
        }
        await analyze(args[0], asJson);
        break;
      case 'profile':
        await profileCmd(args);
        break;
      case 'sources':
        await sourcesCmd(args);
        break;
      case 'feedback':
        if (!args[0] || !args[1]) {
          console.log(red('Error:') + ' Uso: job-monitor feedback <id> <INTERESTED|DISCARDED|APPLIED>');
          return;
        }
        await feedbackCmd(args[0], args[1]);
        break;
      case 'feed':
        await feed(args, asJson);
        break;
      case 'stats':
        await stats(asJson);
        break;
      default:
        console.log(red(`Comando desconocido: ${command}`));
        console.log(USAGE);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (asJson) {
      console.error(JSON.stringify({ error: message }));
    } else {
      console.error(red('Error:'), message);
    }
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();
