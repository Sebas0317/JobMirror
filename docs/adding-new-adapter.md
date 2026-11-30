# Adding a New Job-Board Adapter

JobMirror uses an extensible `BaseAdapter` class so adding a new Colombian or LATAM job board takes only a few steps.

## 1. Create the Adapter

Create `src/adapters/<source>.ts` extending `BaseAdapter`:

```ts
import * as cheerio from 'cheerio';
import { BaseAdapter } from './BaseAdapter.ts';
import { DEFAULT_HEADERS, parseRelativeDate } from './utils.ts';
import type { AdapterConfig, ListingItem, RawVacancy } from './types.ts';

export class ExampleAdapter extends BaseAdapter {
  name = 'example';
  displayName = 'Example Colombia';
  baseUrl = 'https://www.example.com.co/empleos';

  protected getBaseHeaders(): Record<string, string> {
    return { ...DEFAULT_HEADERS, Referer: 'https://www.example.com.co/' };
  }

  async fetchListings(page: number, cfg: AdapterConfig): Promise<ListingItem[]> {
    const url = page > 1 ? `${this.baseUrl}?page=${page}` : this.baseUrl;
    const { data } = await this.http.get<string>(url);
    const $ = cheerio.load(data);

    const listings: ListingItem[] = [];
    $('article.job-card').each((_i, el) => {
      const title = $(el).find('h2').text().trim();
      const href = $(el).find('a').attr('href') || '';
      if (!title || !href) return;
      listings.push({
        title,
        url: href.startsWith('http') ? href : `https://www.example.com.co${href}`,
        company: $(el).find('.company').text().trim() || undefined,
        location: $(el).find('.location').text().trim() || cfg.city,
        datePosted: parseRelativeDate($(el).find('.date').text().trim()),
      });
    });
    return listings;
  }

  async enrichItem(item: ListingItem, _cfg: AdapterConfig): Promise<Partial<RawVacancy>> {
    const data = await this.http.get<string>(item.url).then(r => r.data).catch(() => null);
    if (!data) return {};
    const $ = cheerio.load(data);
    return {
      description: $('.job-description').text().replace(/\s+/g, ' ').trim(),
    };
  }
}
```

## 2. Register the Adapter

Add `new ExampleAdapter()` to the `adapters` array in `src/adapters/index.ts`.

## 3. Configure `config/sources.json`

```json
"example": {
  "enabled": true,
  "city": "Bogota",
  "keywords": [],
  "pages": 1,
  "minIntervalMinutes": 10
}
```

Use `minIntervalMinutes` if the source has rate limits or API quotas (e.g. SerpApi).

## 4. Write Unit Tests

Add a `nock`-mocked test in `tests/unit/` and verify:

```bash
npm run lint
npm run typecheck
npm test
```
