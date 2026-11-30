import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseISODatePrefix, parseRelativeDate, parseSpanishDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

const MICHAELPAGE_BASE_HEADERS: Record<string, string> = {
  ...DEFAULT_HEADERS,
  'Referer': 'https://www.michaelpage.com.co/',
};

export class MichaelPageAdapter extends BaseAdapter {
  name = 'michaelpage';
  displayName = 'Michael Page Colombia';
  baseUrl = 'https://www.michaelpage.com.co/jobs';

  protected getBaseHeaders(): Record<string, string> {
    return MICHAELPAGE_BASE_HEADERS;
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const params = new URLSearchParams();
    if (cfg.keywords?.length) {
      params.set('search', cfg.keywords.join(' '));
    }
    // Drupal pagination is 0-indexed (?page=0 is page 1)
    if (page > 1) {
      params.set('page', String(page - 1));
    }
    const qs = params.toString();
    const url = qs ? `${this.baseUrl}?${qs}` : this.baseUrl;

    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const links = $('a[href*="/job-detail/"]');
    if (!links.length) return [];

    const seen = new Set<string>();
    const listings: ListingItem[] = [];
    links.each((_i, el) => {
      const href = $(el).attr('href') || '';
      const title = $(el).text().replace(/\s+/g, ' ').trim();
      if (!href || !title || title.length < 4) return;
      if (/^(ver|view|aplicar|apply|detalles)/i.test(title)) return;

      const cleanHref = href.split('#')[0];
      const absoluteUrl = cleanHref.startsWith('http')
        ? cleanHref
        : `https://www.michaelpage.com.co${cleanHref}`;
      if (seen.has(absoluteUrl)) return;
      seen.add(absoluteUrl);

      const card = $(el).closest('article, li, .job-search-job, [class*="job"]');
      const location = card.find('[class*="location"], [class*="ubicacion"]').first().text().replace(/\s+/g, ' ').trim();

      listings.push({
        title,
        url: absoluteUrl,
        company: 'Michael Page Colombia',
        location: location || (cfg.city ?? 'Colombia'),
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const data = await this.http.get<string>(item.url).then(r => r.data).catch(() => null);
    if (!data) return {};

    const $ = cheerio.load(data);
    const bodyText = $('body').text().replace(/\s+/g, ' ');

    const descSelectors = [
      '.job-description',
      '[class*="job-body"]',
      '[class*="description"]',
      'main article',
      'main',
    ];
    let description = '';
    for (const sel of descSelectors) {
      const el = $(sel).first();
      if (el.length) {
        const txt = el.text().replace(/\s+/g, ' ').trim();
        if (txt.length > 80) {
          description = txt.slice(0, 3000);
          break;
        }
      }
    }
    if (!description) {
      description = bodyText.trim().slice(0, 2000);
    }

    // Extract structured summary pairs ("Ubicación" -> value, "Tipo de contrato" -> value)
    let location: string | undefined;
    let contractType: string | undefined;
    $('.job-summary li, .summary-item, [class*="summary"] li').each((_i, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      const locMatch = txt.match(/ubicaci[óo]n\s*:?\s*(.+)/i);
      if (locMatch?.[1] && !location) location = locMatch[1].trim();
      const contractMatch = txt.match(/tipo\s+de\s+contrato\s*:?\s*(.+)/i);
      if (contractMatch?.[1] && !contractType) contractType = contractMatch[1].trim();
    });

    const salary = bodyText
      .match(/\$\s*[\d.,]+(?:\s*(?:a|-)\s*\$?\s*[\d.,]+)?(?:\s*millones?)?/i)?.[0]
      ?.trim();
    const experience = bodyText
      .match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]
      ?.trim();

    let datePosted: string | undefined;
    const metaDate = $('meta[property="article:published_time"], time[datetime]').first().attr('content')
      || $('time[datetime]').first().attr('datetime');
    if (metaDate) {
      datePosted = parseISODatePrefix(metaDate);
    }
    if (!datePosted) {
      const dateMatch = bodyText.match(/(?:publicado|fecha)\s*:?\s*(\d{1,2}\s+(?:de\s+)?[a-záéíóúñ]+\s+(?:de\s+)?\d{4}|hace\s+\d+\s+(?:minuto|hora|d[ií]a|semana))/i);
      if (dateMatch?.[1]) {
        datePosted = parseSpanishDate(dateMatch[1]) ?? parseRelativeDate(dateMatch[1]);
      }
    }

    return {
      description,
      ...(location ? { location } : {}),
      ...(contractType ? { contractType } : {}),
      ...(salary ? { salary } : {}),
      ...(experience ? { experienceRequired: experience } : {}),
      ...(datePosted ? { datePosted } : {}),
    };
  }
}
