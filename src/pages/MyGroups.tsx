// Mis Grupos (Cesar, 2026-12-09): cada quiniela es un grupo con su propio
// link. Solo datos reales de la BD: nombre, código, estado, número de
// participantes y fecha de creación; con acción para administrar y copiar
// el link. Vive bajo la misma protección de admin que las demás rutas
// /admin (AdminShell solo se monta con sesión).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listRounds, loadParticipantCounts } from '../lib/data'
import type { Round } from '../lib/quiniela'
import { LinkIcon, SlidersIcon, TrophyIcon, UsersIcon } from '../ui/icons'

function formatCreatedAt(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso))
}

export default function MyGroups() {
  const [rounds, setRounds] = useState<Round[]>([])
  const [counts, setCounts] = useState<Map<string, number>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([listRounds(), loadParticipantCounts()])
      .then(([r, c]) => {
        setRounds(r)
        setCounts(c)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudieron cargar los grupos.'))
      .finally(() => setLoading(false))
  }, [])

  function copyLink(round: Round) {
    const url = `${window.location.origin}/q/${round.code}`
    void navigator.clipboard?.writeText(url).catch(() => undefined)
    alert(`Link copiado:\n${url}\n\nCompártelo por WhatsApp con el grupo.`)
  }

  if (loading) return <div className="page muted">Cargando…</div>

  return (
    <div className="page admin-page-hud">
      <h1>Mis grupos</h1>
      <p className="muted">Cada quiniela es un grupo con su propio link para compartir.</p>
      {error && <p className="bad">{error}</p>}
      {rounds.length === 0 && (
        <div className="card home-empty">
          <span className="home-empty-ball" aria-hidden="true">
            <TrophyIcon size={40} />
          </span>
          <strong>Aún no hay grupos.</strong>
          <span className="muted">Crea tu primera quiniela en Home para empezar a competir.</span>
        </div>
      )}
      <div className="stack">
        {rounds.map((round) => {
          const participants = counts.get(round.id) ?? 0
          return (
            <div
              key={round.id}
              className={`card group-card ${round.status === 'open' ? 'is-open' : 'is-closed'}`}
            >
              <div className="group-card-head">
                <span className="quiniela-row-icon" aria-hidden="true">
                  <TrophyIcon size={22} />
                </span>
                <span className="quiniela-row-main">
                  <strong>{round.title}</strong>
                  <span className="muted small quiniela-row-meta">
                    <span className="quiniela-row-code">
                      Código <code>{round.code}</code>
                    </span>
                    <span className="quiniela-row-status">
                      <span className="status-dot" aria-hidden="true" />
                      {round.status === 'open' ? 'Abierta' : 'Cerrada'}
                    </span>
                  </span>
                  <span className="muted small group-card-sub">
                    <UsersIcon size={14} className="inline-icon" />
                    {participants} participante{participants === 1 ? '' : 's'} · Creada el{' '}
                    {formatCreatedAt(round.created_at)}
                  </span>
                </span>
              </div>
              <div className="group-actions">
                <Link className="btn btn-primary" to={`/admin/${round.id}`}>
                  <SlidersIcon size={18} />
                  Administrar
                </Link>
                <button type="button" className="btn btn-ghost" onClick={() => copyLink(round)}>
                  <LinkIcon size={18} />
                  Copiar link
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
