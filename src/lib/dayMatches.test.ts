// Tests de partidos del día en todas las ligas (Cesar, 2026-12-16):
// agrupar por liga, selección por defecto, marcar/quitar todos,
// conteos y motivos de bloqueo (ya está, ya empezó/terminó, regla de
// los 30 minutos antes del primer partido).
import { describe, expect, it } from 'vitest'
import {
  addableDayMatchIds,
  dayMatchBlockReason,
  defaultDaySelection,
  groupMatchesByLeague,
  selectedDayMatchCount,
  setAllDaySelection,
  type DayMatchContext,
} from './dayMatches'
import type { EspnParsedMatch } from './quiniela'

// "Ahora" fijo: sábado 2026-12-19 12:00 UTC.
const NOW = new Date('2026-12-19T12:00:00Z')

function event(partial: Partial<EspnParsedMatch> & { espn_event_id: string }): EspnParsedMatch {
  return {
    home_team: 'Local',
    away_team: 'Visita',
    home_short: null,
    away_short: null,
    home_logo_url: null,
    away_logo_url: null,
    kickoff: '2026-12-19T20:00:00Z',
    home_score: null,
    away_score: null,
    status: 'scheduled',
    result: null,
    clock: null,
    league: 'Liga MX',
    ...partial,
  }
}

function ctx(partial: Partial<DayMatchContext> = {}): DayMatchContext {
  return { existingEventIds: new Set(), existingKickoffs: [], now: NOW, ...partial }
}

describe('groupMatchesByLeague: agrupar los partidos del día por liga', () => {
  it('agrupa en el orden de las ligas (Liga MX primero) y ordena por hora', () => {
    const groups = groupMatchesByLeague([
      event({ espn_event_id: 'e2', league: 'LaLiga', kickoff: '2026-12-19T21:00:00Z' }),
      event({ espn_event_id: 'm2', league: 'Liga MX', kickoff: '2026-12-19T23:00:00Z' }),
      event({ espn_event_id: 'e1', league: 'LaLiga', kickoff: '2026-12-19T18:00:00Z' }),
      event({ espn_event_id: 'm1', league: 'Liga MX', kickoff: '2026-12-19T20:00:00Z' }),
      event({ espn_event_id: 'p1', league: 'Premier League', kickoff: '2026-12-19T17:30:00Z' }),
    ])
    expect(groups.map((g) => g.league)).toEqual(['Liga MX', 'LaLiga', 'Premier League'])
    expect(groups[0].matches.map((m) => m.espn_event_id)).toEqual(['m1', 'm2'])
    expect(groups[1].matches.map((m) => m.espn_event_id)).toEqual(['e1', 'e2'])
  })

  it('las ligas sin partidos no aparecen y sin partidos no hay grupos', () => {
    expect(groupMatchesByLeague([])).toEqual([])
    const groups = groupMatchesByLeague([event({ espn_event_id: 's1', league: 'Serie A' })])
    expect(groups.map((g) => g.league)).toEqual(['Serie A'])
  })

  it('un mismo partido repetido entra una sola vez', () => {
    const groups = groupMatchesByLeague([
      event({ espn_event_id: 'x1', league: 'MLS' }),
      event({ espn_event_id: 'x1', league: 'MLS' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].matches).toHaveLength(1)
  })
})

describe('dayMatchBlockReason: por qué un partido del día no se puede agregar', () => {
  it('un partido programado a más de 30 minutos sí se puede (sin motivo)', () => {
    expect(dayMatchBlockReason(event({ espn_event_id: 'a' }), ctx())).toBe('')
  })

  it('ya está en la quiniela', () => {
    const c = ctx({ existingEventIds: new Set(['a']) })
    expect(dayMatchBlockReason(event({ espn_event_id: 'a' }), c)).toBe(
      'Ya está en la quiniela.',
    )
  })

  it('ya terminó o está en juego', () => {
    expect(
      dayMatchBlockReason(event({ espn_event_id: 'a', status: 'finished' }), ctx()),
    ).toBe('Este partido ya terminó.')
    expect(dayMatchBlockReason(event({ espn_event_id: 'b', status: 'live' }), ctx())).toBe(
      'Este partido ya está en juego.',
    )
  })

  it('ya empezó aunque ESPN lo siga marcando programado', () => {
    const e = event({ espn_event_id: 'a', kickoff: '2026-12-19T11:00:00Z' })
    expect(dayMatchBlockReason(e, ctx())).toBe('Este partido ya empezó.')
  })

  it('empieza en menos de 30 minutos (sería el primero de la quiniela)', () => {
    const e = event({ espn_event_id: 'a', kickoff: '2026-12-19T12:20:00Z' })
    expect(dayMatchBlockReason(e, ctx())).toBe('Este partido empieza en menos de 30 minutos.')
  })

  it('ya pasó el límite: el primer partido de la quiniela empieza en 20 minutos', () => {
    const c = ctx({ existingKickoffs: ['2026-12-19T12:20:00Z'] })
    const e = event({ espn_event_id: 'a', kickoff: '2026-12-20T20:00:00Z' })
    expect(dayMatchBlockReason(e, c)).toBe(
      'Ya no se pueden agregar partidos: solo hasta 30 minutos antes del primer partido de la quiniela.',
    )
  })
})

describe('selección de los partidos del día', () => {
  const events = [
    event({ espn_event_id: 'ok1', league: 'Liga MX', kickoff: '2026-12-19T20:00:00Z' }),
    event({ espn_event_id: 'ok2', league: 'LaLiga', kickoff: '2026-12-19T21:00:00Z' }),
    event({ espn_event_id: 'ya', league: 'Serie A', kickoff: '2026-12-19T19:00:00Z' }),
    event({ espn_event_id: 'fin', league: 'MLS', status: 'finished', kickoff: '2026-12-19T18:00:00Z' }),
    event({ espn_event_id: 'pronto', league: 'Bundesliga', kickoff: '2026-12-19T12:10:00Z' }),
  ]
  const c = ctx({ existingEventIds: new Set(['ya']) })

  it('addableDayMatchIds deja solo los que sí se pueden agregar', () => {
    expect(addableDayMatchIds(events, c)).toEqual(['ok1', 'ok2'])
  })

  it('por defecto quedan marcados todos los que sí se pueden agregar', () => {
    expect(defaultDaySelection(events, c)).toEqual(new Set(['ok1', 'ok2']))
  })

  it('Marcar todos marca los agregables (nunca los bloqueados) y Quitar todos vacía', () => {
    expect(setAllDaySelection(events, c, true)).toEqual(new Set(['ok1', 'ok2']))
    expect(setAllDaySelection(events, c, false)).toEqual(new Set())
  })

  it('el conteo de seleccionados solo cuenta partidos del día', () => {
    expect(selectedDayMatchCount(events, new Set(['ok1']))).toBe(1)
    expect(selectedDayMatchCount(events, new Set(['ok1', 'ok2', 'otro']))).toBe(2)
    expect(selectedDayMatchCount(events, new Set())).toBe(0)
  })
})
