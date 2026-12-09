// Botón atrás de Android en la APK (Capacitor, Cesar 2026-12-08): el
// botón y el gesto de atrás disparan el mismo evento `backButton`.
// En web/PWA no se registra nada (Capacitor.isNativePlatform()), así
// que el atrás del navegador sigue navegando como siempre. La decisión
// (cerrar overlay / volver / avisar / salir) vive en lib/backButton y
// aquí solo se conecta con el plugin y se muestra el aviso.
import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import {
  closeTopOverlay,
  createBackButtonHandler,
  EXIT_CONFIRM_WINDOW_MS,
  getHistoryIndex,
  hasOverlay,
} from '../lib/backButton'

export function BackButtonHandler() {
  const [showHint, setShowHint] = useState(false)
  const hintTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const handleBack = createBackButtonHandler({
      hasOverlay,
      closeTopOverlay,
      getHistoryIndex,
      getNow: () => Date.now(),
      goBack: () => window.history.back(),
      exitApp: () => void App.exitApp(),
      onConfirmExit: () => {
        setShowHint(true)
        if (hintTimer.current !== null) window.clearTimeout(hintTimer.current)
        hintTimer.current = window.setTimeout(
          () => setShowHint(false),
          EXIT_CONFIRM_WINDOW_MS,
        )
      },
    })
    let handle: { remove: () => Promise<void> } | undefined
    let cancelled = false
    void App.addListener('backButton', handleBack).then((h) => {
      if (cancelled) void h.remove()
      else handle = h
    })
    return () => {
      cancelled = true
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current)
      if (handle) void handle.remove()
    }
  }, [])

  if (!showHint) return null
  return (
    <div className="back-toast" role="status">
      Pulsa de nuevo para salir
    </div>
  )
}
