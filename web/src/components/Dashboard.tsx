import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import type { Vacancy } from '../models/Vacancy';
import {
  MATCH_CLASSES,
  MATCH_LABELS,
  RECOMMENDATION_STYLES,
  timeAgo,
  type MatchType,
} from '../models/types';

interface LiveVacancyPayload extends Vacancy {
  isNew?: boolean;
}

function getScoreBadgeBackground(score: number | null | undefined): string {
  if (score === null || score === undefined) return '#f1f5f9';
  if (score >= 70) return 'var(--success-light)';
  if (score >= 50) return 'var(--warning-light)';
  return 'var(--danger-light)';
}

function getEmptyStateMessage(scanning: boolean, totalCount: number): string {
  if (scanning) return 'Escaneando portales en vivo… las vacantes aparecerán aquí en segundos.';
  if (totalCount === 0) return 'No hay vacantes todavía. Presiona "Escanear ahora" para comenzar.';
  return 'Ninguna vacante coincide con los filtros.';
}

function getScoreClass(score: number | null | undefined): string {
  if (score === null || score === undefined) return '';
  if (score >= 70) return 'score-high';
  if (score >= 50) return 'score-mid';
  return 'score-low';
}

function compareVacancies(a: Vacancy, b: Vacancy, sortKey: keyof Vacancy, sortAsc: boolean): number {
  let cmp = 0;

  if (sortKey === 'publishedAt' || sortKey === 'createdAt') {
    const aTime = a[sortKey] ? new Date(a[sortKey] as string).getTime() : 0;
    const bTime = b[sortKey] ? new Date(b[sortKey] as string).getTime() : 0;
    const safeA = Number.isFinite(aTime) ? aTime : 0;
    const safeB = Number.isFinite(bTime) ? bTime : 0;
    cmp = safeA - safeB;
  } else if (sortKey === 'score' || sortKey === 'compatibility' || sortKey === 'growth' || sortKey === 'strategic' || sortKey === 'id') {
    const aNum = typeof a[sortKey] === 'number' ? (a[sortKey] as number) : -1;
    const bNum = typeof b[sortKey] === 'number' ? (b[sortKey] as number) : -1;
    cmp = aNum - bNum;
  } else {
    const aStr = String(a[sortKey] ?? '');
    const bStr = String(b[sortKey] ?? '');
    cmp = aStr.localeCompare(bStr, 'es');
  }

  return sortAsc ? cmp : -cmp;
}

export default function Dashboard() {
  const [vacancies, setVacancies] = useState<Vacancy[]>([]);
  const [newIds, setNewIds] = useState<Set<number>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveIntervalMin, setLiveIntervalMin] = useState<number>(5);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortKey, setSortKey] = useState<keyof Vacancy>('publishedAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('todas');
  const [viewMode, setViewMode] = useState<'matches' | 'latest'>('latest');
  const [lastUpdate, setLastUpdate] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<Set<MatchType>>(
    () => new Set<MatchType>(['directa', 'transferible', 'baja_relacion'])
  );
  const [scanStatus, setScanStatus] = useState<string>('');
  const [fetchError, setFetchError] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const pageSize = 15;
  const mountedRef = useRef(true);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const vacRes = await axios.get<Vacancy[]>('/api/vacancies');
      if (!mountedRef.current) return;
      setVacancies(Array.isArray(vacRes.data) ? vacRes.data : []);
      setLastUpdate(new Date().toLocaleTimeString('es-CO'));
      setFetchError('');
    } catch (e) {
      console.error(e);
      if (mountedRef.current) {
        setFetchError('No se pudo conectar con el servidor API.');
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  async function doScan() {
    if (scanning) return;
    setScanning(true);
    setScanStatus('Escaneando fuentes en paralelo...');
    try {
      const { data } = await axios.post<{ status: string; result?: { total: number; newCount?: number } }>('/api/scan');
      if (!mountedRef.current) return;
      if (data.status === 'ok' && data.result) {
        const nuevos = data.result.newCount ?? data.result.total;
        setScanStatus(`Completado: +${nuevos} vacantes nuevas`);
      } else {
        setScanStatus(data.status);
      }
    } catch {
      if (mountedRef.current) setScanStatus('Error en scan');
    } finally {
      if (mountedRef.current) {
        setScanning(false);
        if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
        scanTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setScanStatus('');
        }, 5000);
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    fetchData();

    // Real-time Server-Sent Events subscription
    const eventSource = new EventSource('/api/events');

    eventSource.addEventListener('connected', (event: MessageEvent) => {
      if (!mountedRef.current) return;
      setLiveConnected(true);
      try {
        const info = JSON.parse(event.data) as {
          scanning?: boolean;
          liveIntervalMinutes?: number;
        };
        if (typeof info.scanning === 'boolean') setScanning(info.scanning);
        if (typeof info.liveIntervalMinutes === 'number') setLiveIntervalMin(info.liveIntervalMinutes);
      } catch {
        // Ignore malformed handshake payload
      }
    });

    eventSource.addEventListener('scan:start', () => {
      if (!mountedRef.current) return;
      setScanning(true);
      setScanStatus('Buscando vacantes nuevas en vivo...');
    });

    eventSource.addEventListener('scan:source', (event: MessageEvent) => {
      if (!mountedRef.current) return;
      try {
        const info = JSON.parse(event.data) as { source: string; added: number; error?: string };
        if (!info.error && info.added > 0) {
          setScanStatus(`En vivo: ${info.source} (+${info.added} nuevas)`);
        }
      } catch {
        // Ignore parse errors
      }
    });

    eventSource.addEventListener('vacancy:new', (event: MessageEvent) => {
      if (!mountedRef.current) return;
      try {
        const incoming = JSON.parse(event.data) as LiveVacancyPayload;
        setVacancies(prev => {
          const exists = prev.some(v => v.id === incoming.id || v.url === incoming.url);
          if (exists) {
            return prev.map(v => (v.id === incoming.id || v.url === incoming.url ? { ...v, ...incoming } : v));
          }
          return [incoming, ...prev];
        });
        if (incoming.isNew) {
          setNewIds(prev => {
            const next = new Set(prev);
            next.add(incoming.id);
            return next;
          });
        }
        setLastUpdate(new Date().toLocaleTimeString('es-CO'));
        setLoading(false);
      } catch {
        // Ignore malformed vacancy event
      }
    });

    eventSource.addEventListener('scan:complete', (event: MessageEvent) => {
      if (!mountedRef.current) return;
      setScanning(false);
      setLastUpdate(new Date().toLocaleTimeString('es-CO'));
      try {
        const res = JSON.parse(event.data) as { newCount?: number; total?: number };
        const added = res.newCount ?? res.total ?? 0;
        setScanStatus(added > 0 ? `Listo: +${added} vacantes nuevas recibidas en vivo` : 'Sin vacantes nuevas por ahora');
      } catch {
        setScanStatus('Escaneo completado');
      }
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
      scanTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setScanStatus('');
      }, 5000);
    });

    eventSource.addEventListener('vacancies:rescored', () => {
      if (mountedRef.current) fetchData();
    });

    eventSource.onerror = () => {
      if (mountedRef.current) setLiveConnected(false);
    };

    // Light safety fallback refresh every 60s + live relative clock every 30s
    const fallbackInterval = setInterval(fetchData, 60000);
    const clockInterval = setInterval(() => {
      if (mountedRef.current) setNowMs(Date.now());
    }, 30000);

    return () => {
      mountedRef.current = false;
      eventSource.close();
      clearInterval(fallbackInterval);
      clearInterval(clockInterval);
      if (scanTimerRef.current) clearTimeout(scanTimerRef.current);
    };
  }, [fetchData]);

  // Derived data computed cleanly during render (zero cascading effects)
  const sourceFiltered = sourceFilter === 'todas'
    ? vacancies
    : vacancies.filter(v => v.source === sourceFilter);

  const typeFiltered = sourceFiltered.filter(v => typeFilter.has(v.matchType ?? 'baja_relacion'));

  const filtered = [...typeFiltered].sort((a, b) => {
    const primary = compareVacancies(a, b, sortKey, sortAsc);
    if (primary !== 0) return primary;
    return compareVacancies(a, b, 'createdAt', false);
  });

  const sources = Array.from(new Set(vacancies.map(v => v.source)));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const page = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function switchViewMode(mode: 'matches' | 'latest') {
    setViewMode(mode);
    setSortKey(mode === 'matches' ? 'score' : 'publishedAt');
    setSortAsc(false);
    setCurrentPage(1);
  }

  function toggleSort(key: keyof Vacancy) {
    if (sortKey === key) setSortAsc(prev => !prev);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  }

  function sortArrow(key: keyof Vacancy): string {
    if (sortKey !== key) return '';
    return sortAsc ? ' ▲' : ' ▼';
  }

  function toggleType(t: MatchType) {
    const next = new Set(typeFilter);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    setTypeFilter(next);
    setCurrentPage(1);
  }

  if (loading) {
    return <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>Cargando...</div>;
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="flex items-center gap-3">
          <h1 style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>Vacantes</h1>
          <span
            className="badge"
            style={{
              background: liveConnected ? 'var(--success-light)' : 'var(--warning-light)',
              color: liveConnected ? '#15803d' : '#92400e',
              gap: 6,
            }}
            title={`Auto-escaneo en vivo cada ${liveIntervalMin} min`}
          >
            <span className={liveConnected ? 'live-dot' : ''} />
            {liveConnected ? `En vivo · ${liveIntervalMin}m` : 'Reconectando…'}
          </span>
          {lastUpdate && <span className="text-sm text-secondary">· {lastUpdate}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-sm" onClick={() => { setRefreshing(true); fetchData(); }} disabled={refreshing}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16" /></svg>
            {refreshing ? '...' : 'Actualizar'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={doScan} disabled={scanning}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" /></svg>
            {scanning ? 'Escaneando...' : 'Escanear ahora'}
          </button>
        </div>
      </div>

      {fetchError && (
        <div className="card mb-4" style={{ padding: '10px 16px', fontSize: 13, background: 'var(--danger-light)', borderColor: 'var(--danger)' }}>
          {fetchError}
        </div>
      )}

      {scanStatus && (
        <div className="card mb-4" style={{ padding: '10px 16px', fontSize: 13, background: 'var(--primary-light)', borderColor: 'var(--primary)' }}>
          {scanStatus}
        </div>
      )}

      {/* Filters */}
      <div className="card mb-4" style={{ padding: '12px 16px' }}>
        <div className="flex items-center gap-4" style={{ flexWrap: 'wrap' }}>
          <span className="text-sm text-secondary font-medium">Match:</span>
          <div className="pill-group">
            {(['directa', 'transferible', 'baja_relacion'] as MatchType[]).map(t => (
              <button
                key={t}
                type="button"
                className={`pill ${typeFilter.has(t) ? 'active' : ''}`}
                onClick={() => toggleType(t)}
              >
                {MATCH_LABELS[t]}
              </button>
            ))}
          </div>
          <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
          <span className="text-sm text-secondary font-medium">Fuente:</span>
          <select
            value={sourceFilter}
            onChange={e => { setSourceFilter(e.target.value); setCurrentPage(1); }}
            style={{ padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 12, background: 'var(--surface)' }}
          >
            <option value="todas">Todas ({vacancies.length})</option>
            {sources.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <div style={{ width: 1, height: 20, background: 'var(--border)' }} />
          <span className="text-sm text-secondary font-medium">Vista:</span>
          <div className="pill-group">
            <button type="button" className={`pill ${viewMode === 'matches' ? 'active' : ''}`} onClick={() => switchViewMode('matches')}>Matches</button>
            <button type="button" className={`pill ${viewMode === 'latest' ? 'active' : ''}`} onClick={() => switchViewMode('latest')}>Últimas</button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th onClick={() => toggleSort('score')}>Score{sortArrow('score')}</th>
                <th onClick={() => toggleSort('title')}>Título{sortArrow('title')}</th>
                <th onClick={() => toggleSort('company')}>Empresa{sortArrow('company')}</th>
                <th onClick={() => toggleSort('source')}>Fuente{sortArrow('source')}</th>
                <th onClick={() => toggleSort('publishedAt')}>Fecha{sortArrow('publishedAt')}</th>
              </tr>
            </thead>
            <tbody>
              {page.map(v => {
                const mtype: MatchType = v.matchType ?? 'baja_relacion';
                const badgeClass = MATCH_CLASSES[mtype];
                const recStyle = v.recommendation ? RECOMMENDATION_STYLES[v.recommendation] : null;
                const isJustArrived = newIds.has(v.id);
                return (
                  <tr key={v.id} className={isJustArrived ? 'row-new' : ''}>
                    <td>
                      <span
                        className={`badge badge-score font-bold ${getScoreClass(v.score)}`}
                        style={{ background: getScoreBadgeBackground(v.score) }}
                      >
                        {v.score !== null && v.score !== undefined ? v.score : '—'}
                      </span>
                    </td>
                    <td>
                      <Link to={`/vacancy/${v.id}`} style={{ fontWeight: 500, color: 'var(--text)' }}>
                        <span className="truncate" style={{ maxWidth: 300, display: 'inline-block' }}>{v.title}</span>
                      </Link>
                      <div className="flex items-center gap-1" style={{ marginTop: 2 }}>
                        {isJustArrived && (
                          <span className="badge" style={{ background: 'var(--primary)', color: '#fff' }}>NUEVA</span>
                        )}
                        <span className={`badge ${badgeClass}`}>{MATCH_LABELS[mtype]}</span>
                        {v.recommendation && recStyle && (
                          <span className="badge" style={recStyle}>{v.recommendation}</span>
                        )}
                      </div>
                    </td>
                    <td className="text-secondary">{v.company || '—'}</td>
                    <td><span className="badge" style={{ background: '#f1f5f9', color: 'var(--text-secondary)' }}>{v.source}</span></td>
                    <td className="text-sm text-secondary" style={{ whiteSpace: 'nowrap' }}>{timeAgo(v.publishedAt ?? v.createdAt, nowMs)}</td>
                  </tr>
                );
              })}
              {page.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {getEmptyStateMessage(scanning, vacancies.length)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2" style={{ padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
            <button type="button" className="btn btn-sm" disabled={safePage <= 1} onClick={() => setCurrentPage(safePage - 1)}>← Anterior</button>
            <span className="text-sm text-secondary">Página {safePage} de {totalPages}</span>
            <button type="button" className="btn btn-sm" disabled={safePage >= totalPages} onClick={() => setCurrentPage(safePage + 1)}>Siguiente →</button>
          </div>
        )}
      </div>
    </div>
  );
}
