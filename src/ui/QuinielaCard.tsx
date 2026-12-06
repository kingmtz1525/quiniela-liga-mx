// Tarjeta de la quiniela de un participante, lista para descargarse como
// imagen (PNG) con html-to-image. Usa SOLO estilos en línea con colores
// literales del tema oscuro (#0A0E17, neón #00E676, cian #22D3EE): al
// convertir a imagen se clona el nodo y las variables CSS del tema no
// siempre se resuelven igual, así que aquí no se depende de ellas.
import { forwardRef, useState } from 'react'
import {
  avatarHue,
  ENTRY_FEE_MXN,
  PICK_LABEL,
  teamInitials,
  type Match,
  type Participant,
  type Pick,
  type PotSummary,
  type Round,
} from '../lib/quiniela'
import { LIGA_MX_LOGO_URL } from './LigaMxMark'

const INK = '#f2f6fa'
const MUTED = '#93a1b5'
const ACCENT = '#00e676'
const CYAN = '#22d3ee'
const CARD_BG = '#121a2b'
const LINE = 'rgba(255,255,255,0.12)'

/** Escudo con fallback: si el logo de ESPN no carga, círculo con iniciales. */
function CardLogo({
  name,
  short,
  logoUrl,
  size = 44,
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
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          borderRadius: '50%',
          background: `hsl(${avatarHue(name)} 55% 38%)`,
          color: '#fff',
          fontWeight: 800,
          fontSize: Math.max(11, size * 0.3),
          flexShrink: 0,
          lineHeight: 1,
        }}
      >
        {teamInitials(name, short)}
      </span>
    )
  }
  return (
    <img
      src={logoUrl}
      alt={name}
      width={size}
      height={size}
      crossOrigin="anonymous"
      style={{ objectFit: 'contain', display: 'block', flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  )
}

export interface QuinielaCardProps {
  participant: Participant
  round: Round
  matches: Match[]
  /** Pronóstico por partido (borrador o lo ya guardado). */
  pickByMatch: Map<string, Pick>
  points: number
  pot: PotSummary
  locked: boolean
}

/**
 * Tarjeta de la quiniela, en el tema oscuro de la app. Se muestra en la
 * pestaña Mi Quiniela y es el nodo que se convierte a PNG para descargar.
 * Ancho fijo (560px) para que la imagen salga igual en cualquier teléfono.
 */
export const QuinielaCard = forwardRef<HTMLDivElement, QuinielaCardProps>(
  function QuinielaCard({ participant, round, matches, pickByMatch, points, pot, locked }, ref) {
    const finishedCount = matches.filter((m) => m.status === 'finished').length
    return (
      <div
        ref={ref}
        style={{
          width: 560,
          maxWidth: '100%',
          margin: '0 auto',
          background: `linear-gradient(160deg, #0e1524 0%, ${CARD_BG} 55%, #0a0e17 100%)`,
          border: `1px solid ${LINE}`,
          borderRadius: 18,
          padding: 20,
          color: INK,
          fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <img
            src={LIGA_MX_LOGO_URL}
            alt="Liga MX"
            width={40}
            height={40}
            crossOrigin="anonymous"
            style={{ objectFit: 'contain', display: 'block' }}
            onError={(e) => {
              ;(e.target as HTMLImageElement).style.display = 'none'
            }}
          />
          <div>
            <div
              style={{
                fontFamily: "'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif",
                fontWeight: 800,
                fontSize: 26,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                lineHeight: 1,
              }}
            >
              Quiniela Liga MX
            </div>
            <div style={{ color: MUTED, fontSize: 13 }}>
              {round.title} · Código {round.code}
            </div>
          </div>
        </div>
        <div
          style={{
            height: 3,
            borderRadius: 999,
            background: `linear-gradient(90deg, ${ACCENT}, ${CYAN})`,
            margin: '10px 0 14px',
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ fontSize: 19, fontWeight: 800 }}>{participant.name}</div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: ACCENT, lineHeight: 1 }}>
              {points} pt{points === 1 ? '' : 's'}
            </div>
            <div style={{ color: MUTED, fontSize: 12 }}>
              {finishedCount}/{matches.length} terminados
            </div>
          </div>
        </div>
        {locked && (
          <div style={{ color: ACCENT, fontSize: 13, fontWeight: 700, marginTop: 4 }}>
            🔒 Quiniela enviada — ya no se puede modificar
          </div>
        )}
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          {matches.map((m) => {
            const pick = pickByMatch.get(m.id) ?? null
            const done = m.status === 'finished'
            const hit = done && pick !== null && pick === m.result
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  border: `1px solid ${LINE}`,
                  borderRadius: 12,
                  background: 'rgba(255,255,255,0.03)',
                  padding: '8px 10px',
                }}
              >
                <CardLogo name={m.home_team} short={m.home_short} logoUrl={m.home_logo_url} size={40} />
                <span style={{ fontWeight: 700, fontSize: 14, flex: 1, minWidth: 0 }}>
                  {m.home_short ?? m.home_team}
                  <span style={{ color: MUTED, fontWeight: 400 }}> vs </span>
                  {m.away_short ?? m.away_team}
                </span>
                <CardLogo name={m.away_team} short={m.away_short} logoUrl={m.away_logo_url} size={40} />
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: 14,
                    color: pick ? ACCENT : MUTED,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {pick ? PICK_LABEL[pick] : '—'}
                </span>
                {done && (
                  <span style={{ fontSize: 13, color: MUTED, whiteSpace: 'nowrap' }}>
                    {m.home_score}-{m.away_score}{' '}
                    <span style={{ color: hit ? ACCENT : '#ff5470', fontWeight: 800 }}>
                      {pick ? (hit ? '✓' : '✗') : '·'}
                    </span>
                  </span>
                )}
              </div>
            )
          })}
          {matches.length === 0 && (
            <div style={{ color: MUTED, fontSize: 14 }}>Aún no hay partidos en esta ronda.</div>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 8,
            marginTop: 14,
            paddingTop: 10,
            borderTop: `1px solid ${LINE}`,
            color: MUTED,
            fontSize: 13,
          }}
        >
          <span>
            Costo ${ENTRY_FEE_MXN} por participación · {pot.participantes} participante
            {pot.participantes === 1 ? '' : 's'}
          </span>
          <span style={{ color: INK, fontWeight: 700, whiteSpace: 'nowrap' }}>
            Premio ${pot.premio}
          </span>
        </div>
        <div style={{ color: MUTED, fontSize: 12, marginTop: 6 }}>
          1 punto por acertar quién gana: Local, Empate o Visita.
        </div>
      </div>
    )
  },
)
