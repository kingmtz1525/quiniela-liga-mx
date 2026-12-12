// Caché de corta duración en sessionStorage (receta de rapidez del POS,
// 2026-12-09): las pantallas pintan de inmediato desde la caché y
// revalidan en segundo plano. Vive en sessionStorage (no solo en
// memoria) porque la app navega entre admin y participante con recargas
// completas (<a> y location.href): en memoria se perdería al recargar.
// TTL corto (60 s) para no mostrar datos viejos.
//
// Auditoría funcional 2026-12-12: la caché NUNCA se actualizaba con los
// datos frescos ni se invalidaba tras escribir, así que tras confirmar
// un pago, enviar una quiniela, agregar/borrar un partido, poner un
// resultado a mano o crear/cerrar/borrar una quiniela, la siguiente
// pantalla repintaba los datos viejos (y si la revalidación fallaba,
// los viejos se quedaban como si fueran la verdad). Ahora:
//  - cada lectura fresca exitosa GUARDA su resultado en la caché
//    (storeAdminCache/storeRoundCache desde Home y QuinielaPage), y
//  - cada escritura en data.ts/espn.ts INVALIDA lo afectado antes de
//    devolver el control, así ninguna pantalla posterior pinta datos
//    anteriores a la escritura.
// Este módulo no importa data.ts (solo tipos) para que data.ts pueda
// importar la invalidación sin un ciclo de imports; la precarga en
// segundo plano vive en preload.ts.
import type { Match, Participant, PickRow, Round } from './quiniela'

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

function removeCache(key: string): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(key)
  } catch {
    // Sin almacenamiento: no hay nada que invalidar.
  }
}

/** Guarda la lista de jornadas + conteos recién leídos (Home/precarga). */
export function storeAdminCache(rounds: Round[], counts: Map<string, number>): void {
  writeCache(ADMIN_KEY, { rounds, counts: [...counts.entries()] } satisfies AdminCacheData)
}

export function takeAdminCache(): { rounds: Round[]; counts: Map<string, number> } | null {
  const data = readCache<AdminCacheData>(ADMIN_KEY)
  if (!data) return null
  return { rounds: data.rounds, counts: new Map(data.counts) }
}

/** La lista de jornadas cambió (crear/cerrar/reabrir/borrar, conteos). */
export function invalidateAdminCache(): void {
  removeCache(ADMIN_KEY)
}

/** Guarda los datos recién leídos de una jornada (QuinielaPage/precarga). */
export function storeRoundCache(code: string, data: RoundCacheData): void {
  writeCache(ROUND_KEY_PREFIX + code.toUpperCase(), data)
}

export function takeRoundCache(code: string): RoundCacheData | null {
  return readCache<RoundCacheData>(ROUND_KEY_PREFIX + code.toUpperCase())
}

/** Los datos de una jornada cambiaron (partidos, participantes, pagos). */
export function invalidateRoundCache(code: string): void {
  removeCache(ROUND_KEY_PREFIX + code.toUpperCase())
}

/**
 * Invalida TODAS las jornadas cacheadas. Las escrituras de data.ts
 * conocen el id de la jornada o del partido, no su código (la llave de
 * la caché), y puede haber más de una jornada cacheada (la precargada y
 * alguna visitada como participante): se borran todas, la siguiente
 * visita revalida contra el servidor.
 */
export function invalidateAllRoundCaches(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (key && key.startsWith(ROUND_KEY_PREFIX)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    // Sin almacenamiento: no hay nada que invalidar.
  }
}
