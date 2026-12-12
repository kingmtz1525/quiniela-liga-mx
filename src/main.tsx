import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { registerSW } from 'virtual:pwa-register'
import { ErrorBoundary } from './lib/ErrorBoundary'
import { BackButtonHandler } from './ui/BackButtonHandler'
import { captureInstallPrompt, syncPlayerManifestForLocation } from './lib/playerInstall'

document.addEventListener('contextmenu', (e) => {
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable]')) return
  e.preventDefault()
})

// App instalable para invitados (2026-12-12): antes del primer pintado se
// enlaza el manifest que toca —jugador en /q/<código> público y /jugar,
// admin en el resto— para que Chrome ofrezca instalar la app correcta, y
// se captura el aviso de instalación solo en pantallas de jugador.
if (syncPlayerManifestForLocation()) captureInstallPrompt()

registerSW({ immediate: true })
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <BackButtonHandler />
  </StrictMode>,
)
