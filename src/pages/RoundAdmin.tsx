import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  addManualMatch,
  addMatches,
  deleteMatch,
  loadMatches,
  loadParticipants,
  loadPicks,
  loadRound,
  recordPublication,
  updateMatchResult,
} from '../lib/data'
import { syncRound, fetchScoreboard, fetchDayMatchesAllLeagues } from '../lib/espn'
import {
  addableDayMatchIds,
  dayMatchBlockReason,
  defaultDaySelection,
  groupMatchesByLeague,
  selectedDayMatchCount,
  setAllDaySelection,
  type DayMatchContext,
} from '../lib/dayMatches'
import {
  ADD_MATCH_DEADLINE_MINUTES,
  ADMIN_FEE_MXN,
  addMatchRejectionReason,
  buildMatchFinishedText,
  buildReminderText,
  buildStandingsText,
  canAddMatch,
  computeStandings,
  computeWinner,
  ENTRY_FEE_MXN,
  espnSlugForLeague,
  isPaid,
  leagueOf,
  matchFinalText,
  missingParticipants,
  PICK_LABEL,
  potSummary,
  roundShareUrl,
  type EspnParsedMatch,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
  type Round,
} from '../lib/quiniela'
import { Button, Field } from '../ui/ui'
import { PageSkeleton } from '../ui/Skeleton'
import { DatePicker } from '../ui/DatePicker'
import { EspnLogo, LeagueLogoMark } from '../ui/EspnLogo'
import { LeagueSelect } from '../ui/LeagueSelect'
import { TeamLogo } from '../ui/TeamLogo'
import { WinnerBanner } from '../ui/WinnerBanner'
import { versusGradient } from '../lib/teamTheme'
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  EyeIcon,
  LinkIcon,
  MinusIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  WhatsAppIcon,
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
 * Valor inicial de la fecha/hora manual: dentro de una hora, redondeado
 * a la siguiente hora en punto, para que siempre cumpla la regla de
 * agregar (30 minutos antes del primer partido) sin quedar muy lejos.
 */
function defaultManualKickoff(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000)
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
  // Partidos del día en todas las ligas (Cesar, 2026-12-16): misma fecha
  // elegida arriba, todas las ligas con ESPN de una vez, agrupados por
  // liga y marcados por defecto los que sí se pueden agregar. null =
  // todavía no se busca.
  const [dayEvents, setDayEvents] = useState<EspnParsedMatch[] | null>(null)
  const [daySelected, setDaySelected] = useState<Set<string>>(new Set())
  const [dayFailedLeagues, setDayFailedLeagues] = useState<string[]>([])
  const [dayBusy, setDayBusy] = useState(false)
  const [dayAddBusy, setDayAddBusy] = useState(false)
  // Liga de los partidos a agregar (Cesar, 2026-12-06): Liga MX, LaLiga,
  // Premier League, Serie A, Bundesliga, Ligue 1, MLS u Otra. Vale para la
  // importación de ESPN y para la captura manual.
  const [importLeague, setImportLeague] = useState('Liga MX')
  // Captura manual de un partido (sobre todo para "Otra", que no está en
  // ESPN): equipos y fecha/hora; la liga es la elegida arriba.
  const [manualHome, setManualHome] = useState('')
  const [manualAway, setManualAway] = useState('')
  const [manualKickoff, setManualKickoff] = useState(() => defaultManualKickoff())
  // Mínimo del campo de fecha/hora (regla de agregar: 30 minutos antes
  // del primer partido): se calcula una vez al abrir la pantalla (en el
  // inicializador, no en el render, para no llamar a Date.now() durante
  // el render). La validación al agregar es la que manda y usa la hora
  // actual, así que si la pantalla lleva horas abierta el mínimo puede
  // quedar viejo sin romper nada.
  const [manualMinKickoff] = useState(() =>
    localInputValue(new Date(Date.now() + ADD_MATCH_DEADLINE_MINUTES * 60 * 1000)),
  )
  const [manualBusy, setManualBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)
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
  const [reminderText, setReminderText] = useState('')
  const [showReminderText, setShowReminderText] = useState(false)
  // Partido con una escritura en curso (resultado a mano / borrar): un
  // doble toque no la dispara dos veces.
  const [matchBusyId, setMatchBusyId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!roundId) return null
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
      setError(null)
      // Datos nuevos = texto para publicar viejo: se descarta para que
      // WhatsApp/Copiar/Ver texto generen el texto con la tabla actual
      // y no el de antes del último cambio (resultado a mano, borrado,
      // sincronización). syncNow pone su texto DESPUÉS de refrescar.
      setShareText('')
      return { round: r, matches: m, participants: p, picks: k }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la quiniela.')
      return null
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
        // Cualquier cambio (también marcador en vivo o kickoff
        // reprogramado), no solo partidos recién terminados.
        if (res.updated > 0) await refresh()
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
  // Inicios de los partidos que ya están en la quiniela: la regla para
  // agregar (hasta 30 minutos antes del primer partido) se evalúa contra
  // ellos en la búsqueda, la importación y la captura a mano.
  const existingKickoffs = matches.map((m) => m.kickoff)
  // Contexto para validar los partidos del día: los que ya están en la
  // quiniela salen deshabilitados con su motivo, igual que los que ya
  // empezaron/terminaron o rompen la regla de los 30 minutos.
  const dayCtx: DayMatchContext = {
    existingEventIds: new Set(
      matches.map((m) => m.espn_event_id).filter((id): id is string => id !== null),
    ),
    existingKickoffs,
  }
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
      // Solo se preseleccionan los que cumplen la regla de agregar (hasta
      // 30 minutos antes del primer partido): los demás quedan visibles
      // pero deshabilitados, con su motivo.
      setSelectedEvents(
        new Set(
          events
            .filter((e) => canAddMatch(e.kickoff, existingKickoffs) && e.status === 'scheduled')
            .map((e) => e.espn_event_id),
        ),
      )
      if (events.length === 0) {
        setNotice('ESPN no trae partidos para esa fecha.')
      } else if (!events.some((e) => canAddMatch(e.kickoff, existingKickoffs) && e.status === 'scheduled')) {
        setNotice('Ningún partido de esa fecha se puede agregar: todos ya empezaron, terminaron o ya pasó el límite para agregar (30 minutos antes del primer partido de la quiniela).')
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
    // Regla para agregar (Cesar, 2026-12-12): hasta 30 minutos antes del
    // primer partido de la quiniela. La fecha manual viene en hora
    // local; se convierte a ISO (UTC) antes de comparar.
    const reason = addMatchRejectionReason(
      new Date(manualKickoff).toISOString(),
      'scheduled',
      existingKickoffs,
    )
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

  // Guarda en lote los partidos elegidos (de una liga o del día en
  // todas las ligas): misma validación y mismo resumen de resultado.
  // Regla para agregar (Cesar, 2026-12-12): hasta 30 minutos antes del
  // primer partido de la quiniela; los elegidos que no la cumplen se
  // rechazan y se le dice a Cesar cuáles y por qué; los demás sí se
  // agregan. Cada partido conserva su liga al guardarse.
  async function addChosenEvents(
    chosen: EspnParsedMatch[],
    setBusy: (busy: boolean) => void,
    onDone: () => void,
  ) {
    if (!roundId || chosen.length === 0) return
    const valid = chosen.filter(
      (e) => canAddMatch(e.kickoff, existingKickoffs) && e.status === 'scheduled',
    )
    const rejected = chosen.filter(
      (e) => !canAddMatch(e.kickoff, existingKickoffs) || e.status !== 'scheduled',
    )
    if (valid.length === 0) {
      setError(
        rejected.length === 1
          ? addMatchRejectionReason(rejected[0].kickoff, rejected[0].status, existingKickoffs)
          : 'Ninguno de los partidos elegidos se puede agregar: todos ya empezaron, terminaron o ya pasó el límite para agregar (30 minutos antes del primer partido de la quiniela).',
      )
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await addMatches(roundId, valid)
      const n = res.added
      const skippedText =
        res.alreadyInRound > 0
          ? ` ${res.alreadyInRound} ya estaba${res.alreadyInRound === 1 ? '' : 'n'} en esta quiniela.`
          : ''
      const rejectedText =
        rejected.length > 0
          ? ` No se agregaron: ${rejected
              .map(
                (e) =>
                  `${e.home_team} vs ${e.away_team} (${addMatchRejectionReason(e.kickoff, e.status, existingKickoffs)})`,
              )
              .join('; ')}.`
          : ''
      setNotice(`Se agregaron ${n} partidos a la quiniela.${skippedText}${rejectedText}`)
      onDone()
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron agregar los partidos.')
    } finally {
      setBusy(false)
    }
  }

  async function importSelected() {
    if (importBusy) return
    const chosen = espnEvents.filter((e) => selectedEvents.has(e.espn_event_id))
    await addChosenEvents(chosen, setImportBusy, () => setEspnEvents([]))
  }

  // Partidos del día en todas las ligas (Cesar, 2026-12-16): misma fecha
  // elegida arriba, consultas en paralelo a cada liga con ESPN. Si una
  // liga falla, las demás siguen y se avisa cuáles no cargaron. Por
  // defecto quedan marcados todos los que sí se pueden agregar.
  async function searchDayMatches() {
    if (dayBusy || dayAddBusy) return
    setDayBusy(true)
    setError(null)
    setNotice(null)
    try {
      const { events, failedLeagues } = await fetchDayMatchesAllLeagues(importDate)
      setDayEvents(events)
      setDayFailedLeagues(failedLeagues)
      setDaySelected(defaultDaySelection(events, dayCtx))
      if (events.length === 0 && failedLeagues.length === 0) {
        setNotice('Ese día no hay partidos en ninguna liga.')
      } else if (
        events.length > 0 &&
        addableDayMatchIds(events, dayCtx).length === 0
      ) {
        setNotice('Ningún partido de ese día se puede agregar: todos ya están en la quiniela, ya empezaron, terminaron o ya pasó el límite para agregar (30 minutos antes del primer partido de la quiniela).')
      }
    } catch {
      setDayEvents(null)
      setDayFailedLeagues([])
      setError('No se pudo consultar ESPN en este momento. Puedes agregar el partido a mano.')
    } finally {
      setDayBusy(false)
    }
  }

  async function importDaySelected() {
    if (dayBusy || dayAddBusy || !dayEvents) return
    const chosen = dayEvents.filter((e) => daySelected.has(e.espn_event_id))
    await addChosenEvents(chosen, setDayAddBusy, () => {
      setDayEvents(null)
      setDaySelected(new Set())
      setDayFailedLeagues([])
    })
  }

  async function syncNow() {
    if (!roundId) return
    setSyncBusy(true)
    setError(null)
    setNotice(null)
    try {
      const res = await syncRound(roundId)
      const fresh = await refresh()
      if (res.nothingToSync) {
        setNotice('Aún no hay partidos en esta quiniela para sincronizar.')
      } else if (res.newlyFinished.length > 0) {
        const last = res.newlyFinished[res.newlyFinished.length - 1]
        // El texto se arma con los datos RECIÉN leídos: antes se usaba
        // el estado anterior a la sincronización y la tabla publicada
        // no incluía los puntos del partido que acababa de terminar.
        const text =
          fresh && fresh.round
            ? buildMatchFinishedText(
                fresh.round.title,
                fresh.matches.find((m) => m.id === last.id) ?? last,
                computeStandings(fresh.participants, fresh.matches, fresh.picks),
                fresh.matches.length,
                fresh.matches.filter((m) => m.status === 'finished').length,
                computeWinner(
                  fresh.participants,
                  fresh.matches,
                  fresh.picks,
                  fresh.participants.filter(isPaid).length,
                  fresh.participants.filter((x) => !isPaid(x)).length,
                ),
              )
            : currentShareText(last)
        setShareText(text)
        setNotice(`Se actualizó: ${res.newlyFinished.length} partido(s) terminaron. Revisa el texto para publicar abajo.`)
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
    if (matchBusyId) return
    setMatchBusyId(matchId)
    try {
      await updateMatchResult(matchId, pick, finished)
      setNotice(finished ? 'Resultado guardado a mano.' : 'Resultado quitado: el partido vuelve a programado.')
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el resultado.')
    } finally {
      setMatchBusyId(null)
    }
  }

  async function removeMatch(matchId: string) {
    if (matchBusyId) return
    if (!window.confirm('¿Borrar este partido de la quiniela? También se borran sus pronósticos.')) return
    setMatchBusyId(matchId)
    try {
      await deleteMatch(matchId)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar el partido.')
    } finally {
      setMatchBusyId(null)
    }
  }

  // Botón único de publicación (Cesar, 2026-12-12): conserva todos los
  // efectos de los dos botones anteriores. Genera el texto fresco, lo
  // deja visible con su aviso, registra la publicación por WhatsApp y
  // abre wa.me con ese mismo texto.
  function shareWhatsApp() {
    if (!roundId) return
    const text = currentShareText(null)
    setShareText(text)
    setShowShareText(true)
    setNotice('Texto listo para publicar. Compártelo por WhatsApp o cópialo.')
    void recordPublication(roundId, null, 'whatsapp', text)
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  async function copyText() {
    const text = shareText || currentShareText(null)
    setShareText(text)
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Texto copiado. Pégalo en el grupo de WhatsApp.')
    } catch {
      setShowShareText(true)
      setError('No se pudo copiar automático: el texto quedó visible abajo para copiarlo a mano.')
    }
  }

  // Copia el link del participante (el diseño de referencia muestra
  // "Enlace listo para grupo · Copiar link" en vez de la URL en crudo,
  // que se partía en dos líneas en el celular).
  async function copyLink() {
    if (!round) return
    const url = `${window.location.origin}/q/${round.code}`
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link copiado. Pégalo en el grupo.')
    } catch {
      setError(`No se pudo copiar automático. Copia este link a mano: ${url}`)
    }
  }

  // Recordatorio a los que faltan (Cesar, 2026-12-12): texto listo con
  // quiénes faltan de enviar y quiénes de pagar, para mandarlo al grupo
  // por WhatsApp (wa.me sin número: Cesar elige el grupo). Si no falta
  // nadie, avisa en vez de abrir WhatsApp con un texto vacío.
  function currentReminderText(): string | null {
    if (!round) return null
    const missing = missingParticipants(participants)
    const firstKickoff =
      matches.length > 0
        ? [...matches].sort(
            (a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime(),
          )[0].kickoff
        : null
    return buildReminderText({
      roundTitle: round.title,
      code: round.code,
      url: roundShareUrl(round.code, window.location.origin),
      deadlineIso: firstKickoff,
      notSubmitted: missing.notSubmitted,
      notPaid: missing.notPaid,
    })
  }

  function remindMissing() {
    const text = currentReminderText()
    if (!text) {
      setNotice('Ya están todos: nadie falta de enviar su pronóstico ni de pagar.')
      return
    }
    setReminderText(text)
    setShowReminderText(true)
    setNotice('Recordatorio listo. Compártelo por WhatsApp o cópialo.')
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  async function copyReminder() {
    const text = currentReminderText()
    if (!text) {
      setNotice('Ya están todos: nadie falta de enviar su pronóstico ni de pagar.')
      return
    }
    setReminderText(text)
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Recordatorio copiado. Pégalo en el grupo de WhatsApp.')
    } catch {
      setShowReminderText(true)
      setError('No se pudo copiar automático: el recordatorio quedó visible abajo para copiarlo a mano.')
    }
  }

  // Slug de ESPN de la liga elegida (se usa varias veces abajo).
  const importSlug = espnSlugForLeague(importLeague)

  // Al cambiar la fecha, los partidos del día ya traídos son de otro
  // día: se descartan para no agregar partidos de una fecha distinta a
  // la que se ve.
  function changeImportDate(value: string) {
    setImportDate(value)
    setDayEvents(null)
    setDaySelected(new Set())
    setDayFailedLeagues([])
  }

  // Esqueleto HUD en la primera carga (receta del POS, 2026-12-09): los
  // refetchs conservan lo visible y no muestran esqueleto.
  if (loading && !round) return <PageSkeleton className="page round-hud" hero cards={3} />
  if (!round) {
    // Error de carga no es lo mismo que quiniela inexistente: antes
    // ambos decían "No existe" y no había forma de reintentar.
    if (error) {
      return (
        <div className="page">
          <div className="card">
            <h1>No se pudo cargar la quiniela</h1>
            <p className="muted">{error}</p>
            <Button
              onClick={() => {
                setError(null)
                setLoading(true)
                void refresh()
              }}
            >
              Reintentar
            </Button>
          </div>
        </div>
      )
    }
    return <div className="page muted">No existe esta quiniela.</div>
  }

  return (
    <div className="page round-hud">
      <Link className="link back-link" to="/">
        <ArrowLeftIcon size={16} />
        Quinielas
      </Link>
      <div className="round-head">
        <h1>{round.title}</h1>
        <span className="round-code">{round.code}</span>
      </div>
      {/* Acciones rápidas de la cabecera: copiar link y sincronizar ESPN.
          "Ver como participante" no va aquí: sigue disponible desde la
          hoja de opciones de la quiniela en Home (Cesar, 2026-12-09). */}
      <div className="round-actions">
        <button type="button" className="btn btn-ghost round-action-copy" onClick={() => void copyLink()}>
          <LinkIcon size={18} />
          <span>Copiar link</span>
        </button>
        <Button busy={syncBusy} className="round-action-sync" onClick={() => void syncNow()}>
          <RefreshIcon size={17} />
          <span className="round-action-sync-label">SINCRONIZAR ESPN</span>
          <EspnLogo height={18} />
        </Button>
      </div>
      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      <div className="card import-card">
        <div className="org-head">
          <h2 style={{ margin: 0, flex: 1 }}>Agregar partidos</h2>
          <button type="button" className="btn btn-ghost import-toggle" onClick={() => setImportOpen((v) => !v)}>
            {importOpen ? <MinusIcon size={18} /> : <PlusIcon size={18} />}
            {importOpen ? 'Ocultar' : 'Abrir'}
          </button>
        </div>
        {importOpen && (
          <>
            {/* Selector de liga propio (no <select> nativo): mismo valor,
                con logo de cada liga. */}
            {/* Liga y Fecha lado a lado (dos columnas). */}
            <div className="import-grid" style={{ marginTop: '0.5rem' }}>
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
                  <DatePicker value={importDate} onChange={changeImportDate} label={`Fecha (${importLeague})`} />
                </Field>
              ) : null}
            </div>
            {importSlug ? (
              <>
                <div style={{ marginTop: '0.5rem' }}>
                  <Button busy={importBusy} className="btn-block" onClick={() => void searchEspn()}>
                    <SearchIcon size={18} />
                    Buscar partidos
                  </Button>
                </div>
                {espnEvents.length > 0 && (
                  <div className="stack" style={{ marginTop: '0.5rem' }}>
                    {espnEvents.map((e) => {
                      const already = matches.some((m) => m.espn_event_id === e.espn_event_id)
                      // Regla para agregar: los partidos que ya
                      // terminaron, están en juego o ya pasaron el límite
                      // (30 minutos antes del primer partido) no se pueden
                      // elegir; se muestra el motivo en palabras simples.
                      const reason = addMatchRejectionReason(e.kickoff, e.status, existingKickoffs)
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
            {/* Partidos del día en todas las ligas (Cesar, 2026-12-16):
                misma fecha elegida arriba, todas las ligas con ESPN de
                una vez para armar una quiniela mixta sin buscar 1 por 1.
                La búsqueda por liga de arriba queda como está. */}
            <div className="day-matches">
              <h3 className="day-matches-title">Partidos del día · todas las ligas</h3>
              <p className="muted small day-matches-hint">
                Trae los partidos de la fecha elegida en Liga MX, LaLiga, Premier League,
                Serie A, Bundesliga, Ligue 1 y MLS, y marca de una vez los que quieras.
              </p>
              {!importSlug && (
                <Field label="Fecha">
                  <DatePicker value={importDate} onChange={changeImportDate} label="Fecha" />
                </Field>
              )}
              <Button busy={dayBusy} className="btn-block" onClick={() => void searchDayMatches()}>
                <SearchIcon size={18} />
                Buscar partidos del día
              </Button>
              {dayBusy && (
                <div className="stack day-matches-skel" aria-hidden="true">
                  <div className="skel" />
                  <div className="skel" />
                  <div className="skel" />
                </div>
              )}
              {!dayBusy && dayFailedLeagues.length > 0 && (
                <p className="day-matches-failed">
                  No cargaron: {dayFailedLeagues.join(', ')}. Las demás ligas sí; puedes
                  volver a buscar para reintentar.
                </p>
              )}
              {!dayBusy && dayEvents !== null && dayEvents.length === 0 && (
                <p className="muted small">
                  {dayFailedLeagues.length > 0
                    ? 'No se encontraron partidos ese día en las ligas que sí cargaron.'
                    : 'Ese día no hay partidos en ninguna liga.'}
                </p>
              )}
              {!dayBusy && dayEvents !== null && dayEvents.length > 0 && (
                <div className="stack day-matches-results">
                  <div className="day-matches-toolbar">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setDaySelected(setAllDaySelection(dayEvents, dayCtx, true))}
                    >
                      Marcar todos
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setDaySelected(setAllDaySelection(dayEvents, dayCtx, false))}
                    >
                      Quitar todos
                    </button>
                    <span className="day-matches-count">
                      {selectedDayMatchCount(dayEvents, daySelected)} seleccionado
                      {selectedDayMatchCount(dayEvents, daySelected) === 1 ? '' : 's'} de{' '}
                      {addableDayMatchIds(dayEvents, dayCtx).length} que se pueden agregar
                    </span>
                  </div>
                  {groupMatchesByLeague(dayEvents).map((group) => (
                    <div key={group.league} className="day-matches-group">
                      <h4 className="day-matches-league">
                        <LeagueLogoMark league={group.league} size={20} />
                        <span>{group.league}</span>
                        <span className="muted small">
                          {group.matches.length} partido{group.matches.length === 1 ? '' : 's'}
                        </span>
                      </h4>
                      <div className="stack day-matches-list">
                        {group.matches.map((e) => {
                          const reason = dayMatchBlockReason(e, dayCtx)
                          return (
                            <label key={e.espn_event_id} className="check-row day-match-row">
                              <input
                                type="checkbox"
                                disabled={reason !== ''}
                                checked={daySelected.has(e.espn_event_id)}
                                onChange={(ev) => {
                                  const next = new Set(daySelected)
                                  if (ev.target.checked) next.add(e.espn_event_id)
                                  else next.delete(e.espn_event_id)
                                  setDaySelected(next)
                                }}
                              />
                              <span className="day-match-main">
                                <span className="day-match-teams">
                                  <TeamLogo
                                    name={e.home_team}
                                    short={e.home_short}
                                    logoUrl={e.home_logo_url}
                                    size={24}
                                  />
                                  <span>
                                    {e.home_team} vs {e.away_team}
                                  </span>
                                  <TeamLogo
                                    name={e.away_team}
                                    short={e.away_short}
                                    logoUrl={e.away_logo_url}
                                    size={24}
                                  />
                                </span>
                                <span className="muted small">
                                  {formatKickoff(e.kickoff)} ·{' '}
                                  {e.status === 'finished'
                                    ? `Final: ${e.home_score ?? 0} - ${e.away_score ?? 0}`
                                    : e.status === 'live'
                                      ? `EN VIVO: ${e.home_score ?? 0} - ${e.away_score ?? 0}${e.clock ? ` · ${e.clock}` : ''}`
                                      : 'Programado'}
                                </span>
                                {reason && (
                                  <span className="muted small">No se puede agregar: {reason}</span>
                                )}
                              </span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  <Button
                    busy={dayAddBusy}
                    disabled={selectedDayMatchCount(dayEvents, daySelected) === 0}
                    onClick={() => void importDaySelected()}
                  >
                    <PlusIcon size={18} />
                    Agregar seleccionados ({selectedDayMatchCount(dayEvents, daySelected)})
                  </Button>
                </div>
              )}
            </div>
            {/* Formulario a mano colapsable: solo se ve el botón hasta que
                se despliega. */}
            <button
              type="button"
              className="btn btn-ghost manual-toggle"
              onClick={() => setManualFormOpen((v) => !v)}
              aria-expanded={manualFormOpen}
            >
              <span className="manual-toggle-label">+ A mano</span>
              <ChevronDownIcon size={18} className="manual-toggle-chevron" aria-hidden="true" />
            </button>
            {manualFormOpen && (
              <>
                {/* Local y Visita lado a lado (dos columnas). */}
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
                <div style={{ marginTop: '0.5rem' }}>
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
                <div style={{ marginTop: '0.5rem' }}>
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

      {/* Resumen de la jornada en una línea: partidos, participantes,
          terminados y bote (pagados × $30 − $70 admin, en dorado). */}
      <div className="card round-summary">
        <WinnerBanner winner={winner} />
        <p className="round-summary-line">
          <span>
            Partidos <strong>{matches.length}</strong>
          </span>
          <span>
            Participantes <strong>{participants.length}</strong>
          </span>
          <span>
            {finishedCount}/{matches.length} terminados
          </span>
          <span className="round-pot">
            Bote: {pot.participantes} × ${ENTRY_FEE_MXN} − ${ADMIN_FEE_MXN} = $
            {pot.premio}
          </span>
          {pot.pendientes > 0 && (
            <span className="muted small">
              ({pot.pendientes} pendiente{pot.pendientes === 1 ? '' : 's'})
            </span>
          )}
        </p>
        {matches.length === 0 && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Aún no hay partidos. Búscalos en ESPN o agrégalos a mano.
          </p>
        )}
        {participants.length === 0 && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Aún no ha entrado nadie a la quiniela.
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
                  <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={48} />
                  <span className="team-name">{m.home_team}</span>
                </div>
                <div className="versus-mid">
                  <span className="versus-vs">VS</span>
                  {m.status !== 'scheduled' && (
                    <span className="versus-score">{matchFinalText(m)}</span>
                  )}
                </div>
                <div className="team-col">
                  <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={48} />
                  <span className="team-name">{m.away_team}</span>
                </div>
              </div>
              <p className="muted small">
                {formatKickoff(m.kickoff)} · <LeagueLogoMark league={leagueOf(m)} size={15} /> {leagueOf(m)} ·{' '}
                {m.status === 'finished'
                  ? `Final: ${matchFinalText(m)}`
                  : m.status === 'live'
                    ? `EN VIVO: ${m.home_score ?? 0} - ${m.away_score ?? 0}`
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
                  {manualIsOpen ? 'Ocultar resultado' : 'Resultado manual'}
                </button>
                <button type="button" className="btn btn-danger" disabled={matchBusyId === m.id} onClick={() => void removeMatch(m.id)}>
                  <TrashIcon size={18} />
                  Borrar partido
                </button>
              </div>
              {manualIsOpen && (
                <div style={{ marginTop: '0.5rem' }}>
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
                  <div style={{ marginTop: '0.5rem' }}>
                    <Button busy={matchBusyId === m.id} onClick={() => void saveManualResult(m.id)}>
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


      <div className="card publish-card">
        <h2>Publicar tabla</h2>
        <button type="button" className="btn btn-primary publish-whatsapp" onClick={shareWhatsApp}>
          <WhatsAppIcon size={20} />
          <span>COMPARTIR EN WHATSAPP</span>
        </button>
        <div className="publish-grid">
          <button type="button" className="btn btn-ghost" onClick={() => void copyText()}>
            <CopyIcon size={18} />
            Copiar texto
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setShowShareText((v) => !v)}>
            <EyeIcon size={18} />
            {showShareText ? 'Ocultar texto' : 'Ver texto'}
          </button>
        </div>
        {showShareText && <pre className="share-preview">{shareText || currentShareText(null)}</pre>}
        <div className="publish-grid reminder-grid">
          <button type="button" className="btn btn-ghost" onClick={remindMissing}>
            <WhatsAppIcon size={18} />
            Recordar a los que faltan
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void copyReminder()}>
            <CopyIcon size={18} />
            Copiar recordatorio
          </button>
        </div>
        {showReminderText && reminderText && (
          <pre className="share-preview">{reminderText}</pre>
        )}
      </div>
    </div>
  )
}
