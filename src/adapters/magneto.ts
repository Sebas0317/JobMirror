import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, extractJSONLD, parseISODatePrefix, parseRelativeDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

interface JobPostingLD {
  '@type': 'JobPosting';
  title: string;
  datePosted?: string;
  description?: string;
  hiringOrganization?: { name?: string };
  employmentType?: string | string[];
}

const MAGNETO_BASE_HEADERS: Record<string, string> = {
  ...DEFAULT_HEADERS,
  'Referer': 'https://www.magneto365.com/',
};

function cleanText(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/,\s*$/, '').trim();
}

export class MagnetoAdapter extends BaseAdapter {
  name = 'magneto';
  displayName = 'Magneto365';
  baseUrl = 'https://www.magneto365.com/co/trabajos/buscar/loc-bogota-d.c.-co';

  protected getBaseHeaders(): Record<string, string> {
    return MAGNETO_BASE_HEADERS;
  }

  async fetchListings(page: number, _cfg: AdapterConfig): Promise<ListingItem[]> {
    const url = page > 1 ? `${this.baseUrl}?page=${page}` : this.baseUrl;

    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const items = $('article').filter((_i, el) =>
      ($(el).html() || '').includes('mg_job_card')
    );
    if (!items.length) return [];

    const listings: ListingItem[] = [];
    items.each((_i, el) => {
      const card = $(el);
      const titleEl = card.find('h2 a').first();
      const title = titleEl.text().trim();
      const link = titleEl.attr('href') || '';
      if (!link || !title) return;

      const absoluteUrl = link.startsWith('http') ? link : `https://www.magneto365.com${link}`;
      const companyText = card.find('h3').first().text().trim();
      const salary = cleanText(card.find('p').first().text());
      const location = cleanText(card.find('p').eq(1).text());

      let dateText = card.find('p').eq(2).text().trim();
      if (!dateText) {
        dateText = card.find('.date, .time, [class*="date"], [class*="time"]').first().text().trim();
      }
      if (!dateText) {
        const fullText = card.text();
        const match = fullText.match(/hace\s+\d+\s+(minuto|hora|d[ií]a|semana)/i);
        if (match) dateText = match[0];
      }

      let datePosted: string | undefined;
      if (dateText) {
        datePosted = parseRelativeDate(dateText);
        if (!datePosted) {
          const isoMatch = dateText.match(/(\d{4}-\d{2}-\d{2})/);
          if (isoMatch) {
            datePosted = parseISODatePrefix(isoMatch[1]);
          }
        }
      }

      listings.push({
        title,
        url: absoluteUrl,
        company: companyText.split('|')[0]?.trim() || companyText || undefined,
        location: location || undefined,
        salary: salary || undefined,
        contractType: companyText.split('|')[1]?.trim() || undefined,
        datePosted,
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const data = await this.http.get<string>(item.url).then(r => r.data).catch(() => null);
    if (!data) return {};

    const jsonld = extractJSONLD<JobPostingLD>(data, 'JobPosting');
    let description = '';
    let datePosted: string | undefined;
    let company: string | undefined;
    let contractType: string | undefined;

    if (jsonld) {
      description = jsonld.description
        ? cheerio.load(jsonld.description).text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
        : '';
      if (jsonld.datePosted) {
        datePosted = parseISODatePrefix(jsonld.datePosted);
      }
      if (!item.company && jsonld.hiringOrganization?.name) {
        company = jsonld.hiringOrganization.name;
      }
      if (!item.contractType && jsonld.employmentType) {
        contractType = Array.isArray(jsonld.employmentType)
          ? jsonld.employmentType.join(', ')
          : jsonld.employmentType;
      }
    }

    if (!description || !datePosted) {
      const $ = cheerio.load(data);
      const bodyText = $('body').text();

      if (!description) {
        for (const sel of ['[class*="description"]', '[class*="descripcion"]', '[class*="body"]', '.fs16']) {
          const el = $(sel).first();
          if (el.length) {
            const txt = el.text().trim();
            if (txt.length > 50) {
              description = txt;
              break;
            }
          }
        }
        if (!description) {
          description = bodyText.replace(/\s+/g, ' ').trim().slice(0, 2000);
        }
      }

      if (!datePosted) {
        const pubMatch = bodyText.match(/de publicación\s+(\d{4}-\d{2}-\d{2})/i);
        if (pubMatch) {
          datePosted = parseISODatePrefix(pubMatch[1]);
        }
        if (!datePosted) {
          const dateEl = $('.date, .time, [class*="date"], [class*="time"]').first();
          const dateText = dateEl.text().trim() || bodyText.match(/hace\s+\d+\s+(minuto|hora|d[ií]a|semana)/i)?.[0];
          if (dateText) {
            datePosted = parseRelativeDate(dateText);
          }
        }
      }
    }

    const experienceRequired = description.match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]?.trim();

    return {
      ...(description ? { description } : {}),
      ...(datePosted ? { datePosted } : {}),
      ...(company ? { company } : {}),
      ...(contractType ? { contractType } : {}),
      ...(experienceRequired ? { experienceRequired } : {}),
    };
  }
}
