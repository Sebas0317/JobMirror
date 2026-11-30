import { classifyMatch, computeVacancyInsights } from '../../src/core/recommendationEngine.ts';
import type { Vacancy } from '../../src/models/Vacancy.ts';

describe('recommendationEngine (domain-agnostic)', () => {
  test('matches non-data roles directly via profile targetRoles', () => {
    const vacancy: Vacancy = {
      title: 'Frontend Developer React',
      company: 'Acme',
      source: 'computrabajo',
      url: 'https://example.com/fe',
      description: 'React TypeScript',
      score: 82,
      compatibility: 80,
      skillsExtracted: JSON.stringify(['react', 'typescript']),
    };

    const insights = computeVacancyInsights(vacancy, {
      skills: [{ name: 'React', rating: 8 }, { name: 'TypeScript', rating: 8 }],
      seniority: 'mid',
      avoidKeywords: [],
      targetRoles: ['Frontend Developer'],
      searchMode: 'busqueda_activa',
    });

    expect(insights.matchType).toBe('directa');
    expect(insights.recommendation).toBe('APLICAR');
    expect(insights.careerPath).toEqual(['Frontend Developer']);
  });

  test('classifies high skill compatibility as transferible when title does not match static keywords', () => {
    const vacancy: Vacancy = {
      title: 'Especialista de Plataforma Digital',
      company: 'Banco Ejemplo',
      source: 'magneto',
      url: 'https://example.com/plat',
      description: 'SQL and Python',
      compatibility: 65,
    };

    expect(classifyMatch(vacancy, ['Backend Engineer'])).toBe('transferible');
  });
});
