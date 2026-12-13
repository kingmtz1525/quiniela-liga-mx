// Quinielas MX — lógica pura (sin Supabase ni red): puntos, tabla,
// parseo de la API pública de ESPN y texto para compartir.
// Regla de Cesar (2026-12-06): 1 punto SOLO por acertar quién gana
// (Local / Empate / Visita). Sin puntos por marcador exacto; el
// participante no escribe marcador, solo elige Local/Empate/Visita.

export type Pick = 'home' | 'draw' | 'away'
export type MatchStatus = 'scheduled' | 'live' | 'finished'

export interface Match {
  id: string
  round_id: string
  espn_event_id: string | null
  home_team: string
  away_team: string
  home_short: string | null
  away_short: string | null
  home_logo_url: string | null
  away_logo_url: string | null
  kickoff: string
  home_score: number | null
  away_score: number | null
  status: MatchStatus
  result: Pick | null
  // Minuto en vivo de ESPN (ej. "67'"); solo vive en memoria como
  // overlay de la Tabla en vivo, no se guarda en la BD.
  clock?: string | null
  // Liga del partido (migración 0006, default 'Liga MX'). Las filas
  // viejas o sin la columna llegan como null/undefined: leagueOf() las
  // trata como Liga MX.
  league: string | null
}

// ---- Ligas (Cesar, 2026-12-06): partidos de la semana aunque sean de
// otras ligas, por si algún equipo no juega, para completar la quiniela.
// Cada liga trae su slug de ESPN para la importación (esp.1 LaLiga, eng.1
// Premier League, ita.1 Serie A, ger.1 Bundesliga, fra.1 Ligue 1, usa.1
// MLS); "Otra" no está en ESPN y solo se captura a mano.

export interface LeagueOption {
  name: string
  /** Slug de ESPN para el scoreboard; null = sin importación (solo a mano). */
  espnSlug: string | null
}

export const LEAGUES: LeagueOption[] = [
  { name: 'Liga MX', espnSlug: 'mex.1' },
  { name: 'LaLiga', espnSlug: 'esp.1' },
  { name: 'Premier League', espnSlug: 'eng.1' },
  { name: 'Serie A', espnSlug: 'ita.1' },
  { name: 'Bundesliga', espnSlug: 'ger.1' },
  { name: 'Ligue 1', espnSlug: 'fra.1' },
  { name: 'MLS', espnSlug: 'usa.1' },
  { name: 'Otra', espnSlug: null },
]

/** Liga de un partido: la guardada, o Liga MX si la fila es vieja y no la trae. */
export function leagueOf(match: Match): string {
  return match.league ?? 'Liga MX'
}

/** Slug de ESPN de una liga por su nombre; null si no tiene importación. */
export function espnSlugForLeague(name: string): string | null {
  return LEAGUES.find((l) => l.name === name)?.espnSlug ?? null
}

/** Nombre de la liga por su slug de ESPN ('mex.1' → 'Liga MX'). */
export function leagueNameForSlug(slug: string): string {
  return LEAGUES.find((l) => l.espnSlug === slug)?.name ?? 'Liga MX'
}

/** ID del logo de cada liga en el CDN de ESPN, verificado contra el
 * scoreboard de ESPN (2026-12-08): mex.1 → 22, esp.1 → 15, eng.1 → 23,
 * ita.1 → 12, ger.1 → 10, fra.1 → 9, usa.1 → 19. */
const LEAGUE_LOGO_ID: Record<string, number> = {
  'mex.1': 22,
  'esp.1': 15,
  'eng.1': 23,
  'ita.1': 12,
  'ger.1': 10,
  'fra.1': 9,
  'usa.1': 19,
}

/** URL del logo de una liga en el CDN de ESPN; null si no tiene logo
 * ("Otra" o nombre desconocido). */
export function leagueLogoUrl(leagueName: string): string | null {
  const slug = espnSlugForLeague(leagueName)
  if (!slug) return null
  const id = LEAGUE_LOGO_ID[slug]
  if (id === undefined) return null
  return `https://a.espncdn.com/i/leaguelogos/soccer/500/${id}.png`
}

/** Estado del pago de la cuota: solo los confirmados participan por el premio. */
export type PaymentStatus = 'pendiente' | 'confirmado'

export interface Participant {
  id: string
  round_id: string
  name: string
  phone: string | null
  // Fecha en que envió su quiniela; null si aún no la envía. En filas
  // creadas antes de la migración 0004 puede venir undefined.
  submitted_at: string | null
  // Estado del pago (migración 0005, default 'pendiente'). Filas viejas o
  // sin el campo se tratan como pendientes (isPaid lo resuelve).
  payment_status: PaymentStatus | null
}

/** ¿Este participante ya pagó y su pago fue confirmado por el organizador? */
export function isPaid(participant: Participant | null | undefined): boolean {
  return participant?.payment_status === 'confirmado'
}

/** Participantes con pago pendiente (no confirmados todavía). */
export function pendingParticipants(participants: Participant[]): Participant[] {
  return participants.filter((p) => !isPaid(p))
}

/** Participantes con pago confirmado. */
export function confirmedParticipants(participants: Participant[]): Participant[] {
  return participants.filter(isPaid)
}

export interface PickRow {
  id: string
  participant_id: string
  match_id: string
  pick: Pick
}

export interface Round {
  id: string
  title: string
  code: string
  status: 'open' | 'closed'
  created_at: string
}

export const PICK_LABEL: Record<Pick, string> = {
  home: 'Local',
  draw: 'Empate',
  away: 'Visita',
}

/** Resultado (quién gana) a partir del marcador. Null si aún no hay marcador. */
export function deriveResult(
  homeScore: number | null,
  awayScore: number | null,
): Pick | null {
  if (homeScore === null || awayScore === null) return null
  if (homeScore > awayScore) return 'home'
  if (homeScore < awayScore) return 'away'
  return 'draw'
}

export interface ManualResultUpdate {
  result: Pick | null
  status: MatchStatus
  home_score: null
  away_score: null
}

/**
 * Resultado a mano (organizador, Cesar 2026-12-06): el ganador se elige con
 * Local/Empate/Visita y se marca "Partido terminado". El marcador exacto no
 * importa (los puntos solo dependen del ganador), así que no se guardan
 * goles: el partido queda con ganador y sin marcador. Si no se marca
 * terminado (o no hay ganador), el resultado se quita y el partido vuelve a
 * programado. La sincronización con ESPN sigue pudiendo actualizar el
 * partido después, cuando tenga datos (es la fuente de verdad con datos).
 */
export function buildManualResult(result: Pick | null, finished: boolean): ManualResultUpdate {
  if (!finished || !result) {
    return { result: null, status: 'scheduled', home_score: null, away_score: null }
  }
  return { result, status: 'finished', home_score: null, away_score: null }
}

/**
 * Texto del resultado final de un partido: el marcador si lo hay; si el
 * resultado se puso a mano (ganador sin marcador), el nombre del ganador.
 */
export function matchFinalText(match: Match): string {
  if (match.home_score !== null && match.away_score !== null) {
    return `${match.home_score} - ${match.away_score}`
  }
  if (match.result) return PICK_LABEL[match.result]
  return '—'
}

/** 1 punto si el pronóstico coincide con el resultado; 0 en cualquier otro caso. */
export function pointsForPick(pick: Pick | null, result: Pick | null): number {
  if (!pick || !result) return 0
  return pick === result ? 1 : 0
}

export interface StandingRow {
  participant: Participant
  points: number
  hits: number
  played: number // partidos terminados en los que participó con pronóstico
  pending: number // partidos sin terminar con pronóstico
  streak: number // aciertos seguidos en los partidos terminados más recientes
}

/**
 * Racha de aciertos seguidos: se recorre desde el partido terminado más
 * reciente hacia atrás; solo cuentan los partidos con pronóstico. Un fallo
 * corta la racha; un partido sin pronóstico no la corta ni la suma.
 */
export function currentStreak(
  participantId: string,
  picks: PickRow[],
  matches: Match[],
): number {
  const finished = matches
    .filter((m) => m.status === 'finished')
    .sort((a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime())
  const byMatch = new Map(
    picks.filter((p) => p.participant_id === participantId).map((p) => [p.match_id, p.pick]),
  )
  let streak = 0
  for (let i = finished.length - 1; i >= 0; i -= 1) {
    const pick = byMatch.get(finished[i].id)
    if (pick === undefined) continue
    if (pointsForPick(pick, finished[i].result) === 1) streak += 1
    else break
  }
  return streak
}

/**
 * Tabla de posiciones: puntos desc, desempate por aciertos y luego por nombre.
 * (Con la regla actual puntos == aciertos, el desempate real es el nombre;
 * se deja `hits` explícito por si la regla cambia después.)
 */
export function computeStandings(
  participants: Participant[],
  matches: Match[],
  picks: PickRow[],
): StandingRow[] {
  const finished = new Map(matches.filter((m) => m.status === 'finished').map((m) => [m.id, m]))
  const byParticipant = new Map<string, PickRow[]>()
  for (const p of picks) {
    const list = byParticipant.get(p.participant_id) ?? []
    list.push(p)
    byParticipant.set(p.participant_id, list)
  }
  const rows: StandingRow[] = participants.map((participant) => {
    let points = 0
    let played = 0
    let pending = 0
    for (const pick of byParticipant.get(participant.id) ?? []) {
      const match = finished.get(pick.match_id)
      if (match) {
        played += 1
        points += pointsForPick(pick.pick, match.result)
      } else {
        pending += 1
      }
    }
    return {
      participant,
      points,
      hits: points,
      played,
      pending,
      streak: currentStreak(participant.id, picks, matches),
    }
  })
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.hits - a.hits ||
      a.participant.name.localeCompare(b.participant.name, 'es'),
  )
  return rows
}

/** ¿Todavía se puede pronosticar este partido? No, una vez que ya empezó. */
export function canPick(match: Match, now: Date = new Date()): boolean {
  return new Date(match.kickoff).getTime() > now.getTime()
}

// ---- Regla para agregar partidos: hasta 30 minutos antes del primero ----
// (Cesar, 2026-12-12 ~17:57 CST; sustituye la regla de 24 horas del
// 2026-12-06.) Se pueden agregar partidos hasta 30 minutos antes de que
// comience el PRIMER partido de la quiniela. La fecha límite es el inicio
// más temprano entre los partidos que ya están en la quiniela y el que se
// quiere agregar, menos 30 minutos; se permite si la hora actual es menor
// o igual a esa fecha límite. Así, en una quiniela vacía el partido
// agregado sería el primero y debe empezar en 30 minutos o más, y tampoco
// se puede meter un partido más temprano que los existentes si ya está a
// menos de 30 minutos. Los partidos terminados o en juego nunca se pueden
// agregar. La comparación es en epoch (milisegundos UTC), así no importa
// la zona horaria. Los partidos que ya existen no se tocan: la regla es
// solo para agregar nuevos.

/** Minutos antes del primer partido hasta los que se pueden agregar partidos. */
export const ADD_MATCH_DEADLINE_MINUTES = 30

/**
 * ¿Se puede agregar un partido que empieza en este instante, dados los
 * inicios de los partidos que ya están en la quiniela? Solo hasta 30
 * minutos antes del primero de todos (existentes y el nuevo).
 */
export function canAddMatch(
  kickoff: string,
  existingKickoffs: string[] = [],
  now: Date = new Date(),
): boolean {
  const kickoffMs = new Date(kickoff).getTime()
  if (!Number.isFinite(kickoffMs)) return false
  const firstMs = Math.min(
    kickoffMs,
    ...existingKickoffs
      .map((k) => new Date(k).getTime())
      .filter((ms) => Number.isFinite(ms)),
  )
  return now.getTime() <= firstMs - ADD_MATCH_DEADLINE_MINUTES * 60 * 1000
}

/**
 * Por qué un partido NO se puede agregar, en palabras simples ('' si sí se
 * puede). El estado sirve para distinguir un partido terminado o en juego
 * de uno que ya pasó el límite de 30 minutos antes del primer partido.
 */
export function addMatchRejectionReason(
  kickoff: string,
  status: MatchStatus = 'scheduled',
  existingKickoffs: string[] = [],
  now: Date = new Date(),
): string {
  if (status === 'finished') return 'Este partido ya terminó.'
  if (status === 'live') return 'Este partido ya está en juego.'
  const kickoffMs = new Date(kickoff).getTime()
  if (!Number.isFinite(kickoffMs)) return 'La fecha del partido no es válida.'
  if (kickoffMs <= now.getTime()) return 'Este partido ya empezó.'
  if (!canAddMatch(kickoff, existingKickoffs, now)) {
    const earliestExistingMs = Math.min(
      ...existingKickoffs
        .map((k) => new Date(k).getTime())
        .filter((ms) => Number.isFinite(ms)),
      Number.POSITIVE_INFINITY,
    )
    if (kickoffMs <= earliestExistingMs) {
      return 'Este partido empieza en menos de 30 minutos.'
    }
    return 'Ya no se pueden agregar partidos: solo hasta 30 minutos antes del primer partido de la quiniela.'
  }
  return ''
}

// ---- Cuota de participación y bote (Cesar, 2026-12-06) ----
// Costo por participación: $30 MXN. Del total recaudado se descuentan $70
// por costo administrativo; el resto es el premio. Solo informativo: la
// app no cobra nada, el cobro se hace fuera de la app.
// REGLA (2026-12-06 ~17:16 CST): el bote solo cuenta a los pagos
// CONFIRMADOS. Quien envió sin pagar no participa por el premio hasta que
// Cesar confirme su pago; los pendientes se muestran aparte, no se excluyen
// de la tabla pero no suman al bote.
export const ENTRY_FEE_MXN = 30
export const ADMIN_FEE_MXN = 70

// WhatsApp del organizador (Cesar) SOLO para la quiniela: 775 200 38 41
// (México, código país 52). Aquí va el número completo para wa.me. El
// 771 755 39 67 sigue siendo el de los tickets de Modas Sophie, pero para
// este proyecto Cesar usa el 775 200 38 41. OJO: Cesar se equivocó primero
// y dio el 775 220 38 41 (2026-12-06 ~18:35 CST); el correcto es el
// 775 200 38 41 (corrección 2026-12-06 ~19:42 CST).
export const ORGANIZER_WHATSAPP = '527752003841'
/** El número del organizador como se muestra en pantalla: "775 200 38 41". */
export const ORGANIZER_WHATSAPP_DISPLAY = '775 200 38 41'

// ---- Método de pago: transferencia (Cesar, 2026-12-06) ----
// La cuota ($30) se paga por transferencia a esta tarjeta BBVA Débito. Se
// muestra como TARJETA DIGITAL dentro de la app (componente PaymentCard):
// fondo azul BBVA, VISA Débito y el número como texto grande y legible (no
// es foto), con botón para copiarlo. El número vive solo en esta constante
// y en el componente; no se escribe en docs, tests ni otros archivos.
export const PAYMENT_CARD_NUMBER = '4152314562574478'
export const PAYMENT_CARD_BANK = 'BBVA'

/** Número de tarjeta en grupos de 4 para mostrarlo: "XXXX XXXX XXXX XXXX". */
export function formatCardNumber(digits: string): string {
  return digits.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ')
}

export interface PotSummary {
  /** Pagos confirmados: los únicos que cuentan para el premio. */
  participantes: number
  /** Enviados sin pago confirmado: no suman al bote (todavía). */
  pendientes: number
  recaudado: number
  admin: number
  premio: number
}

/**
 * Bote a partir de los pagos confirmados: N × $30, menos $70 de admin.
 * `pendingCount` solo se informa (no suma): los pendientes no cuentan para
 * el premio hasta que el organizador confirme su pago.
 */
export function potSummary(paidCount: number, pendingCount = 0): PotSummary {
  const count = Math.max(0, Math.floor(paidCount))
  const pending = Math.max(0, Math.floor(pendingCount))
  const recaudado = count * ENTRY_FEE_MXN
  return {
    participantes: count,
    pendientes: pending,
    recaudado,
    admin: ADMIN_FEE_MXN,
    premio: Math.max(0, recaudado - ADMIN_FEE_MXN),
  }
}

// ---- Ganador automático (Cesar, 2026-12-06 ~22:18 CST; ajuste ~22:22 CST) ----
// Al terminar la quiniela (TODOS los partidos terminados), la app cuenta
// los aciertos y declara al ganador en automático: quien tenga MÁS puntos
// ENTRE LOS DE PAGO CONFIRMADO. Solo los confirmados pueden ganar
// (decisión de Cesar): los pendientes siguen en la tabla con sus puntos,
// pero no se les declara ganadores ni llevan el distintivo. Si varios
// confirmados empatan en puntos, TODOS son ganadores y el premio se reparte
// en partes iguales entre ellos. Si ningún confirmado acertó nada (máximo
// 0 puntos) o no hay ningún confirmado, no se declara ganador
// ("sin ganador"). El premio es el bote (solo pagos confirmados:
// confirmados × $30 − $70); el reparto es en pesos enteros (hacia abajo).
// Se calcula en el cliente con los datos que ya hay: no hace falta
// migración ni tocar pagos ni el bloqueo al enviar.

export interface WinnerResult {
  /** Todos los partidos terminados (y hay al menos uno). */
  finished: boolean
  /** Ganadores con más puntos (vacío si no terminó o nadie acertó). */
  winners: StandingRow[]
  /** Puntos del ganador (0 si no hay). */
  maxPoints: number
  /** ¿Empate entre varios ganadores? */
  tied: boolean
  /** Bote total (premio). */
  prize: number
  /** Premio por ganador: bote / ganadores (pesos enteros). */
  prizePerWinner: number
  /** ¿Alguien (confirmado o no) acertó al menos un partido? Para el texto
   * de "sin ganador": si un pendiente acertó pero ningún confirmado, el
   * mensaje dice que ningún confirmado acertó (no que nadie acertó). */
  anyoneScored: boolean
}

export function computeWinner(
  participants: Participant[],
  matches: Match[],
  picks: PickRow[],
  paidCount: number,
  pendingCount = 0,
): WinnerResult {
  const standings = computeStandings(participants, matches, picks)
  const finished = matches.length > 0 && matches.every((m) => m.status === 'finished')
  // Elegibles: solo los de pago confirmado (los pendientes aparecen en la
  // tabla con sus puntos, pero no pueden ganar). La tabla viene ordenada
  // por puntos desc, así que el primero elegible es el máximo confirmado.
  const eligible = standings.filter((r) => isPaid(r.participant))
  const maxPoints = eligible.length > 0 ? eligible[0].points : 0
  const winners = finished && maxPoints > 0 ? eligible.filter((r) => r.points === maxPoints) : []
  const anyoneScored = standings.length > 0 && standings[0].points > 0
  const prize = potSummary(paidCount, pendingCount).premio
  return {
    finished,
    winners,
    maxPoints: winners.length > 0 ? maxPoints : 0,
    tied: winners.length > 1,
    prize,
    prizePerWinner: winners.length > 0 ? Math.floor(prize / winners.length) : 0,
    anyoneScored,
  }
}

/** "Ana", "Ana y Luis", "Ana, Luis y Pedro". */
export function joinNames(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} y ${names[1]}`
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/**
 * Vista de participante desde el admin: /q/<código>?vista=admin muestra la
 * franja "Volver a administrar" en la vista del participante; el link
 * público normal (/q/<código>) no la muestra.
 */
export function isAdminPreview(search: string): boolean {
  try {
    return new URLSearchParams(search).get('vista') === 'admin'
  } catch {
    return false
  }
}

// ---- Pestañas Activas/Historial y barra inferior del admin (Cesar, 2026-12-09) ----

/** Jornadas abiertas y cerradas por separado, para las pestañas Activas/Historial. */
export function splitRoundsByStatus(rounds: Round[]): { open: Round[]; closed: Round[] } {
  return {
    open: rounds.filter((r) => r.status === 'open'),
    closed: rounds.filter((r) => r.status === 'closed'),
  }
}

/** La jornada más reciente por fecha de creación (null si no hay ninguna). */
export function latestRound(rounds: Round[]): Round | null {
  let latest: Round | null = null
  for (const round of rounds) {
    if (!latest || new Date(round.created_at).getTime() > new Date(latest.created_at).getTime()) {
      latest = round
    }
  }
  return latest
}

/**
 * Jornada que abre Posiciones (Cesar, 2026-12-12): la ABIERTA más
 * reciente; si no hay abiertas, la más reciente en general, para que la
 * pestaña siga mostrando la última tabla; sin jornadas, null (la barra
 * manda a Quinielas, que muestra el estado vacío).
 */
export function roundForPosiciones(rounds: Round[]): Round | null {
  return latestRound(rounds.filter((r) => r.status === 'open')) ?? latestRound(rounds)
}

/** Pestaña inicial de la vista del participante según ?tab= (Jornada por defecto). */
export function tabFromSearch(search: string): 'jornada' | 'tabla' | 'grupo' {
  try {
    const tab = new URLSearchParams(search).get('tab')
    if (tab === 'tabla' || tab === 'grupo') return tab
  } catch {
    // Sin query válida: Jornada.
  }
  return 'jornada'
}

export type AdminNavId = 'quinielas' | 'tabla' | 'perfil'

/**
 * Modo Posiciones (Cesar, 2026-12-09): la Tabla vista desde la barra
 * inferior del admin. Solo con vista=admin Y nav=admin la pantalla usa el
 * chrome del admin; ?vista=admin sin nav=admin sigue siendo "Ver como
 * participante" (franja + barra del participante).
 */
export function isAdminNavMode(search: string): boolean {
  try {
    const q = new URLSearchParams(search)
    return q.get('vista') === 'admin' && q.get('nav') === 'admin'
  } catch {
    return false
  }
}

/**
 * Qué elemento de la barra inferior del admin está activo según la ruta.
 * Quinielas es la home del admin y también cubre las pantallas de gestión
 * (Pagos, Registradas y administrar jornada). Posiciones está activa en
 * /q/<código> con vista=admin&nav=admin (modo Posiciones); en la vista
 * pública o en "Ver como participante" no hay barra del admin, así que
 * no activa nada.
 */
export function adminNavActiveId(pathname: string, search = ''): AdminNavId | null {
  if (pathname === '/') return 'quinielas'
  if (pathname === '/admin/perfil') return 'perfil'
  if (pathname.startsWith('/admin/')) return 'quinielas'
  if (pathname.startsWith('/q/') && isAdminNavMode(search)) return 'tabla'
  return null
}

/** Línea del ganador para el texto a compartir (vacía si no terminó). */
export function winnerLine(winner: WinnerResult): string {
  if (!winner.finished) return ''
  if (winner.winners.length === 0) {
    // Si alguien acertó pero ningún confirmado, se dice así (no que nadie
    // acertó): el pendiente sí acertó, solo que no puede ganar sin pagar.
    return winner.anyoneScored
      ? 'Sin ganador: ningún participante con pago confirmado acertó.'
      : 'Sin ganador: nadie acertó ningún partido.'
  }
  const names = joinNames(winner.winners.map((w) => w.participant.name))
  const pts = `${winner.maxPoints} pt${winner.maxPoints === 1 ? '' : 's'}`
  if (winner.tied) {
    return `🏆 Empate entre ${names} — ${pts} c/u · Premio $${winner.prizePerWinner} c/u`
  }
  return `🏆 Ganador: ${names} — ${pts} · Premio $${winner.prizePerWinner}`
}

/**
 * Mensaje prellenado para que el participante le avise a Cesar por WhatsApp
 * de que ya pagó. Este mensaje ES el aviso que le llega a Cesar de que
 * alguien envió su quiniela y falta confirmar el pago. No asume comprobante:
 * si pagó en efectivo no hay comprobante que mandar, solo confirma el pago.
 */
export function buildPaymentMessage(
  participantName: string,
  roundTitle: string,
  roundCode: string,
): string {
  return `Hola, soy ${participantName}, ya envié mi quiniela ${roundTitle} (${roundCode}). Te confirmo mi pago.`
}

/** Link wa.me al WhatsApp del organizador con el mensaje de pago prellenado. */
export function paymentWhatsAppUrl(
  participantName: string,
  roundTitle: string,
  roundCode: string,
): string {
  return `https://wa.me/${ORGANIZER_WHATSAPP}?text=${encodeURIComponent(
    buildPaymentMessage(participantName, roundTitle, roundCode),
  )}`
}

// ---- Bloqueo al enviar (Cesar, 2026-12-06) ----

/**
 * ¿La quiniela de este participante ya fue enviada? Si sí, queda bloqueada:
 * ni sus pronósticos ni su nombre se pueden modificar. El servidor también
 * lo impide (triggers de la migración 0004); esto solo decide la pantalla.
 */
export function isLocked(participant: Participant | null | undefined): boolean {
  return participant?.submitted_at != null
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Código corto de 6 caracteres para el link /q/<code>. Sin 0/O/1/I para no confundir. */
export function generateRoundCode(random: () => number = Math.random): string {
  let code = ''
  for (let i = 0; i < 6; i += 1) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]
  }
  return code
}

// ---- ESPN (API pública, sin llave) ----
// GET https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard
// (opcional ?dates=YYYYMMDD). Verificado 2026-12-06: HTTP 200.
// Estructura por evento: events[].id, events[].date,
// competitions[0].status.type.state ('pre' | 'in' | 'post', completed),
// competitions[0].competitors[] con homeAway, team.displayName,
// team.abbreviation y score (texto, ej. "2").

export interface EspnParsedMatch {
  espn_event_id: string
  home_team: string
  away_team: string
  home_short: string | null
  away_short: string | null
  home_logo_url: string | null
  away_logo_url: string | null
  kickoff: string
  home_score: number | null
  away_score: number | null
  status: MatchStatus
  result: Pick | null
  /** Minuto en vivo que reporta ESPN (displayClock, ej. "67'"); null si no va. */
  clock: string | null
  /** Liga del partido (la del scoreboard que se consultó; default Liga MX). */
  league: string
}

interface EspnCompetitor {
  homeAway?: string
  score?: string | null
  team?: { displayName?: string; abbreviation?: string | null; logo?: string | null }
}

function parseScore(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export function parseEspnScoreboard(payload: unknown, league: string = 'Liga MX'): EspnParsedMatch[] {
  if (!payload || typeof payload !== 'object') return []
  const events = (payload as { events?: unknown[] }).events
  if (!Array.isArray(events)) return []
  const out: EspnParsedMatch[] = []
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    const ev = event as {
      id?: unknown
      date?: unknown
      competitions?: Array<{
        status?: {
          displayClock?: string
          type?: { state?: string; completed?: boolean; detail?: string; shortDetail?: string }
        }
        competitors?: EspnCompetitor[]
      }>
    }
    const competition = ev.competitions?.[0]
    if (!competition || typeof ev.id !== 'string' || typeof ev.date !== 'string') continue
    const competitors = competition.competitors ?? []
    const home = competitors.find((c) => c.homeAway === 'home')
    const away = competitors.find((c) => c.homeAway === 'away')
    if (!home?.team?.displayName || !away?.team?.displayName) continue
    const state = competition.status?.type?.state
    const completed = competition.status?.type?.completed === true
    const status: MatchStatus =
      state === 'post' || completed ? 'finished' : state === 'in' ? 'live' : 'scheduled'
    const homeScore = parseScore(home.score)
    const awayScore = parseScore(away.score)
    out.push({
      espn_event_id: ev.id,
      home_team: home.team.displayName,
      away_team: away.team.displayName,
      home_short: home.team.abbreviation ?? null,
      away_short: away.team.abbreviation ?? null,
      home_logo_url: typeof home.team.logo === 'string' ? home.team.logo : null,
      away_logo_url: typeof away.team.logo === 'string' ? away.team.logo : null,
      kickoff: ev.date,
      home_score: homeScore,
      away_score: awayScore,
      status,
      result: status === 'finished' ? deriveResult(homeScore, awayScore) : null,
      clock:
        status === 'live'
          ? (competition.status?.displayClock ??
            competition.status?.type?.shortDetail ??
            competition.status?.type?.detail ??
            null)
          : null,
      league,
    })
  }
  return out
}

// ---- Logos y avatares (fallback cuando la imagen no carga) ----

/** Iniciales para el círculo de fallback: abreviatura si hay, si no las primeras letras. */
export function teamInitials(name: string, short?: string | null): string {
  if (short) return short.slice(0, 3).toUpperCase()
  const words = name
    .replace(/^(Club|Club de Fútbol|C\.?F\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

/** Tono (0-359) estable por nombre, para el color del círculo de fallback. */
export function avatarHue(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 360
  }
  return hash
}

// ---- Vista del organizador y tarjeta descargable (Cesar, 2026-12-06) ----

/** Un renglón de la quiniela de un participante: partido, su pronóstico y si acertó. */
export interface QuinielaRow {
  match: Match
  pick: Pick | null
  /** true = acertó, false = falló, null = el partido no terminó o no pronosticó. */
  hit: boolean | null
  points: number
}

/**
 * Renglones de la quiniela de un participante, en el orden de los partidos.
 * `pickByMatch` es el pronóstico por partido (del borrador o de lo guardado).
 * Sin pronóstico el renglón queda con pick null y 0 puntos; sin terminar el
 * partido, hit es null aunque ya haya pronóstico.
 */
export function buildQuinielaRows(
  matches: Match[],
  pickByMatch: Map<string, Pick>,
): QuinielaRow[] {
  return matches.map((match) => {
    const pick = pickByMatch.get(match.id) ?? null
    const finished = match.status === 'finished'
    const hit = finished && pick !== null ? pointsForPick(pick, match.result) === 1 : null
    return { match, pick, hit, points: hit === true ? 1 : 0 }
  })
}

/**
 * Nombre del archivo de la imagen de la quiniela, ej.
 * quiniela-FINAL-cesar.png. Sin acentos ni espacios, para que la descarga
 * funcione igual en cualquier teléfono.
 */
export function quinielaImageFileName(roundCode: string, participantName: string): string {
  const slug = participantName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `quiniela-${roundCode.toUpperCase()}-${slug || 'participante'}.png`
}

/** Ancho del diseño base de la tarjeta de la quiniela (QuinielaCard). */
export const QUINIELA_CARD_DESIGN_WIDTH = 560
/**
 * Piso de la escala de la tarjeta en pantallas angostas: por debajo de
 * 0.72 el texto se vuelve ilegible. La instancia oculta de 1080 px para
 * la descarga no se ve afectada (1080/560 = 1.93, por encima del piso).
 */
export const QUINIELA_CARD_MIN_SCALE = 0.72

/**
 * Escala de todas las medidas de la tarjeta según su ancho en pantalla
 * (Cesar, 2026-12-06 ~21:22 CST: en "Quinielas registradas" la tarjeta
 * desplegada se veía muy grande y no cabía en el teléfono, porque se
 * diseñaba a 560 px fijos y la caja solo se recortaba). Con el piso, en un
 * teléfono (~330 px) la tarjeta se achica a 0.72 y cabe sin desbordar, y el
 * texto sigue legible.
 */
export function cardScale(width: number): number {
  return Math.max(width / QUINIELA_CARD_DESIGN_WIDTH, QUINIELA_CARD_MIN_SCALE)
}

// ---- Texto para compartir (WhatsApp) ----

export function buildStandingsText(
  roundTitle: string,
  standings: StandingRow[],
  totalMatches: number,
  finishedMatches: number,
  winner?: WinnerResult | null,
): string {
  const lines = [
    `🏆 Tabla Quiniela — ${roundTitle}`,
    `Partidos terminados: ${finishedMatches}/${totalMatches}`,
    '',
  ]
  if (standings.length === 0) {
    lines.push('Aún no hay participantes.')
  } else {
    standings.forEach((row, i) => {
      const medal = i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : `${i + 1}. `
      lines.push(`${medal}${row.participant.name} — ${row.points} pt${row.points === 1 ? '' : 's'}`)
    })
  }
  const wLine = winner ? winnerLine(winner) : ''
  if (wLine) lines.push('', wLine)
  lines.push('', '⚽ Quinielas MX')
  return lines.join('\n')
}

export function buildMatchFinishedText(
  roundTitle: string,
  match: Match,
  standings: StandingRow[],
  totalMatches: number,
  finishedMatches: number,
  winner?: WinnerResult | null,
): string {
  const score =
    match.home_score !== null && match.away_score !== null
      ? `${match.home_score} - ${match.away_score}`
      : '—'
  const header = [
    `⚽ Final: ${match.home_team} ${score} ${match.away_team}`,
    '',
    buildStandingsText(roundTitle, standings, totalMatches, finishedMatches, winner),
  ]
  return header.join('\n')
}

// ---- Tabla EN VIVO (Cesar, 2026-12-12): puntos provisionales ----
// Mientras un partido se juega, quien va ganando AHORA cuenta como
// acierto PROVISIONAL para que la Tabla se mueva en vivo. Nada de esto
// declara ganador oficial: eso sigue pasando solo cuando TODOS los
// partidos terminan (computeWinner, sin cambios). Solo los pagos
// confirmados pueden ir ganando el premio, igual que en la regla final.

/** Partidos en juego ahora mismo. */
export function liveMatches(matches: Match[]): Match[] {
  return matches.filter((m) => m.status === 'live')
}

/**
 * Resultado que cuenta para los puntos provisionales: el oficial si el
 * partido terminó (incluido el resultado manual, que manda), el que va
 * ganando ahora si está en vivo, y null si aún no empieza.
 */
export function provisionalResult(match: Match): Pick | null {
  if (match.status === 'finished') return match.result
  if (match.status === 'live') return match.result ?? deriveResult(match.home_score, match.away_score)
  return null
}

export interface LiveStandingRow extends StandingRow {
  /** Puntos oficiales (solo partidos terminados). */
  officialPoints: number
  /** Puntos si los partidos en vivo terminaran como van. */
  provisionalPoints: number
  /** Aciertos provisionales en los partidos en vivo. */
  liveHits: number
}

/**
 * Tabla con puntos provisionales: oficiales + aciertos de los partidos
 * en vivo según el marcador actual. Ordenada por provisionales desc y
 * luego nombre, para que el líder en vivo quede arriba.
 */
export function computeLiveStandings(
  participants: Participant[],
  matches: Match[],
  picks: PickRow[],
): LiveStandingRow[] {
  const official = computeStandings(participants, matches, picks)
  const liveById = new Map(liveMatches(matches).map((m) => [m.id, m]))
  const rows = official.map((row) => {
    let liveHits = 0
    for (const pick of picks) {
      if (pick.participant_id !== row.participant.id) continue
      const match = liveById.get(pick.match_id)
      if (match) liveHits += pointsForPick(pick.pick, provisionalResult(match))
    }
    return {
      ...row,
      officialPoints: row.points,
      provisionalPoints: row.points + liveHits,
      liveHits,
    }
  })
  rows.sort(
    (a, b) =>
      b.provisionalPoints - a.provisionalPoints ||
      b.officialPoints - a.officialPoints ||
      a.participant.name.localeCompare(b.participant.name, 'es'),
  )
  return rows
}

export interface ProvisionalWinner {
  /** Hay al menos un partido en vivo (y no todos terminaron). */
  hasLive: boolean
  /** Confirmados que van ganando si así termina (vacío si nadie acertó). */
  leaders: LiveStandingRow[]
  maxPoints: number
  tied: boolean
  prize: number
  prizePerWinner: number
}

/**
 * Quién va ganando el premio SI los partidos en vivo terminan como van.
 * Solo pagos confirmados, empate repartido en pesos enteros, igual que
 * el ganador oficial. Sin partido en vivo o sin aciertos confirmados,
 * no hay líder provisional.
 */
export function computeProvisionalWinner(
  participants: Participant[],
  matches: Match[],
  picks: PickRow[],
  paidCount: number,
  pendingCount = 0,
): ProvisionalWinner {
  const hasLive = liveMatches(matches).length > 0
  const prize = potSummary(paidCount, pendingCount).premio
  if (!hasLive) {
    return { hasLive, leaders: [], maxPoints: 0, tied: false, prize, prizePerWinner: 0 }
  }
  const eligible = computeLiveStandings(participants, matches, picks).filter((r) =>
    isPaid(r.participant),
  )
  const maxPoints = eligible.length > 0 ? eligible[0].provisionalPoints : 0
  const leaders = maxPoints > 0 ? eligible.filter((r) => r.provisionalPoints === maxPoints) : []
  return {
    hasLive,
    leaders,
    maxPoints: leaders.length > 0 ? maxPoints : 0,
    tied: leaders.length > 1,
    prize,
    prizePerWinner: leaders.length > 0 ? Math.floor(prize / leaders.length) : 0,
  }
}

/** "Si así termina, gana Ana" / "Si así termina, empatan Ana y Luis". */
export function provisionalWinnerLine(provisional: ProvisionalWinner): string {
  if (!provisional.hasLive) return ''
  if (provisional.leaders.length === 0) {
    return 'Si así termina, todavía no hay ganador: ningún pago confirmado va acertando.'
  }
  const names = joinNames(provisional.leaders.map((r) => r.participant.name))
  const pts = `${provisional.maxPoints} pt${provisional.maxPoints === 1 ? '' : 's'}`
  return provisional.tied
    ? `Si así termina, empatan ${names} — ${pts} c/u · Premio $${provisional.prizePerWinner} c/u`
    : `Si así termina, gana ${names} — ${pts} · Premio $${provisional.prizePerWinner}`
}

/**
 * Overlay en vivo: aplica marcador/estado/minuto de ESPN sobre los
 * partidos guardados, SIN tocar la BD. El resultado manual manda: un
 * partido terminado a mano (ganador sin marcador) no se sobrescribe.
 * Los partidos sin evento de ESPN quedan como están.
 */
export function applyLiveOverlay(matches: Match[], espn: EspnParsedMatch[]): Match[] {
  const byEvent = new Map(espn.map((e) => [e.espn_event_id, e]))
  return matches.map((m) => {
    if (!m.espn_event_id) return m
    const fresh = byEvent.get(m.espn_event_id)
    if (!fresh) return m
    const manualFinished = m.status === 'finished' && m.result !== null && m.home_score === null
    if (manualFinished) return m
    return {
      ...m,
      status: fresh.status,
      home_score: fresh.home_score,
      away_score: fresh.away_score,
      result: fresh.status === 'finished' ? fresh.result : m.result,
      clock: fresh.clock,
    }
  })
}

/**
 * ¿Vale la pena consultar ESPN ahorita? Solo si hay un partido con
 * evento de ESPN que ya empezó (o está en vivo) y no ha terminado, y
 * empezó hace menos de 5 horas (después ya debió terminar y la
 * sincronización oficial lo cierra). Sin nada en vivo no se gasta red.
 */
export function shouldPollLive(matches: Match[], now: Date = new Date()): boolean {
  const nowMs = now.getTime()
  return matches.some((m) => {
    if (!m.espn_event_id || m.status === 'finished') return false
    if (!espnSlugForLeague(leagueOf(m))) return false
    const kickoffMs = new Date(m.kickoff).getTime()
    return kickoffMs <= nowMs && nowMs - kickoffMs < 5 * 60 * 60 * 1000
  })
}

// ---- Recordatorio a los que faltan + invitar amigos (Cesar, 2026-12-12) ----

/** Link público de la quiniela para compartir. */
export function roundShareUrl(code: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/q/${code.toUpperCase()}`
}

/** Quiénes faltan de enviar su pronóstico y quiénes de pagar (por nombre). */
export function missingParticipants(participants: Participant[]): {
  notSubmitted: string[]
  notPaid: string[]
} {
  const byName = (a: string, b: string) => a.localeCompare(b, 'es')
  return {
    notSubmitted: participants.filter((p) => !isLocked(p)).map((p) => p.name).sort(byName),
    notPaid: participants.filter((p) => !isPaid(p)).map((p) => p.name).sort(byName),
  }
}

/** Fecha límite en palabras: "dom 13 de dic, 8:07 p.m." (hora de México). */
export function formatDeadline(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

export interface ReminderTextInput {
  roundTitle: string
  code: string
  url: string
  /** Inicio del primer partido (ISO) o null si aún no hay partidos. */
  deadlineIso: string | null
  notSubmitted: string[]
  notPaid: string[]
}

/**
 * Texto de WhatsApp para recordar a los que faltan. Null si no falta
 * nadie (el admin avisa que ya están todos en vez de abrir WhatsApp).
 */
export function buildReminderText(input: ReminderTextInput): string | null {
  if (input.notSubmitted.length === 0 && input.notPaid.length === 0) return null
  const lines = [
    `⚽ ¡Recordatorio de la quiniela ${input.roundTitle} (${input.code})!`,
    '',
  ]
  if (input.deadlineIso) {
    lines.push(`El primer partido empieza el ${formatDeadline(input.deadlineIso)}: manden su pronóstico antes de que empiece.`)
  } else {
    lines.push('Manden su pronóstico antes de que empiece el primer partido.')
  }
  if (input.notSubmitted.length > 0) {
    lines.push('', `📝 Faltan de enviar su pronóstico: ${joinNames(input.notSubmitted)}`)
  }
  if (input.notPaid.length > 0) {
    lines.push(
      '',
      `💵 Faltan de pagar ($${ENTRY_FEE_MXN}): ${joinNames(input.notPaid)}. Solo participa por el premio quien tenga el pago confirmado.`,
    )
  }
  lines.push('', `Entren aquí con su nombre: ${input.url}`, '', '⚽ Quinielas MX')
  return lines.join('\n')
}

/** Texto listo para invitar amigos a la quiniela. */
export function buildInviteText(roundTitle: string, code: string, url: string): string {
  return [
    `⚽ ¡Te invito a la quiniela ${roundTitle} (${code}) en Quinielas MX!`,
    '',
    `Cuota $${ENTRY_FEE_MXN} por participación. Acierta quién gana cada partido (Local, Empate o Visita) y llévate el premio.`,
    '',
    `Entra con tu nombre y manda tu pronóstico aquí: ${url}`,
    '',
    '⚽ Quinielas MX',
  ].join('\n')
}

// ---- Imagen de la tabla / del ganador para compartir (Cesar, 2026-12-12) ----

/** Filas que caben en la imagen de la tabla; el resto va como "+N más". */
export const STANDINGS_IMAGE_MAX_ROWS = 15

export function visibleStandingsRows<T>(rows: T[], max: number = STANDINGS_IMAGE_MAX_ROWS): {
  visible: T[]
  extra: number
} {
  const cap = Math.max(1, Math.floor(max))
  return { visible: rows.slice(0, cap), extra: Math.max(0, rows.length - cap) }
}

export function standingsImageFileName(roundCode: string): string {
  return `tabla-quiniela-${roundCode.toUpperCase()}.png`
}

export function winnerImageFileName(roundCode: string): string {
  return `ganador-quiniela-${roundCode.toUpperCase()}.png`
}
