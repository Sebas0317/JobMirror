import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { getRandomHeaders } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

interface AjgJobData {
  slug?: string;
  req_id?: string;
  title?: string;
  description?: string;
  responsibilities?: string;
  qualifications?: string;
  city?: string;
  country?: string;
  full_location?: string;
  location_type?: string;
  employment_type?: string;
  hiring_organization?: string;
  posted_date?: string;
  create_date?: string;
  apply_url?: string;
  meta_data?: {
    canonical_url?: string | null;
  };
}

interface AjgApiResponse {
  jobs?: Array<{ data?: AjgJobData }>;
  totalCount?: number;
}

function cleanHtml(raw: string | undefined): string {
  if (!raw) return '';
  return cheerio.load(raw).text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseAjgDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  // Normalize +0000 offset to +00:00 for universal Date parsing
  const normalized = raw.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return undefined;
  const now = new Date();
  return (d > now ? now : d).toISOString();
}

export class AjgAdapter extends BaseAdapter {
  name = 'ajg';
  displayName = 'Arthur J. Gallagher (AJG)';
  baseUrl = 'https://jobs.ajg.com/api/jobs';

  private detailCache = new Map<string, Partial<RawVacancy>>();

  constructor() {
    super();
    // jobs.ajg.com (iCIMS Jibe API) rejects HTML navigation headers like Sec-Fetch-Dest/Referer
    this.http = axios.create({
      headers: {
        Accept: 'application/json',
        ...getRandomHeaders(),
      },
      timeout: 20000,
    });
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const country = typeof cfg.country === 'string' && cfg.country.trim()
      ? cfg.country.trim()
      : 'Colombia';

    const params = new URLSearchParams({
      page: String(page),
      limit: '10',
      country,
      sortBy: 'posted_date',
      descending: 'true',
    });
    if (cfg.keywords?.length) {
      params.set('keywords', cfg.keywords.join(' '));
    }

    const url = `${this.baseUrl}?${params.toString()}`;
    const { data } = await this.http.get<AjgApiResponse>(url);
    const entries = Array.isArray(data?.jobs) ? data.jobs : [];
    if (!entries.length) return [];

    const listings: ListingItem[] = [];
    for (const entry of entries) {
      const job = entry.data;
      if (!job?.title) continue;

      const slug = job.slug || job.req_id;
      const icimsJobUrl = job.apply_url?.replace(/\/login\/?(\?.*)?$/, '/job');
      const publicUrl = job.meta_data?.canonical_url
        || icimsJobUrl
        || (slug ? `https://jobs.ajg.com/ajg-home/jobs/${slug}` : undefined);
      if (!publicUrl) continue;

      const descriptionParts = [
        cleanHtml(job.description),
        cleanHtml(job.responsibilities),
      ].filter(Boolean);
      const description = descriptionParts.join('\n\n');
      const requirements = cleanHtml(job.qualifications);
      const expText = `${requirements} ${description}`;
      const experienceRequired = expText
        .match(/(\d+\+?\s*(?:years?|años?|meses?)\s*(?:of\s+|de\s+)?(?:experience|experiencia|exp))/i)?.[1]
        ?.trim();

      const location = job.full_location?.trim()
        || [job.city, job.country].filter(Boolean).join(', ')
        || country;
      const company = job.hiring_organization?.trim() || 'Gallagher';
      const contractType = job.employment_type?.trim() || job.location_type?.trim() || undefined;
      const datePosted = parseAjgDate(job.posted_date || job.create_date);

      this.detailCache.set(publicUrl, {
        description,
        ...(requirements ? { requirements } : {}),
        ...(experienceRequired ? { experienceRequired } : {}),
      });

      listings.push({
        title: job.title.trim(),
        url: publicUrl,
        company,
        location,
        contractType,
        datePosted,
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
