import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  normalizeQuinielaCode,
  playerHomeDecision,
  readSavedPlayerCode,
  savePlayerCode,
  syncPlayerManifestForLocation,
} from '../lib/playerInstall'
import { Button, Field } from '../ui/ui'
import { QuinielasMxMark } from '../ui/QuinielasMxMark'
import { InstallAppPrompt } from '../ui/InstallAppPrompt'
import { ArrowRightIcon, BallIcon } from '../ui/icons'
import '../participant-hud.css'

/**
 * Entrada de la app instalada del jugador (/jugar, Cesar 2026-12-12):
 * el icono de la pantalla de inicio abre aquí y, si ya entró antes a
 * una quiniela, va directo a ella. Si no, pide el código que comparte
 * el organizador. Nunca muestra el acceso de administrador.
 */
export default function PlayerHome() {
  const navigate = useNavigate()
  const location = useLocation()
  const [decision] = useState(() =>
    playerHomeDecision(readSavedPlayerCode(window.localStorage), location.search),
  )
  const [codeInput, setCodeInput] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    syncPlayerManifestForLocation()
  }, [])

  useEffect(() => {
    if (decision.action === 'redirect') {
      navigate(`/q/${decision.code}`, { replace: true })
    }
  }, [decision, navigate])

  if (decision.action === 'redirect') {
    return (
      <div className="page page--safe participant-hud player-home">
        <div className="player-home-card card">
          <span className="player-home-mark">
            <QuinielasMxMark size={104} />
          </span>
          <h1>Quinielas MX</h1>
          <p className="muted">Abriendo tu quiniela…</p>
        </div>
      </div>
    )
  }

  const savedCode = decision.savedCode

  function enter(event: FormEvent) {
    event.preventDefault()
    const code = normalizeQuinielaCode(codeInput)
    if (!code) {
      setError('Revisa el código: son letras y números, como U5WG3A.')
      return
    }
    savePlayerCode(window.localStorage, code)
    navigate(`/q/${code}`)
  }

  return (
    <div className="page page--safe participant-hud player-home">
      <div className="player-home-card card">
        <span className="player-home-mark">
          <QuinielasMxMark size={116} />
        </span>
        <p className="player-pass-kicker">
          <BallIcon size={14} />
          App del jugador
        </p>
        <h1>Quinielas MX</h1>
        <p className="muted player-home-intro">
          Pon el código de tu quiniela para entrar. El link con el código te lo comparte el
          organizador; también puedes pegar el link completo.
        </p>

        <form className="player-home-form" onSubmit={enter}>
          <Field label="Código de la quiniela">
            <input
              type="text"
              className="input player-home-code"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))
                setError(null)
              }}
              placeholder="Ej. U5WG3A"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={80}
              aria-invalid={error !== null}
            />
          </Field>
          {error && <p className="bad">{error}</p>}
          <Button type="submit" disabled={!codeInput.trim()} className="player-home-enter">
            Entrar a mi quiniela
            <ArrowRightIcon size={18} />
          </Button>
        </form>

        {savedCode && (
          <button
            type="button"
            className="btn btn-ghost player-home-saved"
            onClick={() => navigate(`/q/${savedCode}`)}
          >
            Volver a mi quiniela {savedCode}
          </button>
        )}
      </div>

      <InstallAppPrompt />
    </div>
  )
}
