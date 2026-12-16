// Sincronización con la API pública de ESPN (sin llave, gratis).
// GET https://site.api.espn.com/apis/site/v2/sports/soccer/<liga>/scoreboard
// Ligas (Cesar, 2026-12-06): mex.1 Liga MX, esp.1 LaLiga, eng.1 Premier
// League, ita.1 Serie A, ger.1 Bundesliga, fra.1 Ligue 1, usa.1 MLS.
// "Otra" no tiene slug y no se importa de ESPN: solo se captura a mano.
// Se consulta al abrir la app y con el botón "Sincronizar resultados ahora".
// Si ESPN falla o el navegador la bloquea, el admin puede poner el
// resultado a mano en la página de la ronda.
import { supabase } from './supabase'
import { invalidateAllRoundCaches } from './cache'
import {
  LEAGUES,
  espnSlugForLeague,
  leagueNameForSlug,
  leagueOf,
  parseEspnScoreboard,
  type EspnParsedMatch,
  type Match,
} from './quiniela'

function espnUrl(leagueSlug: string): string {
  return `https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueSlug}/scoreboard`
}

/** Slug válido de ESPN para el scoreboard (ej. mex.1, esp.1). */
function isValidEspnSlug(slug: string): boolean {
  return /^[a-z]+\.\d+$/.test(slug)
}

/**
 * Fecha para el parámetro `dates` de ESPN: YYYYMMDD sin guiones. Acepta
 * también YYYY-MM-DD (lo que devuelve <input type="date">) y lo convierte:
 * con guiones ESPN responde 400 (bug 2026-12-08: "Buscar partidos" con
 * fecha 12/12/2026 mandaba ?dates=2026-12-12). Si la fecha no es válida,
 * se rechaza antes de llamar a ESPN.
 */
export function espnDateParam(date: string): string {
  const digits = date.replaceAll('-', '')
  if (!/^\d{8}$/.test(digits)) throw new Error('La fecha no es válida.')
  return digits
}

export async function fetchScoreboard(leagueSlug: string, date?: string): Promise<EspnParsedMatch[]> {
  if (!isValidEspnSlug(leagueSlug)) throw new Error('La liga no tiene importación de ESPN.')
  const base = espnUrl(leagueSlug)
  const url = date === undefined ? base : `${base}?dates=${espnDateParam(date)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error('ESPN no respondió')
  const payload: unknown = await res.json()
  return parseEspnScoreboard(payload, leagueNameForSlug(leagueSlug))
}

export interface DayMatchesResult {
  /** Partidos de ese día en todas las ligas que sí cargaron. */
  events: EspnParsedMatch[]
  /** Nombres de las ligas que ESPN no pudo cargar (las demás sí). */
  failedLeagues: string[]
}

/**
 * Partidos del día en TODAS las ligas con ESPN (Cesar, 2026-12-16):
 * consulta en paralelo el scoreboard de cada liga soportada para la
 * fecha elegida ("Otra" no tiene ESPN y no entra). Si una liga falla,
 * las demás siguen y se devuelve cuáles no cargaron para avisarle a
 * Cesar; solo falla todo si ninguna liga responde.
 */
export async function fetchDayMatchesAllLeagues(date: string): Promise<DayMatchesResult> {
  const leagues = LEAGUES.filter(
    (l): l is { name: string; espnSlug: string } => l.espnSlug !== null,
  )
  const settled = await Promise.allSettled(
    leagues.map((l) => fetchScoreboard(l.espnSlug, date)),
  )
  const events: EspnParsedMatch[] = []
  const failedLeagues: string[] = []
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') events.push(...result.value)
    else failedLeagues.push(leagues[i].name)
  })
  if (failedLeagues.length === leagues.length) {
    throw new Error('ESPN no respondió')
  }
  return { events, failedLeagues }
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

/**
 * Actualización lista para quiniela_matches, campo por campo con SOLO
 * columnas reales. El objeto de ESPN trae `clock` (minuto en vivo, solo
 * overlay en memoria) y esparcirlo en el update rompería la
 * sincronización igual que rompió el insert de addMatches (2026-12-12).
 */
export function buildEspnMatchUpdate(fresh: EspnParsedMatch) {
  return {
    kickoff: fresh.kickoff,
    home_score: fresh.home_score,
    away_score: fresh.away_score,
    status: fresh.status,
    result: fresh.result,
  }
}

export interface SyncResult {
  updated: number
  newlyFinished: Match[]
  failedDates: string[]
  /** No había nada que sincronizar: sin partidos, o todos de liga "Otra"
   * (sin ESPN). En ese caso no se llamó a ESPN. */
  nothingToSync: boolean
}

/**
 * Sincroniza una ronda: para cada (liga, fecha) con partidos sin terminar
 * (más hoy, por cada liga que tenga partidos en la ronda), trae el
 * scoreboard de ESPN de esa liga y actualiza marcador/status/resultado.
 * Los partidos de "Otra" no tienen slug de ESPN y no se sincronizan: su
 * resultado se pone a mano. Devuelve los partidos que recién terminaron,
 * para publicar la tabla.
 */
export async function syncRound(roundId: string): Promise<SyncResult> {
  const { data, error } = await supabase
    .from('quiniela_matches')
    .select('*')
    .eq('round_id', roundId)
  if (error) throw new Error(error.message)
  const matches = (data ?? []) as Match[]

  // (liga, fecha) a consultar: fechas de los partidos sin terminar de cada
  // liga con ESPN, más hoy por cada liga presente en la ronda.
  const wanted = new Map<string, Set<string>>()
  const addWanted = (leagueSlug: string, date: string) => {
    const dates = wanted.get(leagueSlug) ?? new Set<string>()
    dates.add(date)
    wanted.set(leagueSlug, dates)
  }
  for (const m of matches) {
    const slug = espnSlugForLeague(leagueOf(m))
    if (!slug) continue
    if (m.status !== 'finished') addWanted(slug, dateKeyForMatch(m.kickoff))
  }
  const today = dateKeyForMatch(new Date().toISOString())
  for (const m of matches) {
    const slug = espnSlugForLeague(leagueOf(m))
    if (slug) addWanted(slug, today)
  }

  // Sin nada que sincronizar (sin partidos, o todos de "Otra" sin ESPN),
  // no se llama a ESPN: antes se intentaba consultar y fallaba.
  if (wanted.size === 0) {
    return { updated: 0, newlyFinished: [], failedDates: [], nothingToSync: true }
  }

  const failedDates: string[] = []
  const byEvent = new Map<string, EspnParsedMatch>()
  for (const [slug, dates] of wanted) {
    for (const date of dates) {
      try {
        const parsed = await fetchScoreboard(slug, date)
        for (const p of parsed) byEvent.set(p.espn_event_id, p)
      } catch {
        failedDates.push(`${slug}:${date}`)
      }
    }
  }

  let updated = 0
  const newlyFinished: Match[] = []
  for (const m of matches) {
    if (!m.espn_event_id) continue
    const fresh = byEvent.get(m.espn_event_id)
    if (!fresh) continue
    // El kickoff también se sincroniza: si ESPN reprograma el partido,
    // sin esto la quiniela seguía cerrando el pronóstico a la hora vieja.
    const changed =
      fresh.status !== m.status ||
      fresh.home_score !== m.home_score ||
      fresh.away_score !== m.away_score ||
      fresh.result !== m.result ||
      new Date(fresh.kickoff).getTime() !== new Date(m.kickoff).getTime()
    if (!changed) continue
    const { error: updateError } = await supabase
      .from('quiniela_matches')
      .update(buildEspnMatchUpdate(fresh))
      .eq('id', m.id)
    if (updateError) throw new Error(updateError.message)
    updated += 1
    if (fresh.status === 'finished' && m.status !== 'finished') {
      newlyFinished.push({ ...m, ...fresh })
    }
  }
  // Marcadores/estados nuevos: la Tabla cacheada ya no vale.
  if (updated > 0) invalidateAllRoundCaches()
  return { updated, newlyFinished, failedDates, nothingToSync: false }
}

/**
 * Marcadores en vivo desde ESPN SIN escribir en la BD: trae el
 * scoreboard de cada (liga, fecha) con partidos que ya empezaron y no
 * han terminado, para el overlay de la Tabla en vivo. La persistencia
 * del resultado oficial sigue siendo syncRound. Si ESPN falla en una
 * fecha, esa fecha se salta (la Tabla conserva lo último visible).
 */
export async function fetchLiveOverlay(matches: Match[]): Promise<EspnParsedMatch[]> {
  const wanted = new Map<string, Set<string>>()
  for (const m of matches) {
    if (!m.espn_event_id || m.status === 'finished') continue
    const slug = espnSlugForLeague(leagueOf(m))
    if (!slug) continue
    const dates = wanted.get(slug) ?? new Set<string>()
    dates.add(dateKeyForMatch(m.kickoff))
    wanted.set(slug, dates)
  }
  const byEvent = new Map<string, EspnParsedMatch>()
  for (const [slug, dates] of wanted) {
    for (const date of dates) {
      try {
        const parsed = await fetchScoreboard(slug, date)
        for (const p of parsed) byEvent.set(p.espn_event_id, p)
      } catch {
        // Sin red o ESPN caído: se conserva el marcador anterior.
      }
    }
  }
  return [...byEvent.values()]
}
