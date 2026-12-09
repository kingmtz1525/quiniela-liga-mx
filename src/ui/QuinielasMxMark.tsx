// Marca QUINIELAS MX (Cesar, 2026-12-08): ícono propio de la app, sin
// depender del emblema de la Liga MX. Fondo oscuro, borde dorado, balón
// geométrico en cian con núcleo esmeralda y el distintivo "MX" en blanco
// de alto contraste. SVG inline: nítido en tamaños pequeños (24-28 px)
// y grandes (hero, PWA). El emblema de Liga MX (LigaMxMark) queda solo
// para la liga Liga MX como tal (selector de ligas y filas de partidos).
import { useId } from 'react'

export function QuinielasMxMark({ size = 40 }: { size?: number }) {
  const gradientId = useId()
  return (
    <svg
      className="quinielas-mx-mark"
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-label="Quinielas MX"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0E1626" />
          <stop offset="100%" stopColor="#070B14" />
        </linearGradient>
      </defs>
      <rect
        x="3"
        y="3"
        width="90"
        height="90"
        rx="20"
        fill={`url(#${gradientId})`}
        stroke="#E2B93B"
        strokeWidth="2.5"
      />
      {/* Balón geométrico: círculo cian con pentágono esmeralda y costuras. */}
      <circle cx="48" cy="33" r="17" fill="#0E1626" stroke="#00E5FF" strokeWidth="3" />
      <polygon
        points="48,25 55.6,30.5 52.7,39.5 43.3,39.5 40.4,30.5"
        fill="#00E676"
      />
      <g stroke="#00E5FF" strokeWidth="2" strokeLinecap="round">
        <line x1="48" y1="25" x2="48" y2="16" />
        <line x1="55.6" y1="30.5" x2="64.2" y2="27.7" />
        <line x1="52.7" y1="39.5" x2="58" y2="46.8" />
        <line x1="43.3" y1="39.5" x2="38" y2="46.8" />
        <line x1="40.4" y1="30.5" x2="31.8" y2="27.7" />
      </g>
      <text
        x="48"
        y="81"
        textAnchor="middle"
        fontFamily="'Space Grotesk', 'Inter', system-ui, sans-serif"
        fontSize="26"
        fontWeight="800"
        letterSpacing="2"
        fill="#FFFFFF"
      >
        MX
      </text>
    </svg>
  )
}
