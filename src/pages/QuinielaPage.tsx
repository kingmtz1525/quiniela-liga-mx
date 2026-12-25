import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  registerParticipant,
  findParticipant,
  loadMatches,
  loadParticipants,
  loadPicks,
  loadRoundByCode,
  savePick,
  submitQuiniela,
} from '../lib/data'
import { fetchLiveOverlay, syncRound } from '../lib/espn'
import { invalidateRoundCache, storeRoundCache, takeRoundCache } from '../lib/cache'
import { downloadQuinielaImage, shareQuinielaImage } from '../lib/quinielaImage'
import {
  ADMIN_FEE_MXN,
  applyLiveOverlay,
  avatarHue,
  buildInviteText,
  canPick,
  computeLiveStandings,
  computeProvisionalWinner,
  computeStandings,
  computeWinner,
  ENTRY_FEE_MXN,
  isAdminNavMode,
  isAdminPreview,
  isLocked,
  isPaid,
  leagueOf,
  leagueLogoUrl,
  matchFinalText,
  paymentWhatsAppUrl,
  PICK_LABEL,
  liveMatches,
  pointsForPick,
  potSummary,
  provisionalResult,
  provisionalWinnerLine,
  quinielaImageFileName,
  roundShareUrl,
  shouldPollLive,
  standingsImageFileName,
  winnerImageFileName,
  tabFromSearch,
  type EspnParsedMatch,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
  type Round,
} from '../lib/quiniela'
import {
  clearSavedPlayerCode,
  savePlayerCode,
  setPlayerManifest,
} from '../lib/playerInstall'
import { Button, Field } from '../ui/ui'
import { InstallAppPrompt } from '../ui/InstallAppPrompt'
import { PageSkeleton } from '../ui/Skeleton'
import { Avatar, Medal, TeamLogo } from '../ui/TeamLogo'
import { QuinielasMxMark } from '../ui/QuinielasMxMark'
import { PaymentCard } from '../ui/PaymentCard'
import { PaymentPushOptIn } from '../ui/PaymentPushOptIn'
import { QuinielaCard, FitQuinielaCard } from '../ui/QuinielaCard'
import { WinnerBanner } from '../ui/WinnerBanner'
import { StandingsShareCard, WinnerShareCard } from '../ui/ShareCards'
import '../participant-hud.css'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BallIcon,
  BanknoteIcon,
  BoltIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  EyeIcon,
  FlameIcon,
  LockIcon,
  MessageCircleIcon,
  PlusIcon,
  SendIcon,
  TrophyIcon,
  WhatsAppIcon,
  UsersIcon,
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

type Tab = 'jornada' | 'tabla' | 'grupo'

export default function QuinielaPage() {
  const { code } = useParams<{ code: string }>()
  // Rapidez (receta del POS, 2026-12-09): la jornada pinta de inmediato
  // desde la caché precargada en segundo plano por el admin (App) y
  // revalida sin vaciar lo visible. Sin caché, primer pintado con
  // esqueleto. La caché se lee una sola vez al montar (inicializador).
  const [round, setRound] = useState<Round | null>(() => takeRoundCache(code ?? '')?.round ?? null)
  const [matches, setMatches] = useState<Match[]>(() => takeRoundCache(code ?? '')?.matches ?? [])
  const [participants, setParticipants] = useState<Participant[]>(() => takeRoundCache(code ?? '')?.participants ?? [])
  const [picks, setPicks] = useState<PickRow[]>(() => takeRoundCache(code ?? '')?.picks ?? [])
  const [loading, setLoading] = useState(() => takeRoundCache(code ?? '') === null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [me, setMe] = useState<Participant | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Borrador: lo que el participante va eligiendo, se guarda al darle Enviar.
  const [draft, setDraft] = useState<Map<string, Pick>>(new Map())
  const [submitted, setSubmitted] = useState(false)
  // Modo Posiciones (Cesar, 2026-12-09): ?vista=admin&nav=admin muestra
  // la Tabla dentro del chrome del admin, sin la franja de participante
  // ni la barra Jornada/Tabla/Mi Quiniela. Se calcula aquí arriba porque
  // los estados de carga y de "no encontrada" también usan la clase raíz.
  const adminNavMode = isAdminNavMode(window.location.search)
  // Vista de participante desde el admin (?vista=admin): franja compacta
  // arriba con el botón para volver a administrar. El link público normal
  // (/q/<código>) no la muestra. En modo Posiciones no hay franja: la
  // pantalla ya vive dentro del chrome del admin.
  const adminPreview = isAdminPreview(window.location.search) && !adminNavMode
  // Invitado de verdad (link público): solo a él se le ofrece instalar la
  // app de jugador y se le recuerda su última quiniela. Cesar en "Ver
  // como participante" o Posiciones no cuenta como invitado.
  const publicParticipant = !adminPreview && !adminNavMode
  // En modo Posiciones la página vive bajo el appbar del admin (que ya trae
  // su propio safe-top): sin .page--safe, que lo contaría dos veces.
  const rootClass = adminNavMode
    ? 'page quiniela-page participant-hud'
    : 'page quiniela-page page--safe participant-hud'
  // Pestaña inicial: en modo Posiciones siempre es Tabla; si no,
  // ?tab= (la barra inferior del admin enlaza a la Tabla de la jornada
  // más reciente); sin el parámetro es Jornada.
  const [tab, setTab] = useState<Tab>(() =>
    adminNavMode ? 'tabla' : tabFromSearch(window.location.search),
  )
  // Cambiar de pestaña y dejarlo en el historial (Cesar, 2026-12-09): el
  // botón atrás vuelve a la pestaña anterior en vez de salir de la app.
  // Se usa navigate del router (no pushState directo) para que el índice
  // del historial (window.history.state.idx) también avance: así el
  // botón atrás de la APK (decideBackAction) vuelve atrás en vez de
  // pedir salir. Los demás parámetros (?vista=admin…) se conservan.
  // En modo Posiciones la pestaña se fuerza a Tabla y no se escriben
  // cambios de pestaña en la URL.
  const navigate = useNavigate()
  const changeTab = useCallback(
    (next: Tab) => {
      // Tocar la pestaña ya activa no apila otra entrada en el historial
      // (antes el botón atrás "volvía" a la misma pestaña varias veces).
      if (next === tab && !adminNavMode) return
      if (adminNavMode) {
        setTab('tabla')
        return
      }
      setTab(next)
      const params = new URLSearchParams(window.location.search)
      params.set('tab', next)
      navigate({ search: params.toString() })
    },
    [adminNavMode, navigate, tab],
  )
  // Atrás del navegador/gesto: al cambiar la URL (popstate) se vuelve a
  // la pestaña que dice ?tab=. navigate no dispara popstate al avanzar,
  // así que no hay bucle (cambio de URL → setTab → cambio de URL).
  useEffect(() => {
    if (adminNavMode) return
    const onPop = () => setTab(tabFromSearch(window.location.search))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [adminNavMode])
  const confirmRef = useRef<HTMLDivElement | null>(null)
  const reminderRef = useRef<HTMLDivElement | null>(null)
  // Tarjeta descargable de Mi Quiniela.
  const cardRef = useRef<HTMLDivElement | null>(null)
  // Instancia oculta de la tarjeta a 1080 px para la captura: es la que se
  // convierte a PNG (nítida), no la visible que en el teléfono mide ~360 px.
  const captureRef = useRef<HTMLDivElement | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  // Overlay EN VIVO (Cesar, 2026-12-12): marcador/minuto de ESPN en
  // memoria, sin escribir en la BD; la Tabla muestra puntos
  // provisionales mientras el partido se juega.
  const [liveOverlay, setLiveOverlay] = useState<EspnParsedMatch[]>([])
  const [sharingKind, setSharingKind] = useState<'tabla' | 'ganador' | null>(null)
  const standingsCaptureRef = useRef<HTMLDivElement | null>(null)
  const winnerCaptureRef = useRef<HTMLDivElement | null>(null)
  const syncedFinishedRef = useRef<Set<string>>(new Set())

  const storageKey = `quiniela:${(code ?? '').toUpperCase()}:name`

  const refresh = useCallback(async () => {
    if (!code) return
    // Caché primero: pinta al instante si la precarga ya calentó la
    // jornada; la lectura fresca llega después y actualiza sin vaciar.
    const cached = takeRoundCache(code)
    if (cached) {
      setRound(cached.round)
      setMatches(cached.matches)
      setParticipants(cached.participants)
      setPicks(cached.picks)
      setLoading(false)
    }
    try {
      const r = await loadRoundByCode(code)
      setRound(r)
      if (!r) {
        // La quiniela ya no existe (borrada): su caché tampoco.
        invalidateRoundCache(code)
        return
      }
      const [m, p, k] = await Promise.all([
        loadMatches(r.id),
        loadParticipants(r.id),
        loadPicks(r.id),
      ])
      setMatches(m)
      setParticipants(p)
      setPicks(k)
      // La lectura fresca renueva la caché (antes conservaba los datos
      // de la precarga todo el TTL aunque ya hubiera frescos).
      storeRoundCache(code, { round: r, matches: m, participants: p, picks: k })
      setError(null)
    } catch (e) {
      // Con datos en pantalla (caché), el error no vacía nada: solo si no
      // había nada que mostrar se informa.
      if (!cached) setError(e instanceof Error ? e.message : 'No se pudo cargar la quiniela.')
    } finally {
      setLoading(false)
    }
  }, [code])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // App instalable para invitados (2026-12-12): en la vista pública se
  // enlaza el manifest de jugador (start_url /jugar) para que al instalar
  // desde aquí quede la app del jugador, no la del admin. Al salir de
  // esta pantalla se restaura el manifest original. En "Ver como
  // participante" y Posiciones no se toca: eso es Cesar.
  useEffect(() => {
    if (!publicParticipant) return
    setPlayerManifest(true)
    return () => setPlayerManifest(false)
  }, [publicParticipant])

  // Última quiniela del jugador: al abrir una quiniela válida en la vista
  // pública se guarda su código; el icono instalado abre /jugar y de ahí
  // regresa directo a esta quiniela.
  useEffect(() => {
    if (publicParticipant && round?.code) {
      savePlayerCode(window.localStorage, round.code)
    }
  }, [publicParticipant, round?.code])

  // Si la quiniela guardada ya no existe, se olvida el código para que el
  // icono no regrese siempre a una pantalla de "no encontrada" (con error
  // de carga no se borra: puede ser solo falta de internet).
  useEffect(() => {
    if (publicParticipant && !loading && !round && !error && code) {
      clearSavedPlayerCode(window.localStorage, code)
    }
  }, [publicParticipant, loading, round, error, code])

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
      // Solo BUSCAR, no crear: el nombre guardado ya se registró en esta
      // quiniela; crear aquí metía un participante (pago pendiente) con
      // solo abrir la pantalla — también en Posiciones / Ver como
      // participante y en quinielas cerradas. Si ya no existe, el pase
      // de registro sigue ahí con el nombre puesto.
      findParticipant(round.id, saved)
        .then((person) => {
          if (person) setMe(person)
        })
        .catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id])

  // Refresco EN VIVO cada ~60 s (Cesar, 2026-12-12): solo si hay un
  // partido que ya empezó y no ha terminado, y solo con la pantalla
  // visible; sin nada en vivo no se gasta ni una consulta. Si ESPN ya
  // marca terminado un partido que en la BD seguía en vivo, se dispara
  // la sincronización oficial una sola vez por partido para que el
  // resultado (y el ganador) queden guardados.
  useEffect(() => {
    if (!round || !shouldPollLive(matches)) return
    let cancelled = false
    const tick = async () => {
      if (document.visibilityState !== 'visible') return
      const parsed = await fetchLiveOverlay(matches)
      if (cancelled || parsed.length === 0) return
      setLiveOverlay(parsed)
      const newlyFinished = parsed.filter(
        (e) =>
          e.status === 'finished' &&
          matches.some((m) => m.espn_event_id === e.espn_event_id && m.status !== 'finished') &&
          !syncedFinishedRef.current.has(e.espn_event_id),
      )
      if (newlyFinished.length > 0) {
        for (const e of newlyFinished) syncedFinishedRef.current.add(e.espn_event_id)
        syncRound(round.id)
          .then((res) => {
            if (res.updated > 0) void refresh()
          })
          .catch(() => undefined)
      }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id, matches])

  // Al cambiar de pestaña, volver arriba.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tab])

  const standings = useMemo(
    () => computeStandings(participants, matches, picks),
    [participants, matches, picks],
  )
  // Bloqueo al enviar: si me.submitted_at ya está puesto, nada se puede modificar.
  const locked = isLocked(me)
  // El bote solo cuenta los pagos confirmados; los pendientes se informan aparte.
  const paidCount = useMemo(() => participants.filter(isPaid).length, [participants])
  const pot = useMemo(
    () => potSummary(paidCount, participants.length - paidCount),
    [paidCount, participants.length],
  )
  const finishedCount = matches.filter((m) => m.status === 'finished').length
  // Ganador automático: solo cuando TODOS los partidos terminaron (si no,
  // no se declara nada). Más puntos gana ENTRE LOS DE PAGO CONFIRMADO;
  // empate = todos ganan y el premio se reparte en partes iguales; nadie
  // acertó = sin ganador. Los pendientes siguen en la tabla con sus puntos.
  const winner = useMemo(
    () => computeWinner(participants, matches, picks, paidCount, participants.length - paidCount),
    [participants, matches, picks, paidCount],
  )
  // Partidos con el overlay en vivo aplicado: marcador y minuto de ESPN
  // sobre lo guardado. El ganador OFICIAL sigue saliendo de `matches`
  // (BD); el overlay solo mueve la Tabla provisional y las tarjetas.
  const effectiveMatches = useMemo(
    () => applyLiveOverlay(matches, liveOverlay),
    [matches, liveOverlay],
  )
  const liveNow = useMemo(() => liveMatches(effectiveMatches), [effectiveMatches])
  const hasLive = liveNow.length > 0
  const liveStandings = useMemo(
    () => computeLiveStandings(participants, effectiveMatches, picks),
    [participants, effectiveMatches, picks],
  )
  const provisional = useMemo(
    () =>
      computeProvisionalWinner(
        participants,
        effectiveMatches,
        picks,
        paidCount,
        participants.length - paidCount,
      ),
    [participants, effectiveMatches, picks, paidCount],
  )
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
  const activeParticipants = useMemo(() => {
    const withPick = new Set(picks.map((p) => p.participant_id))
    return participants.filter((p) => withPick.has(p.id))
  }, [participants, picks])

  async function enter() {
    if (!round || !name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      // Quiniela abierta: registro con nombre único; si el nombre ya
      // está registrado, registerParticipant rechaza con el aviso de
      // usar otro nombre (Cesar, 2026-12-25). Quiniela cerrada: solo
      // se recupera una participación existente para ver resultados.
      const person =
        round.status === 'open'
          ? await registerParticipant(round.id, name)
          : await findParticipant(round.id, name)
      if (!person) {
        setNotice('Esta quiniela ya está cerrada y ese nombre no participó en ella.')
        return
      }
      setMe(person)
      window.localStorage.setItem(storageKey, person.name)
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar tu nombre.')
    } finally {
      setSaving(false)
    }
  }

  // Olvidar la identidad local (mismo reseteo que "Cambiar de nombre"):
  // la quiniela ya enviada sigue en la BD y en la Tabla; solo se borra el
  // nombre guardado en este teléfono para poder registrar otra quiniela
  // con otro nombre. El mismo nombre ya no se puede registrar otra vez
  // (nombres únicos, Cesar 2026-12-25).
  function resetIdentity() {
    setMe(null)
    setName('')
    setDraft(new Map())
    setSubmitted(false)
    window.localStorage.removeItem(storageKey)
    window.scrollTo({ top: 0 })
  }

  function choose(match: Match, pick: Pick) {
    if (!round || !me) return
    if (locked) {
      setNotice('Tu quiniela ya fue enviada. Ya no se puede modificar.')
      return
    }
    if (!canPick(match)) {
      setNotice('Este partido ya empezó: ya no se puede cambiar el pronóstico.')
      return
    }
    if (round.status !== 'open') {
      setNotice('Esta quiniela ya está cerrada.')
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
    if (!round || !me || saving) return
    if (round.status !== 'open') {
      setNotice('Esta quiniela ya está cerrada.')
      return
    }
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
      // Los pronósticos ya se guardaron: ahora se marca el envío. El
      // trigger del servidor bloquea cualquier cambio posterior, así que
      // el orden importa: primero guardar, luego bloquear.
      const updated = await submitQuiniela(me.id)
      setMe(updated)
      setParticipants((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      setSubmitted(true)
      // Pronósticos elegidos en partidos que ya empezaron y nunca se
      // guardaron: no cuentan, y hay que decirlo (la tarjeta de
      // confirmación muestra el borrador completo).
      const unsavedStarted = matches.filter(
        (m) => draft.has(m.id) && !myPicks.has(m.id) && !canPick(m),
      ).length
      setNotice(
        unsavedStarted > 0
          ? `Ojo: ${unsavedStarted} pronóstico${unsavedStarted === 1 ? '' : 's'} de partidos que ya empezaron no se guardó${unsavedStarted === 1 ? '' : 'n'} y no cuenta${unsavedStarted === 1 ? '' : 'n'}.`
          : null,
      )
      // Tras enviar, llevar la pantalla justo al recordatorio de pago
      // (Cesar, 2026-12-08); si el pago ya está confirmado no hay
      // recordatorio y se vuelve a la tarjeta de confirmación.
      window.setTimeout(
        () =>
          (reminderRef.current ?? confirmRef.current)?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          }),
        50,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar tu quiniela.')
    } finally {
      setSaving(false)
    }
  }

  async function downloadCard() {
    // Se captura la instancia oculta a 1080 px (nítida); si por algo no está
    // montada, se usa la tarjeta visible como respaldo.
    const node = captureRef.current ?? cardRef.current
    if (!node || !round || !me) return
    setDownloading(true)
    setDownloadError(null)
    try {
      await downloadQuinielaImage(node, quinielaImageFileName(round.code, me.name))
    } catch {
      setDownloadError('No se pudo generar la imagen. Inténtalo de nuevo.')
    } finally {
      setDownloading(false)
    }
  }

  const shareUrl = round ? roundShareUrl(round.code, window.location.origin) : ''

  async function shareImage(kind: 'tabla' | 'ganador') {
    const node =
      kind === 'tabla' ? standingsCaptureRef.current : winnerCaptureRef.current
    if (!node || !round || sharingKind) return
    setSharingKind(kind)
    setDownloadError(null)
    try {
      const result = await shareQuinielaImage(
        node,
        kind === 'tabla' ? standingsImageFileName(round.code) : winnerImageFileName(round.code),
        kind === 'tabla'
          ? `🏆 Tabla de la quiniela ${round.title} en Quinielas MX: ${shareUrl}`
          : `🏆 ¡Ya hay ganador en la quiniela ${round.title}! Quinielas MX: ${shareUrl}`,
      )
      if (result === 'downloaded') {
        setNotice('Imagen descargada. Compártela en el grupo de WhatsApp.')
      }
    } catch {
      setError('No se pudo generar la imagen. Inténtalo de nuevo.')
    } finally {
      setSharingKind(null)
    }
  }

  // Invitar amigos (Cesar, 2026-12-12): texto listo con cuota y link;
  // menú de compartir del teléfono si existe, si no WhatsApp directo.
  async function inviteFriends() {
    if (!round) return
    const text = buildInviteText(round.title, round.code, shareUrl)
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Quinielas MX', text })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  async function copyInvite() {
    if (!round) return
    try {
      await navigator.clipboard.writeText(buildInviteText(round.title, round.code, shareUrl))
      setNotice('Invitación copiada. Pégala donde quieras.')
    } catch {
      setError('No se pudo copiar automático. Copia el link de la quiniela y compártelo.')
    }
  }

  const inviteRow = !adminNavMode && (
    <div className="invite-row">
      <button type="button" className="btn btn-primary invite-btn" onClick={() => void inviteFriends()}>
        <WhatsAppIcon size={18} />
        Invitar amigos
      </button>
      <button type="button" className="btn btn-ghost invite-btn" onClick={() => void copyInvite()}>
        <SendIcon size={18} />
        Copiar invitación
      </button>
    </div>
  )

  // Pase de registro y cartelera vacía: se extraen para poder invertir su
  // orden en móvil cuando aún no hay partidos (Cesar, 2026-12-09): sin
  // partidos, primero la cartelera y luego el pase; con partidos, el flujo
  // actual (registro y luego partidos). El registro sigue siendo posible
  // aunque no haya partidos.
  const playerPass = (
    <div className="card player-pass">
      <p className="player-pass-kicker">
        <BallIcon size={14} />
        Tu pase de jugador
      </p>
      <h2>¿Cómo te llamas?</h2>
      <p className="muted">
        Pon tu nombre para guardar tus pronósticos. Cada nombre solo se puede registrar una
        vez en esta quiniela.
      </p>
      <div className="row-form">
        <Field label="Tu nombre">
          <input
            type="text"
            className="input"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="Ej. Cesar"
            maxLength={40}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void enter()
            }}
          />
        </Field>
        <Button busy={saving} disabled={!name.trim()} onClick={() => void enter()}>
          Entrar a la quiniela
          <ArrowRightIcon size={18} />
        </Button>
      </div>
    </div>
  )
  const emptyBillboard = (
    <div className="card empty-billboard">
      <span className="empty-billboard-icon">
        <BallIcon size={28} />
      </span>
      <div>
        <h3>Cartelera en preparación</h3>
        <p className="muted">
          Aún no hay partidos en esta quiniela. Cuando se publique la cartelera, podrás hacer
          tus pronósticos.
        </p>
      </div>
    </div>
  )

  if (loading && !round) return <PageSkeleton className={rootClass} hero cards={2} />
  if (!round) {
    // Error de carga (sin internet, servidor caído) NO es lo mismo que
    // link equivocado: antes ambos decían "no encontrada" y la pantalla
    // quedaba muerta, sin forma de reintentar.
    if (error) {
      return (
        <div className={rootClass}>
          <div className="card">
            <h1>No se pudo cargar la quiniela</h1>
            <p className="muted">Revisa tu conexión e inténtalo de nuevo.</p>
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
    return (
      <div className={rootClass}>
        <div className="card">
          <h1>Quiniela no encontrada</h1>
          <p className="muted">Revisa que el link esté completo o pídele a Cesar que te lo vuelva a mandar.</p>
          {publicParticipant && (
            <a className="btn btn-ghost" href="/jugar?cambiar=1">
              Entrar con otro código
            </a>
          )}
        </div>
      </div>
    )
  }

  // Filas de la Tabla: provisionales mientras haya partido en vivo,
  // oficiales en cuanto todo termina (o antes de que empiece).
  const displayRows = hasLive
    ? liveStandings
    : standings.map((r) => ({
        ...r,
        officialPoints: r.points,
        provisionalPoints: r.points,
        liveHits: 0,
      }))
  const winnerShareBtn = winner.winners.length > 0 && (
    <button
      type="button"
      className="btn btn-primary share-image-btn"
      disabled={sharingKind !== null}
      onClick={() => void shareImage('ganador')}
    >
      <TrophyIcon size={18} />
      {sharingKind === 'ganador' ? 'Generando imagen…' : 'Compartir ganador (imagen)'}
    </button>
  )
  const showSubmitBar =
    me !== null && round.status === 'open' && tab === 'jornada' && !locked && !adminNavMode
  return (
    <div className={rootClass}>
      {adminPreview && (
        <div className="admin-preview-bar">
          <span className="admin-preview-label">
            <EyeIcon size={16} />
            Vista de participante
          </span>
          <a className="btn btn-ghost admin-preview-btn" href={`/admin/${round.id}`}>
            <ArrowLeftIcon size={16} />
            Volver a administrar
          </a>
        </div>
      )}
      <header className={adminPreview ? 'quiniela-hero' : 'quiniela-hero quiniela-hero--compact'}>
        <div className="quiniela-hero-top">
          <div className="quiniela-hero-mark">
            <QuinielasMxMark size={84} />
          </div>
          <div className="quiniela-hero-text">
            <h1>{round.title}</h1>
            <p>Quinielas MX · 1 punto por acertar quién gana</p>
            <div className="hero-badges">
              <span className={`badge ${round.status === 'open' ? 'badge-open' : 'badge-closed'}`}>
                {round.status === 'open' ? 'Abierta' : 'Cerrada'}
              </span>
              <span className="badge badge-code">{round.code}</span>
            </div>
          </div>
        </div>
        <div className="hero-trust">
          <span className="hero-trust-item">
            <BoltIcon size={14} />
            Resultados en vivo ESPN
          </span>
          <span className="hero-trust-item">
            <LockIcon size={14} />
            Pronóstico protegido
          </span>
        </div>
      </header>

      {publicParticipant && <InstallAppPrompt />}

      {error && <p className="bad">{error}</p>}
      {notice && <p className="good">{notice}</p>}

      {tab === 'jornada' && (
        <>
          {/* Sin partidos y sin registro: primero la cartelera y luego el
              pase (Cesar, 2026-12-09); el registro sigue siendo posible
              aunque no haya partidos. Con partidos, el flujo actual. */}
          {matches.length === 0 && !me && (
            <>
              <h2>Jornada actual</h2>
              {emptyBillboard}
              {playerPass}
            </>
          )}
          {/* Registro del nombre: vive solo en Jornada (es la entrada para
              pronosticar); en Tabla y Mi Quiniela no se repite. */}
          {!me && matches.length > 0 && playerPass}

          {/* Barra del participante: compacta cuando la quiniela está
              bloqueada (nombre + insignia Bloqueada); con saludo y puntos
              mientras aún se puede pronosticar. */}
          {me && !locked && (
            <div className="card me-card">
              <Avatar name={me.name} size={44} ring={`hsl(${avatarHue(me.name)} 85% 60%)`} />
              <div>
                <strong>Hola, {me.name}</strong>
                <p className="muted small">
                  {myRow
                    ? `Llevas ${myRow.points} punto${myRow.points === 1 ? '' : 's'} (${myRow.played} partidos terminados).`
                    : 'Aún no tienes puntos.'}{' '}
                  Toca Local, Empate o Visita en cada partido. Puedes cambiarlo hasta que empiece o hasta que envíes.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={resetIdentity}
              >
                Cambiar de nombre
              </button>
            </div>
          )}
          {me && locked && (
            <div className="card participant-bar">
              <Avatar name={me.name} size={40} ring={`hsl(${avatarHue(me.name)} 85% 60%)`} />
              <span className="participant-bar-name">{me.name}</span>
              <span className="badge badge-locked">
                <LockIcon size={13} />
                Bloqueada
              </span>
            </div>
          )}
          {/* Registrar otra quiniela: solo con la quiniela bloqueada y la
              jornada abierta (una entrada nueva solo se puede completar si
              aún se puede enviar). Limpia la identidad local y vuelve al
              pase de registro; la quiniela anterior queda guardada en la
              BD y en la Tabla. No se duplica en las otras pestañas. */}
          {me && locked && round.status === 'open' && (
            <div className="another-entry">
              <button type="button" className="btn another-entry-btn" onClick={resetIdentity}>
                <PlusIcon size={16} />
                Registrar otra quiniela
              </button>
              <p className="muted small">
                Tu quiniela anterior queda guardada y aparece en la Tabla.
              </p>
            </div>
          )}

          {/* Recordatorio compacto de pago tras enviar (Cesar, 2026-12-08):
              UNA sola tarjeta en la zona superior, sin botones: la .pay-cta
              con su botón de WhatsApp duplicaba el botón del bloque de pago.
              Solo con pago pendiente; con el pago confirmado se muestra la
              línea "Pago confirmado" de abajo. El bloque de pago completo
              (BBVA + copiar + WhatsApp) vive ahora debajo de la lista de
              partidos, en un solo lugar. */}
          {me && locked && !isPaid(me) && (
            <div className="card pay-reminder" ref={reminderRef}>
              <TrophyIcon size={20} />
              <p>Quiniela enviada. No olvides registrar tu pago de $30 para participar por el premio.</p>
            </div>
          )}

          {me && locked && isPaid(me) && (
            <p className="good" style={{ margin: '0.75rem 0' }}>
              <CheckCircleIcon size={16} className="inline-icon" /> Pago confirmado — tu quiniela
              participa por el premio.
            </p>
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
              <h2 className="confirm-title">
                <CheckCircleIcon size={20} />
                ¡Quiniela enviada, {me.name}!
              </h2>
              <p className="muted">
                Así quedó tu quiniela. Quedó bloqueada: ya no se puede modificar ni tu nombre
                ni tus pronósticos.
              </p>
              <div className="stack">
                {matches.map((m) => {
                  const pick = draft.get(m.id)
                  return (
                    <div key={m.id} className="confirm-line">
                      <span className="confirm-teams">
                        <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={32} />
                        <span>{m.home_short ?? m.home_team}</span>
                        <span className="muted">vs</span>
                        <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={32} />
                        <span>{m.away_short ?? m.away_team}</span>
                      </span>
                      <strong>{pick ? PICK_LABEL[pick] : '—'}</strong>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {(matches.length > 0 || me) && <h2>Jornada actual</h2>}
          {matches.length === 0 && me && emptyBillboard}
          {/* Franja única de quiniela bloqueada (Cesar, 2026-12-08): el aviso
              "Quiniela enviada: ya no se puede modificar." ya no se repite
              en cada tarjeta; se muestra una sola vez aquí, arriba de la
              lista, con la insignia de Bloqueada. */}
          {me && locked && matches.length > 0 && (
            <div className="locked-strip">
              <span className="badge badge-locked">
                <LockIcon size={13} />
                Bloqueada
              </span>
              <span>Quiniela enviada: ya no se puede modificar.</span>
            </div>
          )}
          <div className="stack">
            {effectiveMatches.map((m) => {
              const matchLocked = !canPick(m) || round.status !== 'open'
              const myPick = draft.get(m.id)
              const result = m.status === 'finished' ? m.result : null
              const mine = myPick ? pointsForPick(myPick, result) : null
              const league = leagueOf(m)
              const leagueLogo = leagueLogoUrl(league)
              // Nota al pie de la tarjeta: cuando la quiniela está bloqueada
              // y el partido no terminó, no hay nota (el aviso "Quiniela
              // enviada: ya no se puede modificar." se muestra una sola vez
              // en la franja sobre la lista, no repetido en cada tarjeta).
              const note = !me
                ? 'Pon tu nombre arriba para pronosticar.'
                : locked
                  ? m.status === 'finished'
                    ? myPick
                      ? mine === 1
                        ? (
                          <>
                            <CheckIcon size={14} className="inline-icon" /> Acertaste: +1 punto
                          </>
                        )
                        : (
                          <>
                            <XIcon size={14} className="inline-icon" /> No acertaste
                          </>
                        )
                      : 'No pronosticaste este partido.'
                    : m.status === 'live'
                      ? myPick
                        ? pointsForPick(myPick, provisionalResult(m)) === 1
                          ? 'Va ganando tu pronóstico (provisional).'
                          : 'Tu pronóstico va perdiendo (provisional).'
                        : 'No pronosticaste este partido.'
                      : null
                  : matchLocked
                    ? m.status === 'finished'
                      ? myPick
                        ? mine === 1
                          ? (
                            <>
                              <CheckIcon size={14} className="inline-icon" /> Acertaste: +1 punto
                            </>
                          )
                          : (
                            <>
                              <XIcon size={14} className="inline-icon" /> No acertaste
                            </>
                          )
                        : 'No pronosticaste este partido.'
                      : 'Este partido ya empezó: ya no se puede cambiar.'
                    : myPick
                      ? `Tu pronóstico: ${PICK_LABEL[myPick]} (se guarda al darle Enviar)`
                      : 'Elige tu pronóstico.'
              return (
                <div key={m.id} className="card match-card-visual">
                  <div className="match-edge" aria-hidden="true" />
                  <p className="match-when">
                    <span className="match-when-text">{formatKickoff(m.kickoff)}</span>
                    <span className="match-league">
                      {leagueLogo && (
                        <img src={leagueLogo} alt="" className="match-league-logo" loading="lazy" />
                      )}
                      <span className="muted small">{league}</span>
                    </span>
                    {m.status === 'finished' && <span className="badge badge-final">Final</span>}
                    {m.status === 'live' && (
                      <span className="badge badge-live">EN VIVO{m.clock ? ` · ${m.clock}` : ''}</span>
                    )}
                  </p>
                  <div className="versus">
                    <div className="team-col">
                      <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={84} />
                      <span className={`team-name${m.home_team.length > 15 ? ' team-name--long' : ''}`}>{m.home_team}</span>
                      <span className="team-tag">Local</span>
                    </div>
                    <div className="versus-mid">
                      <span className="versus-vs">VS</span>
                      {m.status !== 'scheduled' && (
                        <span className="versus-score">
                          {m.status === 'finished'
                            ? matchFinalText(m)
                            : `${m.home_score ?? 0} - ${m.away_score ?? 0}`}
                        </span>
                      )}
                    </div>
                    <div className="team-col">
                      <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={84} />
                      <span className={`team-name${m.away_team.length > 15 ? ' team-name--long' : ''}`}>{m.away_team}</span>
                      <span className="team-tag">Visita</span>
                    </div>
                  </div>
                  <div className="pick-row">
                    <button
                      type="button"
                      className={`pick-btn ${myPick === 'home' ? 'pick-on' : ''}`}
                      disabled={!me || locked || matchLocked || saving}
                      onClick={() => choose(m, 'home')}
                    >
                      <TeamLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={34} />
                      <span>Local</span>
                      {myPick === 'home' && (
                        <span className="pick-check">
                          <CheckIcon size={14} />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className={`pick-btn ${myPick === 'draw' ? 'pick-on' : ''}`}
                      disabled={!me || locked || matchLocked || saving}
                      onClick={() => choose(m, 'draw')}
                    >
                      <span className="pick-draw-mark">=</span>
                      <span>Empate</span>
                      {myPick === 'draw' && (
                        <span className="pick-check">
                          <CheckIcon size={14} />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className={`pick-btn ${myPick === 'away' ? 'pick-on' : ''}`}
                      disabled={!me || locked || matchLocked || saving}
                      onClick={() => choose(m, 'away')}
                    >
                      <TeamLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={34} />
                      <span>Visita</span>
                      {myPick === 'away' && (
                        <span className="pick-check">
                          <CheckIcon size={14} />
                        </span>
                      )}
                    </button>
                  </div>
                  {note !== null && (
                    <p className="muted small match-note">{note}</p>
                  )}
                </div>
              )
            })}
          </div>

          {/* Pago de participación: vive SOLO aquí, en Jornada, cuando el
              participante aún no pagó (bloqueado o no), pero DEBAJO de la
              lista de partidos (Cesar, 2026-12-08): antes estaba en la zona
              superior junto a la .pay-cta y los botones de pago se repetían.
              En Tabla solo hay un aviso compacto con acción rápida que lleva
              aquí; en Mi Quiniela no se repite la tarjeta de pago. Es el
              único lugar de la pantalla con la tarjeta BBVA, Copiar número
              y el botón de WhatsApp. En modo Posiciones no se muestra:
              Posiciones es solo Tabla. */}
          {me && !isPaid(me) && !adminNavMode && (
            <div className="card">
              <h2 className="confirm-title">
                <BanknoteIcon size={20} />
                Pago de participación
              </h2>
              <p className="muted">
                Pago pendiente: para que tu quiniela cuente por el premio, paga ${ENTRY_FEE_MXN} en efectivo a Cesar. Si no
                has pagado en efectivo, transfiere a esta tarjeta y avísale por WhatsApp: ese
                mensaje es el aviso que le llega a él para confirmar tu pago.
              </p>
              <PaymentCard />
              <a
                className="btn btn-primary"
                style={{ marginTop: '0.75rem' }}
                href={paymentWhatsAppUrl(me.name, round.title, round.code)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircleIcon size={18} />
                Confirmar mi pago por WhatsApp
              </a>
              <PaymentPushOptIn participantId={me.id} />
            </div>
          )}
          {inviteRow}
        </>
      )}

      {tab === 'tabla' && (
        <>
          <h2>Tabla general</h2>
          {/* Aviso compacto de pago: la tarjeta grande de BBVA NO se repite
              aquí; si el pago está pendiente, solo este aviso con acción
              rápida que lleva a Jornada, donde vive el bloque de pago. En
              modo Posiciones no se muestra: Posiciones es solo Tabla y
              "Ver pago" llevaría a la Jornada del participante dentro del
              chrome del admin, sin forma de volver a Tabla. */}
          {me && !isPaid(me) && !adminNavMode && (
            <div className="card payment-notice">
              <BanknoteIcon size={18} />
              <div className="payment-notice-text">
                <strong>Pago pendiente</strong>
                <p className="muted small">Solo los pagos confirmados participan por el premio.</p>
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => changeTab('jornada')}>
                Ver pago
              </button>
            </div>
          )}
          <WinnerBanner winner={winner} />
          {winnerShareBtn}
          {hasLive && (
            <div className="card live-banner" role="status">
              <div className="live-banner-head">
                <span className="badge badge-live">EN VIVO</span>
                <strong>Puntos provisionales</strong>
              </div>
              {liveNow.map((m) => (
                <p key={m.id} className="live-banner-score">
                  {m.home_team} {m.home_score ?? 0} - {m.away_score ?? 0} {m.away_team}
                  {m.clock ? <span className="muted"> · {m.clock}</span> : null}
                </p>
              ))}
              <p className="live-banner-line">{provisionalWinnerLine(provisional)}</p>
              <p className="muted small" style={{ margin: 0 }}>
                La tabla se actualiza sola cada minuto. El ganador oficial se declara cuando
                terminen todos los partidos.
              </p>
            </div>
          )}
          {/* Premio acumulado: la Tabla se enfoca en el premio y la tabla
              general (la tarjeta grande de pago BBVA no va aquí: está en
              Jornada, debajo de la lista de partidos). */}
          <div className="card pot-card">
            <div className="pot-head">
              <TrophyIcon size={18} />
              <span>Premio acumulado</span>
            </div>
            <div className="pot-amount">${pot.premio}</div>
            <p className="muted small" style={{ margin: 0 }}>
              {pot.participantes} pagado{pot.participantes === 1 ? '' : 's'} × ${ENTRY_FEE_MXN} − $
              {ADMIN_FEE_MXN} por costo administrativo
              {pot.pendientes > 0 && ` · ${pot.pendientes} pendiente${pot.pendientes === 1 ? '' : 's'} (aún no cuentan)`}
            </p>
          </div>
          {standings.length === 0 ? (
            <div className="card podium-preview">
              <div className="podium-row" aria-hidden="true">
                <span className="podium-step podium-2">
                  <span className="podium-num">#2</span>
                </span>
                <span className="podium-step podium-1">
                  <span className="podium-num">#1</span>
                </span>
                <span className="podium-step podium-3">
                  <span className="podium-num">#3</span>
                </span>
              </div>
              <p className="muted small podium-caption">
                El podio espera al primer líder: en cuanto lleguen los primeros pronósticos, aquí
                se verá quién va ganando.
              </p>
            </div>
          ) : (
            <div className="card">
              {displayRows.map((row, i) => (
                <div
                  key={row.participant.id}
                  className={`leader-row ${row.participant.id === me?.id ? 'leader-row-me' : ''}`}
                >
                  <span className="leader-place">
                    <Medal place={i} />
                  </span>
                  <span className="leader-who">
                    <Avatar
                      name={row.participant.name}
                      size={38}
                      ring={`hsl(${avatarHue(row.participant.name)} 85% 60%)`}
                    />
                    <span className="leader-main">
                      <span className="leader-name-row">
                        <span className="leader-name">
                          {row.participant.name}
                          {row.participant.id === me?.id ? ' (tú)' : ''}
                        </span>
                        <span className="leader-badges">
                          {winner.winners.some((w) => w.participant.id === row.participant.id) && (
                            <span className="badge badge-final">
                              <TrophyIcon size={13} />
                              Ganador
                            </span>
                          )}
                          {!isPaid(row.participant) && (
                            <span className="badge badge-pending">
                              <BanknoteIcon size={13} />
                              Pago pendiente
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="leader-meta">
                        {row.played} terminados · {row.hits} acierto{row.hits === 1 ? '' : 's'}
                        {hasLive && ` · ${row.officialPoints} pts oficiales`}
                        {row.liveHits > 0 && (
                          <span className="badge badge-live live-hit-chip">+{row.liveHits} en vivo</span>
                        )}
                      </span>
                    </span>
                  </span>
                  <span className={`streak ${row.streak >= 2 ? 'streak-hot' : ''}`}>
                    {row.streak >= 1 ? (
                      <>
                        <FlameIcon size={15} />
                        {row.streak}
                      </>
                    ) : (
                      '—'
                    )}
                  </span>
                  <span className="leader-points">
                    {row.provisionalPoints}
                    <small>{hasLive ? 'pts prov.' : 'pts'}</small>
                  </span>
                </div>
              ))}
              <p className="muted small">
                {finishedCount}/{matches.length} partidos terminados · 1 punto por acertar quién gana.
                La racha <FlameIcon size={14} className="inline-icon" /> es de aciertos seguidos.
                Solo los pagos confirmados participan por el premio.
              </p>
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary share-image-btn"
            disabled={sharingKind !== null}
            onClick={() => void shareImage('tabla')}
          >
            <SendIcon size={18} />
            {sharingKind === 'tabla' ? 'Generando imagen…' : 'Compartir tabla (imagen)'}
          </button>
          {inviteRow}
        </>
      )}

      {tab === 'grupo' && (
        <>
          <h2>Mi quiniela</h2>
          <WinnerBanner winner={winner} />
          {winnerShareBtn}
          {/* Resumen del grupo: compacto y en un solo lugar. El desglose
              detallado del bote vive SOLO en Tabla; aquí solo el monto del
              premio como dato del grupo. */}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Resumen del grupo</h3>
            <div className="group-stats">
              <div className="group-stat">
                <span className="group-stat-label">Participantes</span>
                <span className="group-stat-value">
                  {activeParticipants.length} de {participants.length}
                </span>
                <span className="group-stat-sub">enviaron pronóstico</span>
              </div>
              <div className="group-stat">
                <span className="group-stat-label">Jornada</span>
                <span className="group-stat-value">{round.title}</span>
              </div>
              <div className="group-stat">
                <span className="group-stat-label">Código</span>
                <span className="group-stat-value">
                  <code>{round.code}</code>
                </span>
              </div>
              <div className="group-stat">
                <span className="group-stat-label">Partidos</span>
                <span className="group-stat-value">
                  {finishedCount} / {matches.length}
                </span>
                <span className="group-stat-sub">terminados</span>
              </div>
              <div className="group-stat group-stat-wide">
                <span className="group-stat-label">Premio</span>
                <span className="group-stat-value group-stat-gold">${pot.premio}</span>
                <span className="group-stat-sub">premio acumulado</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {participants.length === 0 && <span className="muted">Aún no hay participantes.</span>}
              {participants.map((p) => (
                <span key={p.id} className="participant-chip">
                  <Avatar name={p.name} size={26} ring={`hsl(${avatarHue(p.name)} 85% 60%)`} />
                  {p.name}
                  {p.id === me?.id ? ' (tú)' : ''}
                </span>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Reglas del torneo</h3>
            <ul className="rules-list">
              <li>
                <span className="rules-num">+1</span>
                <span><strong>1 punto</strong> por acertar quién gana: Local, Empate o Visita.</span>
              </li>
              <li>
                <span className="rules-num">0</span>
                <span><strong>0 puntos</strong> si fallas o si no pronosticaste ese partido.</span>
              </li>
              <li>
                <span className="rules-num">
                  <ClockIcon size={15} />
                </span>
                <span>El pronóstico <strong>se cierra cuando empieza el partido</strong>; hasta antes puedes cambiarlo, siempre que aún no hayas enviado tu quiniela.</span>
              </li>
              <li>
                <span className="rules-num">
                  <LockIcon size={15} />
                </span>
                <span>Una vez <strong>enviada</strong>, tu quiniela queda <strong>bloqueada</strong>: ya no se puede modificar ni tu nombre ni tus pronósticos.</span>
              </li>
              <li>
                <span className="rules-num rules-num-text">ESPN</span>
                <span>Los resultados se actualizan <strong>solos con ESPN</strong> al terminar cada partido.</span>
              </li>
              <li>
                <span className="rules-num rules-num-text">$30</span>
                <span>Costo por participación: <strong>${ENTRY_FEE_MXN}</strong>. Del total recaudado se descuentan <strong>${ADMIN_FEE_MXN} por costo administrativo</strong>; el resto es el premio.</span>
              </li>
            </ul>
          </div>

          {me && (
            <div className="card ticket-card">
              <h3 style={{ marginTop: 0 }}>Tu quiniela</h3>
              {/* Tarjeta visible responsiva: se ajusta al ancho real de la
                  pantalla (mismo arreglo que en "Quinielas registradas":
                  antes se diseñaba a 560 px fijos y en el teléfono se veía
                  muy grande). La descarga sigue con la instancia oculta
                  a 1080 px de abajo. */}
              <FitQuinielaCard
                ref={cardRef}
                participant={me}
                round={round}
                matches={matches}
                pickByMatch={draft}
                points={myRow?.points ?? 0}
                pot={pot}
                locked={locked}
              />
              {draftCount > 0 && (
                <div style={{ marginTop: '0.75rem' }}>
                  <Button busy={downloading} disabled={downloading} onClick={() => void downloadCard()}>
                    <DownloadIcon size={18} />
                    Descargar mi quiniela (imagen)
                  </Button>
                  <p className="muted small" style={{ marginTop: '0.4rem' }}>
                    {locked
                      ? 'Esta es tu quiniela final bloqueada.'
                      : 'Se descarga la imagen con tus pronósticos como van ahorita.'}
                  </p>
                  {downloadError && <p className="bad small">{downloadError}</p>}
                </div>
              )}
              {draftCount === 0 && (
                <p className="muted small" style={{ marginTop: '0.5rem' }}>
                  Elige al menos un pronóstico en la pestaña Jornada para poder descargar tu quiniela.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* Instancia oculta de la tarjeta a 1080 px para la descarga nítida.
          Está fuera de la pantalla (no se ve ni estorba) y solo se usa para
          convertir a PNG; la visible sigue a 560 px. */}
      {me && (
        <div
          aria-hidden="true"
          style={{ position: 'fixed', left: '-10000px', top: 0, width: 1080, pointerEvents: 'none' }}
        >
          <QuinielaCard
            ref={captureRef}
            participant={me}
            round={round}
            matches={matches}
            pickByMatch={draft}
            points={myRow?.points ?? 0}
            pot={pot}
            locked={locked}
            width={1080}
          />
        </div>
      )}

      {/* Instancias ocultas a 1080 px para compartir tabla/ganador como
          imagen nítida (mismo patrón que la tarjeta de Mi Quiniela). */}
      <div
        aria-hidden="true"
        style={{ position: 'fixed', left: '-10000px', top: 0, width: 1080, pointerEvents: 'none' }}
      >
        <StandingsShareCard
          ref={standingsCaptureRef}
          round={round}
          rows={displayRows.map((r) => ({ participant: r.participant, points: r.provisionalPoints }))}
          pot={pot}
          url={shareUrl}
          live={hasLive}
          width={1080}
        />
        {winner.winners.length > 0 && (
          <WinnerShareCard ref={winnerCaptureRef} round={round} winner={winner} url={shareUrl} width={1080} />
        )}
      </div>

      {/* Barra del participante: en modo Posiciones no se muestra; la
          pantalla usa la barra principal del admin (Quinielas, Posiciones,
          Perfil) que pone el chrome del admin. */}
      {!adminNavMode && (
        <nav className="bottom-nav" aria-label="Secciones de la quiniela">
        <button
          type="button"
          className={`bottom-nav-btn ${tab === 'jornada' ? 'bottom-nav-on' : ''}`}
          onClick={() => changeTab('jornada')}
        >
          <span className="bottom-nav-icon">
            <BallIcon size={22} />
          </span>
          Jornada
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${tab === 'tabla' ? 'bottom-nav-on' : ''}`}
          onClick={() => changeTab('tabla')}
        >
          <span className="bottom-nav-icon">
            <TrophyIcon size={22} />
          </span>
          Tabla
        </button>
        <button
          type="button"
          className={`bottom-nav-btn ${tab === 'grupo' ? 'bottom-nav-on' : ''}`}
          onClick={() => changeTab('grupo')}
        >
          <span className="bottom-nav-icon">
            <UsersIcon size={22} />
          </span>
          Mi Quiniela
        </button>
        </nav>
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
            // Sin el candado (!dirty && hasSavedPicks) de antes: si el
            // envío guardó los pronósticos pero falló al bloquear
            // (submitQuiniela), el botón quedaba deshabilitado para
            // siempre y no había forma de reintentar el envío.
            disabled={saving || draftCount === 0}
            onClick={() => void submit()}
          >
            {saving ? 'Enviando…' : hasSavedPicks ? 'Actualizar quiniela' : 'Enviar quiniela'}
          </button>
        </div>
      )}
    </div>
  )
}
