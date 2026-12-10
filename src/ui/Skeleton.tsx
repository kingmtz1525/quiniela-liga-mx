// Esqueletos HUD (receta de rapidez del POS, 2026-12-09): en lugar de
// letreros de "Cargando…", bloques pizarra con un brillo que barre en
// cian/neón muy tenue, con la forma aproximada del contenido que viene.
// Solo se muestran cuando aún no hay nada que mostrar: si la pantalla ya
// tiene datos, el refetch conserva lo visible y no aparece el esqueleto.
import type { CSSProperties } from 'react'

export function Skel({ width, height }: { width?: string | number; height?: string | number }) {
  const style: CSSProperties = {}
  if (width !== undefined) style.width = width
  if (height !== undefined) style.height = height
  return <span className="skel" style={style} aria-hidden="true" />
}

function SkelCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card skel-card" aria-hidden="true">
      <Skel width="45%" height={18} />
      {Array.from({ length: lines }).map((_, i) => (
        <Skel key={i} width={i === lines - 1 ? '55%' : '88%'} />
      ))}
    </div>
  )
}

/**
 * Esqueleto de página completa. `hero` añade la tarjeta del encabezado
 * (emblema + título + insignias) que usan la vista de participante y el
 * admin de jornada; `className` permite conservar la clase raíz de la
 * pantalla (p. ej. la de QuinielaPage, con su safe-top).
 */
export function PageSkeleton({
  hero = false,
  cards = 2,
  safe = false,
  className = '',
}: {
  hero?: boolean
  cards?: number
  safe?: boolean
  className?: string
}) {
  const cls = className || `page${safe ? ' page--safe' : ''}`
  return (
    <div className={cls} role="status" aria-label="Cargando contenido">
      {hero && (
        <div className="card skel-hero" aria-hidden="true">
          <span className="skel skel-square" />
          <span className="skel-stack">
            <Skel width="55%" height={20} />
            <Skel width="80%" />
            <Skel width="40%" />
          </span>
        </div>
      )}
      <SkelCard lines={2} />
      {Array.from({ length: cards }).map((_, i) => (
        <SkelCard key={i} />
      ))}
    </div>
  )
}
