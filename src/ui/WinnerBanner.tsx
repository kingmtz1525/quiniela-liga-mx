// Banner del ganador de la quiniela (Cesar, 2026-12-06 ~22:18 CST).
// Solo se ve cuando la quiniela terminó (todos los partidos terminados):
// si hay ganador(es) muestra el trofeo con los nombres y el premio por
// ganador; si nadie acertó, dice "sin ganador". Mientras falten partidos
// por terminar no se muestra nada. Dorado: es el color del premio.
import { joinNames, winnerLine, type WinnerResult } from '../lib/quiniela'
import { InfoIcon, TrophyIcon } from './icons'

export function WinnerBanner({ winner }: { winner: WinnerResult }) {
  if (!winner.finished) return null
  if (winner.winners.length === 0) {
    return (
      <div className="card winner-banner winner-banner-none">
        <span className="winner-icon" style={{ background: 'var(--card-2)', borderColor: 'var(--line)', color: 'var(--muted)' }}>
          <InfoIcon size={28} />
        </span>
        <h2 style={{ margin: 0 }}>Quiniela terminada</h2>
        <p className="muted" style={{ marginBottom: 0 }}>
          {winnerLine(winner)}
        </p>
      </div>
    )
  }
  const names = joinNames(winner.winners.map((w) => w.participant.name))
  return (
    <div className="card winner-banner">
      <span className="winner-icon">
        <TrophyIcon size={28} />
      </span>
      <h2 style={{ margin: 0 }}>
        {winner.tied ? 'Empate — ganadores' : '¡Ganador de la quiniela!'}
      </h2>
      <p className="winner-names">{names}</p>
      <p className="muted" style={{ marginBottom: 0 }}>
        {winner.maxPoints} punto{winner.maxPoints === 1 ? '' : 's'} · Premio $
        {winner.prizePerWinner}
        {winner.tied ? ' para cada uno' : ''} (bote ${winner.prize})
      </p>
    </div>
  )
}
