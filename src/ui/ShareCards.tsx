// Tarjetas compartibles como imagen (Cesar, 2026-12-12): la Tabla y la
// tarjeta del ganador, listas para mandarse al grupo de WhatsApp o a
// estados. Mismo patrón que QuinielaCard: SOLO estilos en línea con
// colores literales HUD (fondo #0D131C, pizarra #162130, neón #19D27B,
// cian #00E5FF, dorado del premio), instancia oculta a 1080 px para la
// captura nítida y todas las medidas escalando con ese ancho. El escudo
// nuevo va grande: cada imagen compartida es presencia de Quinielas MX.
import { forwardRef } from 'react'
import {
  avatarHue,
  cardScale,
  isPaid,
  joinNames,
  visibleStandingsRows,
  type Participant,
  type PotSummary,
  type Round,
  type WinnerResult,
} from '../lib/quiniela'
import { QuinielasMxMark } from './QuinielasMxMark'

const INK = '#EDF2F8'
const MUTED = '#8B9BB4'
const NEON = '#19D27B'
const CYAN = '#00E5FF'
const GOLD = '#E2B93B'
const BG = '#0D131C'
const CARD = '#162130'
const LINE = 'rgba(0,229,255,0.22)'

export interface ShareStandingRow {
  participant: Participant
  points: number
}

function CardShell({
  width,
  children,
}: {
  width: number
  children: (px: (n: number) => number) => React.ReactNode
}) {
  const s = cardScale(width)
  const px = (n: number) => Math.round(n * s)
  return (
    <div
      style={{
        width,
        boxSizing: 'border-box',
        background: `radial-gradient(120% 90% at 50% 0%, #16263d 0%, ${BG} 55%)`,
        color: INK,
        fontFamily: "'Inter', system-ui, sans-serif",
        padding: `${px(28)}px ${px(30)}px ${px(24)}px`,
        border: `${px(2)}px solid ${LINE}`,
        borderRadius: px(24),
      }}
    >
      {children(px)}
    </div>
  )
}

function CardHeader({
  px,
  round,
  heading,
  sub,
}: {
  px: (n: number) => number
  round: Round
  heading: string
  sub: string
}) {
  return (
    <div style={{ textAlign: 'center', marginBottom: px(18) }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <QuinielasMxMark size={px(120)} />
      </div>
      <div
        style={{
          fontFamily: "'Montserrat', system-ui, sans-serif",
          fontWeight: 700,
          fontSize: px(30),
          letterSpacing: px(2),
          marginTop: px(8),
        }}
      >
        QUINIELAS <span style={{ color: NEON }}>MX</span>
      </div>
      <div
        style={{
          fontFamily: "'Montserrat', system-ui, sans-serif",
          fontWeight: 700,
          fontSize: px(34),
          marginTop: px(10),
          lineHeight: 1.15,
          overflowWrap: 'anywhere',
        }}
      >
        {heading}
      </div>
      <div style={{ color: MUTED, fontSize: px(17), marginTop: px(6) }}>
        {round.title} · <span style={{ color: CYAN, fontWeight: 700 }}>{round.code}</span>
        {sub ? ` · ${sub}` : ''}
      </div>
    </div>
  )
}

function CardFooter({ px, url }: { px: (n: number) => number; url: string }) {
  return (
    <div
      style={{
        marginTop: px(18),
        paddingTop: px(14),
        borderTop: `1px solid ${LINE}`,
        textAlign: 'center',
        color: CYAN,
        fontSize: px(17),
        fontWeight: 700,
        overflowWrap: 'anywhere',
      }}
    >
      {url.replace(/^https?:\/\//, '')}
    </div>
  )
}

const MEDALS = ['🥇', '🥈', '🥉']

/** Imagen de la Tabla: posiciones, puntos, pago y premio acumulado. */
export const StandingsShareCard = forwardRef<
  HTMLDivElement,
  {
    round: Round
    rows: ShareStandingRow[]
    pot: PotSummary
    url: string
    /** Puntos provisionales por partido en vivo: se avisa en la imagen. */
    live?: boolean
    width?: number
  }
>(function StandingsShareCard({ round, rows, pot, url, live = false, width = 1080 }, ref) {
  const { visible, extra } = visibleStandingsRows(rows)
  return (
    <div ref={ref}>
      <CardShell width={width}>
        {(px) => (
          <>
            <CardHeader
              px={px}
              round={round}
              heading={live ? 'Tabla en vivo' : 'Tabla general'}
              sub={live ? 'puntos provisionales' : ''}
            />
            <div
              style={{
                background: CARD,
                border: `1px solid rgba(226,185,59,0.45)`,
                borderRadius: px(16),
                padding: `${px(14)}px ${px(18)}px`,
                textAlign: 'center',
                marginBottom: px(16),
              }}
            >
              <div style={{ color: MUTED, fontSize: px(15), letterSpacing: px(1) }}>
                PREMIO ACUMULADO
              </div>
              <div
                style={{
                  color: GOLD,
                  fontFamily: "'Montserrat', system-ui, sans-serif",
                  fontWeight: 700,
                  fontSize: px(44),
                  lineHeight: 1.1,
                }}
              >
                ${pot.premio}
              </div>
            </div>
            <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: px(16), padding: `${px(8)}px ${px(16)}px` }}>
              {visible.length === 0 && (
                <p style={{ color: MUTED, fontSize: px(17), textAlign: 'center' }}>
                  Aún no hay participantes.
                </p>
              )}
              {visible.map((row, i) => (
                <div
                  key={row.participant.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: px(12),
                    padding: `${px(9)}px 0`,
                    borderBottom: i === visible.length - 1 && extra === 0 ? 'none' : `1px solid ${LINE}`,
                  }}
                >
                  <span style={{ width: px(44), textAlign: 'center', fontSize: px(22), flexShrink: 0 }}>
                    {MEDALS[i] ?? `${i + 1}.`}
                  </span>
                  <span
                    style={{
                      width: px(40),
                      height: px(40),
                      borderRadius: '50%',
                      background: `hsl(${avatarHue(row.participant.name)} 65% 42%)`,
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: px(18),
                      flexShrink: 0,
                    }}
                  >
                    {row.participant.name.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        display: 'block',
                        fontWeight: 700,
                        fontSize: px(20),
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {row.participant.name}
                    </span>
                    <span style={{ display: 'block', color: isPaid(row.participant) ? NEON : GOLD, fontSize: px(14) }}>
                      {isPaid(row.participant) ? 'Pago confirmado' : 'Pago pendiente'}
                    </span>
                  </span>
                  <span
                    style={{
                      fontFamily: "'Montserrat', system-ui, sans-serif",
                      fontWeight: 700,
                      fontSize: px(26),
                      color: i === 0 ? NEON : INK,
                      flexShrink: 0,
                    }}
                  >
                    {row.points}
                    <span style={{ fontSize: px(14), color: MUTED, marginLeft: px(4) }}>pts</span>
                  </span>
                </div>
              ))}
              {extra > 0 && (
                <p style={{ color: MUTED, fontSize: px(16), textAlign: 'center', margin: `${px(10)}px 0` }}>
                  +{extra} participante{extra === 1 ? '' : 's'} más en la tabla completa
                </p>
              )}
            </div>
            <CardFooter px={px} url={url} />
          </>
        )}
      </CardShell>
    </div>
  )
})

/** Tarjeta del ganador oficial, lista para presumir en el grupo. */
export const WinnerShareCard = forwardRef<
  HTMLDivElement,
  { round: Round; winner: WinnerResult; url: string; width?: number }
>(function WinnerShareCard({ round, winner, url, width = 1080 }, ref) {
  const names = joinNames(winner.winners.map((w) => w.participant.name))
  return (
    <div ref={ref}>
      <CardShell width={width}>
        {(px) => (
          <>
            <CardHeader
              px={px}
              round={round}
              heading={winner.tied ? '¡GANADORES!' : '¡GANADOR!'}
              sub=""
            />
            <div
              style={{
                background: CARD,
                border: `2px solid rgba(226,185,59,0.65)`,
                borderRadius: px(18),
                padding: `${px(26)}px ${px(20)}px`,
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: px(54), lineHeight: 1 }}>🏆</div>
              <div
                style={{
                  fontFamily: "'Montserrat', system-ui, sans-serif",
                  fontWeight: 700,
                  fontSize: px(42),
                  lineHeight: 1.15,
                  marginTop: px(12),
                  overflowWrap: 'anywhere',
                }}
              >
                {names}
              </div>
              <div style={{ color: MUTED, fontSize: px(18), marginTop: px(10) }}>
                {winner.maxPoints} punto{winner.maxPoints === 1 ? '' : 's'}
                {winner.tied ? ' cada uno' : ''}
              </div>
              <div
                style={{
                  color: GOLD,
                  fontFamily: "'Montserrat', system-ui, sans-serif",
                  fontWeight: 700,
                  fontSize: px(52),
                  lineHeight: 1.1,
                  marginTop: px(14),
                }}
              >
                ${winner.prizePerWinner}
              </div>
              <div style={{ color: MUTED, fontSize: px(16) }}>
                {winner.tied ? 'de premio para cada uno' : 'de premio'} · bote ${winner.prize}
              </div>
            </div>
            <CardFooter px={px} url={url} />
          </>
        )}
      </CardShell>
    </div>
  )
})
