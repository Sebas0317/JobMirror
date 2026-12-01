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

  test('classifies high skill compatibility as transferible when >= 2 skills match', () => {
    const vacancy: Vacancy = {
      title: 'Especialista de Plataforma Digital',
      company: 'Banco Ejemplo',
      source: 'magneto',
      url: 'https://example.com/plat',
      description: 'SQL and Python',
      skillsExtracted: JSON.stringify(['sql', 'python']),
      compatibility: 65,
    };

    expect(classifyMatch(vacancy, ['Backend Engineer'])).toBe('transferible');
  });

  test('does not misclassify unrelated sales roles with a single generic keyword as transferible', () => {
    const vacancy: Vacancy = {
      title: 'Vendedor consumo masivo /TAT',
      company: 'STAFFING DE COLOMBIA',
      source: 'magneto',
      url: 'https://example.com/vendedor',
      description: 'Reportar indicadores de ventas',
      skillsExtracted: JSON.stringify(['kpis']),
      compatibility: 25,
      score: 18,
    };

    const insights = computeVacancyInsights(vacancy, {
      skills: [{ name: 'SQL', rating: 7 }, { name: 'KPIs', rating: 7 }],
      seniority: 'junior',
      avoidKeywords: [],
      targetRoles: ['Data Analyst'],
      searchMode: 'busqueda_activa',
    });

    expect(insights.matchType).toBe('baja_relacion');
    expect(insights.recommendation).toBe('IGNORAR');
  });
});
