import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseRelativeDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

const TALENT_BASE_HEADERS: Record<string, string> = {
  ...DEFAULT_HEADERS,
  'Referer': 'https://co.talent.com/',
};

export class TalentAdapter extends BaseAdapter {
  name = 'talent';
  displayName = 'Talent.com Colombia';
  baseUrl = 'https://co.talent.com/jobs';

  private snippetCache = new Map<string, string>();

  protected getBaseHeaders(): Record<string, string> {
    return TALENT_BASE_HEADERS;
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const query = cfg.keywords?.length ? cfg.keywords.join(' ') : 'analista';
    const city = cfg.city ?? 'Bogotá';
    const params = new URLSearchParams({ k: query, l: city, sort: 'date' });
    if (page > 1) params.set('p', String(page));
    const url = `${this.baseUrl}?${params.toString()}`;

    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const cards = $('article[class*="JobCard_card"]');
    if (!cards.length) return [];

    const listings: ListingItem[] = [];
    cards.each((_i, el) => {
      const card = $(el);
      const title = card.find('h2[class*="JobCard_title"], h2').first().text().replace(/\s+/g, ' ').trim();
      const href = card.find('a[href]').first().attr('href') || '';
      if (!title || !href) return;

      const absoluteUrl = href.startsWith('http') ? href : `https://co.talent.com${href}`;
      const company = card.find('span[class*="JobCard_company"]').first().text().replace(/\s+/g, ' ').trim();
      const location = card.find('span[class*="JobCard_location"]').first().text().replace(/\s+/g, ' ').trim();
      const snippet = card.find('[class*="JobCard_snippet"]').first().text().replace(/\s+/g, ' ').trim();
      const timeText = card.find('[class*="JobCard_timeText"], [class*="JobCard_footer"]').first().text().replace(/\s+/g, ' ').trim();
      const salaryText = card.find('[class*="salary"], [class*="Salary"]').first().text().replace(/\s+/g, ' ').trim();

      if (snippet) {
        this.snippetCache.set(absoluteUrl, snippet);
      }

      listings.push({
        title,
        url: absoluteUrl,
        company: company || undefined,
        location: location || city,
        salary: salaryText || undefined,
        datePosted: parseRelativeDate(timeText),
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const fallbackSnippet = this.snippetCache.get(item.url) ?? '';
    this.snippetCache.delete(item.url);

    const data = await this.http.get<string>(item.url).then(r => r.data).catch(() => null);
    if (!data) {
      return fallbackSnippet ? { description: fallbackSnippet } : {};
    }

    const $ = cheerio.load(data);
    const descSelectors = [
      '[class*="JobDescription"]',
      '[class*="job-description"]',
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
      description = fallbackSnippet;
    }

    const salary = description
      .match(/\$\s*[\d.,]+(?:\s*(?:a|-)\s*\$?\s*[\d.,]+)?(?:\s*millones?)?/i)?.[0]
      ?.trim();
    const contract = description
      .match(/(Contrato\s+(?:a\s+t[ée]rmino\s+\w+|de\s+obra\s+o\s+labor|de\s+prestaci[óo]n\s+de\s+servicios)|Tiempo\s+(?:Completo|Parcial)|T[ée]rmino\s+(?:Indefinido|Fijo)|Indefinido|Temporal)/i)?.[0]
      ?.trim();
    const experience = description
      .match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]
      ?.trim();

    return {
      ...(description ? { description } : {}),
      ...(salary ? { salary } : {}),
      ...(contract ? { contractType: contract } : {}),
      ...(experience ? { experienceRequired: experience } : {}),
    };
  }
}
