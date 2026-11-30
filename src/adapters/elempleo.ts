import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseRelativeDate, parseSpanishDate } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

const ELEMPLEO_BASE_HEADERS: Record<string, string> = {
  ...DEFAULT_HEADERS,
  'Referer': 'https://www.elempleo.com/',
};

export class ElempleoAdapter extends BaseAdapter {
  name = 'elempleo';
  displayName = 'Elempleo';
  baseUrl = 'https://www.elempleo.com/co/ofertas-empleo/bogota';

  protected getBaseHeaders(): Record<string, string> {
    return ELEMPLEO_BASE_HEADERS;
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const city = cfg.city ?? 'bogota';
    const url = page > 1
      ? `https://www.elempleo.com/co/ofertas-empleo/${city}?pagina=${page}`
      : `https://www.elempleo.com/co/ofertas-empleo/${city}`;

    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const items = $('.area-bind.result-info-container-item');
    if (!items.length) return [];

    const listings: ListingItem[] = [];
    items.each((_i, el) => {
      const link = $(el).attr('data-url') || $(el).find('.js-offer-title').attr('href') || '';
      const title = $(el).find('.js-offer-title').text().trim();
      if (!link || !title) return;

      const company = $(el).find('[class*=company], [class*=empresa]').first().text().trim();
      const location = $(el).find('[class*=location], [class*=ubicacion], [class*=city]').first().text().trim();
      const absoluteUrl = link.startsWith('http') ? link : `https://www.elempleo.com${link}`;

      listings.push({
        title,
        url: absoluteUrl,
        company: company || undefined,
        location: location || (cfg.city ? cfg.city.charAt(0).toUpperCase() + cfg.city.slice(1) : undefined),
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const data = await this.http.get<string>(item.url).then(r => r.data).catch(() => null);
    if (!data) return {};

    const $ = cheerio.load(data);
    const bodyText = $('body').text();

    const pubEl = $('.js-publish-date, .publish-date-info').first().text().trim();
    let datePosted: string | undefined;
    if (pubEl) {
      datePosted = parseSpanishDate(pubEl) ?? parseRelativeDate(pubEl);
    }

    const descSelectors = [
      '[class*="description"]', '[class*="descripcion"]',
      '.description-text', '.job-description', '.offer-description',
      '[itemprop="description"]', '.detail-description', '.fs16.lh20',
      '#descripcion', '.descripcion', '.description',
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

    const company = !item.company
      ? $('.js-company-name, [class*=company], [class*=empresa]').first().text().trim() || undefined
      : undefined;
    // Match both ranges ("$4 a $4,5 millones") and exact COP figures ("$ 3.500.000")
    const salary = bodyText
      .match(/\$\s*[\d.,]+(?:\s*(?:a|-)\s*\$?\s*[\d.,]+)?(?:\s*millones?)?/i)?.[0]
      ?.replace(/\s+/g, ' ')
      .trim();
    const contractEl = $('.js-joboffer-contract, [class*="contract"], [class*="contrato"]').first().text().trim();
    const contract = (contractEl && contractEl.length < 60 ? contractEl : undefined)
      ?? bodyText.match(/(T[ée]rmino\s+(?:Indefinido|Fijo)|Obra\s+o\s+labor|Prestaci[óo]n\s+de\s+servicios|Tiempo\s+(?:Completo|Parcial)|Definido|Indefinido|Temporal)/i)?.[0]?.trim();
    const experience = bodyText.match(/(\d+)\s*(?:años?|meses?)\s*(?:de\s+)?(?:experiencia|exp)/i)?.[0]?.trim();

    return {
      description,
      ...(company ? { company } : {}),
      ...(datePosted ? { datePosted } : {}),
      ...(salary ? { salary } : {}),
      ...(contract ? { contractType: contract } : {}),
      ...(experience ? { experienceRequired: experience } : {}),
    };
  }
}
