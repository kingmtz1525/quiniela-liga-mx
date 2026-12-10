// Acceso a datos en Supabase (tablas quiniela_*). La app es de un grupo
// de amigos y el link es la puerta: los participantes no tienen cuenta,
// solo su nombre. El admin (Cesar) entra con su correo y contraseña.
import { supabase } from './supabase'
import {
  addMatchRejectionReason,
  buildManualResult,
  canAddMatch,
  generateRoundCode,
  isPaid,
  potSummary,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
  type PotSummary,
  type Round,
} from './quiniela'

export async function listRounds(): Promise<Round[]> {
  const { data, error } = await supabase
    .from('quiniela_rounds')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as Round[]
}

export async function createRound(title: string): Promise<Round> {
  const { data, error } = await supabase
    .from('quiniela_rounds')
    .insert({ title: title.trim(), code: generateRoundCode(), status: 'open' })
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data as Round
}

export async function setRoundStatus(roundId: string, status: 'open' | 'closed'): Promise<void> {
  const { error } = await supabase.from('quiniela_rounds').update({ status }).eq('id', roundId)
  if (error) throw new Error(error.message)
}

export async function deleteRound(roundId: string): Promise<void> {
  const { error } = await supabase.from('quiniela_rounds').delete().eq('id', roundId)
  if (error) throw new Error(error.message)
}

export async function loadRoundByCode(code: string): Promise<Round | null> {
  const { data, error } = await supabase
    .from('quiniela_rounds')
    .select('*')
    .eq('code', code.toUpperCase())
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Round | null) ?? null
}

export async function loadRound(id: string): Promise<Round | null> {
  const { data, error } = await supabase
    .from('quiniela_rounds')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Round | null) ?? null
}

export async function loadMatches(roundId: string): Promise<Match[]> {
  const { data, error } = await supabase
    .from('quiniela_matches')
    .select('*')
    .eq('round_id', roundId)
    .order('kickoff', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as Match[]
}

export async function addMatches(
  roundId: string,
  parsed: Array<{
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
    status: 'scheduled' | 'live' | 'finished'
    result: Pick | null
    league: string
  }>,
): Promise<number> {
  // Regla de 24 horas (Cesar, 2026-12-06): solo partidos con al menos 24 h
  // para disputarse. Los que ya terminaron, están en juego o empiezan muy
  // pronto se rechazan aquí (la UI ya los filtra para avisarle a Cesar
  // cuáles y por qué; esto es la segunda capa, por si llega uno inválido).
  const valid = parsed.filter((p) => canAddMatch(p.kickoff) && p.status === 'scheduled')
  if (valid.length === 0) return 0
  const rows = valid.map((p) => ({ ...p, round_id: roundId }))
  const { data, error } = await supabase
    .from('quiniela_matches')
    .upsert(rows, { onConflict: 'espn_event_id' })
    .select('id')
  if (error) throw new Error(error.message)
  return data?.length ?? 0
}

/**
 * Agrega un partido a mano (Cesar, 2026-12-06): para partidos de la semana
 * que no están en ESPN, sobre todo de "Otra" liga. Sin logos ni marcador:
 * solo equipos, fecha y hora, y la liga elegida. Requiere la migración 0006
 * (columna league); sin ella el insert falla por columna desconocida.
 */
export async function addManualMatch(
  roundId: string,
  input: { home_team: string; away_team: string; kickoff: string; league: string },
): Promise<Match> {
  // Regla de 24 horas (Cesar, 2026-12-06): el partido debe empezar al
  // menos 24 horas después de ahora; si no, se rechaza con el motivo en
  // palabras simples (la UI también lo valida antes de llamar aquí).
  const reason = addMatchRejectionReason(input.kickoff, 'scheduled')
  if (reason) throw new Error(reason)
  const { data, error } = await supabase
    .from('quiniela_matches')
    .insert({
      round_id: roundId,
      espn_event_id: null,
      home_team: input.home_team.trim(),
      away_team: input.away_team.trim(),
      home_short: null,
      away_short: null,
      home_logo_url: null,
      away_logo_url: null,
      kickoff: input.kickoff,
      home_score: null,
      away_score: null,
      status: 'scheduled',
      result: null,
      league: input.league,
    })
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data as Match
}

/**
 * Guarda el resultado a mano del organizador: solo el ganador
 * (Local/Empate/Visita) y si el partido terminó. No se guardan goles: los
 * puntos solo dependen del ganador. Si no se marca terminado, el resultado
 * se quita y el partido vuelve a programado. La sincronización con ESPN
 * sigue pudiendo actualizar el partido cuando tenga datos.
 */
export async function updateMatchResult(
  matchId: string,
  result: Pick | null,
  finished: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('quiniela_matches')
    .update(buildManualResult(result, finished))
    .eq('id', matchId)
  if (error) throw new Error(error.message)
}

export async function deleteMatch(matchId: string): Promise<void> {
  const { error } = await supabase.from('quiniela_matches').delete().eq('id', matchId)
  if (error) throw new Error(error.message)
}

export async function loadParticipants(roundId: string): Promise<Participant[]> {
  const { data, error } = await supabase
    .from('quiniela_participants')
    .select('*')
    .eq('round_id', roundId)
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []) as Participant[]
}

export async function loadPicks(roundId: string): Promise<PickRow[]> {
  const { data: participants, error: pError } = await supabase
    .from('quiniela_participants')
    .select('id')
    .eq('round_id', roundId)
  if (pError) throw new Error(pError.message)
  const ids = (participants ?? []).map((p) => p.id as string)
  if (ids.length === 0) return []
  const { data, error } = await supabase.from('quiniela_picks').select('*').in('participant_id', ids)
  if (error) throw new Error(error.message)
  return (data ?? []) as PickRow[]
}

/** Busca al participante por nombre (sin distinguir mayúsculas) o lo crea. */
export async function findOrCreateParticipant(
  roundId: string,
  name: string,
): Promise<Participant> {
  const clean = name.trim()
  const { data: existing } = await supabase
    .from('quiniela_participants')
    .select('*')
    .eq('round_id', roundId)
    .ilike('name', clean)
    .maybeSingle()
  if (existing) return existing as Participant
  const { data, error } = await supabase
    .from('quiniela_participants')
    .insert({ round_id: roundId, name: clean })
    .select()
    .single()
  if (error) {
    // Otro dispositivo lo creó al mismo tiempo: reintentar la lectura.
    const { data: retry } = await supabase
      .from('quiniela_participants')
      .select('*')
      .eq('round_id', roundId)
      .ilike('name', clean)
      .maybeSingle()
    if (retry) return retry as Participant
    throw new Error(error.message)
  }
  return data as Participant
}

export async function savePick(participantId: string, matchId: string, pick: Pick): Promise<void> {
  const { error } = await supabase
    .from('quiniela_picks')
    .upsert({ participant_id: participantId, match_id: matchId, pick }, { onConflict: 'participant_id,match_id' })
  if (error) throw new Error(error.message)
}

/**
 * Marca la quiniela como enviada (submitted_at = ahora). A partir de ahí el
 * participante ya no puede modificar ni sus pronósticos ni su nombre: los
 * triggers de la migración 0004 lo impiden en el servidor. Debe llamarse
 * DESPUÉS de guardar los pronósticos, porque el trigger bloquea cualquier
 * cambio en quiniela_picks una vez enviada. Requiere la 0004 aplicada: sin
 * ella, la columna submitted_at no existe y esto falla.
 */
export async function submitQuiniela(participantId: string): Promise<Participant> {
  const { data, error } = await supabase
    .from('quiniela_participants')
    .update({ submitted_at: new Date().toISOString() })
    .eq('id', participantId)
    .select()
    .single()
  if (error) throw new Error(error.message)
  return data as Participant
}

/**
 * Confirma el pago de un participante (solo el admin con cuenta, Cesar).
 * Llama al RPC SECURITY DEFINER confirm_quiniela_payment de la migración
 * 0005: solo pone payment_status='confirmado', no toca nombre ni nada más.
 * Requiere la 0005 aplicada: sin ella, el RPC no existe y esto falla.
 */
export async function confirmPayment(participantId: string): Promise<Participant> {
  const { data, error } = await supabase.rpc('confirm_quiniela_payment', {
    participant_id: participantId,
  })
  if (error) throw new Error(error.message)
  return data as Participant
}

// ---- Pagos por confirmar (apartado central del organizador, Cesar 2026-12-06) ----
// Todos los participantes con pago pendiente de TODAS las quinielas, con su
// quiniela y sus pronósticos, para confirmarlos desde un solo lugar (incluida
// la quiniela del propio Cesar: él también aparece y puede confirmar su
// propio pago). Las uniones se hacen en el cliente con 3 consultas simples
// (quinielas, participantes pendientes, pronósticos y partidos) en vez de un
// embed de Supabase: así no depende de que exista la llave foránea
// participants.round_id → quiniela_rounds en la BD (esta base ya tuvo
// diseños distintos y no se asume nada de su esquema).

export interface PendingPayment {
  participant: Participant
  round: Round
  matches: Match[]
  picks: PickRow[]
}

/** Pagos pendientes de todas las quinielas, con quiniela, partidos y pronósticos. */
export async function loadPendingPayments(): Promise<PendingPayment[]> {
  const rounds = await listRounds()
  const byRound = new Map(rounds.map((r) => [r.id, r]))
  const { data, error } = await supabase
    .from('quiniela_participants')
    .select('*')
    .eq('payment_status', 'pendiente')
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  const pending = (data ?? []) as Participant[]
  if (pending.length === 0) return []
  const ids = pending.map((p) => p.id)
  const roundIds = [...new Set(pending.map((p) => p.round_id))]
  const [picksRes, matchesRes] = await Promise.all([
    supabase.from('quiniela_picks').select('*').in('participant_id', ids),
    supabase
      .from('quiniela_matches')
      .select('*')
      .in('round_id', roundIds)
      .order('kickoff', { ascending: true }),
  ])
  if (picksRes.error) throw new Error(picksRes.error.message)
  if (matchesRes.error) throw new Error(matchesRes.error.message)
  const picks = (picksRes.data ?? []) as PickRow[]
  const matches = (matchesRes.data ?? []) as Match[]
  return pending
    .filter((p) => byRound.has(p.round_id))
    .map((p) => ({
      participant: p,
      round: byRound.get(p.round_id)!,
      matches: matches.filter((m) => m.round_id === p.round_id),
      picks: picks.filter((k) => k.participant_id === p.id),
    }))
}

export interface ConfirmedPayment {
  participant: Participant
  round: Round
}

/** Pagos ya confirmados, solo de referencia (nombre y quiniela, con ✓). */
export async function loadConfirmedPayments(): Promise<ConfirmedPayment[]> {
  const rounds = await listRounds()
  const byRound = new Map(rounds.map((r) => [r.id, r]))
  const { data, error } = await supabase
    .from('quiniela_participants')
    .select('*')
    .eq('payment_status', 'confirmado')
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Participant[])
    .filter((p) => byRound.has(p.round_id))
    .map((p) => ({ participant: p, round: byRound.get(p.round_id)! }))
}

/** Cuántos pagos pendientes hay en total (para el contador del menú lateral). */
export async function countPendingPayments(): Promise<number> {
  const { count, error } = await supabase
    .from('quiniela_participants')
    .select('*', { count: 'exact', head: true })
    .eq('payment_status', 'pendiente')
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Cuántas quinielas ya enviadas hay en total (para el contador del menú lateral). */
export async function countSubmittedQuinielas(): Promise<number> {
  const { count, error } = await supabase
    .from('quiniela_participants')
    .select('*', { count: 'exact', head: true })
    .not('submitted_at', 'is', null)
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Participantes por jornada: conteo real por round_id (se muestra en las filas de Quinielas). */
export async function loadParticipantCounts(): Promise<Map<string, number>> {
  const { data, error } = await supabase.from('quiniela_participants').select('round_id')
  if (error) throw new Error(error.message)
  const counts = new Map<string, number>()
  for (const row of (data ?? []) as Array<{ round_id: string }>) {
    counts.set(row.round_id, (counts.get(row.round_id) ?? 0) + 1)
  }
  return counts
}

// ---- Quinielas registradas (apartado del organizador, Cesar 2026-12-06) ----
// TODAS las quinielas YA ENVIADAS de cada participante, de TODAS las
// quinielas, para que el organizador vea la quiniela completa tal como se
// envió (partidos con pronósticos, estado y puntos). Solo lectura. Mismo
// patrón que loadPendingPayments: consultas simples unidas en el cliente
// (quinielas, participantes enviados, pronósticos + partidos, y todos los
// participantes de esas quinielas para calcular el bote), sin embed de
// Supabase.

export interface SubmittedQuiniela {
  participant: Participant
  round: Round
  matches: Match[]
  picks: PickRow[]
  /** Bote de la quiniela (solo pagos confirmados; los pendientes se informan). */
  pot: PotSummary
}

/** Quinielas ya enviadas de todas las quinielas, con quiniela, partidos, pronósticos y bote. */
export async function loadSubmittedQuinielas(): Promise<SubmittedQuiniela[]> {
  const rounds = await listRounds()
  const byRound = new Map(rounds.map((r) => [r.id, r]))
  const { data, error } = await supabase
    .from('quiniela_participants')
    .select('*')
    .not('submitted_at', 'is', null)
    .order('name', { ascending: true })
  if (error) throw new Error(error.message)
  const submitted = (data ?? []) as Participant[]
  if (submitted.length === 0) return []
  const ids = submitted.map((p) => p.id)
  const roundIds = [...new Set(submitted.map((p) => p.round_id))]
  const [picksRes, matchesRes, allParticipantsRes] = await Promise.all([
    supabase.from('quiniela_picks').select('*').in('participant_id', ids),
    supabase
      .from('quiniela_matches')
      .select('*')
      .in('round_id', roundIds)
      .order('kickoff', { ascending: true }),
    supabase.from('quiniela_participants').select('*').in('round_id', roundIds),
  ])
  if (picksRes.error) throw new Error(picksRes.error.message)
  if (matchesRes.error) throw new Error(matchesRes.error.message)
  if (allParticipantsRes.error) throw new Error(allParticipantsRes.error.message)
  const picks = (picksRes.data ?? []) as PickRow[]
  const matches = (matchesRes.data ?? []) as Match[]
  const allParticipants = (allParticipantsRes.data ?? []) as Participant[]
  const potByRound = new Map<string, PotSummary>()
  for (const roundId of roundIds) {
    const ofRound = allParticipants.filter((p) => p.round_id === roundId)
    const paid = ofRound.filter(isPaid).length
    potByRound.set(roundId, potSummary(paid, ofRound.length - paid))
  }
  return submitted
    .filter((p) => byRound.has(p.round_id))
    .map((p) => ({
      participant: p,
      round: byRound.get(p.round_id)!,
      matches: matches.filter((m) => m.round_id === p.round_id),
      picks: picks.filter((k) => k.participant_id === p.id),
      pot: potByRound.get(p.round_id)!,
    }))
}

/** Intenta publicar la tabla con la Edge Function (Telegram). Devuelve null si no está desplegada. */
export async function publishViaEdgeFunction(
  roundId: string,
  matchId: string | null,
): Promise<{ sent: boolean; text: string; telegram: boolean } | null> {
  try {
    const { data, error } = await supabase.functions.invoke('quiniela-sync', {
      body: { action: 'publish', round_id: roundId, match_id: matchId },
    })
    if (error) return null
    return data as { sent: boolean; text: string; telegram: boolean }
  } catch {
    return null
  }
}

export async function recordPublication(
  roundId: string,
  matchId: string | null,
  channel: 'telegram' | 'whatsapp',
  text: string,
): Promise<void> {
  await supabase
    .from('quiniela_publications')
    .insert({ round_id: roundId, match_id: matchId, channel, text })
}
