import nock from 'nock';
import { GetOnBoardAdapter } from '../../src/adapters/getonbrd.ts';
import { MichaelPageAdapter } from '../../src/adapters/michaelpage.ts';
import { TalentAdapter } from '../../src/adapters/talent.ts';
import { GoogleJobsAdapter } from '../../src/adapters/googleJobs.ts';
import { AjgAdapter } from '../../src/adapters/ajg.ts';
import { LinkedInAdapter } from '../../src/adapters/linkedin.ts';

beforeEach(() => {
  process.env.SERPAPI_API_KEY = '';
});

afterEach(() => {
  nock.cleanAll();
  process.env.SERPAPI_API_KEY = '';
});

describe('new Colombian job board adapters', () => {
  test('GetOnBoardAdapter parses JSON API response and filters Colombia/Remote jobs', async () => {
    nock('https://www.getonbrd.com')
      .get('/api/v0/search/jobs')
      .query(true)
      .reply(200, {
        data: [
          {
            id: 'job-1',
            attributes: {
              title: 'Data Analyst Colombia',
              description: '<p>SQL and Power BI analytics role</p>',
              functions: '<p>Build dashboards</p>',
              desirable: '<p>Python experience</p>',
              remote: true,
              remote_modality: 'fully_remote',
              countries: ['Colombia'],
              location_cities: ['Bogotá'],
              min_salary: 1800,
              max_salary: 2500,
              published_at: 1770000000,
              seniority: { data: { id: 'junior' } },
              company: { data: { attributes: { name: 'Rappi' } } },
            },
            links: { public_url: 'https://www.getonbrd.com/jobs/data-analyst-rappi' },
          },
          {
            id: 'job-2',
            attributes: {
              title: 'On-site Chile Only',
              remote: false,
              countries: ['Chile'],
            },
            links: { public_url: 'https://www.getonbrd.com/jobs/chile-only' },
          },
        ],
      });

    const adapter = new GetOnBoardAdapter();
    const results = await adapter.run({ enabled: true, keywords: ['colombia'], pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Data Analyst Colombia');
    expect(results[0].company).toBe('Rappi');
    expect(results[0].salary).toBe('USD $1,800 - $2,500');
    expect(results[0].description).toContain('SQL and Power BI');
    expect(results[0].requirements).toContain('Python');
    expect(results[0].source).toBe('getonbrd');
  });

  test('MichaelPageAdapter extracts listings and enriches detail page', async () => {
    nock('https://www.michaelpage.com.co')
      .get('/jobs')
      .reply(
        200,
        '<html><body><article><a href="/job-detail/analista-bi/ref/jn-1">Analista BI Senior</a></article></body></html>'
      );
    nock('https://www.michaelpage.com.co')
      .get('/job-detail/analista-bi/ref/jn-1')
      .reply(
        200,
        `<html><body>
          <ul class="job-summary">
            <li>Ubicación: Bogotá</li>
            <li>Tipo de contrato: Indefinido</li>
          </ul>
          <div class="job-description">Buscamos analista BI con 3 años de experiencia en SQL, Power BI y reporting corporativo. Salario $ 5.000.000 mensuales.</div>
        </body></html>`
      );

    const adapter = new MichaelPageAdapter();
    const results = await adapter.run({ enabled: true, city: 'Colombia', pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Analista BI Senior');
    expect(results[0].location).toBe('Bogotá');
    expect(results[0].contractType).toBe('Indefinido');
    expect(results[0].experienceRequired).toBe('3 años de experiencia');
    expect(results[0].source).toBe('michaelpage');
  });

  test('TalentAdapter extracts JobCard listings and falls back to snippet if detail fails', async () => {
    nock('https://co.talent.com')
      .get('/jobs')
      .query(true)
      .reply(
        200,
        `<html><body>
          <article class="JobCard_card__abc">
            <h2 class="JobCard_title__xyz">Analista de Datos</h2>
            <span class="JobCard_company__123">Axity</span>
            <span class="JobCard_location__456">Bogotá, CO</span>
            <a href="/view?id=999">Ver</a>
            <p class="JobCard_snippet__789">Manejo de SQL, Power BI y Python para dashboards.</p>
            <span class="JobCard_timeText__000">Última actualización: hace 2 días</span>
          </article>
        </body></html>`
      );
    nock('https://co.talent.com').get('/view?id=999').reply(500);

    const adapter = new TalentAdapter();
    const results = await adapter.run({ enabled: true, city: 'Bogotá', keywords: ['analista'], pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Analista de Datos');
    expect(results[0].company).toBe('Axity');
    expect(results[0].location).toBe('Bogotá, CO');
    expect(results[0].description).toContain('SQL, Power BI');
    expect(results[0].datePosted).toBeDefined();
    expect(results[0].source).toBe('talent');
  });

  test('GoogleJobsAdapter skips gracefully when SERPAPI_API_KEY is missing', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const adapter = new GoogleJobsAdapter();
    const results = await adapter.run({ enabled: true, city: 'Bogota', keywords: ['data analyst'], pages: 1 });
    expect(results).toEqual([]);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  test('GoogleJobsAdapter parses SerpApi Google Jobs Colombia response accurately', async () => {
    process.env.SERPAPI_API_KEY = 'test-serpapi-key';
    nock('https://serpapi.com')
      .get('/search.json')
      .query(q => q.engine === 'google_jobs' && q.gl === 'co' && q.api_key === 'test-serpapi-key')
      .reply(200, {
        jobs_results: [
          {
            title: 'Analista de Datos Junior',
            company_name: 'Bancolombia',
            location: 'Bogotá, Colombia',
            via: 'via LinkedIn',
            description: 'Buscamos analista con 2 años de experiencia en SQL y Python.',
            apply_options: [{ title: 'LinkedIn', link: 'https://www.linkedin.com/jobs/view/12345' }],
            job_highlights: [
              { title: 'Calificaciones', items: ['SQL avanzado', 'Power BI'] },
            ],
            detected_extensions: {
              posted_at: 'hace 2 días',
              schedule_type: 'Tiempo completo',
              salary: '$ 4.500.000 COP',
            },
          },
        ],
      });

    const adapter = new GoogleJobsAdapter();
    const results = await adapter.run({ enabled: true, city: 'Bogota', keywords: ['analista de datos'], pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Analista de Datos Junior');
    expect(results[0].company).toBe('Bancolombia');
    expect(results[0].location).toBe('Bogotá, Colombia');
    expect(results[0].salary).toBe('$ 4.500.000 COP');
    expect(results[0].contractType).toBe('Tiempo completo');
    expect(results[0].experienceRequired).toBe('2 años de experiencia');
    expect(results[0].requirements).toContain('SQL avanzado');
    expect(results[0].url).toBe('https://www.linkedin.com/jobs/view/12345');
    expect(results[0].datePosted).toBeDefined();
    expect(results[0].source).toBe('google_jobs');
  });

  test('AjgAdapter parses Arthur J. Gallagher JSON API for Colombia', async () => {
    nock('https://jobs.ajg.com')
      .get('/api/jobs')
      .query(q => q.country === 'Colombia' && q.sortBy === 'posted_date')
      .reply(200, {
        totalCount: 1,
        jobs: [
          {
            data: {
              slug: '69700',
              title: 'Data & Survey Analyst',
              hiring_organization: 'Gallagher',
              full_location: 'Bogota, Colombia',
              posted_date: '2026-11-30T14:19:00+0000',
              apply_url: 'https://latamespjobs-ajg.icims.com/jobs/69700/login',
              description: '<p>Analyze operational datasets with SQL and Power BI.</p>',
              qualifications: '<p>2 years of experience in Excel and Python.</p>',
            },
          },
        ],
      });

    const adapter = new AjgAdapter();
    const results = await adapter.run({ enabled: true, country: 'Colombia', pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Data & Survey Analyst');
    expect(results[0].company).toBe('Gallagher');
    expect(results[0].location).toBe('Bogota, Colombia');
    expect(results[0].url).toBe('https://latamespjobs-ajg.icims.com/jobs/69700/job');
    expect(results[0].description).toContain('SQL and Power BI');
    expect(results[0].requirements).toContain('Excel and Python');
    expect(results[0].experienceRequired).toBe('2 years of experience');
    expect(results[0].source).toBe('ajg');
  });

  test('LinkedInAdapter parses public guest job search and detail pages', async () => {
    nock('https://www.linkedin.com')
      .get('/jobs-guest/jobs/api/seeMoreJobPostings/search')
      .query(true)
      .reply(
        200,
        `<ul><li>
          <div data-entity-urn="urn:li:jobPosting:4487183212">
            <a class="base-card__full-link" href="https://co.linkedin.com/jobs/view/data-analyst-at-rappi-4487183212?position=1">Ver</a>
            <h3 class="base-search-card__title">Data Analyst Junior</h3>
            <h4 class="base-search-card__subtitle">Rappi</h4>
            <span class="job-search-card__location">Bogotá, Colombia</span>
            <time datetime="2026-12-01">Hace 20 minutos</time>
          </div>
        </li></ul>`
      );
    nock('https://www.linkedin.com')
      .get('/jobs-guest/jobs/api/jobPosting/4487183212')
      .reply(
        200,
        `<div>
          <div class="show-more-less-html__markup">Buscamos Data Analyst con 1 año de experiencia en SQL, Python y Power BI.</div>
          <li class="description__job-criteria-item"><h3>Tipo de empleo</h3><span>Jornada completa</span></li>
          <li class="description__job-criteria-item"><h3>Nivel de antigüedad</h3><span>Algo de responsabilidad</span></li>
        </div>`
      );

    const adapter = new LinkedInAdapter();
    const results = await adapter.run({ enabled: true, city: 'Bogota', keywords: ['Data Analyst'], pages: 1 });
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Data Analyst Junior');
    expect(results[0].company).toBe('Rappi');
    expect(results[0].location).toBe('Bogotá, Colombia');
    expect(results[0].url).toBe('https://co.linkedin.com/jobs/view/data-analyst-at-rappi-4487183212');
    expect(results[0].contractType).toBe('Jornada completa');
    expect(results[0].description).toContain('SQL, Python y Power BI');
    expect(results[0].datePosted).toBeDefined();
    expect(results[0].source).toBe('linkedin');
  });
});
