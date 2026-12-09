import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  addManualMatch,
  addMatches,
  confirmPayment,
  deleteMatch,
  loadMatches,
  loadParticipants,
  loadPicks,
  loadRound,
  publishViaEdgeFunction,
  recordPublication,
  updateMatchResult,
} from '../lib/data'
import { syncRound, fetchScoreboard } from '../lib/espn'
import {
  ADMIN_FEE_MXN,
  addMatchRejectionReason,
  avatarHue,
  buildMatchFinishedText,
  buildQuinielaRows,
  buildStandingsText,
  canAddMatch,
  computeStandings,
  computeWinner,
  ENTRY_FEE_MXN,
  espnSlugForLeague,
  isLocked,
  isPaid,
  leagueOf,
  matchFinalText,
  MIN_HOURS_BEFORE_KICKOFF,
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
import { LeagueSelect } from '../ui/LeagueSelect'
import { Avatar, Medal, TeamLogo } from '../ui/TeamLogo'
import { WinnerBanner } from '../ui/WinnerBanner'
import { versusGradient } from '../lib/teamTheme'
import {
  ArrowLeftIcon,
  BanknoteIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  EyeIcon,
  LockIcon,
  MessageCircleIcon,
  MinusIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  TrashIcon,
  TrophyIcon,
  XIcon,
} from '../ui/icons'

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

/** Fecha de hoy en formato de <input type="date">: YYYY-MM-DD. */
function todayInputValue(): string {
  return localInputValue(new Date()).slice(0, 10)
}

/** Fecha/hora local en formato de <input type="datetime-local">: YYYY-MM-DDTHH:mm. */
function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * Valor inicial de la fecha/hora manual: ahora + 24 h redondeado a la
 * siguiente hora en punto, para que siempre cumpla la regla de 24 horas
 * (el valor viejo, hoy a las 20:00, casi siempre quedaba en menos de 24 h).
 */
function defaultManualKickoff(): string {
  const d = new Date(Date.now() + MIN_HOURS_BEFORE_KICKOFF * 60 * 60 * 1000)
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return localInputValue(d)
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

  const [importDate, setImportDate] = useState(todayInputValue())
  const [espnEvents, setEspnEvents] = useState<EspnParsedMatch[]>([])
  const [selectedEvents, setSelectedEvents] = useState<Set<string>>(new Set())
  const [importBusy, setImportBusy] = useState(false)
  // Liga de los partidos a agregar (Cesar, 2026-12-06): Liga MX, LaLiga,
  // Premier League, Serie A, Bundesliga, Ligue 1, MLS u Otra. Vale para la
  // importación de ESPN y para la captura manual.
  const [importLeague, setImportLeague] = useState('Liga MX')
  // Captura manual de un partido (sobre todo para "Otra", que no está en
  // ESPN): equipos y fecha/hora; la liga es la elegida arriba.
  const [manualHome, setManualHome] = useState('')
  const [manualAway, setManualAway] = useState('')
  const [manualKickoff, setManualKickoff] = useState(() => defaultManualKickoff())
  // Mínimo del campo de fecha/hora (regla de 24 h): se calcula una vez al
  // abrir la pantalla (en el inicializador, no en el render, para no
  // llamar a Date.now() durante el render). La validación al agregar es
  // la que manda y usa la hora actual, así que si la pantalla lleva horas
  // abierta el mínimo puede quedar viejo sin romper nada.
  const [manualMinKickoff] = useState(() =>
    localInputValue(new Date(Date.now() + MIN_HOURS_BEFORE_KICKOFF * 60 * 60 * 1000)),
  )
  const [manualBusy, setManualBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const [publishBusy, setPublishBusy] = useState(false)
  const [shareText, setShareText] = useState('')
  // Resultado a mano: solo el ganador (Local/Empate/Visita) y la casilla
  // "Partido terminado". Sin marcador: los puntos solo dependen del ganador.
  // Si no hay elección guardada, se toma el resultado actual del partido.
  const [manualPick, setManualPick] = useState<Record<string, Pick>>({})
  const [manualFinished, setManualFinished] = useState<Record<string, boolean>>({})
  // Colapsables: el formulario de ESPN nace abierto solo si la ronda aún no
  // tiene partidos; el marcador manual y el texto para publicar, cerrados.
  const [importOpen, setImportOpen] = useState(false)
  const importAutoSet = useRef(false)
  // Formulario a mano colapsable (Cesar, 2026-12-08): nace cerrado; solo se
  // ve el botón hasta que se despliega. Es solo estado de la vista.
  const [manualFormOpen, setManualFormOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({})
  const [showShareText, setShowShareText] = useState(false)
  // Confirmación de pago: solo un participante a la vez.
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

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
      setError(e instanceof Error ? e.message : 'No se pudo cargar la quiniela.')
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

  // El formulario de ESPN nace abierto solo si la ronda aún no tiene
  // partidos; después el organizador lo abre y lo cierra a voluntad.
  useEffect(() => {
    if (!loading && !importAutoSet.current) {
      importAutoSet.current = true
      setImportOpen(matches.length === 0)
    }
  }, [loading, matches.length])

  const standings = useMemo(
    () => computeStandings(participants, matches, picks),
    [participants, matches, picks],
  )
  const finishedCount = matches.filter((m) => m.status === 'finished').length
  // El bote solo cuenta los pagos confirmados; los pendientes se informan aparte.
  const paidCount = useMemo(() => participants.filter(isPaid).length, [participants])
  const pot = useMemo(
    () => potSummary(paidCount, participants.length - paidCount),
    [paidCount, participants.length],
  )
  // Ganador automático: solo cuando TODOS los partidos terminaron. Solo
  // los de pago confirmado pueden ganar (los pendientes siguen en la tabla
  // con sus puntos, pero sin distintivo de ganador).
  const winner = useMemo(
    () => computeWinner(participants, matches, picks, paidCount, participants.length - paidCount),
    [participants, matches, picks, paidCount],
  )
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
  // Conteo de pronósticos por partido, para la línea compacta de cada tarjeta.
  const pickCounts = useMemo(() => {
    const map = new Map<string, Record<Pick, number>>()
    for (const k of picks) {
      const counts = map.get(k.match_id) ?? { home: 0, draw: 0, away: 0 }
      counts[k.pick] += 1
      map.set(k.match_id, counts)
    }
    return map
  }, [picks])

  function currentShareText(match: Match | null): string {
    if (!round) return ''
    if (match) return buildMatchFinishedText(round.title, match, standings, matches.length, finishedCount, winner)
    return buildStandingsText(round.title, standings, matches.length, finishedCount, winner)
  }

  async function searchEspn() {
    const slug = espnSlugForLeague(importLeague)
    if (!slug) return
    setImportBusy(true)
    setError(null)
    setNotice(null)
    try {
      const events = await fetchScoreboard(slug, importDate)
      setEspnEvents(events)
      // Solo se preseleccionan los que cumplen la regla de 24 horas: los
      // demás quedan visibles pero deshabilitados, con su motivo.
      setSelectedEvents(
        new Set(events.filter((e) => canAddMatch(e.kickoff) && e.status === 'scheduled').map((e) => e.espn_event_id)),
      )
      if (events.length === 0) {
        setNotice('ESPN no trae partidos para esa fecha.')
      } else if (!events.some((e) => canAddMatch(e.kickoff) && e.status === 'scheduled')) {
        setNotice('Ningún partido de esa fecha se puede agregar: todos ya empezaron, terminaron o empiezan en menos de 24 horas.')
      }
    } catch {
      setError('No se pudo consultar ESPN en este momento. Puedes agregar el resultado a mano.')
    } finally {
      setImportBusy(false)
    }
  }

  // Agrega un partido a mano (equipos + fecha y hora + liga elegida).
  // Es la única forma de meter partidos de "Otra" liga, que no está en ESPN.
  async function addManual() {
    if (!roundId) return
    if (!manualHome.trim() || !manualAway.trim() || !manualKickoff) {
      setError('Pon los dos equipos y la fecha y hora del partido.')
      return
    }
    // Regla de 24 horas (Cesar, 2026-12-06): el partido debe empezar al
    // menos 24 horas después de ahora. La fecha manual viene en hora
    // local; se convierte a ISO (UTC) antes de comparar.
    const reason = addMatchRejectionReason(new Date(manualKickoff).toISOString(), 'scheduled')
    if (reason) {
      setError(reason)
      return
    }
    setManualBusy(true)
    setError(null)
    setNotice(null)
    try {
      await addManualMatch(roundId, {
        home_team: manualHome,
        away_team: manualAway,
        kickoff: new Date(manualKickoff).toISOString(),
        league: importLeague,
      })
      setNotice(`Partido ${manualHome.trim()} vs ${manualAway.trim()} (${importLeague}) agregado.`)
      setManualHome('')
      setManualAway('')
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo agregar el partido.')
    } finally {
      setManualBusy(false)
    }
  }

  async function importSelected() {
    if (!roundId) return
    const chosen = espnEvents.filter((e) => selectedEvents.has(e.espn_event_id))
    if (chosen.length === 0) return
    // Regla de 24 horas (Cesar, 2026-12-06): los elegidos que no la
    // cumplen se rechazan y se le dice a Cesar cuáles y por qué; los
    // demás sí se agregan.
    const valid = chosen.filter((e) => canAddMatch(e.kickoff) && e.status === 'scheduled')
    const rejected = chosen.filter((e) => !canAddMatch(e.kickoff) || e.status !== 'scheduled')
    if (valid.length === 0) {
      setError(
        rejected.length === 1
          ? addMatchRejectionReason(rejected[0].kickoff, rejected[0].status)
          : 'Ninguno de los partidos elegidos se puede agregar: todos ya empezaron, terminaron o empiezan en menos de 24 horas.',
      )
      return
    }
    setImportBusy(true)
    setError(null)
    setNotice(null)
    try {
      const n = await addMatches(roundId, valid)
      const rejectedText =
        rejected.length > 0
          ? ` No se agregaron: ${rejected
              .map(
                (e) =>
                  `${e.home_team} vs ${e.away_team} (${addMatchRejectionReason(e.kickoff, e.status)})`,
              )
              .join('; ')}.`
          : ''
      setNotice(`Se agregaron ${n} partidos a la quiniela.${rejectedText}`)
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
      if (res.nothingToSync) {
        setNotice('Aún no hay partidos en esta quiniela para sincronizar.')
      } else if (res.newlyFinished.length > 0) {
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

  async function saveManualResult(matchId: string) {
    const match = matches.find((m) => m.id === matchId)
    const pick = manualPick[matchId] ?? match?.result ?? null
    const finished = manualFinished[matchId] ?? match?.status === 'finished'
    if (finished && !pick) {
      setError('Elige quién ganó (Local, Empate o Visita) y marca Partido terminado.')
      return
    }
    try {
      await updateMatchResult(matchId, pick, finished)
      setNotice(finished ? 'Resultado guardado a mano.' : 'Resultado quitado: el partido vuelve a programado.')
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el resultado.')
    }
  }

  async function removeMatch(matchId: string) {
    if (!window.confirm('¿Borrar este partido de la quiniela? También se borran sus pronósticos.')) return
    try {
      await deleteMatch(matchId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar el partido.')
    }
  }

  // Confirma el pago de un participante (RPC de la migración 0005, solo
  // pone payment_status='confirmado'). El aviso llega por WhatsApp: el
  // participante avisa con el mensaje prellenado (en efectivo no hay
  // comprobante, solo confirma el pago).
  async function confirmPay(p: Participant) {
    setConfirmingId(p.id)
    setError(null)
    try {
      const updated = await confirmPayment(p.id)
      setParticipants((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
      setNotice(`Pago de ${updated.name} confirmado.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo confirmar el pago.')
    } finally {
      setConfirmingId(null)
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

  // Copia el link del participante (el diseño de referencia muestra
  // "Enlace listo para grupo · Copiar link" en vez de la URL en crudo,
  // que se partía en dos líneas en el celular).
  function copyLink() {
    if (!round) return
    void navigator.clipboard?.writeText(`${window.location.origin}/q/${round.code}`).catch(() => undefined)
    setNotice('Link copiado. Pégalo en el grupo.')
  }

  // Slug de ESPN de la liga elegida (se usa varias veces abajo).
  const importSlug = espnSlugForLeague(importLeague)

  if (loading) return <div className="page muted">Cargando…</div>
  if (!round) return <div className="page muted">No existe esta quiniela.</div>

  return (
    <div className="page">
      <Link className="link back-link" to="/">
        <ArrowLeftIcon size={16} />
        Quinielas
      </Link>
      <div className="round-head">
        <h1>{round.title}</h1>
        <span className="round-code">{round.code}</span>
      </div>
      <p className="muted">
        Enlace listo para grupo ·{' '}
        <button type="button" className="link-gold" onClick={copyLink}>
          Copiar link
        </button>
      </p>
      {/* Ver como participante: enlace normal con ?vista=admin para que la
          vista del participante muestre arriba la franja "Volver a
          administrar" y se pueda regresar sin cerrar ni recargar. */}
      <a className="btn btn-ghost" href={`/q/${round.code}?vista=admin`}>
        <EyeIcon size={18} />
        Ver como participante
      </a>
      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      <div className="card">
        <Button busy={syncBusy} className="btn-block" onClick={() => void syncNow()}>
          <RefreshIcon size={18} />
          Sincronizar resultados ahora
        </Button>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Resultados automáticos con ESPN.
        </p>
      </div>

      <div className="card">
        <div className="org-head">
          <h2 style={{ margin: 0, flex: 1 }}>Agregar partidos</h2>
          <button type="button" className="btn btn-ghost" onClick={() => setImportOpen((v) => !v)}>
            {importOpen ? <MinusIcon size={18} /> : <PlusIcon size={18} />}
            {importOpen ? 'Ocultar' : 'Agregar partidos'}
          </button>
        </div>
        {importOpen && (
          <>
            {/* Selector de liga personalizado (LeagueSelect): el <select>
                nativo no se puede estilizar ni mostrar logos. Va en un
                div.field (no en <Field>, que es un <label> y no puede
                contener un botón) con el mismo aspecto visual. Guarda
                exactamente el mismo valor: el nombre de la liga. */}
            {/* Liga y Fecha lado a lado (dos columnas), como el diseño de
                referencia del panel de jornada. */}
            <div className="import-grid" style={{ marginTop: '0.75rem' }}>
              <div className="field">
                <span className="field-label">Liga</span>
                <LeagueSelect
                  value={importLeague}
                  onChange={(name) => {
                    setImportLeague(name)
                    setEspnEvents([])
                  }}
                />
              </div>
              {importSlug ? (
                <Field label={`Fecha (${importLeague})`}>
                  <input type="date" className="input input--date" value={importDate} onChange={(e) => setImportDate(e.target.value)} />
                </Field>
              ) : null}
            </div>
            {importSlug ? (
              <>
                <div style={{ marginTop: '0.75rem' }}>
                  <Button busy={importBusy} className="btn-block" onClick={() => void searchEspn()}>
                    <SearchIcon size={18} />
                    Buscar partidos
                  </Button>
                </div>
                {espnEvents.length > 0 && (
                  <div className="stack" style={{ marginTop: '0.75rem' }}>
                    {espnEvents.map((e) => {
                      const already = matches.some((m) => m.espn_event_id === e.espn_event_id)
                      // Regla de 24 horas: los partidos que ya terminaron,
                      // están en juego o empiezan en menos de 24 horas no
                      // se pueden elegir; se muestra el motivo en palabras
                      // simples.
                      const reason = addMatchRejectionReason(e.kickoff, e.status)
                      return (
                        <label key={e.espn_event_id} className="check-row">
                          <input
                            type="checkbox"
                            disabled={reason !== ''}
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
                            {already && <span className="muted small"> · ya está en la quiniela</span>}
                            {reason && <span className="muted small"> · no se puede agregar: {reason}</span>}
                          </span>
                        </label>
                      )
                    })}
                    <Button busy={importBusy} onClick={() => void importSelected()}>
                      <PlusIcon size={18} />
                      Agregar seleccionados
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <p className="muted small" style={{ marginTop: '0.5rem' }}>
                La liga “Otra” no está en ESPN: agrega el partido a mano abajo.
              </p>
            )}
            {/* Formulario a mano colapsable (Cesar, 2026-12-08): solo se ve el
                botón hasta que se despliega, para no ocupar espacio si no se
                usa. Desplegado funciona exactamente igual que antes. */}
            <button
              type="button"
              className="btn btn-ghost manual-toggle"
              onClick={() => setManualFormOpen((v) => !v)}
              aria-expanded={manualFormOpen}
            >
              <span className="manual-toggle-label">
                <PlusIcon size={18} />
                Agregar partido a mano
              </span>
              <ChevronDownIcon size={18} className="manual-toggle-chevron" aria-hidden="true" />
            </button>
            {manualFormOpen && (
              <>
                <h3 className="h-gold" style={{ marginTop: '1rem' }}>Manual</h3>
                <p className="muted small" style={{ marginTop: '0.5rem' }}>
                  Para partidos que no están en ESPN (sobre todo de “Otra” liga). Se agrega como
                  partido de {importLeague}. Solo se pueden agregar partidos que empiecen al
                  menos 24 horas después de ahora.
                </p>
            {/* Local y Visita lado a lado (dos columnas): ahorra espacio vertical. */}
            <div className="manual-grid">
              <Field label="Local">
                <input
                  type="text"
                  className="input"
                  value={manualHome}
                  onChange={(e) => setManualHome(e.target.value)}
                  placeholder="Ej. Real Madrid"
                  maxLength={80}
                />
              </Field>
              <Field label="Visita">
                <input
                  type="text"
                  className="input"
                  value={manualAway}
                  onChange={(e) => setManualAway(e.target.value)}
                  placeholder="Ej. Barcelona"
                  maxLength={80}
                />
              </Field>
            </div>
            <div style={{ marginTop: '0.75rem' }}>
              <Field label="Fecha y hora">
                <input
                  type="datetime-local"
                  className="input input--date"
                  value={manualKickoff}
                  min={manualMinKickoff}
                  onChange={(e) => setManualKickoff(e.target.value)}
                />
              </Field>
            </div>
            <div style={{ marginTop: '0.75rem' }}>
              <Button busy={manualBusy} className="btn-block" onClick={() => void addManual()}>
                <PlusIcon size={18} />
                Agregar partido
              </Button>
            </div>
              </>
            )}
          </>
        )}
      </div>

      <div className="card">
        <h2>Partidos ({matches.length})</h2>
        {matches.length === 0 && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Aún no hay partidos. Búscalos arriba en ESPN o agrégalos a mano.
          </p>
        )}
      </div>
      <div className="stack">
        {matches.map((m) => {
          const counts = pickCounts.get(m.id) ?? { home: 0, draw: 0, away: 0 }
          const manualIsOpen = manualOpen[m.id] ?? false
          // Resultado a mano: lo elegido aquí, si no el resultado actual.
          const manualResult = manualPick[m.id] ?? m.result ?? null
          const manualDone = manualFinished[m.id] ?? m.status === 'finished'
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
                    <span className="versus-score">{matchFinalText(m)}</span>
                  )}
                </div>
                <div className="team-col">
                  <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={64} />
                  <span className="team-name">{m.away_team}</span>
                </div>
              </div>
              <p className="muted small">
                {formatKickoff(m.kickoff)} · {leagueOf(m)} ·{' '}
                {m.status === 'finished'
                  ? `Final: ${matchFinalText(m)}`
                  : m.status === 'live'
                    ? `En vivo: ${matchFinalText(m)}`
                    : 'Programado'}
              </p>
              <p className="muted small" style={{ marginTop: 0 }}>
                Pronósticos: Local {counts.home} · Empate {counts.draw} · Visita {counts.away}
              </p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setManualOpen((prev) => ({ ...prev, [m.id]: !manualIsOpen }))}
                >
                  {manualIsOpen ? 'Ocultar resultado a mano' : 'Poner resultado a mano'}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => void removeMatch(m.id)}>
                  <TrashIcon size={18} />
                  Borrar partido
                </button>
              </div>
              {manualIsOpen && (
                <div style={{ marginTop: '0.75rem' }}>
                  <div className="pick-row">
                    {(['home', 'draw', 'away'] as const).map((p) => {
                      const selected = manualResult === p
                      return (
                        <button
                          key={p}
                          type="button"
                          className={`pick-btn ${selected ? 'pick-on' : ''}`}
                          onClick={() => setManualPick((prev) => ({ ...prev, [m.id]: p }))}
                        >
                          {p === 'draw' ? (
                            <span className="pick-draw-mark">=</span>
                          ) : (
                            <TeamLogo
                              name={p === 'home' ? m.home_team : m.away_team}
                              short={p === 'home' ? m.home_short : m.away_short}
                              logoUrl={p === 'home' ? m.home_logo_url : m.away_logo_url}
                              size={34}
                            />
                          )}
                          <span>{PICK_LABEL[p]}</span>
                          {selected && (
                            <span className="pick-check">
                              <CheckIcon size={14} />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  <label className="check-row" style={{ marginTop: '0.6rem' }}>
                    <input
                      type="checkbox"
                      checked={manualDone}
                      onChange={(e) =>
                        setManualFinished((prev) => ({ ...prev, [m.id]: e.target.checked }))
                      }
                    />
                    <span>Partido terminado</span>
                  </label>
                  <div style={{ marginTop: '0.75rem' }}>
                    <Button onClick={() => void saveManualResult(m.id)}>
                      <CheckIcon size={18} />
                      Guardar resultado
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Tabla y participantes fusionados en una sola lista: posición, nombre,
          puntos, estado y pronósticos en línea. Solo lectura: no hay botones
          de edición, borrado ni cambio de pronósticos en esta vista. */}
      <div className="card">
        <h2 className="h-gold">Participantes ({participants.length})</h2>
        <WinnerBanner winner={winner} />
        <p className="muted small">
          Solo lectura · {finishedCount}/{matches.length} partidos terminados · 1 punto por acertar quién gana.
        </p>
        <p className="muted">
          Bote: {pot.participantes} pagados × ${ENTRY_FEE_MXN} − ${ADMIN_FEE_MXN} admin ={' '}
          <strong>${pot.premio} de premio</strong>
          {pot.pendientes > 0 && ` (${pot.pendientes} pendiente${pot.pendientes === 1 ? '' : 's'})`}
        </p>
        {participants.length === 0 && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Aún no ha entrado nadie a la quiniela.
          </p>
        )}
      </div>
      {participants.length > 0 && (
        <div className="stack">
          {standings.map((row, i) => {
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
                    <Medal place={i} />
                    <Avatar name={p.name} size={36} ring={`hsl(${avatarHue(p.name)} 85% 60%)`} />
                    <strong>{p.name}</strong>
                    {winner.winners.some((w) => w.participant.id === p.id) && (
                      <span className="org-badge org-badge-winner">
                        <TrophyIcon size={14} />
                        Ganador
                      </span>
                    )}
                  </span>
                  <span className={`org-badge ${sent ? 'org-badge-sent' : 'org-badge-pending'}`}>
                    {sent ? (
                      <>
                        <LockIcon size={14} />
                        Enviada
                      </>
                    ) : (
                      'Sin enviar'
                    )}
                  </span>
                  <span className="standings-points">
                    {row.points}
                    <small style={{ fontSize: '0.7rem' }}> pts</small>
                  </span>
                </div>
                {/* Estado del pago: solo el organizador puede confirmarlo
                    (RPC de la 0005). Sin confirmación no participa por el premio. */}
                <div className="org-head">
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
                  {!isPaid(p) && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={confirmingId === p.id}
                      onClick={() => void confirmPay(p)}
                    >
                      <CheckIcon size={18} />
                      {confirmingId === p.id ? 'Confirmando…' : 'Confirmar pago'}
                    </button>
                  )}
                </div>
                {rows.map((r) => {
                  const done = r.match.status === 'finished'
                  return (
                    <p key={r.match.id} className="my-line small">
                      <span>
                        {r.match.home_short ?? r.match.home_team} vs {r.match.away_short ?? r.match.away_team}
                        {done && (
                          <span className="muted">
                            {' '}
                            · {r.match.home_score}-{r.match.away_score}
                          </span>
                        )}
                      </span>
                      <span>
                        {r.pick ? PICK_LABEL[r.pick] : '—'}{' '}
                        {done ? (
                          r.hit === true ? (
                            <CheckIcon size={14} className="inline-icon" />
                          ) : r.pick ? (
                            <XIcon size={14} className="inline-icon" />
                          ) : (
                            '· sin pronóstico'
                          )
                        ) : (
                          ''
                        )}
                      </span>
                    </p>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}

      <div className="card">
        <h2>Publicar tabla</h2>
        <div className="btn-row">
          <Button busy={publishBusy} onClick={() => void publish()}>
            <SendIcon size={18} />
            Publicar tabla
          </Button>
          <button type="button" className="btn btn-primary" onClick={shareWhatsApp}>
            <MessageCircleIcon size={18} />
            Compartir por WhatsApp
          </button>
          <button type="button" className="btn btn-ghost" onClick={copyText}>
            <CopyIcon size={18} />
            Copiar texto
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setShowShareText((v) => !v)}>
            <EyeIcon size={18} />
            {showShareText ? 'Ocultar texto' : 'Ver texto'}
          </button>
        </div>
        {showShareText && <pre className="share-preview">{shareText || currentShareText(null)}</pre>}
      </div>
    </div>
  )
}
