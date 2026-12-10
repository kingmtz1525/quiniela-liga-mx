// Precarga y caché de corta duración (receta de rapidez del POS, 2026-12-09):
// (2) tras el primer pintado, en segundo plano con requestIdleCallback
// (con fallback a setTimeout), se precargan los datos más usados: la lista
// de jornadas del admin y los datos de la jornada abierta más reciente
// (partidos, participantes, pronósticos) para la vista del participante.
// (3) Al volver a una pantalla no se vacía mientras se actualiza: la
// pantalla pinta de inmediato desde la caché y revalida en segundo plano.
// La caché vive en sessionStorage (no solo en memoria) porque la app
// navega entre admin y participante con recargas completas (<a> y
// location.href): en memoria se perdería al recargar. TTL corto (60 s)
// para no mostrar datos viejos; si la lectura fresca falla, se conserva
// lo último visible en vez de mostrar un error.
import {
  listRounds,
  loadMatches,
  loadParticipantCounts,
  loadParticipants,
  loadPicks,
  loadRoundByCode,
} from './data'
import {
  latestRound,
  type Match,
  type Participant,
  type PickRow,
  type Round,
} from './quiniela'

const TTL_MS = 60_000
const ADMIN_KEY = 'quiniela:cache:admin'
const ROUND_KEY_PREFIX = 'quiniela:cache:round:'

export type AdminCacheData = {
  rounds: Round[]
  counts: Array<[string, number]>
}

export type RoundCacheData = {
  round: Round
  matches: Match[]
  participants: Participant[]
  picks: PickRow[]
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null
    return window.sessionStorage
  } catch {
    return null
  }
}

function readCache<T>(key: string, now = Date.now()): T | null {
  const storage = getStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { at: number; data: T }
    if (typeof parsed.at !== 'number' || now - parsed.at > TTL_MS) return null
    return parsed.data
  } catch {
    return null
  }
}

function writeCache(key: string, data: unknown): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify({ at: Date.now(), data }))
  } catch {
    // Sin almacenamiento (modo privado, etc.): la pantalla carga igual.
  }
}

/** requestIdleCallback con fallback a setTimeout (receta del POS). */
export function scheduleIdle(callback: () => void): () => void {
  const w = (typeof window === 'undefined' ? undefined : window) as unknown as
    | {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
        cancelIdleCallback?: (id: number) => void
      }
    | undefined
  if (w && typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(callback, { timeout: 3000 })
    return () => {
      w.cancelIdleCallback?.(id)
    }
  }
  const t = setTimeout(callback, 1500)
  return () => clearTimeout(t)
}

/** Calienta la caché del admin (lista de jornadas + conteos). */
export async function warmAdminCache(): Promise<void> {
  if (takeAdminCache()) return
  try {
    const [rounds, counts] = await Promise.all([listRounds(), loadParticipantCounts()])
    writeCache(ADMIN_KEY, { rounds, counts: [...counts.entries()] } satisfies AdminCacheData)
  } catch {
    // Si falla, la pantalla carga los datos igual al abrirse.
  }
}

export function takeAdminCache(): { rounds: Round[]; counts: Map<string, number> } | null {
  const data = readCache<AdminCacheData>(ADMIN_KEY)
  if (!data) return null
  return { rounds: data.rounds, counts: new Map(data.counts) }
}

/** Calienta la caché de una jornada por su código (vista del participante). */
export async function warmRoundCache(code: string): Promise<void> {
  const key = ROUND_KEY_PREFIX + code.toUpperCase()
  if (readCache<RoundCacheData>(key)) return
  try {
    const round = await loadRoundByCode(code)
    if (!round) return
    const [matches, participants, picks] = await Promise.all([
      loadMatches(round.id),
      loadParticipants(round.id),
      loadPicks(round.id),
    ])
    writeCache(key, { round, matches, participants, picks } satisfies RoundCacheData)
  } catch {
    // Si falla, la pantalla carga los datos igual al abrirse.
  }
}

export function takeRoundCache(code: string): RoundCacheData | null {
  return readCache<RoundCacheData>(ROUND_KEY_PREFIX + code.toUpperCase())
}

/**
 * Precarga en segundo plano para el admin: lista de jornadas y, si hay
 * una jornada abierta, sus datos (la que abre Posiciones y "Ver como
 * participante"). No bloquea el primer pintado.
 */
export function scheduleAdminPreload(): () => void {
  return scheduleIdle(() => {
    void warmAdminCache().then(() => {
      const cached = takeAdminCache()
      const latest = cached ? latestRound(cached.rounds) : null
      if (latest && latest.status === 'open') void warmRoundCache(latest.code)
    })
  })
}
