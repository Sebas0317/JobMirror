import { loadEnv } from '../config/loadEnv.ts';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseRelativeDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

interface SerpApiJob {
  job_id?: string;
  title?: string;
  company_name?: string;
  location?: string;
  via?: string;
  description?: string;
  share_link?: string;
  apply_options?: Array<{ title?: string; link?: string }>;
  job_highlights?: Array<{ title?: string; items?: string[] }>;
  detected_extensions?: {
    posted_at?: string;
    schedule_type?: string;
    salary?: string;
  };
}

interface SerpApiGoogleJobsResponse {
  jobs_results?: SerpApiJob[];
  serpapi_pagination?: {
    next_page_token?: string;
  };
  error?: string;
}

function parseGoogleJobsRelativeDate(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const esParsed = parseRelativeDate(text);
  if (esParsed) return esParsed;

  const enMatch = text.match(/(\d+)\s+(minute|hour|day|week|month)s?\s+ago/i);
  if (!enMatch) return undefined;
  const num = Number.parseInt(enMatch[1], 10);
  const unit = enMatch[2].toLowerCase();
  const now = new Date();
  if (unit === 'minute') now.setMinutes(now.getMinutes() - num);
  else if (unit === 'hour') now.setHours(now.getHours() - num);
  else if (unit === 'day') now.setDate(now.getDate() - num);
  else if (unit === 'week') now.setDate(now.getDate() - num * 7);
  else if (unit === 'month') now.setMonth(now.getMonth() - num);
  return now.toISOString();
}

export class GoogleJobsAdapter extends BaseAdapter {
  name = 'google_jobs';
  displayName = 'Google Jobs Colombia (SerpApi)';
  baseUrl = 'https://serpapi.com/search.json';

  private detailCache = new Map<string, Partial<RawVacancy>>();
  private nextPageToken: string | undefined;

  protected getBaseHeaders(): Record<string, string> {
    return {
      ...DEFAULT_HEADERS,
      'Accept': 'application/json',
    };
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    loadEnv();
    const apiKey = (typeof cfg.apiKey === 'string' && cfg.apiKey.trim())
      || process.env.SERPAPI_API_KEY?.trim();

    if (!apiKey) {
      if (page === 1) {
        console.warn('  google_jobs: SERPAPI_API_KEY no configurada en .env — omitiendo fuente.');
      }
      return [];
    }

    if (page === 1) {
      this.nextPageToken = undefined;
    } else if (!this.nextPageToken) {
      return [];
    }

    const query = cfg.keywords?.length ? cfg.keywords.join(' ') : 'analista de datos';
    const city = cfg.city ?? 'Bogota';
    const location = /colombia/i.test(city) ? city : `${city}, Colombia`;

    const params = new URLSearchParams({
      engine: 'google_jobs',
      q: query,
      location,
      gl: 'co',
      hl: 'es',
      api_key: apiKey,
    });
    if (page > 1 && this.nextPageToken) {
      params.set('next_page_token', this.nextPageToken);
    }

    const { data } = await this.http.get<SerpApiGoogleJobsResponse>(`${this.baseUrl}?${params.toString()}`);
    if (data?.error) {
      throw new Error(`SerpApi error: ${data.error}`);
    }

    this.nextPageToken = data?.serpapi_pagination?.next_page_token;
    const jobs = Array.isArray(data?.jobs_results) ? data.jobs_results : [];
    if (!jobs.length) return [];

    const listings: ListingItem[] = [];
    for (const job of jobs) {
      const title = job.title?.trim();
      const url = job.apply_options?.[0]?.link || job.share_link;
      if (!title || !url) continue;

      const qualifications = job.job_highlights
        ?.filter(h => /calificaciones|qualifications|requisitos|requirements/i.test(h.title ?? ''))
        .flatMap(h => h.items ?? [])
        .join('\n');

      const description = job.description?.trim() ?? '';
      const exp = `${description} ${qualifications ?? ''}`
        .match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]
        ?.trim();

      this.detailCache.set(url, {
        description,
        ...(qualifications ? { requirements: qualifications } : {}),
        ...(exp ? { experienceRequired: exp } : {}),
      });

      listings.push({
        title,
        url,
        company: job.company_name?.trim() || undefined,
        location: job.location?.trim() || location,
        salary: job.detected_extensions?.salary?.trim() || undefined,
        contractType: job.detected_extensions?.schedule_type?.trim() || undefined,
        datePosted: parseGoogleJobsRelativeDate(job.detected_extensions?.posted_at),
      });
    }

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const cached = this.detailCache.get(item.url);
    if (cached) {
      this.detailCache.delete(item.url);
      return cached;
    }
    return {};
  }
}
