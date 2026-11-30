import { normalize } from '../../src/core/normalizer.ts';

describe('normalize', () => {
  test('preserves salary, contractType, experienceRequired, and valid datePosted', () => {
    const result = normalize({
      title: '  Data Analyst  ',
      company: '  Acme  ',
      location: ' Bogotá ',
      url: 'https://example.com/job/1',
      description: 'SQL and Power BI',
      salary: '$ 3.500.000',
      contractType: 'Indefinido',
      experienceRequired: '2 años de experiencia',
      datePosted: '2026-03-15T12:00:00.000Z',
      source: 'computrabajo',
    });

    expect(result.title).toBe('Data Analyst');
    expect(result.company).toBe('Acme');
    expect(result.salary).toBe('$ 3.500.000');
    expect(result.contractType).toBe('Indefinido');
    expect(result.experienceRequired).toBe('2 años de experiencia');
    expect(result.publishedAt).toBeInstanceOf(Date);
    expect(result.publishedAt?.toISOString()).toBe('2026-03-15T12:00:00.000Z');
  });

  test('returns undefined publishedAt for invalid date strings', () => {
    const result = normalize({
      title: 'BI Analyst',
      company: 'Corp',
      url: 'https://example.com/job/2',
      description: 'Reporting',
      datePosted: 'not-a-valid-date',
    });

    expect(result.publishedAt).toBeUndefined();
  });
});
