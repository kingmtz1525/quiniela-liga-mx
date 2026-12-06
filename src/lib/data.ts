// Acceso a datos en Supabase (tablas quiniela_*). La app es de un grupo
// de amigos y el link es la puerta: los participantes no tienen cuenta,
// solo su nombre. El admin (Cesar) entra con su correo y contraseña.
import { supabase } from './supabase'
import {
  buildManualResult,
  generateRoundCode,
  type Match,
  type Participant,
  type Pick,
  type PickRow,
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
  }>,
): Promise<number> {
  const rows = parsed.map((p) => ({ ...p, round_id: roundId }))
  const { data, error } = await supabase
    .from('quiniela_matches')
    .upsert(rows, { onConflict: 'espn_event_id' })
    .select('id')
  if (error) throw new Error(error.message)
  return data?.length ?? 0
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
