import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseRelativeDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

const COMPUTRABAJO_BASE_HEADERS: Record<string, string> = {
  ...DEFAULT_HEADERS,
  'Referer': 'https://co.computrabajo.com/',
};

export class ComputrabajoAdapter extends BaseAdapter {
  name = 'computrabajo';
  displayName = 'Computrabajo';
  baseUrl = 'https://co.computrabajo.com/empleos-en-bogota-dc';

  protected getBaseHeaders(): Record<string, string> {
    return COMPUTRABAJO_BASE_HEADERS;
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const city = cfg.city?.toLowerCase() ?? 'bogota-dc';
    const url = page > 1
      ? `https://co.computrabajo.com/empleos-en-${city}?by=publicationtime&page=${page}`
      : `https://co.computrabajo.com/empleos-en-${city}?by=publicationtime`;

    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const items = $('.js-o-link, a[class*="title"], .t_offer_list .offer_title a, article a[href*="empleos"]');
    if (!items.length) return [];

    const listings: ListingItem[] = [];
    items.each((_i, el) => {
      const link = $(el).attr('href') || '';
      const title = $(el).text().trim();
      if (!link || !title) return;

      const article = $(el).closest('article, .box, .offer, [class*="offer"], li');
      const company = article.find('a[offer-grid-article-company-url], a.fc_base.t_ellipsis, a[href*="empresa"]').first().text().trim();
      // Computrabajo puts location in <span class="mr10">; skip star ratings like "4,6" and the title
      const candidateLocations = article
        .find('p.fs16 span.mr10, span.mr10:not(.dIB), [class*="location"], [class*="ubicacion"], [class*="city"]')
        .map((_idx, node) => $(node).text().trim())
        .get()
        .filter(txt => txt && txt !== title && !/^\d+[.,]\d+$/.test(txt));
      const location = candidateLocations[0];
      const listingSalary = article.find('span.dIB.mr10').first().text().trim();

      let dateText = article.find('.fs13.fc_aux').first().text().trim();
      if (!dateText) {
        dateText = article.find('.time, [class*="time"], [class*="date"], .fc_aux').first().text().trim();
      }
      // Strip volatile #lc=ListOffers-Score-N fragment so re-scans deduplicate reliably
      const cleanLink = link.split('#')[0];
      const absoluteUrl = cleanLink.startsWith('http') ? cleanLink : `https://co.computrabajo.com${cleanLink}`;

      listings.push({
        title,
        url: absoluteUrl,
        company: company || undefined,
        location,
        salary: listingSalary.includes('$') ? listingSalary : undefined,
        datePosted: parseRelativeDate(dateText),
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const data = await this.http.get<string>(item.url.split('#')[0]).then(r => r.data).catch(() => null);
    if (!data) return {};

    const $ = cheerio.load(data);
    const bodyText = $('body').text();

    const descSelectors = [
      '[class*="description"]', '[class*="descripcion"]',
      'div.mb40.pb40.bb1', '.fs16.lh20.mt15', '.offer_description',
      '#offer_description', '[itemprop="description"]', 'main',
    ];
    let description = '';
    for (const sel of descSelectors) {
      const el = $(sel);
      if (el.length) {
        description = el.text().trim();
        if (description.length > 50) break;
      }
    }
    if (!description) {
      description = bodyText.replace(/\s+/g, ' ').trim().slice(0, 2000);
    }

    const salary = bodyText.match(/\$\s*[\d.,]+(?:\s*\([^)]+\))?/)?.[0]?.trim();
    const contract = bodyText.match(/(Contrato\s+(?:a\s+t[ée]rmino\s+\w+|de\s+obra\s+o\s+labor|de\s+prestaci[óo]n\s+de\s+servicios|de\s+aprendizaje|de\s+\w+|por\s+\w+)|Tiempo\s+(?:Completo|Parcial)|T[ée]rmino\s+(?:Indefinido|Fijo)|Obra\s+o\s+labor|Prestaci[óo]n\s+de\s+servicios)/i)?.[0]?.trim();
    const experience = bodyText.match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]?.trim();

    return {
      description,
      ...(salary ? { salary } : {}),
      ...(contract ? { contractType: contract } : {}),
      ...(experience ? { experienceRequired: experience } : {}),
    };
  }
}
