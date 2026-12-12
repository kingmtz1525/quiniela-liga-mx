// App instalable para invitados (Cesar, 2026-12-12): el jugador abre el
// link /q/<código> en Chrome, instala Quinielas MX en su pantalla de
// inicio y el icono abre /jugar, que lo manda directo a SU quiniela.
// Nunca abre el acceso de administrador: el manifest de jugador es otro
// archivo (public/manifest-jugador.webmanifest, start_url /jugar) y solo
// se enlaza en la vista pública del participante y en /jugar.

export const ADMIN_MANIFEST_HREF = '/manifest.webmanifest'
export const PLAYER_MANIFEST_HREF = '/manifest-jugador.webmanifest'
export const PLAYER_LAST_CODE_KEY = 'quinielas-mx:jugador:ultimo-codigo'
export const PLAYER_INSTALL_DISMISSED_KEY = 'quinielas-mx:jugador:instalar-descartado'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Normaliza el código que escribe el jugador: mayúsculas, sin espacios.
 * Si pega el link completo (.../q/ABC123), se queda con el código.
 * Devuelve '' si no parece un código (4–12 letras/números).
 */
export function normalizeQuinielaCode(input: string | null | undefined): string {
  if (!input) return ''
  let value = input.trim()
  const linkMatch = value.match(/\/q\/([^/?#\s]+)/i)
  if (linkMatch) value = linkMatch[1]
  value = value.replace(/\s+/g, '').toUpperCase()
  return /^[A-Z0-9]{4,12}$/.test(value) ? value : ''
}

export function readSavedPlayerCode(storage: StorageLike): string | null {
  try {
    const code = normalizeQuinielaCode(storage.getItem(PLAYER_LAST_CODE_KEY))
    if (!code) {
      storage.removeItem(PLAYER_LAST_CODE_KEY)
      return null
    }
    return code
  } catch {
    return null
  }
}

export function savePlayerCode(storage: StorageLike, input: string): string | null {
  const code = normalizeQuinielaCode(input)
  if (!code) return null
  try {
    storage.setItem(PLAYER_LAST_CODE_KEY, code)
  } catch {
    // Sin almacenamiento (modo privado): la quiniela se sigue viendo,
    // solo no se recuerda para la próxima apertura del icono.
  }
  return code
}

/** Borra el código guardado; con `onlyCode`, solo si es ese mismo. */
export function clearSavedPlayerCode(storage: StorageLike, onlyCode?: string): void {
  try {
    if (onlyCode && readSavedPlayerCode(storage) !== normalizeQuinielaCode(onlyCode)) return
    storage.removeItem(PLAYER_LAST_CODE_KEY)
  } catch {
    // Nada que hacer: sin almacenamiento no hay código que borrar.
  }
}

export function readInstallDismissed(storage: StorageLike): boolean {
  try {
    return storage.getItem(PLAYER_INSTALL_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export function saveInstallDismissed(storage: StorageLike): void {
  try {
    storage.setItem(PLAYER_INSTALL_DISMISSED_KEY, '1')
  } catch {
    // Si no se puede guardar, el aviso puede volver a salir: no es grave.
  }
}

export type PlayerHomeDecision =
  | { action: 'redirect'; code: string }
  | { action: 'form'; savedCode: string | null }

/**
 * Qué hace /jugar al abrir: con código guardado va directo a esa
 * quiniela; sin código (o con ?cambiar=1) muestra el formulario.
 */
export function playerHomeDecision(
  savedCode: string | null,
  search: string,
): PlayerHomeDecision {
  const code = normalizeQuinielaCode(savedCode)
  let forceForm: boolean
  try {
    const params = new URLSearchParams(search)
    forceForm = params.get('cambiar') === '1' || params.get('cambiar') === 'true'
  } catch {
    forceForm = false
  }
  if (code && !forceForm) return { action: 'redirect', code }
  return { action: 'form', savedCode: code || null }
}

/** ¿Esta pantalla es del jugador (manifest de jugador) o del admin? */
export function shouldUsePlayerManifest(pathname: string, search: string): boolean {
  if (pathname === '/jugar' || pathname.startsWith('/jugar/')) return true
  if (!pathname.startsWith('/q/')) return false
  try {
    // ?vista=admin es Cesar (Ver como participante / Posiciones): ahí se
    // queda el manifest del admin, no se le ofrece instalar como jugador.
    return new URLSearchParams(search).get('vista') !== 'admin'
  } catch {
    return true
  }
}

let originalManifestHref: string | null = null
let createdManifestLink = false

/**
 * Enlaza el manifest de jugador o restaura el original (admin).
 * El href original se recuerda la primera vez para restaurarlo tal cual.
 */
export function setPlayerManifest(enabled: boolean, doc: Document = document): void {
  let link = doc.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (enabled) {
    if (!link) {
      link = doc.createElement('link')
      link.rel = 'manifest'
      doc.head.appendChild(link)
      createdManifestLink = true
    }
    const current = link.getAttribute('href')
    if (originalManifestHref === null && current && current !== PLAYER_MANIFEST_HREF) {
      originalManifestHref = current
    }
    if (current !== PLAYER_MANIFEST_HREF) link.setAttribute('href', PLAYER_MANIFEST_HREF)
    return
  }
  if (!link) return
  if (createdManifestLink && originalManifestHref === null) {
    link.remove()
    createdManifestLink = false
    return
  }
  const restore = originalManifestHref ?? ADMIN_MANIFEST_HREF
  if (link.getAttribute('href') !== restore) link.setAttribute('href', restore)
}

export function syncPlayerManifestForLocation(
  loc: Pick<Location, 'pathname' | 'search'> = window.location,
): boolean {
  const usePlayer = shouldUsePlayerManifest(loc.pathname, loc.search)
  setPlayerManifest(usePlayer)
  return usePlayer
}

// ---- Aviso de instalación (beforeinstallprompt / pista de iOS) ----

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let captureInstalled = false
const promptListeners = new Set<() => void>()

function notifyPromptListeners() {
  for (const listener of promptListeners) listener()
}

export function getDeferredInstallPrompt(): BeforeInstallPromptEvent | null {
  return deferredPrompt
}

export function clearDeferredInstallPrompt(): void {
  deferredPrompt = null
  notifyPromptListeners()
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  promptListeners.add(listener)
  return () => {
    promptListeners.delete(listener)
  }
}

/**
 * Captura beforeinstallprompt cuanto antes (main.tsx, solo en pantallas
 * de jugador) para que el aviso propio pueda disparar la instalación
 * cuando el jugador toque "Instalar la app".
 */
export function captureInstallPrompt(win: Window = window): void {
  if (captureInstalled) return
  captureInstalled = true
  win.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notifyPromptListeners()
  })
  win.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notifyPromptListeners()
  })
}

export function isStandaloneDisplay(input: {
  displayModeStandalone: boolean
  navigatorStandalone?: boolean
}): boolean {
  return input.displayModeStandalone || input.navigatorStandalone === true
}

export function isIosDevice(input: {
  userAgent: string
  platform?: string
  maxTouchPoints?: number
}): boolean {
  if (/iPad|iPhone|iPod/i.test(input.userAgent)) return true
  // iPad moderno se presenta como Mac con pantalla táctil.
  return input.platform === 'MacIntel' && (input.maxTouchPoints ?? 0) > 1
}

export type InstallPromptKind = 'prompt' | 'ios' | null

/** Qué aviso mostrar: botón de instalar, pista de iOS, o ninguno. */
export function installPromptKind(input: {
  standalone: boolean
  dismissed: boolean
  hasPrompt: boolean
  isIos: boolean
}): InstallPromptKind {
  if (input.standalone || input.dismissed) return null
  if (input.hasPrompt) return 'prompt'
  if (input.isIos) return 'ios'
  return null
}
