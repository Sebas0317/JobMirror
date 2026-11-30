import { parseCVFromText, parseDateRange } from '../../src/core/profileParser.ts';

describe('profileParser', () => {
  test('calculates experience across Spanish and same-year date ranges accurately', () => {
    expect(parseDateRange('Enero 2023 - Enero 2025')).toBe(2);
    expect(parseDateRange('Enero 2024 - Julio 2024\nAgosto 2024 - Febrero 2025')).toBe(1);
  });

  test('extracts roles from regex matches and adapts avoidKeywords to seniority', async () => {
    const cvText = `
      Juan Perez
      Senior Business Analyst
      Bogotá
      Experiencia
      Enero 2020 - Enero 2024
      Habilidades
      SQL, Python, Power BI, Excel
    `;
    const parsed = await parseCVFromText(cvText);
    expect(parsed.name).toBe('Juan Perez');
    expect(parsed.seniority).toBe('senior');
    expect(parsed.experience).toBe(4);
    expect(parsed.targetRoles?.some(r => r.toLowerCase() === 'business analyst')).toBe(true);
    expect(parsed.avoidKeywords).not.toContain('senior');
  });
});
