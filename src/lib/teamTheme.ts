// Colores oficiales (aproximados) de los clubes de la Liga MX, para los
// brillos ambientales del rediseño. Los escudos siguen viniendo de ESPN;
// esto solo aporta el color de cada equipo como glow sutil detrás de la
// selección activa, en el borde superior de las tarjetas y en los anillos
// de avatar. Si un equipo no está en la lista, se usa un tono estable
// derivado de su nombre (mismo criterio que el fallback de TeamLogo).

import { avatarHue } from './quiniela'

export interface TeamColors {
  /** Color principal del club (hex o hsl). */
  primary: string
  /** Color secundario del club. */
  secondary: string
  /** El principal con transparencia, listo para box-shadow / gradientes. */
  glow: string
}

interface Club {
  keys: string[]
  primary: string
  secondary: string
}

const CLUBS: Club[] = [
  { keys: ['america', 'ame'], primary: '#FFDD00', secondary: '#0047BB' },
  { keys: ['atlas', 'atl'], primary: '#E2001A', secondary: '#111111' },
  { keys: ['atletico san luis', 'san luis', 'asl'], primary: '#E31837', secondary: '#0033A0' },
  { keys: ['cruz azul', 'caz', 'azul'], primary: '#2B6DE8', secondary: '#FFFFFF' },
  { keys: ['guadalajara', 'chivas', 'gdl', 'chi'], primary: '#E31837', secondary: '#0B3D91' },
  { keys: ['juarez', 'fc juarez', 'bravo', 'jua'], primary: '#00A651', secondary: '#111111' },
  { keys: ['leon', 'leo'], primary: '#009444', secondary: '#FFFFFF' },
  { keys: ['mazatlan', 'maz'], primary: '#7B2FBE', secondary: '#00B5E2' },
  { keys: ['monterrey', 'rayados', 'mty', 'mon'], primary: '#0033A0', secondary: '#FFFFFF' },
  { keys: ['necaxa', 'nec'], primary: '#E4002B', secondary: '#FFFFFF' },
  { keys: ['pachuca', 'pac', 'tuzos'], primary: '#1B4F9C', secondary: '#FFFFFF' },
  { keys: ['puebla', 'pue', 'franja'], primary: '#2B6DE8', secondary: '#FFFFFF' },
  { keys: ['pumas', 'unam', 'pum'], primary: '#C5A880', secondary: '#0C2340' },
  { keys: ['queretaro', 'gallos', 'que'], primary: '#0C2340', secondary: '#FFFFFF' },
  { keys: ['santos', 'santos laguna', 'san', 'laguna'], primary: '#007A33', secondary: '#FFFFFF' },
  { keys: ['tigres', 'tig', 'uanl'], primary: '#FFDD00', secondary: '#0B3D91' },
  { keys: ['tijuana', 'xolos', 'xol', 'tij'], primary: '#D22630', secondary: '#111111' },
  { keys: ['toluca', 'tol', 'diablos'], primary: '#E4002B', secondary: '#FFFFFF' },
]

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/^(club|club de futbol|c\.?\s*f\.?|atletico|atlético)\s+/i, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return hex
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Colores de un equipo por su nombre (de ESPN) o abreviatura. */
export function teamColors(name: string, short?: string | null, alpha = 0.45): TeamColors {
  const normalized = normalizeName(name)
  const shortKey = (short ?? '').trim().toLowerCase()
  const club = CLUBS.find(
    (c) =>
      c.keys.some((k) => normalized === k || normalized.includes(k) || k.includes(normalized)) ||
      (shortKey !== '' && c.keys.includes(shortKey)),
  )
  if (club) {
    return { primary: club.primary, secondary: club.secondary, glow: hexToRgba(club.primary, alpha) }
  }
  // Equipo fuera de la lista: tono estable derivado del nombre.
  const hue = avatarHue(name)
  return {
    primary: `hsl(${hue} 85% 55%)`,
    secondary: `hsl(${hue} 60% 35%)`,
    glow: `hsla(${hue}, 85%, 55%, ${alpha})`,
  }
}

/** Gradiente de borde superior de una tarjeta: color local → color visita. */
export function versusGradient(homeName: string, awayName: string, homeShort?: string | null, awayShort?: string | null): string {
  const home = teamColors(homeName, homeShort)
  const away = teamColors(awayName, awayShort)
  return `linear-gradient(90deg, ${home.primary} 0%, ${home.secondary} 25%, #0A0E17 50%, ${away.secondary} 75%, ${away.primary} 100%)`
}
