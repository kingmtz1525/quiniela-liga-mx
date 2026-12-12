// Pantalla principal del admin (Cesar): crear quinielas y ver la lista.
// Formal y sobria: una acción principal clara (Crear quiniela) y, por
// quiniela, solo su nombre con código y estado. Las opciones de cada
// quiniela (Administrar, Ver como participante, Copiar link, Cerrar,
// Borrar) aparecen en una pantalla sobrepuesta al presionarla, no como
// cinco botones en línea dentro de cada tarjeta.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { registerOverlayCloser } from '../lib/backButton'
import { createRound, deleteRound, listRounds, loadParticipantCounts, setRoundStatus } from '../lib/data'
import { storeAdminCache, takeAdminCache } from '../lib/cache'
import { splitRoundsByStatus, type Round } from '../lib/quiniela'
import { Button, Field } from '../ui/ui'
import { PageSkeleton } from '../ui/Skeleton'
import {
  BallIcon,
  BoltIcon,
  ChevronRightIcon,
  EyeIcon,
  LinkIcon,
  LockIcon,
  SlidersIcon,
  TrashIcon,
  TrophyIcon,
  UnlockIcon,
  UsersIcon,
  XIcon,
} from '../ui/icons'

export default function Home() {
  // Rapidez (receta del POS, 2026-12-09): la pantalla pinta de inmediato
  // desde la caché precargada en segundo plano (App) y revalida sin
  // vaciar lo visible. Sin caché, primer pintado con esqueleto.
  const [rounds, setRounds] = useState<Round[]>(() => takeAdminCache()?.rounds ?? [])
  // Nº de participantes por quiniela, en la misma fila de la lista.
  const [participantCounts, setParticipantCounts] = useState<Map<string, number>>(
    () => takeAdminCache()?.counts ?? new Map(),
  )
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(() => takeAdminCache() === null)
  // Quiniela seleccionada: sus opciones se muestran en la pantalla sobrepuesta.
  const [menuRound, setMenuRound] = useState<Round | null>(null)
  // Pestañas Activas/Historial (Cesar, 2026-12-09): filtran la lista por
  // el estado real de cada jornada; por defecto Activas.
  const [listTab, setListTab] = useState<'open' | 'closed'>('open')
  // Una acción de la hoja a la vez (cerrar/reabrir/borrar): sin esto un
  // doble toque disparaba la escritura dos veces.
  const [sheetBusy, setSheetBusy] = useState(false)
  const { open: openRounds, closed: closedRounds } = splitRoundsByStatus(rounds)
  const visibleRounds = listTab === 'open' ? openRounds : closedRounds

  const refresh = useCallback(async () => {
    // Caché primero: pinta al instante si la precarga ya calentó los
    // datos; la lectura fresca llega después y actualiza sin vaciar.
    const cached = takeAdminCache()
    if (cached) {
      setRounds(cached.rounds)
      setParticipantCounts(cached.counts)
      setLoading(false)
    }
    try {
      const [r, c] = await Promise.all([listRounds(), loadParticipantCounts()])
      setRounds(r)
      setParticipantCounts(c)
      // La lectura fresca renueva la caché (antes la caché conservaba
      // los datos de la precarga todo el TTL aunque ya hubiera frescos).
      storeAdminCache(r, c)
      setError(null)
    } catch (e) {
      // Con datos en pantalla (caché), el error no vacía nada ni se
      // muestra como pantalla en blanco: solo si no había nada que mostrar.
      if (!cached) setError(e instanceof Error ? e.message : 'No se pudieron cargar las quinielas.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // La pantalla sobrepuesta se cierra con Escape.
  useEffect(() => {
    if (!menuRound) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuRound(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuRound])
  // Botón atrás de Android (APK): cierra la hoja de opciones antes de volver atrás.
  useEffect(() => {
    if (!menuRound) return
    return registerOverlayCloser(() => setMenuRound(null))
  }, [menuRound])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setError(null)
    try {
      await createRound(title)
      setTitle('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la quiniela.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleStatus(round: Round) {
    if (sheetBusy) return
    setSheetBusy(true)
    try {
      await setRoundStatus(round.id, round.status === 'open' ? 'closed' : 'open')
      await refresh()
      setMenuRound(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.')
    } finally {
      setSheetBusy(false)
    }
  }

  async function remove(round: Round) {
    if (sheetBusy) return
    if (!window.confirm(`¿Borrar la quiniela "${round.title}" con todos sus partidos y pronósticos?`)) return
    setSheetBusy(true)
    try {
      await deleteRound(round.id)
      await refresh()
      setMenuRound(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar la quiniela.')
    } finally {
      setSheetBusy(false)
    }
  }

  async function copyLink(round: Round) {
    const url = `${window.location.origin}/q/${round.code}`
    // Antes se anunciaba "Link copiado" aunque el portapapeles hubiera
    // fallado (o no existiera): ahora el aviso dice la verdad y el link
    // se muestra igual para copiarlo a mano.
    const copied = await navigator.clipboard
      .writeText(url)
      .then(() => true)
      .catch(() => false)
    alert(
      copied
        ? `Link copiado:\n${url}\n\nCompártelo por WhatsApp con el grupo.`
        : `No se pudo copiar automático. Copia este link a mano:\n${url}`,
    )
    setMenuRound(null)
  }

  if (loading && rounds.length === 0) return <PageSkeleton className="page home-hud" cards={3} />

  return (
    <div className="page home-hud">
      <div className="card create-card">
        <div className="create-card-head">
          <h1>Crear quiniela</h1>
          <span className="create-badge">
            <BoltIcon size={14} />
            Link para el grupo
          </span>
        </div>
        <p className="muted">Crea una quiniela para el grupo: cada una tiene su propio link para compartir.</p>
        <form className="row-form" onSubmit={submit}>
          <Field label="Nombre de la quiniela">
            <input
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Final"
              maxLength={80}
              required
            />
          </Field>
          <span className="create-submit">
            <Button type="submit" busy={busy}>
              <BallIcon size={18} />
              Crear quiniela
            </Button>
          </span>
        </form>
        {error && <p className="bad">{error}</p>}
      </div>

      <h2 id="quinielas">Quinielas</h2>
      <div className="home-tabs" role="tablist" aria-label="Quinielas por estado">
        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'open'}
          className={`home-tab ${listTab === 'open' ? 'home-tab-on' : ''}`}
          onClick={() => setListTab('open')}
        >
          Activas ({openRounds.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={listTab === 'closed'}
          className={`home-tab ${listTab === 'closed' ? 'home-tab-on' : ''}`}
          onClick={() => setListTab('closed')}
        >
          Historial ({closedRounds.length})
        </button>
      </div>
      {visibleRounds.length === 0 && listTab === 'open' && (
        <div className="card home-empty">
          <span className="home-empty-ball" aria-hidden="true">
            <BallIcon size={40} />
          </span>
          <strong>Aún no hay quinielas activas.</strong>
          <span className="muted">Crea tu primera quiniela arriba para empezar a competir con tus amigos.</span>
        </div>
      )}
      {visibleRounds.length === 0 && listTab === 'closed' && (
        <div className="card home-empty">
          <span className="home-empty-ball" aria-hidden="true">
            <TrophyIcon size={40} />
          </span>
          <strong>Aún no hay quinielas cerradas en el historial.</strong>
          <span className="muted">Cuando cierres una quiniela, aparecerá aquí.</span>
        </div>
      )}
      <div className="stack">
        {visibleRounds.map((round) => (
          <button
            key={round.id}
            type="button"
            className={`card quiniela-row ${round.status === 'open' ? 'is-open' : 'is-closed'}`}
            onClick={() => setMenuRound(round)}
            aria-haspopup="dialog"
          >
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
                <span className="quiniela-row-participants">
                  <UsersIcon size={14} />
                  {participantCounts.get(round.id) ?? 0} participante
                  {(participantCounts.get(round.id) ?? 0) === 1 ? '' : 's'}
                </span>
              </span>
            </span>
            <span className="quiniela-row-chevron" aria-hidden="true">
              <ChevronRightIcon size={24} />
            </span>
          </button>
        ))}
      </div>

      {menuRound && (
        <div className="sheet-backdrop" onClick={() => setMenuRound(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`Opciones de ${menuRound.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-grabber" aria-hidden="true" />
            <div className="sheet-head">
              <span className="sheet-title-icon" aria-hidden="true">
                <TrophyIcon size={22} />
              </span>
              <div className="sheet-title">
                <strong>{menuRound.title}</strong>
                <p className="muted small sheet-meta" style={{ margin: 0 }}>
                  Código <code className="sheet-code">{menuRound.code}</code> ·{' '}
                  <span className={`sheet-status ${menuRound.status === 'open' ? 'is-open' : 'is-closed'}`}>
                    <span className="status-dot" aria-hidden="true" />
                    {menuRound.status === 'open' ? 'Abierta' : 'Cerrada'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost sheet-close"
                onClick={() => setMenuRound(null)}
                aria-label="Cerrar"
              >
                <XIcon size={18} />
              </button>
            </div>
            <div className="sheet-actions">
              <Link className="btn btn-primary sheet-admin" to={`/admin/${menuRound.id}`}>
                <SlidersIcon size={18} />
                Administrar
              </Link>
              {/* Enlace normal (no Link del router): /q/ es la rama pública
                  de App y el router del admin no tiene esa ruta, así que
                  con Link caía en el comodín "*" y volvía a mostrar la
                  lista de quinielas (bug 2026-12-06: "no aparece nada").
                  Con <a> el navegador recarga y App monta la vista de
                  participante tal como la ve el grupo. El ?vista=admin
                  marca que se viene del admin para mostrar arriba la
                  franja "Volver a administrar" (el link público normal,
                  sin ese parámetro, no la muestra). */}
              <a className="btn btn-ghost sheet-action-cyan" href={`/q/${menuRound.code}?vista=admin`}>
                <EyeIcon size={18} />
                Ver como participante
              </a>
              <button type="button" className="btn btn-ghost sheet-action-gold" onClick={() => void copyLink(menuRound)}>
                <LinkIcon size={18} />
                Copiar link
              </button>
              <button type="button" className="btn btn-ghost sheet-action-amber" disabled={sheetBusy} onClick={() => void toggleStatus(menuRound)}>
                {menuRound.status === 'open' ? (
                  <>
                    <LockIcon size={18} />
                    Cerrar quiniela
                  </>
                ) : (
                  <>
                    <UnlockIcon size={18} />
                    Reabrir quiniela
                  </>
                )}
              </button>
            </div>
            {/* Zona peligrosa: la acción destructiva va separada de las
                normales, con su propio bloque y en rojo. */}
            <div className="danger-zone">
              <button type="button" className="btn btn-danger sheet-delete" disabled={sheetBusy} onClick={() => void remove(menuRound)}>
                <TrashIcon size={18} />
                Borrar quiniela
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
