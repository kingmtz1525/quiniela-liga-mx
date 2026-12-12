// Tests de escrituras de data.ts (auditoría funcional 2026-12-12):
// invalidación de caché tras escribir, no robar partidos de otra
// quiniela al importar de ESPN, reintento si el código choca y escape
// de comodines ILIKE al buscar participantes por nombre.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockFrom, mockRpc, mockSupabase } = vi.hoisted(() => {
  const mockFrom = vi.fn()
  const mockRpc = vi.fn()
  return { mockFrom, mockRpc, mockSupabase: { from: mockFrom, rpc: mockRpc } }
})

vi.mock('./supabase', () => ({ supabase: mockSupabase }))

import {
  addMatches,
  confirmPayment,
  createRound,
  deleteRound,
  findParticipant,
} from './data'
import {
  storeAdminCache,
  storeRoundCache,
  takeAdminCache,
  takeRoundCache,
} from './cache'
import type { EspnParsedMatch, Round } from './quiniela'

const store = new Map<string, string>()
const fakeStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, value)
  },
  removeItem: (key: string) => {
    store.delete(key)
  },
  clear: () => store.clear(),
  get length() {
    return store.size
  },
  key: (index: number) => [...store.keys()][index] ?? null,
}

const round = {
  id: 'r1',
  title: 'Final',
  code: 'ABC123',
  status: 'open',
  created_at: '2026-12-09T00:00:00Z',
} as Round

beforeEach(() => {
  store.clear()
  vi.clearAllMocks()
  ;(globalThis as unknown as { window: unknown }).window = {
    sessionStorage: fakeStorage,
  }
})

describe('invalidación de caché tras escribir', () => {
  it('confirmar un pago invalida la Tabla cacheada', async () => {
    storeRoundCache('ABC123', { round, matches: [], participants: [], picks: [] })
    mockRpc.mockResolvedValue({
      data: { id: 'p1', round_id: 'r1', name: 'Ana', payment_status: 'confirmado' },
      error: null,
    })
    await confirmPayment('p1')
    expect(takeRoundCache('ABC123')).toBeNull()
  })

  it('borrar una quiniela invalida admin y jornadas cacheadas', async () => {
    storeAdminCache([round], new Map())
    storeRoundCache('ABC123', { round, matches: [], participants: [], picks: [] })
    mockFrom.mockReturnValue({
      delete: () => ({ eq: async () => ({ error: null }) }),
    })
    await deleteRound('r1')
    expect(takeAdminCache()).toBeNull()
    expect(takeRoundCache('ABC123')).toBeNull()
  })

  it('crear una quiniela invalida la lista cacheada', async () => {
    storeAdminCache([], new Map())
    mockFrom.mockReturnValue({
      insert: () => ({
        select: () => ({ single: async () => ({ data: round, error: null }) }),
      }),
    })
    await createRound('Final')
    expect(takeAdminCache()).toBeNull()
  })
})

describe('createRound', () => {
  it('si el código choca, reintenta con otro en vez de fallar', async () => {
    const single = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'duplicate key value violates unique constraint' },
      })
      .mockResolvedValueOnce({ data: round, error: null })
    mockFrom.mockReturnValue({
      insert: () => ({ select: () => ({ single }) }),
    })
    const created = await createRound('Final')
    expect(created.code).toBe('ABC123')
    expect(single).toHaveBeenCalledTimes(2)
  })

  it('un error que no es de código duplicado no se reintenta', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'permission denied' },
    })
    mockFrom.mockReturnValue({
      insert: () => ({ select: () => ({ single }) }),
    })
    await expect(createRound('Final')).rejects.toThrow('permission denied')
    expect(single).toHaveBeenCalledTimes(1)
  })
})

describe('addMatches', () => {
  const future = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
  const parsed = (id: string) => ({
    espn_event_id: id,
    home_team: 'Local',
    away_team: 'Visita',
    home_short: null,
    away_short: null,
    home_logo_url: null,
    away_logo_url: null,
    kickoff: future,
    home_score: null,
    away_score: null,
    status: 'scheduled' as const,
    result: null,
    clock: null,
    league: 'Liga MX',
  })

  it('el mismo partido puede vivir en otra quiniela: aquí se inserta como fila propia', async () => {
    // Migración 0007: el único es (round_id, espn_event_id), no global.
    // La revisión de existentes se acota a esta quiniela: 'e-otra' ya
    // vive en otra quiniela, pero eso ya no bloquea agregarlo aquí (ni
    // se mueve de allá: es una fila nueva de esta quiniela).
    const insert = vi.fn((_rows: Array<{ espn_event_id: string; round_id: string }>) => ({
      select: async () => ({ data: [{ id: 'm-1' }, { id: 'm-2' }], error: null }),
    }))
    const eq = vi.fn((_col: string, _val: string) => ({
      in: async () => ({
        data: [{ espn_event_id: 'e-aqui' }],
        error: null,
      }),
    }))
    mockFrom
      .mockReturnValueOnce({ select: () => ({ eq }) })
      .mockReturnValueOnce({ insert })
    const res = await addMatches('r1', [parsed('e-otra'), parsed('e-aqui'), parsed('e-nuevo')])
    expect(eq).toHaveBeenCalledWith('round_id', 'r1')
    expect(res).toEqual({ added: 2, alreadyInRound: 1 })
    // Se insertan los que no están en ESTA quiniela, sin upsert.
    const rows = insert.mock.calls[0][0]
    expect(rows.map((r) => r.espn_event_id)).toEqual(['e-otra', 'e-nuevo'])
    expect(rows.every((r) => r.round_id === 'r1')).toBe(true)
  })

  it('regresión 2026-12-12: el insert no lleva clock ni campos ajenos a la tabla', async () => {
    // El objeto parseado de ESPN trae `clock` (minuto en vivo, solo
    // overlay en memoria). Al esparcirlo en el insert, PostgREST
    // rechazaba todo: "Could not find the 'clock' column of
    // 'quiniela_matches' in the schema cache". El payload debe llevar
    // SOLO columnas reales, aunque el objeto traiga campos extra.
    const insert = vi.fn((_rows: Array<Record<string, unknown>>) => ({
      select: async () => ({ data: [{ id: 'm-1' }], error: null }),
    }))
    mockFrom
      .mockReturnValueOnce({
        select: () => ({
          eq: () => ({ in: async () => ({ data: [], error: null }) }),
        }),
      })
      .mockReturnValueOnce({ insert })
    const conClock = {
      ...parsed('e-clock'),
      clock: "67'",
      provisional_points: 3,
    } as EspnParsedMatch
    const res = await addMatches('r1', [conClock])
    expect(res).toEqual({ added: 1, alreadyInRound: 0 })
    const row = insert.mock.calls[0][0][0]
    expect(row).not.toHaveProperty('clock')
    expect(row).not.toHaveProperty('provisional_points')
    expect(Object.keys(row).sort()).toEqual(
      [
        'away_logo_url',
        'away_score',
        'away_short',
        'away_team',
        'espn_event_id',
        'home_logo_url',
        'home_score',
        'home_short',
        'home_team',
        'kickoff',
        'league',
        'result',
        'round_id',
        'status',
      ].sort(),
    )
  })

  it('si todos ya están en esta quiniela, no inserta nada', async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          in: async () => ({
            data: [{ espn_event_id: 'e-aqui' }],
            error: null,
          }),
        }),
      }),
    })
    const res = await addMatches('r1', [parsed('e-aqui')])
    expect(res).toEqual({ added: 0, alreadyInRound: 1 })
    expect(mockFrom).toHaveBeenCalledTimes(1)
  })
})

describe('findParticipant', () => {
  it('escapa los comodines ILIKE del nombre', async () => {
    const ilike = vi.fn(() => ({ limit: async () => ({ data: [], error: null }) }))
    mockFrom.mockReturnValue({
      select: () => ({ eq: () => ({ ilike }) }),
    })
    await findParticipant('r1', 'Lu_s 100%')
    expect(ilike).toHaveBeenCalledWith('name', 'Lu\\_s 100\\%')
  })

  it('con duplicados viejos recupera el primero sin fallar', async () => {
    const rows = [
      { id: 'p1', round_id: 'r1', name: 'Ana' },
      { id: 'p2', round_id: 'r1', name: 'ANA' },
    ]
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({ ilike: () => ({ limit: async () => ({ data: rows, error: null }) }) }),
      }),
    })
    const found = await findParticipant('r1', 'ana')
    expect(found?.id).toBe('p1')
  })
})
