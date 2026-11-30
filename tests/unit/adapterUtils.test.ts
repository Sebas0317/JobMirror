import { parseSpanishDate, parseISODatePrefix } from '../../src/adapters/utils.ts';
import { BaseAdapter } from '../../src/adapters/BaseAdapter.ts';
import type { AdapterConfig, ListingItem, RawVacancy } from '../../src/adapters/types.ts';

class DummyAdapter extends BaseAdapter {
  name = 'dummy';
  displayName = 'Dummy';
  baseUrl = 'https://example.com';

  async fetchListings(): Promise<ListingItem[]> {
    return [
      {
        title: 'Data Analyst',
        url: 'https://example.com/1',
        company: 'Listing Corp',
        datePosted: '2026-03-10T12:00:00.000Z',
      },
    ];
  }

  async enrichItem(): Promise<Partial<RawVacancy>> {
    return {
      description: 'Great job',
      company: undefined,
      datePosted: undefined,
    };
  }
}

describe('adapter utils & BaseAdapter merging', () => {
  test('parseSpanishDate parses Spanish month names', () => {
    const iso = parseSpanishDate('Publicado 15 marzo 2026');
    expect(iso).toBeDefined();
    const d = new Date(iso!);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(15);
  });

  test('parseISODatePrefix handles both YYYY-MM-DD and full ISO timestamps', () => {
    expect(parseISODatePrefix('2026-03-15')).toBeDefined();
    expect(parseISODatePrefix('2026-03-15T14:30:00.000Z')).toBe('2026-03-15T14:30:00.000Z');
  });

  test('BaseAdapter preserves listing company and datePosted when enrichItem returns undefined fields', async () => {
    const adapter = new DummyAdapter();
    const res = await adapter.run({ enabled: true, pages: 1 } as AdapterConfig);
    expect(res).toHaveLength(1);
    expect(res[0].company).toBe('Listing Corp');
    expect(res[0].datePosted).toBe('2026-03-10T12:00:00.000Z');
    expect(res[0].description).toBe('Great job');
  });
});
