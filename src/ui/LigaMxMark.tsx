// Emblema de la Liga MX (imagen pública de ESPN) como logo principal del
// header y del inicio de sesión. Sin afirmar aval oficial de la liga: es
// solo la marca visual de la competencia que juega la quiniela. Si la
// imagen no carga, se muestra el balón de siempre.
import { useState } from 'react'
import { BallIcon } from './icons'

export const LIGA_MX_LOGO_URL = 'https://a.espncdn.com/i/leaguelogos/soccer/500/22.png'

export function LigaMxMark({ size = 40 }: { size?: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span
        className="ligamx-mark-fallback"
        style={{ width: size, height: size }}
        aria-label="Liga MX"
      >
        <BallIcon size={Math.max(20, size * 0.7)} />
      </span>
    )
  }
  return (
    <img
      className="ligamx-mark"
      src={LIGA_MX_LOGO_URL}
      alt="Liga MX"
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
