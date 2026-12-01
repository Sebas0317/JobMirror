import axios from 'axios';
import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import { BaseAdapter } from './BaseAdapter.ts';
import { getRandomHeaders, parseISODatePrefix, parseRelativeDate, sleep } from './utils.ts';
import type { RawVacancy, AdapterConfig, ListingItem } from './types.ts';

function parseLinkedInDate(timeText: string, datetimeAttr?: string): string | undefined {
  const esRel = parseRelativeDate(timeText);
  if (esRel) return esRel;

  const enMatch = timeText.match(/(\d+)\s+(minute|hour|day|week)s?\s+ago/i);
  if (enMatch) {
    const num = Number.parseInt(enMatch[1], 10);
    const unit = enMatch[2].toLowerCase();
    const now = new Date();
    if (unit === 'minute') now.setMinutes(now.getMinutes() - num);
    else if (unit === 'hour') now.setHours(now.getHours() - num);
    else if (unit === 'day') now.setDate(now.getDate() - num);
    else if (unit === 'week') now.setDate(now.getDate() - num * 7);
    return now.toISOString();
  }

  return datetimeAttr ? parseISODatePrefix(datetimeAttr) : undefined;
}

export class LinkedInAdapter extends BaseAdapter {
  name = 'linkedin';
  displayName = 'LinkedIn (Public Guest)';
  baseUrl = 'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search';

  private jobIdByUrl = new Map<string, string>();

  constructor() {
    super();
    // Low concurrency to respect LinkedIn guest rate limits
    this.limit = pLimit(2);
    this.http = axios.create({
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-CO,es;q=0.9,en;q=0.8',
        ...getRandomHeaders(),
      },
      timeout: 20000,
    });
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const keywords = cfg.keywords?.length
      ? cfg.keywords.map(k => (k.includes(' ') ? `"${k}"` : k)).join(' OR ')
      : '"Data Analyst" OR "Analista de Datos"';
    const city = cfg.city ?? 'Bogota';
    const location = /colombia/i.test(city) ? city : `${city}, Colombia`;
    const start = (page - 1) * 10;

    // r604800 = last 7 days, sortBy=DD = newest first
    const params = new URLSearchParams({
      keywords,
      location,
      f_TPR: 'r604800',
      sortBy: 'DD',
      start: String(start),
    });

    const url = `${this.baseUrl}?${params.toString()}`;
    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const cards = $('li');
    if (!cards.length) return [];

    const listings: ListingItem[] = [];
    cards.each((_i, el) => {
      const card = $(el);
      const title = card.find('.base-search-card__title').first().text().replace(/\s+/g, ' ').trim();
      const rawHref = card.find('a.base-card__full-link').first().attr('href') || '';
      if (!title || !rawHref) return;

      const cleanUrl = rawHref.split('?')[0];
      const company = card.find('.base-search-card__subtitle').first().text().replace(/\s+/g, ' ').trim();
      const loc = card.find('.job-search-card__location').first().text().replace(/\s+/g, ' ').trim();
      const timeEl = card.find('time').first();
      const timeText = timeEl.text().replace(/\s+/g, ' ').trim();
      const datetimeAttr = timeEl.attr('datetime');

      const urn = card.find('[data-entity-urn]').first().attr('data-entity-urn') || '';
      const jobId = urn.match(/(\d+)$/)?.[1] || cleanUrl.match(/-(\d+)\/?$/)?.[1];
      if (jobId) {
        this.jobIdByUrl.set(cleanUrl, jobId);
      }

      listings.push({
        title,
        url: cleanUrl,
        company: company || undefined,
        location: loc || location,
        datePosted: parseLinkedInDate(timeText, datetimeAttr),
      });
    });

    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const jobId = this.jobIdByUrl.get(item.url) || item.url.match(/-(\d+)\/?$/)?.[1];
    this.jobIdByUrl.delete(item.url);
    if (!jobId) return {};

    // Polite pause to avoid HTTP 429 on LinkedIn guest endpoints
    await sleep(600);

    const detailUrl = `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId}`;
    const html = await this.http.get<string>(detailUrl).then(r => r.data).catch(() => null);
    if (!html) return {};

    const $ = cheerio.load(html);
    const description = $('.show-more-less-html__markup, .description__text')
      .first()
      .text()
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000);

    let contractType: string | undefined;
    let seniorityLevel: string | undefined;
    $('.description__job-criteria-item').each((_i, el) => {
      const label = $(el).find('h3').text().trim().toLowerCase();
      const value = $(el).find('span').text().replace(/\s+/g, ' ').trim();
      if (!value) return;
      if (label.includes('tipo de empleo') || label.includes('employment type')) {
        contractType = value;
      } else if (label.includes('antigüedad') || label.includes('seniority')) {
        seniorityLevel = value;
      }
    });

    const salary = $('.salary, .compensation__salary').first().text().replace(/\s+/g, ' ').trim()
      || description.match(/\$\s*[\d.,]+(?:\s*(?:a|-)\s*\$?\s*[\d.,]+)?(?:\s*millones?)?/i)?.[0]?.trim();
    const expMatch = description
      .match(/(\d+\+?\s*(?:años?|years?|meses?)\s*(?:de\s+|of\s+)?(?:experiencia|experience|exp))/i)?.[1]
      ?.trim();
    const experienceRequired = expMatch || seniorityLevel;

    return {
      ...(description ? { description } : {}),
      ...(contractType ? { contractType } : {}),
      ...(salary ? { salary } : {}),
      ...(experienceRequired ? { experienceRequired } : {}),
    };
  }
}
