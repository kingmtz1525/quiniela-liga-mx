// Lógica pura de fechas para el calendario HUD (DatePicker): formato,
// navegación por mes y matriz de días del mes. Todo en fecha local
// (YYYY-MM-DD), el mismo formato que usaba el <input type="date">: sin
// conversiones a UTC para que el día elegido no se mueva de zona horaria.
// La semana empieza en domingo, como los calendarios de México.

export interface CalendarDay {
  /** Fecha en formato YYYY-MM-DD (hora local). */
  date: string
  /** Día del mes (1-31). */
  day: number
  /** False para los días del mes vecino que rellenan la primera/última semana. */
  inMonth: boolean
}

export const WEEKDAY_LABELS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

const MONTH_LABELS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Fecha local a 'YYYY-MM-DD' (el formato del <input type="date">). */
export function toDateInputValue(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 'YYYY-MM-DD' de hoy en hora local. */
export function todayInputValue(): string {
  return toDateInputValue(new Date())
}

/** Parsea 'YYYY-MM-DD' como fecha local; null si el formato no es válido. */
export function parseDateInput(value: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day }
}

/** 'YYYY-MM-DD' → 'sáb, 13 dic 2026' (es-MX, sin depender de la zona del aparato). */
export function formatDateLong(value: string): string {
  const parsed = parseDateInput(value)
  if (!parsed) return value
  const { year, month, day } = parsed
  const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
  const monthName = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
  return `${weekday}, ${day} ${monthName} ${year}`.replace('.', '')
}

/** Título del mes: 'diciembre 2026' (month 1-12). */
export function monthTitle(year: number, month: number): string {
  return `${MONTH_LABELS[month - 1]} ${year}`
}

/** Días del mes (month 1-12). Febrero respeta bisiestos. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

/** Suma (o resta) meses a un año/mes (month 1-12), cruzando años. */
export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const total = (year * 12 + (month - 1) + delta) % 12
  const m = total < 0 ? total + 12 : total
  return { year: Math.floor((year * 12 + (month - 1) + delta) / 12), month: m + 1 }
}

/** Suma días a una fecha 'YYYY-MM-DD' (month 1-12), cruzando meses y años. */
export function addDays(value: string, delta: number): string {
  const parsed = parseDateInput(value)
  if (!parsed) return value
  const d = new Date(parsed.year, parsed.month - 1, parsed.day + delta)
  return toDateInputValue(d)
}

/**
 * Matriz de semanas del mes (domingo a sábado): cada semana tiene 7 días;
 * los huecos de la primera y última semana se rellenan con días del mes
 * vecino (inMonth: false).
 */
export function monthGrid(year: number, month: number): CalendarDay[][] {
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const total = daysInMonth(year, month)
  const days: CalendarDay[] = []
  for (let i = 0; i < firstWeekday; i++) {
    const d = new Date(year, month - 1, -i)
    days.unshift({
      date: toDateInputValue(d),
      day: d.getDate(),
      inMonth: false,
    })
  }
  for (let day = 1; day <= total; day++) {
    days.push({ date: `${year}-${pad(month)}-${pad(day)}`, day, inMonth: true })
  }
  while (days.length % 7 !== 0) {
    const last = days[days.length - 1]
    const parsed = parseDateInput(last.date)
    const d = new Date(parsed!.year, parsed!.month - 1, parsed!.day + 1)
    days.push({ date: toDateInputValue(d), day: d.getDate(), inMonth: false })
  }
  const weeks: CalendarDay[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  return weeks
}
