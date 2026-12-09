// Botón atrás de Android en la APK (Capacitor, Cesar 2026-12-08): el
// botón y el gesto de atrás disparan el mismo evento `backButton` del
// plugin @capacitor/app. La decisión es, en orden: (1) cerrar lo que
// esté abierto encima (menú lateral, hoja de opciones, modal); (2) si
// no hay nada encima y el router puede volver atrás, regresar a la
// pantalla anterior; (3) si ya está en la raíz, avisar "Pulsa de nuevo
// para salir" al primer atrás y salir solo al segundo dentro de ~2 s.
// En web/PWA no se registra el listener (Capacitor.isNativePlatform()),
// así que ahí el atrás del navegador sigue navegando como siempre.
// Este módulo es lógica pura y testeable: no importa nada de Capacitor.

export type BackAction = 'close-overlay' | 'go-back' | 'confirm-exit' | 'exit'

/** Ventana para el doble atrás que cierra la app estando en la raíz. */
export const EXIT_CONFIRM_WINDOW_MS = 2000

export function decideBackAction(opts: {
  /** Hay un overlay abierto encima (menú, hoja, modal). */
  overlayOpen: boolean
  /** Índice del historial del router (window.history.state?.idx). */
  historyIndex: number
  /** Momento (ms) del último atrás en la raíz, o null si no hubo. */
  lastPressAt: number | null
  /** Momento (ms) del atrás actual. */
  now: number
  confirmWindowMs?: number
}): BackAction {
  if (opts.overlayOpen) return 'close-overlay'
  if (opts.historyIndex > 0) return 'go-back'
  const windowMs = opts.confirmWindowMs ?? EXIT_CONFIRM_WINDOW_MS
  if (opts.lastPressAt !== null && opts.now - opts.lastPressAt <= windowMs) {
    return 'exit'
  }
  return 'confirm-exit'
}

// Pila de cierres de overlays (menú lateral, hoja de opciones, modal...).
// El último registrado es el que está más arriba y se cierra primero.
// Cada componente registra su cierre al abrir el overlay y lo retira al
// cerrarlo (el useEffect devuelve la función de retiro).
const overlayClosers: Array<() => void> = []

export function registerOverlayCloser(close: () => void): () => void {
  overlayClosers.push(close)
  return () => {
    const i = overlayClosers.indexOf(close)
    if (i >= 0) overlayClosers.splice(i, 1)
  }
}

export function hasOverlay(): boolean {
  return overlayClosers.length > 0
}

export function closeTopOverlay(): boolean {
  const close = overlayClosers.pop()
  if (!close) return false
  close()
  return true
}

/** Índice del historial del router (0 en la primera pantalla). */
export function getHistoryIndex(): number {
  if (typeof window === 'undefined') return 0
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' && Number.isFinite(idx) ? idx : 0
}

export interface BackButtonHandlerDeps {
  hasOverlay: () => boolean
  closeTopOverlay: () => boolean
  getHistoryIndex: () => number
  getNow: () => number
  goBack: () => void
  exitApp: () => void
  /** Al primer atrás en la raíz: mostrar el aviso de doble atrás. */
  onConfirmExit: () => void
}

/**
 * Construye el listener del evento `backButton` de @capacitor/app a
 * partir de `decideBackAction`. Guarda el momento del último atrás en
 * la raíz en un closure; cualquier otra acción lo reinicia, así que un
 * aviso viejo nunca provoca una salida accidental.
 */
export function createBackButtonHandler(deps: BackButtonHandlerDeps): () => void {
  let lastPressAt: number | null = null
  return () => {
    const action = decideBackAction({
      overlayOpen: deps.hasOverlay(),
      historyIndex: deps.getHistoryIndex(),
      lastPressAt,
      now: deps.getNow(),
    })
    if (action === 'close-overlay') {
      lastPressAt = null
      deps.closeTopOverlay()
    } else if (action === 'go-back') {
      lastPressAt = null
      deps.goBack()
    } else if (action === 'confirm-exit') {
      lastPressAt = deps.getNow()
      deps.onConfirmExit()
    } else {
      deps.exitApp()
    }
  }
}
