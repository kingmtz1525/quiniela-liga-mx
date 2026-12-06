// Sincronización con la API pública de ESPN (sin llave, gratis).
// GET https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard
// Se consulta al abrir la app y con el botón "Sincronizar resultados ahora".
// Si ESPN falla o el navegador la bloquea, el admin puede poner el
// resultado a mano en la página de la ronda.
import { supabase } from './supabase'
import { parseEspnScoreboard, type EspnParsedMatch, type Match } from './quiniela'

const ESPN_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard'

export async function fetchScoreboard(date?: string): Promise<EspnParsedMatch[]> {
  const url = date ? `${ESPN_URL}?dates=${date}` : ESPN_URL
  const res = await fetch(url)
  if (!res.ok) throw new Error(`ESPN respondió ${res.status}`)
  const payload: unknown = await res.json()
  return parseEspnScoreboard(payload)
}

/** Fecha YYYYMMDD en la zona de México, para pedirle a ESPN el día del partido. */
export function dateKeyForMatch(isoKickoff: string): string {
  const d = new Date(isoKickoff)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
  return parts.replaceAll('-', '')
}

export interface SyncResult {
  updated: number
  newlyFinished: Match[]
  failedDates: string[]
}

/**
 * Sincroniza una ronda: para cada fecha con partidos sin terminar (más hoy),
 * trae el scoreboard de ESPN y actualiza marcador/status/resultado.
 * Devuelve los partidos que recién terminaron, para publicar la tabla.
 */
export async function syncRound(roundId: string): Promise<SyncResult> {
  const { data, error } = await supabase
    .from('quiniela_matches')
    .select('*')
    .eq('round_id', roundId)
  if (error) throw new Error(error.message)
  const matches = (data ?? []) as Match[]

  const dates = new Set<string>()
  for (const m of matches) {
    if (m.status !== 'finished') dates.add(dateKeyForMatch(m.kickoff))
  }
  const today = dateKeyForMatch(new Date().toISOString())
  dates.add(today)

  const failedDates: string[] = []
  const byEvent = new Map<string, EspnParsedMatch>()
  for (const date of dates) {
    try {
      const parsed = await fetchScoreboard(date)
      for (const p of parsed) byEvent.set(p.espn_event_id, p)
    } catch {
      failedDates.push(date)
    }
  }

  let updated = 0
  const newlyFinished: Match[] = []
  for (const m of matches) {
    if (!m.espn_event_id) continue
    const fresh = byEvent.get(m.espn_event_id)
    if (!fresh) continue
    const changed =
      fresh.status !== m.status ||
      fresh.home_score !== m.home_score ||
      fresh.away_score !== m.away_score ||
      fresh.result !== m.result
    if (!changed) continue
    const { error: updateError } = await supabase
      .from('quiniela_matches')
      .update({
        home_score: fresh.home_score,
        away_score: fresh.away_score,
        status: fresh.status,
        result: fresh.result,
      })
      .eq('id', m.id)
    if (updateError) throw new Error(updateError.message)
    updated += 1
    if (fresh.status === 'finished' && m.status !== 'finished') {
      newlyFinished.push({ ...m, ...fresh })
    }
  }
  return { updated, newlyFinished, failedDates }
}
