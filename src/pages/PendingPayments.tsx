// Apartado "Pagos por confirmar" del organizador (Cesar, 2026-12-06):
// TODOS los participantes con pago pendiente de TODAS las quinielas en un
// solo lugar, para aceptarlos. Cada renglón trae nombre, quiniela (nombre y
// código), sus pronósticos en línea compacta y el botón "Confirmar pago"
// (RPC de la 0005, solo el admin). Al confirmar, el renglón sale de
// pendientes y pasa a la lista corta de "Confirmados" abajo, solo de
// referencia, con ✓. La quiniela del propio Cesar también aparece aquí: él
// también puede confirmar su propio pago. Sin botón de rechazo ni borrado.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  confirmPayment,
  loadConfirmedPayments,
  loadPendingPayments,
  type ConfirmedPayment,
  type PendingPayment,
} from '../lib/data'
import { avatarHue, buildQuinielaRows, isLocked, PICK_LABEL } from '../lib/quiniela'
import { Avatar } from '../ui/TeamLogo'
import { PageSkeleton } from '../ui/Skeleton'
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  LockIcon,
} from '../ui/icons'

export default function PendingPayments() {
  const [pending, setPending] = useState<PendingPayment[]>([])
  const [confirmed, setConfirmed] = useState<ConfirmedPayment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Confirmación de pago: solo un participante a la vez.
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([loadPendingPayments(), loadConfirmedPayments()])
      setPending(p)
      setConfirmed(c)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los pagos.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Confirmar el pago: el participante sale de pendientes y pasa a
  // confirmados (con ✓), sin recargar toda la lista.
  async function confirmPay(item: PendingPayment) {
    setConfirmingId(item.participant.id)
    setError(null)
    try {
      const updated = await confirmPayment(item.participant.id)
      setPending((prev) => prev.filter((x) => x.participant.id !== updated.id))
      setConfirmed((prev) => [
        { participant: updated, round: item.round },
        ...prev.filter((x) => x.participant.id !== updated.id),
      ])
      setNotice(`Pago de ${updated.name} (${item.round.title}) confirmado.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo confirmar el pago.')
    } finally {
      setConfirmingId(null)
    }
  }

  const pendingCount = pending.length
  const confirmedCount = useMemo(() => confirmed.length, [confirmed])

  // Esqueleto HUD en la primera carga (receta del POS, 2026-12-09).
  if (loading && pending.length === 0 && confirmed.length === 0) return <PageSkeleton cards={3} />

  return (
    <div className="page">
      <Link className="link back-link" to="/">
        <ArrowLeftIcon size={16} />
        Quinielas
      </Link>
      <h1>Pagos por confirmar</h1>
      <p className="muted">
        {pendingCount === 0
          ? 'No hay pagos pendientes. Cuando alguien envíe su quiniela y pague, aparece aquí para que lo confirmes.'
          : `${pendingCount} pago${pendingCount === 1 ? '' : 's'} pendiente${pendingCount === 1 ? '' : 's'} en todas las quinielas, incluida la tuya.`}
      </p>
      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      {pendingCount === 0 ? (
        <div className="card">
          <p className="empty-state" style={{ margin: 0 }}>
            <CheckCircleIcon size={20} />
            <span>No hay pagos por confirmar.</span>
          </p>
        </div>
      ) : (
        <div className="stack">
          {pending.map((item) => {
            const p = item.participant
            const pickByMatch = new Map(item.picks.map((k) => [k.match_id, k.pick]))
            const rows = buildQuinielaRows(item.matches, pickByMatch)
            return (
              <div key={p.id} className="card">
                <div className="org-head">
                  <span className="standings-name">
                    <Avatar name={p.name} size={36} ring={`hsl(${avatarHue(p.name)} 85% 60%)`} />
                    <strong>{p.name}</strong>
                  </span>
                  <span className={`org-badge ${isLocked(p) ? 'org-badge-sent' : 'org-badge-pending'}`}>
                    {isLocked(p) ? (
                      <>
                        <LockIcon size={14} />
                        Enviada
                      </>
                    ) : (
                      'Sin enviar'
                    )}
                  </span>
                </div>
                <p className="muted small" style={{ margin: '0.4rem 0' }}>
                  Quiniela: {item.round.title} · Código <code>{item.round.code}</code>
                </p>
                {rows.length === 0 ? (
                  <p className="muted small">Sin pronósticos todavía.</p>
                ) : (
                  rows.map((r) => (
                    <p key={r.match.id} className="my-line small">
                      <span>
                        {r.match.home_short ?? r.match.home_team} vs{' '}
                        {r.match.away_short ?? r.match.away_team}
                      </span>
                      <span>{r.pick ? PICK_LABEL[r.pick] : '—'}</span>
                    </p>
                  ))
                )}
                <div style={{ marginTop: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={confirmingId === p.id}
                    onClick={() => void confirmPay(item)}
                  >
                    <CheckIcon size={18} />
                    {confirmingId === p.id ? 'Confirmando…' : 'Confirmar pago'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <h2>Confirmados ({confirmedCount})</h2>
      {confirmedCount === 0 ? (
        <p className="muted">Aún no hay pagos confirmados.</p>
      ) : (
        <div className="card">
          {confirmed.map((c) => (
            <p key={c.participant.id} className="my-line small">
              <span>
                {c.participant.name}
                <span className="muted">
                  {' '}
                  · {c.round.title} (<code>{c.round.code}</code>)
                </span>
              </span>
              <span className="good">
                <CheckCircleIcon size={15} className="inline-icon" /> Confirmado
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
