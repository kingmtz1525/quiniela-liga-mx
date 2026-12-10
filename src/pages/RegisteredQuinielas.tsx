// Apartado "Quinielas registradas" del organizador (Cesar, 2026-12-06):
// TODAS las quinielas YA ENVIADAS de cada participante, de TODAS las
// quinielas. La lista trae los nombres (con quiniela, puntos y fecha de
// envío); al tocar un nombre se despliega su quiniela COMPLETA tal como la
// envió (la tarjeta con partidos, pronósticos, estado y puntos). Solo
// lectura para el administrador: no hay botones de edición, borrado ni
// cambio de pronósticos. Los participantes sin enviar no aparecen aquí
// (esos se ven en la lista de cada quiniela o en Pagos por confirmar).
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadSubmittedQuinielas, type SubmittedQuiniela } from '../lib/data'
import {
  avatarHue,
  buildQuinielaRows,
  isPaid,
  type Pick,
} from '../lib/quiniela'
import { Avatar } from '../ui/TeamLogo'
import { FitQuinielaCard } from '../ui/QuinielaCard'
import { PageSkeleton } from '../ui/Skeleton'
import {
  ArrowLeftIcon,
  BanknoteIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  FileTextIcon,
} from '../ui/icons'

function formatSent(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

export default function RegisteredQuinielas() {
  const [items, setItems] = useState<SubmittedQuiniela[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Quiniela desplegada: solo una a la vez; se cierra tocando de nuevo.
  const [openId, setOpenId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setItems(await loadSubmittedQuinielas())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las quinielas registradas.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Esqueleto HUD en la primera carga (receta del POS, 2026-12-09).
  if (loading && items.length === 0) return <PageSkeleton cards={3} />

  return (
    <div className="page">
      <Link className="link back-link" to="/">
        <ArrowLeftIcon size={16} />
        Quinielas
      </Link>
      <h1>Quinielas registradas</h1>
      <p className="muted">
        {items.length === 0
          ? 'Aún nadie ha enviado su quiniela. Cuando alguien la envíe, aparece aquí con su nombre.'
          : `${items.length} quiniela${items.length === 1 ? '' : 's'} enviada${items.length === 1 ? '' : 's'} en todas las quinielas. Toca un nombre para ver su quiniela completa tal como la envió.`}
      </p>
      {error && <p className="bad">{error}</p>}

      {items.length === 0 ? (
        <div className="card">
          <p className="empty-state" style={{ margin: 0 }}>
            <FileTextIcon size={20} />
            <span>No hay quinielas registradas todavía.</span>
          </p>
        </div>
      ) : (
        <div className="stack">
          {items.map((item) => {
            const p = item.participant
            const pickByMatch = new Map<string, Pick>(
              item.picks.map((k) => [k.match_id, k.pick]),
            )
            const rows = buildQuinielaRows(item.matches, pickByMatch)
            const points = rows.reduce((sum, r) => sum + r.points, 0)
            const open = openId === p.id
            return (
              <div key={p.id} className="card">
                <button
                  type="button"
                  className="org-head"
                  style={{
                    width: '100%',
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'inherit',
                    font: 'inherit',
                  }}
                  onClick={() => setOpenId(open ? null : p.id)}
                  aria-expanded={open}
                >
                  <span className="standings-name">
                    <Avatar name={p.name} size={36} ring={`hsl(${avatarHue(p.name)} 85% 60%)`} />
                    <strong>{p.name}</strong>
                  </span>
                  <span className={`org-badge ${isPaid(p) ? 'org-badge-sent' : 'org-badge-pending'}`}>
                    {isPaid(p) ? (
                      <>
                        <CheckCircleIcon size={14} />
                        Pago confirmado
                      </>
                    ) : (
                      <>
                        <BanknoteIcon size={14} />
                        Pago pendiente
                      </>
                    )}
                  </span>
                  <span className="standings-points">
                    {points}
                    <small style={{ fontSize: '0.7rem' }}> pts</small>
                  </span>
                  <span aria-hidden="true" style={{ display: 'inline-flex', color: 'var(--muted)' }}>
                    {open ? <ChevronUpIcon size={20} /> : <ChevronDownIcon size={20} />}
                  </span>
                </button>
                <p className="muted small" style={{ margin: '0.4rem 0 0' }}>
                  Quiniela: {item.round.title} · Código <code>{item.round.code}</code>
                  {p.submitted_at && ` · Enviada ${formatSent(p.submitted_at)}`}
                </p>
                {open && (
                  <div style={{ marginTop: '0.75rem' }}>
                    {/* Tarjeta responsiva: se ajusta al ancho real de la
                        pantalla (Cesar, 2026-12-06 ~21:22 CST: antes se
                        veía muy grande y no cabía en el teléfono). */}
                    <FitQuinielaCard
                      participant={p}
                      round={item.round}
                      matches={item.matches}
                      pickByMatch={pickByMatch}
                      points={points}
                      pot={item.pot}
                      locked
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
