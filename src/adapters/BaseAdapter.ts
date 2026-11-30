import pLimit from 'p-limit';
import { createHttpClient, sleep, getRandomHeaders, DEFAULT_HEADERS } from './utils.ts';
import type { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import type { RawVacancy, AdapterConfig, ListingItem, AdapterInfo } from './types.ts';

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  __retryCount?: number;
}

export interface AdapterRunOptions {
  /** URLs already stored in DB — skipped during live polling to save requests and speed up detection. */
  knownUrls?: Set<string>;
  /** Fired as soon as each individual vacancy is enriched, enabling real-time streaming to DB/UI. */
  onVacancy?: (vacancy: RawVacancy) => Promise<void> | void;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Partial<T> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      (clean as Record<string, unknown>)[key] = value;
    }
  }
  return clean;
}

export abstract class BaseAdapter {
  abstract name: string;
  abstract displayName: string;
  abstract baseUrl: string;

  protected http!: AxiosInstance;
  protected limit = pLimit(5);
  protected seenUrls = new Set<string>();

  /** Return the default headers specific to this adapter (without User-Agent). */
  protected getBaseHeaders(): Record<string, string> {
    return DEFAULT_HEADERS;
  }

  constructor() {
    const baseHeaders = this.getBaseHeaders();
    const randHeaders = getRandomHeaders();
    this.http = createHttpClient({ ...baseHeaders, ...randHeaders });

    this.http.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const config = error.config as RetryableRequestConfig | undefined;
        const { response } = error;
        if (!config) {
          return Promise.reject(error);
        }
        if (response && (response.status === 429 || response.status >= 500)) {
          const retryCount = config.__retryCount ?? 0;
          if (retryCount < 3) {
            config.__retryCount = retryCount + 1;
            const retryAfter = response.headers['retry-after'];
            if (retryAfter) {
              const delaySec = Number.parseInt(String(retryAfter), 10);
              if (!Number.isNaN(delaySec) && delaySec > 0) {
                const delayMs = Math.min(delaySec * 1000, 30000);
                await sleep(delayMs);
                return this.http.request(config);
              }
            }
            const delay = Math.min(2 ** (retryCount + 1), 30) * 1000;
            await sleep(delay);
            return this.http.request(config);
          }
        }
        return Promise.reject(error);
      }
    );
  }

  get info(): AdapterInfo {
    return {
      name: this.name,
      displayName: this.displayName,
      baseUrl: this.baseUrl,
      enabled: true,
    };
  }

  abstract fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]>;

  enrichItem(_item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    return Promise.resolve({});
  }

  async run(cfg: AdapterConfig, options?: AdapterRunOptions): Promise<RawVacancy[]> {
    const results: RawVacancy[] = [];
    this.seenUrls.clear();
    const pages = cfg.pages ?? 1;
    const knownUrls = options?.knownUrls;

    for (let page = 1; page <= pages; page++) {
      try {
        const items = await this.fetchListings(page, cfg);
        if (!items.length) break;

        let newOnPage = 0;
        const enriched = await Promise.all(
          items.map(item => {
            if (!item.url || this.seenUrls.has(item.url)) return Promise.resolve(null);
            this.seenUrls.add(item.url);

            // Skip detail fetch if this vacancy is already persisted in SQLite
            if (knownUrls?.has(item.url)) return Promise.resolve(null);
            newOnPage++;

            return this.limit(async () => {
              const rawExtra = await this.enrichItem(item, cfg);
              const extra = stripUndefined(rawExtra as Record<string, unknown>) as Partial<RawVacancy>;
              const vacancy: RawVacancy = {
                title: item.title,
                location: item.location,
                url: item.url,
                description: '',
                salary: item.salary,
                contractType: item.contractType,
                source: this.name,
                ...extra,
                company: extra.company || item.company || '',
                datePosted: extra.datePosted || item.datePosted,
              };
              if (options?.onVacancy) {
                await options.onVacancy(vacancy);
              }
              return vacancy;
            });
          })
        );

        results.push(...enriched.filter((v): v is RawVacancy => v !== null));

        // If every item on this page was already known, older pages will be known too
        if (knownUrls && newOnPage === 0) break;

        if (page < pages) {
          await sleep(1200);
        }
      } catch (err) {
        console.warn(`  ${this.name}: error en página ${page} —`, (err as Error).message);
      }
    }

    return results;
  }
}
