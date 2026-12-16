// Tests de la sincronización con ESPN (espn.ts): el 400 de 2026-12-08,
// el caso sin partidos y los partidos de liga "Otra".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockFrom, mockSupabase } = vi.hoisted(() => {
  const mockFrom = vi.fn()
  return { mockFrom, mockSupabase: { from: mockFrom } }
})

vi.mock('./supabase', () => ({ supabase: mockSupabase }))

import { espnDateParam, fetchDayMatchesAllLeagues, fetchScoreboard, syncRound } from './espn'
import type { Match } from './quiniela'

function match(partial: Partial<Match> & { id: string }): Match {
  return {
    round_id: 'r1',
    espn_event_id: null,
    home_team: 'Real Madrid',
    away_team: 'Barcelona',
    home_short: 'RMA',
    away_short: 'BAR',
    home_logo_url: null,
    away_logo_url: null,
    kickoff: '2026-12-12T20:00:00Z',
    home_score: null,
    away_score: null,
    status: 'scheduled',
    result: null,
    league: 'LaLiga',
    ...partial,
  }
}

/** Supabase simulado: select devuelve los partidos dados; update no falla. */
function mockMatches(matches: Match[]) {
  mockFrom.mockReturnValue({
    select: () => ({
      eq: async () => ({ data: matches, error: null }),
    }),
    update: () => ({
      eq: async () => ({ error: null }),
    }),
  })
}

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ events: [] }) })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('espnDateParam', () => {
  it('convierte YYYY-MM-DD a YYYYMMDD (lo que devuelve <input type="date">)', () => {
    expect(espnDateParam('2026-12-12')).toBe('20261212')
  })

  it('deja pasar YYYYMMDD tal cual', () => {
    expect(espnDateParam('20261212')).toBe('20261212')
  })

  it('rechaza fechas que no son YYYY-MM-DD ni YYYYMMDD', () => {
    expect(() => espnDateParam('no-es-fecha')).toThrow()
    expect(() => espnDateParam('')).toThrow()
    expect(() => espnDateParam('12/12/2026')).toThrow()
    expect(() => espnDateParam('2026-1-2')).toThrow()
  })
})

describe('fetchScoreboard', () => {
  it('manda la fecha sin guiones (regression del 400 de 2026-12-08)', async () => {
    await fetchScoreboard('esp.1', '2026-12-12')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard?dates=20261212',
    )
  })

  it('sin fecha no agrega el parámetro dates', async () => {
    await fetchScoreboard('mex.1')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard',
    )
  })

  it('con fecha inválida no llama a ESPN', async () => {
    await expect(fetchScoreboard('esp.1', 'no-es-fecha')).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('con slug inválido o vacío no llama a ESPN', async () => {
    await expect(fetchScoreboard('', '20261212')).rejects.toThrow()
    await expect(fetchScoreboard('otra', '20261212')).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('si ESPN falla, el error es en palabras simples (sin código técnico)', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    await expect(fetchScoreboard('esp.1', '20261212')).rejects.toThrow('ESPN no respondió')
  })
})

describe('syncRound', () => {
  it('sin partidos no llama a ESPN y avisa que no hay nada que sincronizar', async () => {
    mockMatches([])
    const res = await syncRound('r1')
    expect(res.nothingToSync).toBe(true)
    expect(res.updated).toBe(0)
    expect(res.newlyFinished).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('solo con partidos de liga "Otra" no llama a ESPN', async () => {
    mockMatches([match({ id: 'm1', league: 'Otra' })])
    const res = await syncRound('r1')
    expect(res.nothingToSync).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('con un partido de Liga MX sí consulta ESPN por su fecha', async () => {
    mockMatches([
      match({ id: 'm1', league: 'Liga MX', espn_event_id: '800001', kickoff: '2026-12-12T20:00:00Z' }),
    ])
    const res = await syncRound('r1')
    expect(res.nothingToSync).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard?dates=20261212',
    )
  })
  it('si ESPN reprograma el inicio, sincroniza el kickoff nuevo', async () => {
    const update = vi.fn(() => ({ eq: async () => ({ error: null }) }))
    mockFrom.mockReturnValue({
      select: () => ({
        eq: async () => ({
          data: [
            match({
              id: 'm1',
              league: 'Liga MX',
              espn_event_id: '800001',
              kickoff: '2026-12-12T20:00:00Z',
              home_score: 0,
              away_score: 0,
            }),
          ],
          error: null,
        }),
      }),
      update,
    })
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [
          {
            id: '800001',
            date: '2026-12-13T20:00:00Z',
            competitions: [
              {
                status: { type: { state: 'pre', completed: false } },
                competitors: [
                  { homeAway: 'home', score: '0', team: { displayName: 'América' } },
                  { homeAway: 'away', score: '0', team: { displayName: 'Chivas' } },
                ],
              },
            ],
          },
        ],
      }),
    })
    const res = await syncRound('r1')
    expect(res.updated).toBe(1)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ kickoff: '2026-12-13T20:00:00Z' }),
    )
  })

  it('regresión 2026-12-12: sincronizar un partido en vivo no guarda clock', async () => {
    // ESPN trae el minuto (displayClock) y el parseo lo deja en
    // `clock`, pero quiniela_matches no tiene esa columna: el update
    // debe llevar solo columnas reales o PostgREST lo rechaza.
    const update = vi.fn((_payload: Record<string, unknown>) => ({
      eq: async () => ({ error: null }),
    }))
    mockFrom.mockReturnValue({
      select: () => ({
        eq: async () => ({
          data: [
            match({
              id: 'm1',
              league: 'Liga MX',
              espn_event_id: '800001',
              kickoff: '2026-12-12T20:00:00Z',
            }),
          ],
          error: null,
        }),
      }),
      update,
    })
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [
          {
            id: '800001',
            date: '2026-12-12T20:00:00Z',
            competitions: [
              {
                status: {
                  displayClock: "67'",
                  type: { state: 'in', completed: false },
                },
                competitors: [
                  { homeAway: 'home', score: '1', team: { displayName: 'América' } },
                  { homeAway: 'away', score: '0', team: { displayName: 'Chivas' } },
                ],
              },
            ],
          },
        ],
      }),
    })
    const res = await syncRound('r1')
    expect(res.updated).toBe(1)
    const payload = update.mock.calls[0][0]
    expect(payload).not.toHaveProperty('clock')
    expect(payload).toEqual({
      kickoff: '2026-12-12T20:00:00Z',
      home_score: 1,
      away_score: 0,
      status: 'live',
      result: null,
    })
  })
})

describe('fetchDayMatchesAllLeagues: partidos del día en todas las ligas', () => {
  const payloadWithEvent = (id: string) => ({
    events: [
      {
        id,
        date: '2026-12-19T20:00:00Z',
        competitions: [
          {
            status: { type: { state: 'pre', completed: false } },
            competitors: [
              { homeAway: 'home', team: { displayName: 'Local', abbreviation: 'LOC' } },
              { homeAway: 'away', team: { displayName: 'Visita', abbreviation: 'VIS' } },
            ],
          },
        ],
      },
    ],
  })

  it('consulta las 7 ligas con ESPN para la fecha y junta los partidos con su liga', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const slug = url.split('/soccer/')[1].split('/')[0]
      return { ok: true, json: async () => payloadWithEvent(`ev-${slug}`) }
    })
    const { events, failedLeagues } = await fetchDayMatchesAllLeagues('2026-12-19')
    expect(fetchMock).toHaveBeenCalledTimes(7)
    for (const slug of ['mex.1', 'esp.1', 'eng.1', 'ita.1', 'ger.1', 'fra.1', 'usa.1']) {
      expect(fetchMock).toHaveBeenCalledWith(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=20261219`,
      )
    }
    expect(failedLeagues).toEqual([])
    expect(events).toHaveLength(7)
    expect(events.map((e) => e.league)).toEqual([
      'Liga MX',
      'LaLiga',
      'Premier League',
      'Serie A',
      'Bundesliga',
      'Ligue 1',
      'MLS',
    ])
  })

  it('si una liga falla, las demás siguen y se avisa cuál no cargó', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/ita.1/')) return { ok: false, status: 500, json: async () => ({}) }
      const slug = url.split('/soccer/')[1].split('/')[0]
      return { ok: true, json: async () => payloadWithEvent(`ev-${slug}`) }
    })
    const { events, failedLeagues } = await fetchDayMatchesAllLeagues('2026-12-19')
    expect(failedLeagues).toEqual(['Serie A'])
    expect(events).toHaveLength(6)
    expect(events.some((e) => e.league === 'Serie A')).toBe(false)
  })

  it('un día sin partidos en ninguna liga devuelve vacío, sin fallas', async () => {
    const { events, failedLeagues } = await fetchDayMatchesAllLeagues('2026-12-19')
    expect(events).toEqual([])
    expect(failedLeagues).toEqual([])
  })

  it('solo falla todo si ninguna liga responde', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    await expect(fetchDayMatchesAllLeagues('2026-12-19')).rejects.toThrow('ESPN no respondió')
  })
})
