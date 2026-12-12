// Selector de liga personalizado (desplegable propio, no <select> nativo):
// el menú nativo no se puede estilizar ni mostrar logos. Botón con el logo
// compacto + nombre de la liga elegida; al abrir, menú oscuro ordenado con
// el logo de cada liga y resaltado claro en la opción activa. El valor que
// guarda es EXACTAMENTE el mismo nombre de liga que guardaba el <select>
// nativo: onChange recibe el nombre (ej. 'Liga MX').
// Táctil: área de 48px, menú con scroll si no cabe, se abre hacia arriba
// cuando no hay espacio abajo, se cierra al tocar fuera o con Escape, y
// se maneja con flechas/Enter/Escape desde el botón.
import { useEffect, useRef, useState } from 'react'
import { LEAGUES, leagueLogoUrl } from '../lib/quiniela'
import { BallIcon, CheckIcon, ChevronDownIcon } from './icons'
import { registerOverlayCloser } from '../lib/backButton'

/** Logo compacto de una liga (ESPN); balón de respaldo si no hay logo
 * ("Otra") o si la imagen no carga. */
function LeagueLogo({ name, size = 24 }: { name: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const url = leagueLogoUrl(name)
  if (!url || failed) {
    return (
      <span
        className="league-logo-fallback"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <BallIcon size={Math.max(16, size * 0.75)} />
      </span>
    )
  }
  return (
    <img
      className="league-logo"
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export function LeagueSelect({
  value,
  onChange,
  label = 'Liga',
}: {
  /** Nombre de la liga elegida (mismo valor que el <select> nativo). */
  value: string
  onChange: (leagueName: string) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const [openUp, setOpenUp] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const selectedIndex = LEAGUES.findIndex((l) => l.name === value)

  // Botón atrás de Android (APK): cierra el menú antes de volver.
  useEffect(() => {
    if (!open) return
    return registerOverlayCloser(() => setOpen(false))
  }, [open ])

  // Cierra al tocar fuera o con Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open ])

  // Si el menú no cabe abajo, se abre hacia arriba.
  const toggleOpen = () => {
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      const menuHeight = Math.min(LEAGUES.length * 48 + 12, 320)
      setOpenUp(rect.bottom + menuHeight > window.innerHeight - 8)
      setHighlight(selectedIndex)
    }
    setOpen((v) => !v)
  }

  const choose = (name: string) => {
    onChange(name)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const onButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        toggleOpen()
        return
      }
      const dir = e.key === 'ArrowDown' ? 1 : -1
      setHighlight((h) => (h + dir + LEAGUES.length) % LEAGUES.length)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open && highlight >= 0) choose(LEAGUES[highlight].name)
      else toggleOpen()
    }
  }

  return (
    <div className="league-select" ref={rootRef}>
      <button
        type="button"
        ref={buttonRef}
        className={`league-select-btn${open ? ' league-select-btn--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="league-select-listbox"
        aria-activedescendant={open && highlight >= 0 ? `league-opt-${highlight}` : undefined}
        aria-label={label}
        onClick={toggleOpen}
        onKeyDown={onButtonKeyDown}
      >
        <LeagueLogo name={value} />
        <span className="league-select-name">{value}</span>
        <ChevronDownIcon size={18} className="league-select-chevron" />
      </button>
      {open && (
        <ul
          className={`league-select-menu${openUp ? ' league-select-menu--up' : ''}`}
          role="listbox"
          id="league-select-listbox"
          aria-label={label}
        >
          {LEAGUES.map((l, i) => {
            const selected = l.name === value
            return (
              <li
                key={l.name}
                id={`league-opt-${i}`}
                role="option"
                aria-selected={selected}
                className={[
                  'league-select-option',
                  i === highlight ? 'league-select-option--active' : '',
                  selected ? 'league-select-option--selected' : '',
                ].join(' ')}
                onClick={() => choose(l.name)}
                onMouseEnter={() => setHighlight(i)}
              >
                <LeagueLogo name={l.name} />
                <span className="league-select-name">{l.name}</span>
                {selected && <CheckIcon size={18} className="league-select-check" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
