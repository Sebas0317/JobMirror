import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

interface GetOnBoardCompany {
  data?: {
    attributes?: {
      name?: string;
    };
  };
}

interface GetOnBoardJob {
  id: string;
  attributes?: {
    title?: string;
    description?: string;
    functions?: string;
    desirable?: string;
    benefits?: string;
    remote?: boolean;
    remote_modality?: string;
    countries?: string[];
    location_cities?: string[];
    min_salary?: number | null;
    max_salary?: number | null;
    published_at?: number;
    modality?: { data?: { id?: string } };
    seniority?: { data?: { id?: string } };
    company?: GetOnBoardCompany;
  };
  links?: {
    public_url?: string;
  };
}

interface GetOnBoardResponse {
  data?: GetOnBoardJob[];
}

const GETONBRD_SENIORITY: Record<string, string> = {
  '1': 'Sin experiencia',
  '2': 'Junior',
  '3': 'Semi Senior',
  '4': 'Senior',
  '5': 'Experto',
};

function stripHtml(html: string | undefined): string {
  if (!html) return '';
  const $ = cheerio.load(html);
  return $.text().replace(/\s+/g, ' ').trim();
}

function formatUsdSalary(min?: number | null, max?: number | null): string | undefined {
  if (min && max) return `USD $${min.toLocaleString('en-US')} - $${max.toLocaleString('en-US')}`;
  if (min) return `USD $${min.toLocaleString('en-US')}+`;
  if (max) return `Hasta USD $${max.toLocaleString('en-US')}`;
  return undefined;
}

export class GetOnBoardAdapter extends BaseAdapter {
  name = 'getonbrd';
  displayName = 'Get on Board';
  baseUrl = 'https://www.getonbrd.com/api/v0/search/jobs';

  private detailCache = new Map<string, Partial<RawVacancy>>();

  protected getBaseHeaders(): Record<string, string> {
    return {
      ...DEFAULT_HEADERS,
      'Accept': 'application/json',
      'Referer': 'https://www.getonbrd.com/',
    };
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const query = cfg.keywords?.length ? cfg.keywords.join(' ') : 'colombia';
    const url = `${this.baseUrl}?query=${encodeURIComponent(query)}&per_page=20&page=${page}&expand=%5B%22company%22%5D`;

    const { data } = await this.http.get<GetOnBoardResponse>(url);
    const jobs = Array.isArray(data?.data) ? data.data : [];
    if (!jobs.length) return [];

    const listings: ListingItem[] = [];
    for (const job of jobs) {
      const attrs = job.attributes;
      const publicUrl = job.links?.public_url;
      if (!attrs?.title || !publicUrl) continue;

      const countries = attrs.countries ?? [];
      const acceptsColombia =
        attrs.remote === true ||
        countries.some(c => /colombia|remoto|remote|latam|anywhere/i.test(c));
      if (!acceptsColombia) continue;

      const company = attrs.company?.data?.attributes?.name?.trim() || undefined;
      const cities = attrs.location_cities?.length ? attrs.location_cities.join(', ') : '';
      const location = cities || countries.join(', ') || (attrs.remote ? 'Remoto (Colombia)' : 'Colombia');
      const salary = formatUsdSalary(attrs.min_salary, attrs.max_salary);
      const datePosted = typeof attrs.published_at === 'number'
        ? new Date(attrs.published_at * 1000).toISOString()
        : undefined;
      const contractType = attrs.remote_modality || attrs.modality?.data?.id || undefined;

      const descParts = [
        stripHtml(attrs.description),
        stripHtml(attrs.functions),
      ].filter(Boolean);
      const reqText = stripHtml(attrs.desirable);

      const seniorityId = attrs.seniority?.data?.id;
      const mappedSeniority = seniorityId ? (GETONBRD_SENIORITY[String(seniorityId)] ?? String(seniorityId)) : undefined;

      this.detailCache.set(publicUrl, {
        description: descParts.join('\n\n'),
        ...(reqText ? { requirements: reqText } : {}),
        ...(mappedSeniority ? { experienceRequired: mappedSeniority } : {}),
      });

      listings.push({
        title: attrs.title.trim(),
        url: publicUrl,
        company,
        location,
        salary,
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
