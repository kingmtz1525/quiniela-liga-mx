// Selector de fecha tipo calendario desplegable con estética HUD
// (Cesar, 2026-12-09): reemplaza al <input type="date"> nativo en
// AGREGAR PARTIDOS. Escribe EXACTAMENTE el mismo valor ('YYYY-MM-DD',
// hora local) en el mismo estado que usaba el input: la lógica de
// búsqueda en ESPN y la regla para agregar no cambian. La lógica pura de
// fechas vive en ../lib/dates (testeada).
import { useEffect, useRef, useState } from 'react'
import {
  addDays,
  addMonths,
  formatDateLong,
  monthGrid,
  monthTitle,
  parseDateInput,
  todayInputValue,
  WEEKDAY_LABELS,
} from '../lib/dates'
import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon } from './icons'
import { registerOverlayCloser } from '../lib/backButton'

export function DatePicker({
  value,
  onChange,
  label = 'Elegir fecha',
}: {
  /** Fecha en formato 'YYYY-MM-DD' (hora local), igual que el input date. */
  value: string
  onChange: (value: string) => void
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  // Mes visible: el de la fecha elegida al abrir (o el actual si no hay fecha válida).
  const [view, setView] = useState(() => {
    const parsed = parseDateInput(value)
    const today = parseDateInput(todayInputValue())
    return parsed ? { year: parsed.year, month: parsed.month } : { year: today!.year, month: today!.month }
  })
  // Día con el foco dentro de la cuadrícula (navegación por teclado).
  const [focusDate, setFocusDate] = useState(value)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dayRefs = useRef(new Map<string, HTMLButtonElement>())

  const weeks = monthGrid(view.year, view.month)
  const today = todayInputValue()

  // Al abrir, el calendario muestra el mes de la fecha elegida.
  function toggleOpen() {
    if (!open) {
      const parsed = parseDateInput(value) ?? parseDateInput(today)
      setView({ year: parsed!.year, month: parsed!.month })
      setFocusDate(parseDateInput(value) ? value : today)
      if (buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect()
        setOpenUp(rect.bottom + 380 > window.innerHeight - 8)
      }
    }
    setOpen((v) => !v)
  }

  function choose(date: string) {
    onChange(date)
    setOpen(false)
    buttonRef.current?.focus()
  }

  // Botón atrás de Android (APK): cierra el calendario antes de volver.
  useEffect(() => {
    if (!open) return
    return registerOverlayCloser(() => setOpen(false))
  }, [open ])

  // Cierra al tocar fuera o con Escape (mismo patrón que LeagueSelect).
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

  // Enfoca el día señalado al moverse con el teclado por la cuadrícula.
  useEffect(() => {
    if (!open) return
    dayRefs.current.get(focusDate)?.focus()
  }, [focusDate, open ])

  function onGridKeyDown(e: React.KeyboardEvent) {
    const delta =
      e.key === 'ArrowLeft'
        ? -1
        : e.key === 'ArrowRight'
          ? 1
          : e.key === 'ArrowUp'
            ? -7
            : e.key === 'ArrowDown'
              ? 7
              : 0
    if (delta === 0) return
    e.preventDefault()
    const next = addDays(focusDate, delta)
    const parsed = parseDateInput(next)
    if (!parsed) return
    if (parsed.year !== view.year || parsed.month !== view.month) {
      setView({ year: parsed.year, month: parsed.month })
    }
    setFocusDate(next)
  }

  function onButtonKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!open) toggleOpen()
    }
  }

  return (
    <div className="date-picker" ref={rootRef}>
      <button
        type="button"
        ref={buttonRef}
        className={`date-picker-btn${open ? ' date-picker-btn--open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label}
        onClick={toggleOpen}
        onKeyDown={onButtonKeyDown}
      >
        <span className="date-picker-value">{formatDateLong(value)}</span>
        <ChevronDownIcon size={18} className="date-picker-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div className={`date-picker-menu${openUp ? ' date-picker-menu--up' : ''}`} role="dialog" aria-label={label}>
          <div className="date-picker-head">
            <button
              type="button"
              className="date-picker-nav"
              aria-label="Mes anterior"
              onClick={() => setView((v) => addMonths(v.year, v.month, -1))}
            >
              <ArrowLeftIcon size={18} />
            </button>
            <span className="date-picker-title">{monthTitle(view.year, view.month)}</span>
            <button
              type="button"
              className="date-picker-nav"
              aria-label="Mes siguiente"
              onClick={() => setView((v) => addMonths(v.year, v.month, 1))}
            >
              <ArrowRightIcon size={18} />
            </button>
          </div>
          <div className="date-picker-weekdays" aria-hidden="true">
            {WEEKDAY_LABELS.map((d) => (
              <span key={d} className="date-picker-weekday">
                {d}
              </span>
            ))}
          </div>
          <div className="date-picker-grid" onKeyDown={onGridKeyDown}>
            {weeks.flat().map((d) => {
              const selected = d.date === value
              const isToday = d.date === today
              const focused = d.date === focusDate
              return (
                <button
                  key={d.date}
                  type="button"
                  ref={(el) => {
                    if (el) dayRefs.current.set(d.date, el)
                    else dayRefs.current.delete(d.date)
                  }}
                  className={[
                    'date-picker-day',
                    selected ? 'date-picker-day--selected' : '',
                    isToday ? 'date-picker-day--today' : '',
                    d.inMonth ? '' : 'date-picker-day--other',
                  ].join(' ')}
                  tabIndex={focused ? 0 : -1}
                  aria-label={`${d.day} de ${monthTitle(view.year, view.month)}${selected ? ' (seleccionado)' : ''}`}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => choose(d.date)}
                  onFocus={() => setFocusDate(d.date)}
                >
                  {d.day}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
