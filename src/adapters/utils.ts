import axios from 'axios';
import type { AxiosInstance } from 'axios';

export const DEFAULT_HEADERS: Record<string, string> = {
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'es-CO,es;q=0.9,en;q=0.8',
  'Accept-Encoding': 'gzip, deflate, br',
  'DNT': '1',
  'Connection': 'keep-alive',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
};

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_5_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/115.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/115.0',
];

const SPANISH_MONTHS: Record<string, number> = {
  ene: 0, enero: 0, jan: 0, january: 0,
  feb: 1, febrero: 1, february: 1,
  mar: 2, marzo: 2, march: 2,
  abr: 3, abril: 3, apr: 3, april: 3,
  may: 4, mayo: 4,
  jun: 5, junio: 5, june: 5,
  jul: 6, julio: 6, july: 6,
  ago: 7, agosto: 7, aug: 7, august: 7,
  sep: 8, sept: 8, septiembre: 8, setiembre: 8, september: 8,
  oct: 9, octubre: 9, october: 9,
  nov: 10, noviembre: 10, november: 10,
  dic: 11, diciembre: 11, dec: 11, december: 11,
};

export function getRandomHeaders(): Record<string, string> {
  const ua = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  return {
    'User-Agent': ua,
  };
}

export function createHttpClient(baseHeaders?: Record<string, string>): AxiosInstance {
  const headers = { ...DEFAULT_HEADERS, ...baseHeaders };
  return axios.create({
    headers,
    timeout: 20000,
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export async function fetchWithRetry(url: string, http: AxiosInstance, maxRetries = 3): Promise<string> {
  let attempt = 0;
  while (true) {
    try {
      const response = await http.get<string>(url);
      if (response.status === 429) {
        attempt++;
        if (attempt > maxRetries) {
          throw new Error(`HTTP 429 Too Many Requests after ${maxRetries} retries: ${url}`);
        }
        const retryAfterSec = Number.parseInt(String(response.headers['retry-after'] ?? '5'), 10);
        const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 30000)
          : 5000;
        await sleep(waitMs);
        continue;
      }
      return response.data;
    } catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 429 || (status !== undefined && status >= 500)) {
        attempt++;
        if (attempt > maxRetries) throw err;
        const backoff = Math.min(2 ** attempt, 30) * 1000;
        await sleep(backoff);
        continue;
      }
      throw err;
    }
  }
}

export function parseRelativeDate(text: string): string | undefined {
  const match = text.match(/hace\s+(\d+)\s+(minuto|hora|d[ií]a|semana)/i);
  if (!match) return undefined;
  const num = Number.parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const now = new Date();
  if (unit.startsWith('minuto')) now.setMinutes(now.getMinutes() - num);
  else if (unit.startsWith('hora')) now.setHours(now.getHours() - num);
  else if (unit.startsWith('d')) now.setDate(now.getDate() - num);
  else if (unit.startsWith('semana')) now.setDate(now.getDate() - num * 7);
  return now.toISOString();
}

export function parseSpanishDate(text: string): string | undefined {
  const cleaned = text.replace(/^publicado\s+/i, '').trim();
  const match = cleaned.match(/(\d{1,2})\s+(?:de\s+)?([a-záéíóúñ]+)\.?\s+(?:de\s+)?(\d{4})/i);
  if (match) {
    const day = Number.parseInt(match[1], 10);
    const monthKey = match[2].toLowerCase();
    const year = Number.parseInt(match[3], 10);
    const month = SPANISH_MONTHS[monthKey];
    if (month !== undefined) {
      const date = new Date(year, month, day, 12, 0, 0);
      if (!Number.isNaN(date.getTime())) {
        const now = new Date();
        return (date > now ? now : date).toISOString();
      }
    }
  }
  const fallback = new Date(cleaned);
  if (!Number.isNaN(fallback.getTime())) {
    fallback.setHours(12, 0, 0, 0);
    const now = new Date();
    return (fallback > now ? now : fallback).toISOString();
  }
  return undefined;
}

export function parseISODatePrefix(text: string): string | undefined {
  const isoPrefix = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    const [, y, m, d] = isoPrefix;
    // Preserve full timestamp if present and valid; otherwise anchor at noon local time
    if (text.includes('T')) {
      const fullDate = new Date(text);
      if (!Number.isNaN(fullDate.getTime())) return fullDate.toISOString();
    }
    const localDate = new Date(Number(y), Number(m) - 1, Number(d), 12, 0, 0);
    if (!Number.isNaN(localDate.getTime())) {
      const now = new Date();
      return (localDate > now ? now : localDate).toISOString();
    }
  }
  return undefined;
}

export function parseAbsoluteDate(text: string): string | undefined {
  return parseSpanishDate(text) ?? parseISODatePrefix(text);
}

export function extractJSONLD<T = Record<string, unknown>>(html: string, type: string): T | null {
  const regex = /<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(regex)) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed && parsed['@type'] === type) return parsed as T;
    } catch { /* skip invalid JSON */ }
  }
  return null;
}

export async function tryFetch(url: string, http: AxiosInstance): Promise<string | null> {
  try {
    const { data } = await http.get<string>(url.split('#')[0]);
    return data;
  } catch {
    return null;
  }
}
