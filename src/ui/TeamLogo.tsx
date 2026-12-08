// Logo de equipo con fallback: si la URL de ESPN no carga (o no hay logo),
// se muestra un círculo de color con las iniciales del equipo. Nunca se
// deja un hueco vacío.
import { useState } from 'react'
import { avatarHue, teamInitials } from '../lib/quiniela'

export function TeamLogo({
  name,
  short,
  logoUrl,
  size = 56,
}: {
  name: string
  short?: string | null
  logoUrl?: string | null
  size?: number
}) {
  const [failed, setFailed] = useState(false)
  if (!logoUrl || failed) {
    return (
      <span
        className="logo-fallback"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(12, size * 0.32),
          background: `hsl(${avatarHue(name)} 55% 38%)`,
        }}
        aria-label={name}
      >
        {teamInitials(name, short)}
      </span>
    )
  }
  return (
    <img
      className="team-logo-img"
      src={logoUrl}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

/** Avatar de participante: círculo de color con sus iniciales. `ring` dibuja un anillo de color alrededor (p. ej. el color del equipo o del participante). */
export function Avatar({
  name,
  size = 36,
  ring,
}: {
  name: string
  size?: number
  ring?: string
}) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const initials =
    words.length === 1
      ? words[0].slice(0, 2).toUpperCase()
      : (words[0][0] + words[words.length - 1][0]).toUpperCase()
  const hue = avatarHue(name)
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(12, size * 0.36),
        background: `hsl(${hue} 55% 38%)`,
        boxShadow: ring ? `0 0 0 2px #070B14, 0 0 0 4px ${ring}` : undefined,
      }}
      aria-label={name}
    >
      {initials}
    </span>
  )
}

/** Posición en la tabla: círculo dorado/plata/bronce para los 3 primeros
    lugares (sin emojis de medalla); del 4.º en adelante, número simple. */
export function Medal({ place }: { place: number }) {
  if (place === 0)
    return (
      <span className="rank-badge rank-1" aria-label="Primer lugar">
        1
      </span>
    )
  if (place === 1)
    return (
      <span className="rank-badge rank-2" aria-label="Segundo lugar">
        2
      </span>
    )
  if (place === 2)
    return (
      <span className="rank-badge rank-3" aria-label="Tercer lugar">
        3
      </span>
    )
  return <span className="medal-place">{place + 1}</span>
}
