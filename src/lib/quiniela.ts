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

// ---- Regla de 24 horas para agregar partidos (Cesar, 2026-12-06 ~22:40 CST) ----
// No se pueden agregar partidos ya terminados o en proceso: solo partidos
// con MÍNIMO 24 horas antes de disputarse. La comparación es en epoch
// (milisegundos UTC), así no importa la zona horaria: los inicios de ESPN
// traen su zona y la fecha manual la pone Cesar en su hora local, pero
// ambos se convierten a un instante absoluto antes de comparar. El límite
// es incluido: un inicio exactamente 24 horas en el futuro sí se puede
// agregar. Los partidos que ya existen en las quinielas no se tocan: la
// regla es solo para agregar nuevos.

/** Horas mínimas entre ahora y el inicio para poder agregar un partido. */
export const MIN_HOURS_BEFORE_KICKOFF = 24

/** ¿Se puede agregar un partido que empieza en este instante? Solo si falta al menos 24 h. */
export function canAddMatch(kickoff: string, now: Date = new Date()): boolean {
  const kickoffMs = new Date(kickoff).getTime()
  if (!Number.isFinite(kickoffMs)) return false
  return kickoffMs - now.getTime() >= MIN_HOURS_BEFORE_KICKOFF * 60 * 60 * 1000
}

/**
 * Por qué un partido NO se puede agregar, en palabras simples ('' si sí se
 * puede). El estado sirve para distinguir un partido terminado o en juego
 * de uno que solo empieza muy pronto.
 */
export function addMatchRejectionReason(
  kickoff: string,
  status: MatchStatus = 'scheduled',
  now: Date = new Date(),
): string {
  if (status === 'finished') return 'Este partido ya terminó.'
  if (status === 'live') return 'Este partido ya está en juego.'
  const kickoffMs = new Date(kickoff).getTime()
  if (!Number.isFinite(kickoffMs)) return 'La fecha del partido no es válida.'
  if (kickoffMs <= now.getTime()) return 'Este partido ya empezó.'
  if (!canAddMatch(kickoff, now)) return 'Este partido empieza en menos de 24 horas.'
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
        status?: { type?: { state?: string; completed?: boolean } }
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
