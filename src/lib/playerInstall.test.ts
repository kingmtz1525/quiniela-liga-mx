import { describe, expect, it } from 'vitest'
import {
  clearSavedPlayerCode,
  installPromptKind,
  isIosDevice,
  isStandaloneDisplay,
  normalizeQuinielaCode,
  PLAYER_INSTALL_DISMISSED_KEY,
  PLAYER_LAST_CODE_KEY,
  playerHomeDecision,
  readInstallDismissed,
  readSavedPlayerCode,
  saveInstallDismissed,
  savePlayerCode,
  shouldUsePlayerManifest,
} from './playerInstall'

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

describe('normalizeQuinielaCode', () => {
  it('mayúsculas y sin espacios', () => {
    expect(normalizeQuinielaCode(' u5wg3a ')).toBe('U5WG3A')
    expect(normalizeQuinielaCode('u5 wg 3a')).toBe('U5WG3A')
  })

  it('si pega el link completo, se queda con el código', () => {
    expect(normalizeQuinielaCode('https://quinielas-mx.pages.dev/q/u5wg3a')).toBe('U5WG3A')
    expect(normalizeQuinielaCode('https://quinielas-mx.pages.dev/q/U5WG3A?tab=tabla')).toBe(
      'U5WG3A',
    )
  })

  it('rechaza lo que no parece código', () => {
    expect(normalizeQuinielaCode('')).toBe('')
    expect(normalizeQuinielaCode(null)).toBe('')
    expect(normalizeQuinielaCode('ab')).toBe('')
    expect(normalizeQuinielaCode('ABC-123')).toBe('')
    expect(normalizeQuinielaCode('código con acento')).toBe('')
  })
})

describe('código guardado del jugador', () => {
  it('guardar y leer la última quiniela', () => {
    const storage = fakeStorage()
    expect(savePlayerCode(storage, 'u5wg3a')).toBe('U5WG3A')
    expect(storage.map.get(PLAYER_LAST_CODE_KEY)).toBe('U5WG3A')
    expect(readSavedPlayerCode(storage)).toBe('U5WG3A')
  })

  it('un código inválido no se guarda y uno guardado inválido se limpia', () => {
    const storage = fakeStorage({ [PLAYER_LAST_CODE_KEY]: '!!' })
    expect(savePlayerCode(storage, '!!')).toBeNull()
    expect(readSavedPlayerCode(storage)).toBeNull()
    expect(storage.map.has(PLAYER_LAST_CODE_KEY)).toBe(false)
  })

  it('borrar solo si es el mismo código (quiniela borrada)', () => {
    const storage = fakeStorage()
    savePlayerCode(storage, 'ABC123')
    clearSavedPlayerCode(storage, 'XYZ789')
    expect(readSavedPlayerCode(storage)).toBe('ABC123')
    clearSavedPlayerCode(storage, 'abc123')
    expect(readSavedPlayerCode(storage)).toBeNull()
  })

  it('sin almacenamiento disponible no truena', () => {
    const broken = {
      getItem: () => {
        throw new Error('sin acceso')
      },
      setItem: () => {
        throw new Error('sin acceso')
      },
      removeItem: () => {
        throw new Error('sin acceso')
      },
    }
    expect(readSavedPlayerCode(broken)).toBeNull()
    expect(savePlayerCode(broken, 'ABC123')).toBe('ABC123')
    expect(readInstallDismissed(broken)).toBe(false)
  })
})

describe('playerHomeDecision (/jugar)', () => {
  it('con código guardado va directo a su quiniela', () => {
    expect(playerHomeDecision('U5WG3A', '')).toEqual({ action: 'redirect', code: 'U5WG3A' })
  })

  it('sin código muestra el formulario', () => {
    expect(playerHomeDecision(null, '')).toEqual({ action: 'form', savedCode: null })
  })

  it('?cambiar=1 muestra el formulario aunque haya código guardado', () => {
    expect(playerHomeDecision('U5WG3A', '?cambiar=1')).toEqual({
      action: 'form',
      savedCode: 'U5WG3A',
    })
  })
})

describe('shouldUsePlayerManifest', () => {
  it('vista pública del participante y /jugar: manifest de jugador', () => {
    expect(shouldUsePlayerManifest('/q/U5WG3A', '')).toBe(true)
    expect(shouldUsePlayerManifest('/q/U5WG3A', '?tab=tabla')).toBe(true)
    expect(shouldUsePlayerManifest('/jugar', '')).toBe(true)
    expect(shouldUsePlayerManifest('/jugar', '?cambiar=1')).toBe(true)
  })

  it('admin, Posiciones y Ver como participante: manifest del admin', () => {
    expect(shouldUsePlayerManifest('/', '')).toBe(false)
    expect(shouldUsePlayerManifest('/admin/pagos', '')).toBe(false)
    expect(shouldUsePlayerManifest('/q/U5WG3A', '?vista=admin')).toBe(false)
    expect(shouldUsePlayerManifest('/q/U5WG3A', '?vista=admin&tab=tabla&nav=admin')).toBe(false)
  })
})

describe('aviso de instalación', () => {
  it('con prompt del navegador: botón Instalar la app', () => {
    expect(
      installPromptKind({ standalone: false, dismissed: false, hasPrompt: true, isIos: false }),
    ).toBe('prompt')
  })

  it('iPhone/iPad sin prompt: pista de Agregar a pantalla de inicio', () => {
    expect(
      installPromptKind({ standalone: false, dismissed: false, hasPrompt: false, isIos: true }),
    ).toBe('ios')
  })

  it('ya instalada o descartado: ningún aviso', () => {
    expect(
      installPromptKind({ standalone: true, dismissed: false, hasPrompt: true, isIos: true }),
    ).toBeNull()
    expect(
      installPromptKind({ standalone: false, dismissed: true, hasPrompt: true, isIos: true }),
    ).toBeNull()
    expect(
      installPromptKind({ standalone: false, dismissed: false, hasPrompt: false, isIos: false }),
    ).toBeNull()
  })

  it('el descarte se recuerda', () => {
    const storage = fakeStorage()
    expect(readInstallDismissed(storage)).toBe(false)
    saveInstallDismissed(storage)
    expect(storage.map.get(PLAYER_INSTALL_DISMISSED_KEY)).toBe('1')
    expect(readInstallDismissed(storage)).toBe(true)
  })

  it('standalone por display-mode o por navigator.standalone (iOS)', () => {
    expect(isStandaloneDisplay({ displayModeStandalone: true })).toBe(true)
    expect(
      isStandaloneDisplay({ displayModeStandalone: false, navigatorStandalone: true }),
    ).toBe(true)
    expect(isStandaloneDisplay({ displayModeStandalone: false })).toBe(false)
  })

  it('detecta iPhone y iPad (incluido el que se presenta como Mac)', () => {
    expect(isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' })).toBe(true)
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(true)
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (Linux; Android 14)',
        platform: 'Linux armv8l',
        maxTouchPoints: 5,
      }),
    ).toBe(false)
  })
})
