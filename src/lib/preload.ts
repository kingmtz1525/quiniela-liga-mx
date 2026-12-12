// Precarga en segundo plano (receta de rapidez del POS, 2026-12-09):
// tras el primer pintado, en idle con requestIdleCallback (con fallback
// a setTimeout), se precargan los datos más usados: la lista de
// jornadas del admin y los datos de la jornada que abre Posiciones
// (la abierta más reciente; sin abiertas, la más reciente en general):
// partidos, participantes y pronósticos para Posiciones / "Ver como
// participante". La caché en sí (sessionStorage, TTL 60 s, guardado e
// invalidación tras escribir) vive en cache.ts; aquí solo se calienta.
import {
  listRounds,
  loadMatches,
  loadParticipantCounts,
  loadParticipants,
  loadPicks,
  loadRoundByCode,
} from './data'
import {
  storeAdminCache,
  storeRoundCache,
  takeAdminCache,
  takeRoundCache,
} from './cache'
import { roundForPosiciones } from './quiniela'

export { takeAdminCache, takeRoundCache } from './cache'
export type { AdminCacheData, RoundCacheData } from './cache'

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
    storeAdminCache(rounds, counts)
  } catch {
    // Si falla, la pantalla carga los datos igual al abrirse.
  }
}

/** Calienta la caché de una jornada por su código (vista del participante). */
export async function warmRoundCache(code: string): Promise<void> {
  if (takeRoundCache(code)) return
  try {
    const round = await loadRoundByCode(code)
    if (!round) return
    const [matches, participants, picks] = await Promise.all([
      loadMatches(round.id),
      loadParticipants(round.id),
      loadPicks(round.id),
    ])
    storeRoundCache(code, { round, matches, participants, picks })
  } catch {
    // Si falla, la pantalla carga los datos igual al abrirse.
  }
}

/**
 * Precarga en segundo plano para el admin: lista de jornadas y, si hay
 * alguna, los datos de la que abre Posiciones (la abierta más reciente;
 * sin abiertas, la más reciente en general). No bloquea el primer
 * pintado.
 */
export function scheduleAdminPreload(): () => void {
  return scheduleIdle(() => {
    void warmAdminCache().then(() => {
      const cached = takeAdminCache()
      const target = cached ? roundForPosiciones(cached.rounds) : null
      if (target) void warmRoundCache(target.code)
    })
  })
}
