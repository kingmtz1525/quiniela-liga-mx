import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  findOrCreateParticipant,
  loadMatches,
  loadParticipants,
  loadPicks,
  loadRoundByCode,
  savePick,
} from '../lib/data'
import { syncRound } from '../lib/espn'
import {
  canPick,
  computeStandings,
  PICK_LABEL,
  pointsForPick,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
  type Round,
} from '../lib/quiniela'
import { Button, Field } from '../ui/ui'
import { Avatar, Medal, TeamLogo } from '../ui/TeamLogo'

function formatKickoff(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

export default function QuinielaPage() {
  const { code } = useParams<{ code: string }>()
  const [round, setRound] = useState<Round | null>(null)
  const [matches, setMatches] = useState<Match[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [picks, setPicks] = useState<PickRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [me, setMe] = useState<Participant | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Borrador: lo que el participante va eligiendo, se guarda al darle Enviar.
  const [draft, setDraft] = useState<Map<string, Pick>>(new Map())
  const [submitted, setSubmitted] = useState(false)
  const confirmRef = useRef<HTMLDivElement | null>(null)

  const storageKey = `quiniela:${(code ?? '').toUpperCase()}:name`

  const refresh = useCallback(async () => {
    if (!code) return
    try {
      const r = await loadRoundByCode(code)
      setRound(r)
      if (!r) return
      const [m, p, k] = await Promise.all([
        loadMatches(r.id),
        loadParticipants(r.id),
        loadPicks(r.id),
      ])
      setMatches(m)
      setParticipants(p)
      setPicks(k)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la quiniela.')
    } finally {
      setLoading(false)
    }
  }, [code])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Al abrir, sincronizar resultados con ESPN y recordar el nombre guardado.
  useEffect(() => {
    if (!round) return
    syncRound(round.id)
      .then((res) => {
        if (res.updated > 0) void refresh()
      })
      .catch(() => undefined)
    const saved = window.localStorage.getItem(storageKey)
    if (saved) {
      setName(saved)
      findOrCreateParticipant(round.id, saved)
        .then(setMe)
        .catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id])

  const standings = useMemo(
    () => computeStandings(participants, matches, picks),
    [participants, matches, picks],
  )
  const finishedCount = matches.filter((m) => m.status === 'finished').length
  const myPicks = useMemo(() => {
    const map = new Map<string, Pick>()
    for (const p of picks) {
      if (me && p.participant_id === me.id) map.set(p.match_id, p.pick)
    }
    return map
  }, [picks, me])
  const myRow = standings.find((r) => r.participant.id === me?.id)

  // El borrador parte de lo ya guardado y conserva lo que se va eligiendo
  // aunque la pantalla se refresque por la sincronización con ESPN.
  useEffect(() => {
    setDraft((prev) => {
      const next = new Map(myPicks)
      for (const [k, v] of prev) next.set(k, v)
      return next
    })
  }, [myPicks])

  const draftCount = matches.filter((m) => draft.has(m.id)).length
  const hasSavedPicks = myPicks.size > 0
  const dirty = matches.some((m) => draft.get(m.id) !== myPicks.get(m.id))

  async function enter() {
    if (!round || !name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const person = await findOrCreateParticipant(round.id, name)
      setMe(person)
      window.localStorage.setItem(storageKey, person.name)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar tu nombre.')
    } finally {
      setSaving(false)
    }
  }

  function choose(match: Match, pick: Pick) {
    if (!round || !me) return
    if (!canPick(match)) {
      setNotice('Este partido ya empezó: ya no se puede cambiar el pronóstico.')
      return
    }
    if (round.status !== 'open') {
      setNotice('Esta ronda ya está cerrada.')
      return
    }
    setSubmitted(false)
    setNotice(null)
    setDraft((prev) => {
      const next = new Map(prev)
      next.set(match.id, pick)
      return next
    })
  }

  async function submit() {
    if (!round || !me) return
    if (draftCount === 0) {
      setNotice('Elige al menos un pronóstico antes de enviar.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const changed = matches.filter((m) => {
        const d = draft.get(m.id)
        return d !== undefined && d !== myPicks.get(m.id) && canPick(m)
      })
      for (const m of changed) {
        const pick = draft.get(m.id)
        if (pick) await savePick(me.id, m.id, pick)
      }
      setPicks((prev) => {
        const next = prev.filter(
          (p) => !(p.participant_id === me.id && changed.some((m) => m.id === p.match_id)),
        )
        for (const m of changed) {
          next.push({ id: `${me.id}:${m.id}`, participant_id: me.id, match_id: m.id, pick: draft.get(m.id)! })
        }
        return next
      })
      setSubmitted(true)
      setNotice(null)
      window.setTimeout(() => confirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar tu quiniela.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="page muted">Cargando la quiniela…</div>
  if (!round) {
    return (
      <div className="page">
        <div className="card">
          <h1>Quiniela no encontrada</h1>
          <p className="muted">Revisa que el link esté completo o pídele a Cesar que te lo vuelva a mandar.</p>
        </div>
      </div>
    )
  }

  const showSubmitBar = me !== null && round.status === 'open'

  return (
    <div className="page quiniela-page">
      <header className="quiniela-hero">
        <div className="quiniela-hero-mark">⚽</div>
        <div>
          <h1>{round.title}</h1>
          <p>Quiniela Liga MX · 1 punto por acertar quién gana</p>
        </div>
      </header>

      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      {!me ? (
        <div className="card">
          <h2>¿Cómo te llamas?</h2>
          <p className="muted">
            Pon tu nombre para guardar tus pronósticos. Si ya participaste antes, pon el mismo
            nombre y recuperas tu quiniela.
          </p>
          <div className="row-form">
            <Field label="Tu nombre">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Cesar"
                maxLength={40}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void enter()
                }}
              />
            </Field>
            <Button busy={saving} disabled={!name.trim()} onClick={() => void enter()}>
              Entrar a la quiniela
            </Button>
          </div>
        </div>
      ) : (
        <div className="card me-card">
          <Avatar name={me.name} size={44} />
          <div>
            <strong>Hola, {me.name}</strong>
            <p className="muted small">
              {myRow
                ? `Llevas ${myRow.points} punto${myRow.points === 1 ? '' : 's'} (${myRow.played} partidos terminados).`
                : 'Aún no tienes puntos.'}{' '}
              Toca Local, Empate o Visita en cada partido. Puedes cambiarlo hasta que empiece.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setMe(null)
              setName('')
              setDraft(new Map())
              setSubmitted(false)
              window.localStorage.removeItem(storageKey)
            }}
          >
            Cambiar de nombre
          </button>
        </div>
      )}

      {me && matches.length > 0 && (
        <div className="progress-card">
          <div className="progress-text">
            <strong>
              Llevas {draftCount} de {matches.length}
            </strong>
            <span className="muted small">
              {draftCount === matches.length
                ? '¡Quiniela completa! Ya puedes enviarla.'
                : 'pronósticos elegidos'}
            </span>
          </div>
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${matches.length === 0 ? 0 : (draftCount / matches.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {submitted && me && (
        <div className="card confirm-card" ref={confirmRef}>
          <h2>✅ ¡Quiniela enviada, {me.name}!</h2>
          <p className="muted">Así quedó tu quiniela. Puedes cambiar cualquier pronóstico hasta que empiece su partido.</p>
          <div className="stack">
            {matches.map((m) => {
              const pick = draft.get(m.id)
              return (
                <div key={m.id} className="confirm-line">
                  <span className="confirm-teams">
                    <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={28} />
                    <span>{m.home_short ?? m.home_team}</span>
                    <span className="muted">vs</span>
                    <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={28} />
                    <span>{m.away_short ?? m.away_team}</span>
                  </span>
                  <strong>{pick ? PICK_LABEL[pick] : '—'}</strong>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <h2>Partidos</h2>
      {matches.length === 0 && <p className="muted">Aún no hay partidos en esta ronda.</p>}
      <div className="stack">
        {matches.map((m) => {
          const locked = !canPick(m) || round.status !== 'open'
          const myPick = draft.get(m.id)
          const result = m.status === 'finished' ? m.result : null
          const mine = myPick ? pointsForPick(myPick, result) : null
          return (
            <div key={m.id} className="card match-card-visual">
              <p className="match-when">
                <span className="match-when-text">{formatKickoff(m.kickoff)}</span>
                {m.status === 'finished' && <span className="badge badge-final">Final</span>}
                {m.status === 'live' && <span className="badge badge-live">● En vivo</span>}
              </p>
              <div className="versus">
                <div className="team-col">
                  <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={72} />
                  <span className="team-name">{m.home_team}</span>
                  <span className="team-tag">Local</span>
                </div>
                <div className="versus-mid">
                  <span className="versus-vs">VS</span>
                  {m.status !== 'scheduled' && (
                    <span className="versus-score">
                      {m.home_score ?? 0} - {m.away_score ?? 0}
                    </span>
                  )}
                </div>
                <div className="team-col">
                  <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={72} />
                  <span className="team-name">{m.away_team}</span>
                  <span className="team-tag">Visita</span>
                </div>
              </div>
              <div className="pick-row">
                <button
                  type="button"
                  className={`pick-btn ${myPick === 'home' ? 'pick-on' : ''}`}
                  disabled={!me || locked || saving}
                  onClick={() => choose(m, 'home')}
                >
                  <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={30} />
                  <span>Local</span>
                  {myPick === 'home' && <span className="pick-check">✓</span>}
                </button>
                <button
                  type="button"
                  className={`pick-btn ${myPick === 'draw' ? 'pick-on' : ''}`}
                  disabled={!me || locked || saving}
                  onClick={() => choose(m, 'draw')}
                >
                  <span className="pick-draw-mark">=</span>
                  <span>Empate</span>
                  {myPick === 'draw' && <span className="pick-check">✓</span>}
                </button>
                <button
                  type="button"
                  className={`pick-btn ${myPick === 'away' ? 'pick-on' : ''}`}
                  disabled={!me || locked || saving}
                  onClick={() => choose(m, 'away')}
                >
                  <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={30} />
                  <span>Visita</span>
                  {myPick === 'away' && <span className="pick-check">✓</span>}
                </button>
              </div>
              <p className="muted small match-note">
                {!me
                  ? 'Pon tu nombre arriba para pronosticar.'
                  : locked
                    ? m.status === 'finished'
                      ? myPick
                        ? mine === 1
                          ? '✓ Acertaste: +1 punto'
                          : '✗ No acertaste'
                        : 'No pronosticaste este partido.'
                      : 'Este partido ya empezó: ya no se puede cambiar.'
                    : myPick
                      ? `Tu pronóstico: ${PICK_LABEL[myPick]} (se guarda al darle Enviar)`
                      : 'Elige tu pronóstico.'}
              </p>
            </div>
          )
        })}
      </div>

      <h2>Tabla de posiciones</h2>
      {standings.length === 0 ? (
        <p className="muted">Aún no hay participantes.</p>
      ) : (
        <div className="card">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Nombre</th>
                <th>Puntos</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row, i) => (
                <tr key={row.participant.id} className={row.participant.id === me?.id ? 'row-me' : ''}>
                  <td>
                    <Medal place={i} />
                  </td>
                  <td>
                    <span className="standings-name">
                      <Avatar name={row.participant.name} size={32} />
                      {row.participant.name}
                      {row.participant.id === me?.id ? ' (tú)' : ''}
                    </span>
                  </td>
                  <td>
                    <strong className="standings-points">{row.points}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            {finishedCount}/{matches.length} partidos terminados · 1 punto por acertar quién gana.
          </p>
        </div>
      )}

      {me && (
        <>
          <h2>Mi quiniela</h2>
          <div className="card">
            {matches.map((m) => {
              const myPick = draft.get(m.id)
              const done = m.status === 'finished'
              return (
                <p key={m.id} className="my-line">
                  <span className="confirm-teams">
                    <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={26} />
                    <span>{m.home_short ?? m.home_team}</span>
                    <span className="muted">vs</span>
                    <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={26} />
                    <span>{m.away_short ?? m.away_team}</span>
                    {done ? <span className="muted">· {m.home_score}-{m.away_score}</span> : null}
                  </span>
                  <span>
                    {myPick ? PICK_LABEL[myPick] : '—'}{' '}
                    {done ? (pointsForPick(myPick ?? null, m.result) === 1 ? '✓' : '✗') : ''}
                  </span>
                </p>
              )
            })}
          </div>
        </>
      )}

      {showSubmitBar && (
        <div className="submit-bar">
          <div className="submit-bar-info">
            <strong>
              Llevas {draftCount} de {matches.length}
            </strong>
            <span className="muted small">
              {dirty ? 'Tienes cambios sin enviar' : hasSavedPicks ? 'Quiniela guardada' : 'Elige tus pronósticos'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary submit-bar-btn"
            disabled={saving || draftCount === 0 || (!dirty && hasSavedPicks)}
            onClick={() => void submit()}
          >
            {saving ? 'Enviando…' : hasSavedPicks ? 'Actualizar quiniela' : 'Enviar quiniela'}
          </button>
        </div>
      )}
    </div>
  )
}
