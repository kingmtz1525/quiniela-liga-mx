import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { createRound, deleteRound, listRounds, setRoundStatus } from '../lib/data'
import type { Round } from '../lib/quiniela'
import { Button, Field } from '../ui/ui'

export default function Home() {
  const [rounds, setRounds] = useState<Round[]>([])
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setRounds(await listRounds())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las rondas.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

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
      setError(err instanceof Error ? err.message : 'No se pudo crear la ronda.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleStatus(round: Round) {
    try {
      await setRoundStatus(round.id, round.status === 'open' ? 'closed' : 'open')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado.')
    }
  }

  async function remove(round: Round) {
    if (!window.confirm(`¿Borrar la ronda "${round.title}" con todos sus partidos y pronósticos?`)) return
    try {
      await deleteRound(round.id)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar la ronda.')
    }
  }

  function copyLink(round: Round) {
    const url = `${window.location.origin}/q/${round.code}`
    void navigator.clipboard?.writeText(url).catch(() => undefined)
    alert(`Link copiado:\n${url}\n\nCompártelo por WhatsApp con el grupo.`)
  }

  if (loading) return <div className="page muted">Cargando…</div>

  return (
    <div className="page">
      <div className="card">
        <h1>Crear ronda</h1>
        <p className="muted">
          Una ronda es una jornada o fase (ej. “Jornada 1 Clausura 2027”, “Semifinal Vuelta”).
          Cada ronda tiene su propio link para el grupo.
        </p>
        <form className="row-form" onSubmit={submit}>
          <Field label="Nombre de la ronda">
            <input
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Jornada 1 Clausura 2027"
              maxLength={80}
              required
            />
          </Field>
          <Button type="submit" busy={busy}>
            Crear ronda
          </Button>
        </form>
        {error && <p className="bad">{error}</p>}
      </div>

      <h2>Rondas</h2>
      {rounds.length === 0 && (
        <p className="muted">Aún no hay rondas. Crea la primera arriba.</p>
      )}
      <div className="stack">
        {rounds.map((round) => (
          <div key={round.id} className="card round-card">
            <div>
              <strong>{round.title}</strong>
              <p className="muted small">
                Código <code>{round.code}</code> · {round.status === 'open' ? 'Abierta' : 'Cerrada'}
              </p>
            </div>
            <div className="btn-row">
              <Link className="btn btn-primary" to={`/admin/${round.id}`}>
                Administrar
              </Link>
              <Link className="btn btn-ghost" to={`/q/${round.code}`}>
                Ver como participante
              </Link>
              <button type="button" className="btn btn-ghost" onClick={() => copyLink(round)}>
                Copiar link
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void toggleStatus(round)}>
                {round.status === 'open' ? 'Cerrar' : 'Reabrir'}
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void remove(round)}>
                Borrar
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
