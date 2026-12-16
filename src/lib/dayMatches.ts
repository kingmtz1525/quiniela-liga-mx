// Partidos del día en todas las ligas (Cesar, 2026-12-16): en Agregar
// partidos, además de buscar por una liga, se pueden traer TODOS los
// partidos de la fecha elegida en las ligas con ESPN (Liga MX, LaLiga,
// Premier League, Serie A, Bundesliga, Ligue 1 y MLS) y marcarlos de una
// vez, para armar una quiniela con diferentes ligas sin buscar 1 por 1.
// Este módulo es lógica pura (agrupar, selección por defecto, marcar /
// quitar todos, conteos y motivos de bloqueo); la consulta a ESPN vive
// en espn.ts y el guardado sigue siendo addMatches en data.ts. Las
// reglas no cambian: hasta 30 minutos antes del primer partido de la
// quiniela, y los ya empezados/terminados no se pueden agregar.
import {
  LEAGUES,
  addMatchRejectionReason,
  type EspnParsedMatch,
} from './quiniela'

export interface DayMatchGroup {
  league: string
  matches: EspnParsedMatch[]
}

/** Contexto de la quiniela contra el que se valida cada partido del día. */
export interface DayMatchContext {
  /** IDs de ESPN de los partidos que ya están en la quiniela. */
  existingEventIds: ReadonlySet<string>
  /** Inicios (ISO) de los partidos que ya están en la quiniela. */
  existingKickoffs: string[]
  now?: Date
}

/**
 * Agrupa los partidos por liga en el orden de LEAGUES (Liga MX primero),
 * cada grupo ordenado por hora de inicio. Las ligas sin partidos no
 * aparecen y un mismo partido repetido (mismo ID de ESPN) entra una
 * sola vez.
 */
export function groupMatchesByLeague(events: EspnParsedMatch[]): DayMatchGroup[] {
  const seen = new Set<string>()
  const byLeague = new Map<string, EspnParsedMatch[]>()
  for (const e of events) {
    if (seen.has(e.espn_event_id)) continue
    seen.add(e.espn_event_id)
    const list = byLeague.get(e.league) ?? []
    list.push(e)
    byLeague.set(e.league, list)
  }
  const order = new Map(LEAGUES.map((l, i) => [l.name, i]))
  return [...byLeague.entries()]
    .sort((a, b) => (order.get(a[0]) ?? LEAGUES.length) - (order.get(b[0]) ?? LEAGUES.length))
    .map(([league, matches]) => ({
      league,
      matches: [...matches].sort(
        (a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime(),
      ),
    }))
}

/**
 * Por qué un partido del día NO se puede agregar, en palabras simples
 * ('' si sí se puede): ya está en la quiniela, ya empezó/terminó o ya
 * pasó el límite de los 30 minutos antes del primer partido.
 */
export function dayMatchBlockReason(event: EspnParsedMatch, ctx: DayMatchContext): string {
  if (ctx.existingEventIds.has(event.espn_event_id)) return 'Ya está en la quiniela.'
  return addMatchRejectionReason(
    event.kickoff,
    event.status,
    ctx.existingKickoffs,
    ctx.now ?? new Date(),
  )
}

/** IDs de los partidos del día que sí se pueden agregar. */
export function addableDayMatchIds(
  events: EspnParsedMatch[],
  ctx: DayMatchContext,
): string[] {
  return events
    .filter((e) => dayMatchBlockReason(e, ctx) === '')
    .map((e) => e.espn_event_id)
}

/**
 * Selección por defecto al traer los partidos del día: marcados todos
 * los que sí se pueden agregar; los bloqueados quedan fuera.
 */
export function defaultDaySelection(
  events: EspnParsedMatch[],
  ctx: DayMatchContext,
): Set<string> {
  return new Set(addableDayMatchIds(events, ctx))
}

/**
 * "Marcar todos" (true) marca todos los que se pueden agregar — los
 * bloqueados nunca se marcan — y "Quitar todos" (false) deja la
 * selección vacía.
 */
export function setAllDaySelection(
  events: EspnParsedMatch[],
  ctx: DayMatchContext,
  selectAll: boolean,
): Set<string> {
  return selectAll ? defaultDaySelection(events, ctx) : new Set<string>()
}

/** Cuántos de los partidos del día están seleccionados. */
export function selectedDayMatchCount(
  events: EspnParsedMatch[],
  selected: ReadonlySet<string>,
): number {
  return events.filter((e) => selected.has(e.espn_event_id)).length
}
