import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  addMatches,
  deleteMatch,
  loadMatches,
  loadParticipants,
  loadPicks,
  loadRound,
  publishViaEdgeFunction,
  recordPublication,
  updateMatchScore,
} from '../lib/data'
import { syncRound, fetchScoreboard } from '../lib/espn'
import {
  ADMIN_FEE_MXN,
  avatarHue,
  buildMatchFinishedText,
  buildQuinielaRows,
  buildStandingsText,
  computeStandings,
  ENTRY_FEE_MXN,
  isLocked,
  PICK_LABEL,
  potSummary,
  type EspnParsedMatch,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
  type Round,
} from '../lib/quiniela'
import { Button, Field } from '../ui/ui'
import { Avatar, Medal, TeamLogo } from '../ui/TeamLogo'
import { versusGradient } from '../lib/teamTheme'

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

function todayKey(): string {
  const d = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
  return parts.replaceAll('-', '')
}

export default function RoundAdmin() {
  const { roundId } = useParams<{ roundId: string }>()
  const [round, setRound] = useState<Round | null>(null)
  const [matches, setMatches] = useState<Match[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [picks, setPicks] = useState<PickRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [importDate, setImportDate] = useState(todayKey())
  const [espnEvents, setEspnEvents] = useState<EspnParsedMatch[]>([])
  const [selectedEvents, setSelectedEvents] = useState<Set<string>>(new Set())
  const [importBusy, setImportBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [publishBusy, setPublishBusy] = useState(false)
  const [shareText, setShareText] = useState('')
  const [manualScores, setManualScores] = useState<Record<string, { home: string; away: string }>>({})
  const [inspectMatchId, setInspectMatchId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!roundId) return
    try {
      const [r, m, p, k] = await Promise.all([
        loadRound(roundId),
        loadMatches(roundId),
        loadParticipants(roundId),
        loadPicks(roundId),
      ])
      setRound(r)
      setMatches(m)
      setParticipants(p)
      setPicks(k)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la ronda.')
    } finally {
      setLoading(false)
    }
  }, [roundId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Al abrir, sincronizar resultados con ESPN (sin bloquear la pantalla).
  useEffect(() => {
    if (!roundId) return
    syncRound(roundId)
      .then(async (res) => {
        if (res.newlyFinished.length > 0) await refresh()
      })
      .catch(() => undefined)
  }, [roundId, refresh])

  const standings = useMemo(
    () => computeStandings(participants, matches, picks),
    [participants, matches, picks],
  )
  const finishedCount = matches.filter((m) => m.status === 'finished').length
  const pot = useMemo(() => potSummary(participants.length), [participants.length])
  // Pronóstico por partido de cada participante (solo lectura, para el
  // apartado del organizador).
  const picksByParticipant = useMemo(() => {
    const map = new Map<string, Map<string, Pick>>()
    for (const k of picks) {
      let byMatch = map.get(k.participant_id)
      if (!byMatch) {
        byMatch = new Map()
        map.set(k.participant_id, byMatch)
      }
      byMatch.set(k.match_id, k.pick)
    }
    return map
  }, [picks])

  function currentShareText(match: Match | null): string {
    if (!round) return ''
    if (match) return buildMatchFinishedText(round.title, match, standings, matches.length, finishedCount)
    return buildStandingsText(round.title, standings, matches.length, finishedCount)
  }

  async function searchEspn() {
    setImportBusy(true)
    setError(null)
    setNotice(null)
    try {
      const events = await fetchScoreboard(importDate)
      setEspnEvents(events)
      setSelectedEvents(new Set(events.map((e) => e.espn_event_id)))
      if (events.length === 0) setNotice('ESPN no trae partidos para esa fecha.')
    } catch (e) {
      setError(
        e instanceof Error
          ? `No se pudo consultar ESPN: ${e.message}. Puedes agregar el resultado a mano.`
          : 'No se pudo consultar ESPN.',
      )
    } finally {
      setImportBusy(false)
    }
  }

  async function importSelected() {
    if (!roundId) return
    const chosen = espnEvents.filter((e) => selectedEvents.has(e.espn_event_id))
    if (chosen.length === 0) return
    setImportBusy(true)
    try {
      const n = await addMatches(roundId, chosen)
      setNotice(`Se agregaron ${n} partidos a la ronda.`)
      setEspnEvents([])
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron agregar los partidos.')
    } finally {
      setImportBusy(false)
    }
  }

  async function syncNow() {
    if (!roundId) return
    setSyncBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await syncRound(roundId)
      await refresh()
      if (res.newlyFinished.length > 0) {
        const last = res.newlyFinished[res.newlyFinished.length - 1]
        const text = currentShareText(last)
        setShareText(text)
        setNotice(`Se actualizó: ${res.newlyFinished.length} partido(s) terminaron. Revisa el texto para publicar abajo.`)
        // Intento de publicación automática a Telegram (solo si la Edge Function está desplegada y configurada).
        const published = await publishViaEdgeFunction(roundId, last.id)
        if (published?.telegram) {
          await recordPublication(roundId, last.id, 'telegram', text)
          setNotice((n) => `${n ?? ''} Tabla enviada a Telegram.`)
        }
      } else if (res.updated > 0) {
        setNotice(`Sincronizado: ${res.updated} partido(s) actualizados, ninguno terminó aún.`)
      } else {
        setNotice('Sincronizado: sin cambios. Los resultados de ESPN ya estaban al día.')
      }
      if (res.failedDates.length > 0) {
        setNotice((n) => `${n ?? ''} (ESPN falló para ${res.failedDates.length} fecha(s); se puede poner el resultado a mano.)`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo sincronizar.')
    } finally {
      setSyncBusy(false)
    }
  }

  async function saveManualScore(matchId: string) {
    const scores = manualScores[matchId]
    if (!scores) return
    const home = Number(scores.home)
    const away = Number(scores.away)
    if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) {
      setError('Pon un marcador válido (números enteros, 0 o más).')
      return
    }
    try {
      await updateMatchScore(matchId, home, away)
      setNotice('Resultado guardado a mano.')
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el resultado.')
    }
  }

  async function removeMatch(matchId: string) {
    if (!window.confirm('¿Borrar este partido de la ronda? También se borran sus pronósticos.')) return
    try {
      await deleteMatch(matchId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar el partido.')
    }
  }

  async function publish() {
    if (!roundId) return
    const text = currentShareText(null)
    setShareText(text)
    setPublishBusy(true)
    try {
      const published = await publishViaEdgeFunction(roundId, null)
      if (published?.telegram) {
        await recordPublication(roundId, null, 'telegram', text)
        setNotice('Tabla enviada a Telegram.')
      } else {
        setNotice(
          'Telegram no está configurado o la función aún no está desplegada: usa el botón de WhatsApp o copia el texto.',
        )
      }
    } finally {
      setPublishBusy(false)
    }
  }

  function shareWhatsApp() {
    const text = shareText || currentShareText(null)
    setShareText(text)
    void recordPublication(roundId ?? '', null, 'whatsapp', text)
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  function copyText() {
    const text = shareText || currentShareText(null)
    setShareText(text)
    void navigator.clipboard?.writeText(text).catch(() => undefined)
    setNotice('Texto copiado. Pégalo en el grupo de WhatsApp.')
  }

  if (loading) return <div className="page muted">Cargando…</div>
  if (!round) return <div className="page muted">No existe esta ronda.</div>

  const inspected = inspectMatchId ? matches.find((m) => m.id === inspectMatchId) : null

  return (
    <div className="page">
      <Link className="link" to="/">
        ← Rondas
      </Link>
      <h1>{round.title}</h1>
      <p className="muted">
        Código <code>{round.code}</code> · Link:{' '}
        <Link to={`/q/${round.code}`}>{window.location.origin}/q/{round.code}</Link>
      </p>
      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      <div className="card">
        <h2>Resultados</h2>
        <p className="muted">
          Se sincronizan solos con ESPN al abrir la app. Si un partido terminó y no se actualizó,
          usa el botón o pon el marcador a mano.
        </p>
        <Button busy={syncBusy} onClick={() => void syncNow()}>
          Sincronizar resultados ahora
        </Button>
      </div>

      <div className="card">
        <h2>Agregar partidos desde ESPN</h2>
        <div className="row-form">
          <Field label="Fecha (Liga MX)">
            <input type="date" className="input" value={importDate} onChange={(e) => setImportDate(e.target.value)} />
          </Field>
          <Button busy={importBusy} onClick={() => void searchEspn()}>
            Buscar partidos
          </Button>
        </div>
        {espnEvents.length > 0 && (
          <div className="stack">
            {espnEvents.map((e) => {
              const already = matches.some((m) => m.espn_event_id === e.espn_event_id)
              return (
                <label key={e.espn_event_id} className="check-row">
                  <input
                    type="checkbox"
                    checked={selectedEvents.has(e.espn_event_id)}
                    onChange={(ev) => {
                      const next = new Set(selectedEvents)
                      if (ev.target.checked) next.add(e.espn_event_id)
                      else next.delete(e.espn_event_id)
                      setSelectedEvents(next)
                    }}
                  />
                  <span>
                    {e.home_team} vs {e.away_team}
                    <span className="muted small"> · {formatKickoff(e.kickoff)}</span>
                    {already && <span className="muted small"> · ya está en la ronda</span>}
                  </span>
                </label>
              )
            })}
            <Button busy={importBusy} onClick={() => void importSelected()}>
              Agregar seleccionados
            </Button>
          </div>
        )}
      </div>

      <h2>Partidos ({matches.length})</h2>
      {matches.length === 0 && <p className="muted">Aún no hay partidos. Búscalos arriba en ESPN.</p>}
      <div className="stack">
        {matches.map((m) => {
          const scores = manualScores[m.id] ?? {
            home: m.home_score?.toString() ?? '',
            away: m.away_score?.toString() ?? '',
          }
          return (
            <div key={m.id} className="card match-card">
              <div
                className="match-edge"
                style={{ background: versusGradient(m.home_team, m.away_team, m.home_short, m.away_short) }}
                aria-hidden="true"
              />
              <div className="versus versus-admin">
                <div className="team-col">
                  <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={64} />
                  <span className="team-name">{m.home_team}</span>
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
                  <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={64} />
                  <span className="team-name">{m.away_team}</span>
                </div>
              </div>
              <p className="muted small">
                {formatKickoff(m.kickoff)} ·{' '}
                {m.status === 'finished'
                  ? `Final: ${m.home_score} - ${m.away_score}`
                  : m.status === 'live'
                    ? `En vivo: ${m.home_score ?? 0} - ${m.away_score ?? 0}`
                    : 'Programado'}
              </p>
              <div className="row-form">
                <Field label="Local">
                  <input
                    type="number"
                    className="input"
                    min={0}
                    inputMode="numeric"
                    value={scores.home}
                    onChange={(e) =>
                      setManualScores((prev) => ({ ...prev, [m.id]: { ...scores, home: e.target.value } }))
                    }
                  />
                </Field>
                <Field label="Visita">
                  <input
                    type="number"
                    className="input"
                    min={0}
                    inputMode="numeric"
                    value={scores.away}
                    onChange={(e) =>
                      setManualScores((prev) => ({ ...prev, [m.id]: { ...scores, away: e.target.value } }))
                    }
                  />
                </Field>
                <Button onClick={() => void saveManualScore(m.id)}>Guardar resultado</Button>
                <button type="button" className="btn btn-ghost" onClick={() => setInspectMatchId(m.id)}>
                  Ver pronósticos
                </button>
                <button type="button" className="btn btn-danger" onClick={() => void removeMatch(m.id)}>
                  Borrar
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {inspected && (
        <div className="card">
          <h2>Pronósticos: {inspected.home_team} vs {inspected.away_team}</h2>
          {(['home', 'draw', 'away'] as Pick[]).map((pick) => {
            const who = participants.filter((p) =>
              picks.some((k) => k.participant_id === p.id && k.match_id === inspected.id && k.pick === pick),
            )
            return (
              <p key={pick} className="pick-who-line">
                <strong>{PICK_LABEL[pick]}</strong> ({who.length}):{' '}
                {who.length > 0 ? (
                  <span className="pick-who-names">
                    {who.map((p) => (
                      <span key={p.id} className="pick-who-name">
                        <Avatar name={p.name} size={24} />
                        {p.name}
                      </span>
                    ))}
                  </span>
                ) : (
                  'nadie'
                )}
              </p>
            )
          })}
          <button type="button" className="btn btn-ghost" onClick={() => setInspectMatchId(null)}>
            Cerrar
          </button>
        </div>
      )}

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
                <th>Aciertos</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row, i) => (
                <tr key={row.participant.id}>
                  <td>
                    <Medal place={i} />
                  </td>
                  <td>
                    <span className="standings-name">
                      <Avatar name={row.participant.name} size={32} />
                      {row.participant.name}
                    </span>
                  </td>
                  <td>
                    <strong className="standings-points">{row.points}</strong>
                  </td>
                  <td>{row.hits}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            {finishedCount}/{matches.length} partidos terminados · 1 punto por acertar quién gana.
          </p>
        </div>
      )}

      {/* Apartado del organizador: SOLO LECTURA. Cesar ve toda la gente que
          entró y sus quinielas, pero aquí no puede modificar nada: sin
          botones de edición, borrado ni cambio de pronósticos. */}
      <h2>Participantes ({participants.length})</h2>
      {participants.length === 0 ? (
        <p className="muted">Aún no ha entrado nadie a la quiniela.</p>
      ) : (
        <>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Bote</h3>
            <p className="muted" style={{ marginBottom: '0.25rem' }}>
              {pot.participantes} participante{pot.participantes === 1 ? '' : 's'} × ${ENTRY_FEE_MXN} ={' '}
              <strong>${pot.recaudado}</strong>
            </p>
            <p className="muted" style={{ marginBottom: '0.25rem' }}>
              Menos ${ADMIN_FEE_MXN} por costo administrativo
            </p>
            <p style={{ fontSize: '1.25rem', margin: 0 }}>
              Premio: <strong>${pot.premio}</strong>
            </p>
          </div>
          <p className="muted small">
            Solo lectura: aquí se ve todo, pero no se puede modificar nada.
          </p>
          <div className="stack">
            {standings.map((row) => {
              const p = row.participant
              const sent = isLocked(p)
              const rows = buildQuinielaRows(
                matches,
                picksByParticipant.get(p.id) ?? new Map(),
              )
              return (
                <div key={p.id} className="card">
                  <div className="org-head">
                    <span className="standings-name">
                      <Avatar name={p.name} size={36} ring={`hsl(${avatarHue(p.name)} 85% 60%)`} />
                      <strong>{p.name}</strong>
                    </span>
                    <span className={`org-badge ${sent ? 'org-badge-sent' : 'org-badge-pending'}`}>
                      {sent ? '🔒 Enviada' : 'Sin enviar'}
                    </span>
                    <span className="standings-points">
                      {row.points}
                      <small style={{ fontSize: '0.7rem' }}> pts</small>
                    </span>
                  </div>
                  {rows.map((r) => {
                    const done = r.match.status === 'finished'
                    return (
                      <p key={r.match.id} className="my-line">
                        <span className="confirm-teams">
                          <TeamLogo name={r.match.home_team} short={r.match.home_short} logoUrl={r.match.home_logo_url} size={28} />
                          <span>{r.match.home_short ?? r.match.home_team}</span>
                          <span className="muted">vs</span>
                          <TeamLogo name={r.match.away_team} short={r.match.away_short} logoUrl={r.match.away_logo_url} size={28} />
                          <span>{r.match.away_short ?? r.match.away_team}</span>
                          {done && (
                            <span className="muted">
                              · {r.match.home_score}-{r.match.away_score}
                            </span>
                          )}
                        </span>
                        <span>
                          {r.pick ? PICK_LABEL[r.pick] : '—'}{' '}
                          {done ? (r.hit === true ? '✓ Acertó' : r.pick ? '✗ Falló' : '· sin pronóstico') : ''}
                        </span>
                      </p>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </>
      )}

      <div className="card">
        <h2>Publicar tabla</h2>
        <p className="muted">
          WhatsApp no publica solo en un grupo gratis: la app genera el texto y tú lo compartes.
          Telegram sí publica solo cuando el bot está configurado (ver README).
        </p>
        <div className="btn-row">
          <Button busy={publishBusy} onClick={() => void publish()}>
            Publicar tabla
          </Button>
          <button type="button" className="btn btn-primary" onClick={shareWhatsApp}>
            Compartir por WhatsApp
          </button>
          <button type="button" className="btn btn-ghost" onClick={copyText}>
            Copiar texto
          </button>
        </div>
        <pre className="share-preview">{shareText || currentShareText(null)}</pre>
      </div>
    </div>
  )
}
