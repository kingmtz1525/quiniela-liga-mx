import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  daysInMonth,
  formatDateLong,
  monthGrid,
  monthTitle,
  parseDateInput,
  toDateInputValue,
  WEEKDAY_LABELS,
} from './dates'

describe('toDateInputValue / parseDateInput', () => {
  it('escribe y lee YYYY-MM-DD en hora local sin mover el día', () => {
    expect(toDateInputValue(new Date(2026, 11, 13))).toBe('2026-12-13')
    expect(parseDateInput('2026-12-13')).toEqual({ year: 2026, month: 12, day: 13 })
  })

  it('rechaza formatos y fechas imposibles', () => {
    expect(parseDateInput('13/12/2026')).toBeNull()
    expect(parseDateInput('2026-13-01')).toBeNull()
    expect(parseDateInput('2026-02-30')).toBeNull()
    expect(parseDateInput('')).toBeNull()
  })
})

describe('formatDateLong', () => {
  it('muestra día, mes y año en español', () => {
    const text = formatDateLong('2026-12-13')
    expect(text).toContain('13')
    expect(text).toContain('dic')
    expect(text).toContain('2026')
  })

  it('devuelve el valor tal cual si no es fecha válida', () => {
    expect(formatDateLong('no-fecha')).toBe('no-fecha')
  })
})

describe('monthTitle / daysInMonth', () => {
  it('título del mes en español', () => {
    expect(monthTitle(2026, 12)).toBe('diciembre 2026')
    expect(monthTitle(2027, 1)).toBe('enero 2027')
  })

  it('febrero respeta bisiestos', () => {
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2025, 2)).toBe(28)
    expect(daysInMonth(2026, 12)).toBe(31)
  })
})

describe('addMonths / addDays', () => {
  it('cruza años en ambos sentidos', () => {
    expect(addMonths(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
    expect(addMonths(2027, 1, -1)).toEqual({ year: 2026, month: 12 })
    expect(addMonths(2026, 6, 6)).toEqual({ year: 2026, month: 12 })
  })

  it('suma días cruzando mes y año', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-12-13', -7)).toBe('2026-12-06')
    expect(addDays('2026-12-13', 7)).toBe('2026-12-20')
  })
})

describe('monthGrid', () => {
  it('diciembre 2026: el 1 cae martes, la primera semana empieza dom 29 nov', () => {
    const weeks = monthGrid(2026, 12)
    expect(weeks).toHaveLength(5)
    expect(weeks.flat()).toHaveLength(35)
    expect(weeks[0][0]).toEqual({ date: '2026-11-29', day: 29, inMonth: false })
    expect(weeks[0][2]).toEqual({ date: '2026-12-01', day: 1, inMonth: true })
    expect(weeks[4][6]).toEqual({ date: '2027-01-02', day: 2, inMonth: false })
  })

  it('cada semana tiene 7 días y todos los días del mes están en inMonth', () => {
    const weeks = monthGrid(2026, 2)
    for (const w of weeks) expect(w).toHaveLength(7)
    const inMonth = weeks.flat().filter((d) => d.inMonth)
    expect(inMonth).toHaveLength(28)
    expect(inMonth[0].date).toBe('2026-02-01')
    expect(inMonth[27].date).toBe('2026-02-28')
  })

  it('las etiquetas de semana son dom a sáb', () => {
    expect(WEEKDAY_LABELS).toEqual(['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'])
  })
})
