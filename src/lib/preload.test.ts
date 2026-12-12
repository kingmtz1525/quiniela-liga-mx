import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  listRounds,
  loadMatches,
  loadParticipantCounts,
  loadParticipants,
  loadPicks,
  loadRoundByCode,
} from './data'
import {
  scheduleIdle,
  takeAdminCache,
  takeRoundCache,
  warmAdminCache,
  warmRoundCache,
} from './preload'
import {
  invalidateAdminCache,
  invalidateAllRoundCaches,
  invalidateRoundCache,
  storeAdminCache,
  storeRoundCache,
} from './cache'
import type { Round } from './quiniela'

vi.mock('./data', () => ({
  listRounds: vi.fn(),
  loadParticipantCounts: vi.fn(),
  loadRoundByCode: vi.fn(),
  loadMatches: vi.fn(),
  loadParticipants: vi.fn(),
  loadPicks: vi.fn(),
}))

const mockedListRounds = vi.mocked(listRounds)
const mockedLoadCounts = vi.mocked(loadParticipantCounts)
const mockedLoadRoundByCode = vi.mocked(loadRoundByCode)
const mockedLoadMatches = vi.mocked(loadMatches)
const mockedLoadParticipants = vi.mocked(loadParticipants)
const mockedLoadPicks = vi.mocked(loadPicks)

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
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-09T12:00:00Z'))
  // El entorno de tests es node (sin window): se pone un sessionStorage falso.
  ;(globalThis as unknown as { window: unknown }).window = {
    sessionStorage: fakeStorage,
  }
})

describe('scheduleIdle', () => {
  it('usa requestIdleCallback cuando existe y el cleanup lo cancela', () => {
    const requestIdleCallback = vi.fn(() => 7)
    const cancelIdleCallback = vi.fn()
    ;(globalThis.window as unknown as Record<string, unknown>).requestIdleCallback =
      requestIdleCallback
    ;(globalThis.window as unknown as Record<string, unknown>).cancelIdleCallback =
      cancelIdleCallback
    const cb = vi.fn()
    const cleanup = scheduleIdle(cb)
    expect(requestIdleCallback).toHaveBeenCalledWith(cb, { timeout: 3000 })
    cleanup()
    expect(cancelIdleCallback).toHaveBeenCalledWith(7)
  })

  it('sin requestIdleCallback cae a setTimeout', () => {
    const cb = vi.fn()
    scheduleIdle(cb)
    expect(cb).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1500)
    expect(cb).toHaveBeenCalledTimes(1)
  })
})

describe('caché del admin', () => {
  it('calienta y devuelve jornadas y conteos', async () => {
    mockedListRounds.mockResolvedValue([round])
    mockedLoadCounts.mockResolvedValue(new Map([['r1', 3]]))
    await warmAdminCache()
    const cached = takeAdminCache()
    expect(cached?.rounds).toEqual([round])
    expect(cached?.counts.get('r1')).toBe(3)
  })

  it('no vuelve a pedir datos si la caché está fresca', async () => {
    mockedListRounds.mockResolvedValue([round])
    mockedLoadCounts.mockResolvedValue(new Map())
    await warmAdminCache()
    await warmAdminCache()
    expect(mockedListRounds).toHaveBeenCalledTimes(1)
  })

  it('la caché caduca a los 60 segundos', async () => {
    mockedListRounds.mockResolvedValue([round])
    mockedLoadCounts.mockResolvedValue(new Map())
    await warmAdminCache()
    vi.advanceTimersByTime(61_000)
    expect(takeAdminCache()).toBeNull()
  })
})

describe('caché de una jornada', () => {
  it('calienta y devuelve ronda, partidos, participantes y pronósticos', async () => {
    mockedLoadRoundByCode.mockResolvedValue(round)
    mockedLoadMatches.mockResolvedValue([])
    mockedLoadParticipants.mockResolvedValue([])
    mockedLoadPicks.mockResolvedValue([])
    await warmRoundCache('abc123')
    const cached = takeRoundCache('ABC123')
    expect(cached?.round).toEqual(round)
    expect(cached?.matches).toEqual([])
  })

  it('código inexistente no deja caché', async () => {
    mockedLoadRoundByCode.mockResolvedValue(null)
    await warmRoundCache('NOPE12')
    expect(takeRoundCache('NOPE12')).toBeNull()
    expect(mockedLoadMatches).not.toHaveBeenCalled()
  })
})


describe('invalidación de caché tras escribir (auditoría 2026-12-12)', () => {
  it('storeAdminCache guarda datos frescos y renueva el TTL', () => {
    storeAdminCache([round], new Map([['r1', 1]]))
    vi.advanceTimersByTime(50_000)
    // Una lectura fresca posterior reemplaza lo cacheado y renueva.
    storeAdminCache([{ ...round, title: 'Nueva' }], new Map([['r1', 2]]))
    vi.advanceTimersByTime(50_000)
    const cached = takeAdminCache()
    expect(cached?.rounds[0].title).toBe('Nueva')
    expect(cached?.counts.get('r1')).toBe(2)
  })

  it('invalidateAdminCache borra la lista cacheada', () => {
    storeAdminCache([round], new Map())
    invalidateAdminCache()
    expect(takeAdminCache()).toBeNull()
  })

  it('invalidateRoundCache borra solo esa jornada', () => {
    const data = { round, matches: [], participants: [], picks: [] }
    storeRoundCache('ABC123', data)
    storeRoundCache('XYZ789', data)
    invalidateRoundCache('abc123')
    expect(takeRoundCache('ABC123')).toBeNull()
    expect(takeRoundCache('XYZ789')).not.toBeNull()
  })

  it('invalidateAllRoundCaches borra todas las jornadas y no toca el admin', () => {
    const data = { round, matches: [], participants: [], picks: [] }
    storeRoundCache('ABC123', data)
    storeRoundCache('XYZ789', data)
    storeAdminCache([round], new Map())
    invalidateAllRoundCaches()
    expect(takeRoundCache('ABC123')).toBeNull()
    expect(takeRoundCache('XYZ789')).toBeNull()
    expect(takeAdminCache()).not.toBeNull()
  })

  it('tras invalidar, warm vuelve a pedir datos frescos', async () => {
    mockedListRounds.mockResolvedValue([round])
    mockedLoadCounts.mockResolvedValue(new Map())
    await warmAdminCache()
    invalidateAdminCache()
    await warmAdminCache()
    expect(mockedListRounds).toHaveBeenCalledTimes(2)
  })
})
