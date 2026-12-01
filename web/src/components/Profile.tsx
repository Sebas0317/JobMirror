import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import type { ProfileData, SkillEntry } from '../models/types';

function getSkillBarColor(pct: number): string {
  if (pct >= 80) return 'var(--success)';
  if (pct >= 60) return 'var(--warning)';
  return 'var(--danger)';
}

function getSkillLevelLabel(rating: number): string {
  if (rating >= 8) return 'Fuerte';
  if (rating >= 6) return 'Intermedio';
  return 'Base';
}

export default function Profile() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draftSkills, setDraftSkills] = useState<SkillEntry[]>([]);
  const [draftSearchMode, setDraftSearchMode] = useState<string>('busqueda_activa');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    let active = true;
    axios.get<ProfileData | null>('/api/profile')
      .then(r => {
        if (!active) return;
        setProfile(r.data);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Error al cargar el perfil.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function startEditing() {
    if (!profile) return;
    setDraftSkills([...profile.skills].sort((a, b) => b.rating - a.rating));
    setDraftSearchMode(profile.searchMode ?? 'busqueda_activa');
    setSaveMessage('');
    setEditing(true);
  }

  function updateDraftSkillRating(name: string, rating: number) {
    setDraftSkills(prev => prev.map(s => (s.name === name ? { ...s, rating } : s)));
  }

  function removeDraftSkill(name: string) {
    setDraftSkills(prev => prev.filter(s => s.name !== name));
  }

  async function saveChanges() {
    if (!profile) return;
    setSaving(true);
    setSaveMessage('');
    try {
      const sorted = [...draftSkills].sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
      const res = await axios.post<ProfileData>('/api/profile/save', {
        ...profile,
        skills: sorted,
        searchMode: draftSearchMode,
      });
      setProfile(res.data);
      setEditing(false);
      setSaveMessage('Perfil actualizado y vacantes re-evaluadas.');
    } catch {
      setSaveMessage('Error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>Cargando...</div>;
  }

  if (error) {
    return <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--danger)' }}>{error}</div>;
  }

  if (!profile) {
    return (
      <div className="card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ fontSize: 16, color: 'var(--text-secondary)', marginBottom: 16 }}>No hay perfil todavía.</p>
        <Link to="/profile/upload" className="btn btn-primary">Subir CV</Link>
      </div>
    );
  }

  const displayedSkills = editing
    ? draftSkills
    : [...profile.skills].sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));

  return (
    <div>
      {saveMessage && (
        <div className="card mb-4" style={{ padding: '10px 16px', fontSize: 13, background: 'var(--primary-light)', borderColor: 'var(--primary)' }}>
          {saveMessage}
        </div>
      )}

      <div className="grid-2">
        {/* Info card */}
        <div className="card">
          <div className="card-header">
            <span>Perfil</span>
            <Link to="/profile/upload" className="btn btn-sm">Actualizar CV</Link>
          </div>
          <div style={{ padding: 20 }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{profile.name}</div>
              <div className="text-sm text-secondary" style={{ marginTop: 2 }}>
                {profile.seniority} · {profile.experience} años de experiencia
              </div>
            </div>

            {profile.targetRoles.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div className="text-sm text-secondary font-semibold mb-2">Roles objetivo</div>
                <div className="flex flex-wrap gap-1">
                  {profile.targetRoles.map(r => (
                    <span key={r} className="skill-tag">{r}</span>
                  ))}
                </div>
              </div>
            )}

            {profile.preferredLocations.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div className="text-sm text-secondary font-semibold mb-2">Ubicaciones</div>
                <div className="flex flex-wrap gap-1">
                  {profile.preferredLocations.map(l => (
                    <span key={l} className="skill-tag">{l}</span>
                  ))}
                </div>
              </div>
            )}

            {profile.avoidKeywords.length > 0 && (
              <div>
                <div className="text-sm text-secondary font-semibold mb-2">Evitar</div>
                <div className="flex flex-wrap gap-1">
                  {profile.avoidKeywords.map(k => (
                    <span key={k} style={{ background: 'var(--danger-light)', color: '#dc2626' }} className="skill-tag">{k}</span>
                  ))}
                </div>
              </div>
            )}

            {profile.education && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                <div className="text-sm text-secondary font-semibold mb-2">Educación</div>
                <p style={{ fontSize: 13, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{profile.education}</p>
              </div>
            )}

            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
              <div className="text-sm text-secondary font-semibold mb-2">Modo de búsqueda</div>
              {editing ? (
                <div className="pill-group">
                  <button
                    type="button"
                    className={`pill ${draftSearchMode === 'busqueda_activa' ? 'active' : ''}`}
                    onClick={() => setDraftSearchMode('busqueda_activa')}
                  >
                    Búsqueda Activa
                  </button>
                  <button
                    type="button"
                    className={`pill ${draftSearchMode === 'carrera_ideal' ? 'active' : ''}`}
                    onClick={() => setDraftSearchMode('carrera_ideal')}
                  >
                    Carrera Ideal
                  </button>
                </div>
              ) : (
                <span className="badge" style={{ background: 'var(--primary-light)', color: 'var(--primary-dark)' }}>
                  {profile.searchMode === 'carrera_ideal' ? 'Carrera Ideal' : 'Búsqueda Activa'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Skills card */}
        <div className="card">
          <div className="card-header">
            <span>Habilidades ({displayedSkills.length})</span>
            {editing ? (
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={saveChanges} disabled={saving}>
                  {saving ? 'Guardando…' : 'Guardar'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setEditing(false)} disabled={saving}>
                  Cancelar
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-sm" onClick={startEditing}>
                Ajustar niveles
              </button>
            )}
          </div>
          <div style={{ padding: 20 }}>
            {displayedSkills.map(s => {
              const pct = Math.max(0, Math.min(100, (s.rating / 10) * 100));
              return (
                <div key={s.name} style={{ marginBottom: 14 }}>
                  <div className="flex items-center justify-between mb-1">
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{s.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-secondary">
                        {getSkillLevelLabel(s.rating)} · {s.rating}/10
                      </span>
                      {editing && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '1px 6px', fontSize: 11 }}
                          onClick={() => removeDraftSkill(s.name)}
                          title="Quitar habilidad"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                  {editing ? (
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={s.rating}
                      onChange={e => updateDraftSkillRating(s.name, Number(e.target.value))}
                      style={{ width: '100%', accentColor: 'var(--primary)' }}
                    />
                  ) : (
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: getSkillBarColor(pct) }} />
                    </div>
                  )}
                </div>
              );
            })}
            {displayedSkills.length === 0 && (
              <p className="text-sm text-secondary">No hay habilidades registradas.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
