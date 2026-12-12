import { useEffect, useState } from 'react'
import {
  captureInstallPrompt,
  clearDeferredInstallPrompt,
  getDeferredInstallPrompt,
  installPromptKind,
  isIosDevice,
  isStandaloneDisplay,
  readInstallDismissed,
  saveInstallDismissed,
  subscribeInstallPrompt,
} from '../lib/playerInstall'
import { QuinielasMxMark } from './QuinielasMxMark'
import { DownloadIcon, XIcon } from './icons'

function currentStandalone(): boolean {
  return isStandaloneDisplay({
    displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
    navigatorStandalone: (window.navigator as Navigator & { standalone?: boolean }).standalone,
  })
}

/**
 * Aviso discreto para instalar la app de jugador (Cesar, 2026-12-12).
 * Solo en la vista pública del participante: con beforeinstallprompt
 * muestra el botón "Instalar la app"; en iPhone/iPad, la pista de
 * Compartir → Agregar a pantalla de inicio. Si ya está instalada
 * (standalone) o el jugador lo descartó, no vuelve a salir.
 */
export function InstallAppPrompt() {
  const [hasPrompt, setHasPrompt] = useState(() => getDeferredInstallPrompt() !== null)
  const [dismissed, setDismissed] = useState(() => readInstallDismissed(window.localStorage))
  const [standalone, setStandalone] = useState(currentStandalone)
  const [installing, setInstalling] = useState(false)
  const [isIos] = useState(() =>
    isIosDevice({
      userAgent: window.navigator.userAgent,
      platform: window.navigator.platform,
      maxTouchPoints: window.navigator.maxTouchPoints,
    }),
  )

  useEffect(() => {
    captureInstallPrompt()
    setHasPrompt(getDeferredInstallPrompt() !== null)
    const unsubscribe = subscribeInstallPrompt(() => {
      setHasPrompt(getDeferredInstallPrompt() !== null)
    })
    const media = window.matchMedia('(display-mode: standalone)')
    const onMedia = () => setStandalone(currentStandalone())
    media.addEventListener('change', onMedia)
    const onInstalled = () => {
      saveInstallDismissed(window.localStorage)
      setDismissed(true)
      setStandalone(true)
    }
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      unsubscribe()
      media.removeEventListener('change', onMedia)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const kind = installPromptKind({ standalone, dismissed, hasPrompt, isIos })
  if (!kind) return null

  function dismiss() {
    saveInstallDismissed(window.localStorage)
    setDismissed(true)
  }

  async function install() {
    const promptEvent = getDeferredInstallPrompt()
    if (!promptEvent || installing) return
    setInstalling(true)
    try {
      await promptEvent.prompt()
      await promptEvent.userChoice
    } catch {
      // El navegador canceló el diálogo: se trata como descarte.
    } finally {
      // Aceptó o no, no se insiste: el aviso no vuelve a salir.
      clearDeferredInstallPrompt()
      dismiss()
      setInstalling(false)
    }
  }

  return (
    <section className="card install-app-prompt" aria-label="Instalar la app">
      <span className="install-app-mark">
        <QuinielasMxMark size={46} />
      </span>
      <div className="install-app-text">
        <strong>Instalar la app</strong>
        <p>
          {kind === 'ios'
            ? 'Toca Compartir y luego “Agregar a pantalla de inicio” para entrar directo a tu quiniela.'
            : 'Ten Quinielas MX en tu pantalla de inicio y entra directo a tu quiniela.'}
        </p>
      </div>
      {kind === 'prompt' && (
        <button
          type="button"
          className="btn btn-primary install-app-btn"
          disabled={installing}
          onClick={() => void install()}
        >
          <DownloadIcon size={17} />
          {installing ? 'Instalando…' : 'Instalar'}
        </button>
      )}
      <button
        type="button"
        className="install-app-close"
        onClick={dismiss}
        aria-label="Ahora no, cerrar aviso de instalación"
      >
        <XIcon size={17} />
      </button>
    </section>
  )
}
