import { bold, dim, green, yellow, table, divider } from '../renderer.ts';
import { runPipeline } from '../../core/scheduler.ts';

export async function scan(asJson = false) {
  const start = Date.now();
  if (!asJson) {
    console.log(`\n${bold('JOBMIRROR — SCAN')}`);
    console.log(divider());
    console.log(dim('Escaneando fuentes habilitadas...\n'));
  }

  const result = await runPipeline();
  const elapsedSec = Number(((Date.now() - start) / 1000).toFixed(1));

  if (asJson) {
    console.log(JSON.stringify({ ...result, elapsedSec }, null, 2));
    return;
  }

  console.log(green(`\n✓ Pipeline completado en ${elapsedSec}s`));
  console.log(`  Total almacenadas: ${bold(result.total.toString())} (${result.newCount} nuevas)`);
  if (result.errors > 0) {
    console.log(`  ${yellow(`Advertencias/errores: ${result.errors}`)}`);
  }
  console.log();

  if (Object.keys(result.bySource).length > 0) {
    const rows = Object.entries(result.bySource).map(([src, count]) => [
      src,
      count.toString(),
      dim('vacantes'),
    ]);
    console.log(table(['Fuente', 'Count', ''], rows));
  }

  console.log(divider());
  console.log(dim('Corre job-monitor today para ver los mejores matches'));
}
