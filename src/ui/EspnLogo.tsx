// Logos de ESPN y de liga (CDN de ESPN, la misma vía que ya usa la app
// para los logos de liga y de equipos). Nada se descarga al repo. Si la
// imagen no carga, el componente devuelve null: queda solo el texto, sin
// huecos ni balones de respaldo.
import { useState } from 'react'
import { leagueLogoUrl } from '../lib/quiniela'

/** Wordmark ESPN en placa roja (CDN de ESPN, verificado 200 image/png). */
export const ESPN_LOGO_URL = 'https://a.espncdn.com/i/espn/espn_logos/espn_red.png'

export function EspnLogo({ height = 20 }: { height?: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      className="espn-logo"
      src={ESPN_LOGO_URL}
      alt="ESPN"
      height={height}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

/** Logo de una liga (ESPN); "Otra" no tiene logo: devuelve null sin inventar URL. */
export function LeagueLogoMark({ league, size = 16 }: { league: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const url = leagueLogoUrl(league)
  if (!url || failed) return null
  return (
    <img
      className="league-logo-mark"
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
