import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

let loaded = false;

/**
 * Loads key=value pairs from `.env` in the project root into `process.env`
 * without overriding variables already defined in the environment.
 */
export function loadEnv(): void {
  if (loaded || process.env.JEST_WORKER_ID !== undefined) return;
  loaded = true;

  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
