import { bold, dim, green, yellow, table, divider } from '../renderer.ts';
import { runPipeline } from '../../core/scheduler.ts';

export async function scan() {
  console.log(`\n${bold('JOBMIRROR — SCAN')}`);
  console.log(divider());
  console.log(dim('Escaneando fuentes habilitadas...\n'));

  const start = Date.now();
  const { total, bySource, errors } = await runPipeline();
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  console.log(green(`\n✓ Pipeline completado en ${elapsed}s`));
  console.log(`  Total vacantes: ${bold(total.toString())}`);
  if (errors > 0) {
    console.log(`  ${yellow(`Advertencias/errores: ${errors}`)}`);
  }
  console.log();

  if (Object.keys(bySource).length > 0) {
    const rows = Object.entries(bySource).map(([src, count]) => [
      src,
      count.toString(),
      dim('vacantes'),
    ]);
    console.log(table(['Fuente', 'Count', ''], rows));
  }

  console.log(divider());
  console.log(dim('Corre job-monitor today para ver los mejores matches'));
}
