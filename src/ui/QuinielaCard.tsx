// Tarjeta de la quiniela de un participante, lista para descargarse como
// imagen (PNG) con html-to-image. Usa SOLO estilos en línea con colores
// literales de la paleta futurista (#070B14, cian #00E5FF, esmeralda
// #00E676, dorado #E2B93B): al convertir a imagen se clona el nodo y las
// variables CSS del tema no siempre se resuelven igual, así que aquí no
// se depende de ellas.
//
// Nitidez (Cesar, 2026-12-06 ~17:16 CST): la tarjeta se puede renderizar a
// un ancho fijo grande (1080 px, instancia oculta para la captura) y todas
// las medidas escalan con ese ancho (cardScale(width), con piso 0.72 para
// que en pantallas angostas el texto no se vuelva ilegible), así nada se
// renderiza chico y luego se escala. La conversión espera a que las fuentes
// carguen (document.fonts.ready, en quinielaImage.ts) y usa pixelRatio 3.
//
// Código de la ronda: SOLO como marca de agua grande, diagonal, con
// opacidad baja (~0.07), DETRÁS del contenido (z-index 0; todo el texto va
// en un contenedor con z-index 1), para que se vea a qué quiniela
// pertenece sin cruzar las letras. El listón del encabezado lleva SOLO el
// nombre de la quiniela (Cesar, 2026-12-06 ~21:09 CST): antes decía
// "FINAL · LQ4ZPE" y el código en letras se encimaba con el texto
// "LIGA MX" del título; el código en letras ya no va ahí.
import { forwardRef, useLayoutEffect, useRef, useState } from 'react'
import {
  avatarHue,
  cardScale,
  ENTRY_FEE_MXN,
  leagueOf,
  matchFinalText,
  QUINIELA_CARD_DESIGN_WIDTH,
  teamInitials,
  type Match,
  type Participant,
  type Pick,
  type PotSummary,
  type Round,
} from '../lib/quiniela'
import { teamFullName } from '../lib/teamTheme'
import { LIGA_MX_LOGO_URL } from './LigaMxMark'
import { CheckIcon, LockIcon, XIcon } from './icons'

const INK = '#EDF2F8'
const MUTED = '#8B9BB4'
const ACCENT = '#00E676'
const CYAN = '#00E5FF'
const GOLD = '#E2B93B'
const CARD_BG = '#0E1626'
const CARD_BG_2 = '#142035'
const BG = '#070B14'
const LINE = '#1E2E4A'
const WATERMARK_OPACITY = 0.07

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

/**
 * Línea de un equipo dentro de un partido de la tarjeta: escudo, nombre
 * completo, etiqueta LOCAL / VISITA y, si es el equipo pronosticado, el
 * destaque verde con ✓ y el distintivo "Pronóstico" (Cesar, 2026-12-06
 * ~22:12 CST: en la fila vieja "GDL vs MTY" no se entendía qué se eligió
 * ni quién era local o visita). Recibe la escala `s` de la tarjeta para
 * que todas las medidas escalen igual que el resto (piso 0.72 en pantallas
 * angostas, 1.93 en la descarga a 1080 px). El distintivo dice solo
 * "Pronóstico" (sin "Tu") porque la misma tarjeta se ve en Mi Quiniela y
 * en "Quinielas registradas" del administrador, donde el pronóstico es del
 * participante, no del que mira.
 */
function MatchTeamLine({
  name,
  short,
  logoUrl,
  tag,
  picked,
  s,
}: {
  name: string
  short?: string | null
  logoUrl?: string | null
  tag: 'Local' | 'Visita'
  picked: boolean
  s: number
}) {
  const px = (n: number) => Math.round(n * s)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: px(10),
        padding: `${px(6)}px ${px(10)}px`,
        borderRadius: px(10),
        background: picked ? 'rgba(0,230,118,0.12)' : 'transparent',
        border: picked ? '1px solid rgba(0,230,118,0.55)' : '1px solid transparent',
      }}
    >
      <CardLogo name={name} short={short} logoUrl={logoUrl} size={px(40)} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontWeight: 800,
            fontSize: px(15),
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {teamFullName(name, short)}
        </div>
        <div
          style={{
            fontSize: px(11),
            color: MUTED,
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            marginTop: px(1),
          }}
        >
          {tag}
        </div>
      </div>
      {picked && (
        <span
          style={{
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: px(4),
            padding: `${px(3)}px ${px(8)}px`,
            borderRadius: 999,
            background: 'rgba(0,230,118,0.18)',
            color: ACCENT,
            fontSize: px(12),
            fontWeight: 800,
            whiteSpace: 'nowrap',
          }}
        >
          <CheckIcon size={px(13)} />
          Pronóstico
        </span>
      )}
    </div>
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
  /**
   * Ancho fijo de la tarjeta en px (default 560, la vista en pantalla).
   * Para la descarga se renderiza una instancia oculta a 1080 px: todas
   * las medidas escalan con cardScale(width), con piso 0.72 para que en
   * pantallas angostas el texto no se vuelva ilegible.
   */
  width?: number
}

/**
 * Envoltorio responsivo de la tarjeta para la vista en pantalla: mide el
 * ancho real del contenedor y renderiza la tarjeta a ese ancho (nunca más
 * de 560 px, el diseño base), para que quepa sin desbordamiento horizontal
 * y legible en el teléfono (Cesar, 2026-12-06 ~21:22 CST: en "Quinielas
 * registradas" la tarjeta desplegada se veía muy grande y no cabía).
 * La descarga sigue usando su propia instancia oculta a 1080 px, que no
 * pasa por aquí, así que la imagen sale igual de nítida.
 */
export const FitQuinielaCard = forwardRef<HTMLDivElement, Omit<QuinielaCardProps, 'width'>>(
  function FitQuinielaCard(props, ref) {
    const wrapRef = useRef<HTMLDivElement | null>(null)
    const [width, setWidth] = useState<number | null>(null)
    useLayoutEffect(() => {
      const el = wrapRef.current
      if (!el) return
      const update = () => {
        const next = el.clientWidth
        if (next > 0) setWidth(next)
      }
      update()
      if (typeof ResizeObserver === 'undefined') {
        // Sin ResizeObserver (navegador muy viejo): ancho del diseño base.
        setWidth((prev) => prev ?? QUINIELA_CARD_DESIGN_WIDTH)
        return
      }
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => ro.disconnect()
    }, [])
    return (
      <div ref={wrapRef} style={{ width: '100%', minWidth: 0 }}>
        {width !== null && (
          <QuinielaCard
            ref={ref}
            {...props}
            width={Math.min(width, QUINIELA_CARD_DESIGN_WIDTH)}
          />
        )}
      </div>
    )
  },
)

/**
 * Tarjeta de la quiniela, en el tema oscuro de la app. Se muestra en la
 * pestaña Mi Quiniela y es el nodo que se convierte a PNG para descargar.
 */
export const QuinielaCard = forwardRef<HTMLDivElement, QuinielaCardProps>(
  function QuinielaCard({ participant, round, matches, pickByMatch, points, pot, locked, width }, ref) {
    const w = width ?? QUINIELA_CARD_DESIGN_WIDTH
    // Escala de todas las medidas respecto al diseño base de 560 px, con
    // piso para que en pantallas angostas no se vuelva ilegible.
    const s = cardScale(w)
    const px = (n: number) => Math.round(n * s)
    const finishedCount = matches.filter((m) => m.status === 'finished').length
    return (
      <div
        ref={ref}
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: w,
          maxWidth: '100%',
          margin: '0 auto',
          background: `linear-gradient(160deg, ${CARD_BG_2} 0%, ${CARD_BG} 55%, ${BG} 100%)`,
          border: `1px solid ${LINE}`,
          borderRadius: px(14),
          padding: px(20),
          color: INK,
          fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
          boxSizing: 'border-box',
        }}
      >
        {/* Marca de agua: el código de la ronda, grande y diagonal, DETRÁS
            del contenido (z-index 0) y con opacidad baja, para que no cruce
            las letras. Todo el contenido va en el contenedor con z-index 1. */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              display: 'block',
              transform: 'rotate(-18deg)',
              fontFamily: "'Space Grotesk', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
              fontWeight: 800,
              fontSize: px(120),
              letterSpacing: '0.05em',
              lineHeight: 1,
              whiteSpace: 'nowrap',
              color: `rgba(255,255,255,${WATERMARK_OPACITY})`,
            }}
          >
            {round.code}
          </span>
        </div>

        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: px(10), marginBottom: px(4) }}>
            <img
              src={LIGA_MX_LOGO_URL}
              alt="Liga MX"
              width={px(40)}
              height={px(40)}
              crossOrigin="anonymous"
              style={{ objectFit: 'contain', display: 'block' }}
              onError={(e) => {
                ;(e.target as HTMLImageElement).style.display = 'none'
              }}
            />
            <div>
              <div
                style={{
                  fontFamily: "'Space Grotesk', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
                  fontWeight: 700,
                  fontSize: px(26),
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  lineHeight: 1.15,
                }}
              >
                Quiniela Liga MX
              </div>
              {/* Listón con SOLO el nombre de la quiniela: el código va
                  únicamente como marca de agua gigante detrás (ver arriba).
                  En su propia línea (block + fit-content) para que nunca se
                  encime con el título. */}
              <span
                style={{
                  display: 'block',
                  width: 'fit-content',
                  marginTop: px(8),
                  padding: `${px(2)}px ${px(10)}px`,
                  borderRadius: 999,
                  border: '1px solid rgba(0,230,118,0.45)',
                  background: 'rgba(0,230,118,0.14)',
                  color: ACCENT,
                  fontSize: px(13),
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {round.title}
              </span>
            </div>
          </div>
          <div
            style={{
              height: px(3),
              borderRadius: 999,
              background: `linear-gradient(90deg, ${CYAN}, ${ACCENT} 55%, ${GOLD})`,
              margin: `${px(10)}px 0 ${px(14)}px`,
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: px(8) }}>
            <div style={{ fontSize: px(19), fontWeight: 800 }}>{participant.name}</div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div
                style={{
                  fontFamily: "'Space Grotesk', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
                  fontSize: px(22),
                  fontWeight: 700,
                  color: ACCENT,
                  lineHeight: 1,
                }}
              >
                {points} pt{points === 1 ? '' : 's'}
              </div>
              <div style={{ color: MUTED, fontSize: px(12) }}>
                {finishedCount}/{matches.length} terminados
              </div>
            </div>
          </div>
          {locked && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: px(6),
                color: ACCENT,
                fontSize: px(13),
                fontWeight: 700,
                marginTop: px(4),
              }}
            >
              <LockIcon size={px(14)} />
              Quiniela enviada — ya no se puede modificar
            </div>
          )}
          {/* Filas de partidos rediseñadas (Cesar, 2026-12-06 ~22:12 CST):
              antes era una sola línea "GDL vs MTY" con un "Visita" verde a
              la derecha y no quedaba claro qué equipo se eligió ni quién
              era local o visita. Ahora cada partido es un bloque con una
              línea por equipo: escudo + NOMBRE COMPLETO + etiqueta LOCAL /
              VISITA, y la línea del equipo pronosticado va destacada en
              verde con ✓ y el distintivo "Pronóstico". El empate, cuando
              aplica, es una línea propia centrada y destacada. El pie del
              bloque trae la liga (si no es Liga MX) y el resultado final
              con si acertó o no. */}
          <div style={{ display: 'grid', gap: px(10), marginTop: px(14) }}>
            {matches.map((m) => {
              const pick = pickByMatch.get(m.id) ?? null
              const done = m.status === 'finished'
              const hit = done && pick !== null && pick === m.result
              const league = leagueOf(m)
              return (
                <div
                  key={m.id}
                  style={{
                    display: 'grid',
                    gap: px(6),
                    border: `1px solid ${LINE}`,
                    borderRadius: px(12),
                    background: 'rgba(255,255,255,0.03)',
                    padding: px(8),
                  }}
                >
                  <MatchTeamLine
                    name={m.home_team}
                    short={m.home_short}
                    logoUrl={m.home_logo_url}
                    tag="Local"
                    picked={pick === 'home'}
                    s={s}
                  />
                  <MatchTeamLine
                    name={m.away_team}
                    short={m.away_short}
                    logoUrl={m.away_logo_url}
                    tag="Visita"
                    picked={pick === 'away'}
                    s={s}
                  />
                  {pick === 'draw' && (
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: px(5),
                          padding: `${px(4)}px ${px(12)}px`,
                          borderRadius: 999,
                          background: 'rgba(0,230,118,0.18)',
                          border: '1px solid rgba(0,230,118,0.55)',
                          color: ACCENT,
                          fontSize: px(13),
                          fontWeight: 800,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <CheckIcon size={px(14)} />
                        Empate · Pronóstico
                      </span>
                    </div>
                  )}
                  {pick === null && (
                    <div style={{ textAlign: 'center', fontSize: px(12), color: MUTED }}>
                      Sin pronóstico
                    </div>
                  )}
                  {(done || league !== 'Liga MX') && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: px(8),
                        borderTop: `1px solid ${LINE}`,
                        marginTop: px(2),
                        padding: `${px(6)}px ${px(4)}px 0`,
                        fontSize: px(12),
                        color: MUTED,
                      }}
                    >
                      {league !== 'Liga MX' ? <span>{league}</span> : <span />}
                      {done && (
                        <span style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: px(4) }}>
                          {matchFinalText(m)}{' '}
                          {pick ? (
                            hit ? (
                              <span style={{ color: ACCENT, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: px(3) }}>
                                <CheckIcon size={px(13)} />
                                Acertaste
                              </span>
                            ) : (
                              <span style={{ color: '#ef4444', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: px(3) }}>
                                <XIcon size={px(13)} />
                                No acertaste
                              </span>
                            )
                          ) : (
                            'Sin pronóstico'
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {matches.length === 0 && (
              <div style={{ color: MUTED, fontSize: px(14) }}>Aún no hay partidos en esta quiniela.</div>
            )}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: px(8),
              marginTop: px(14),
              paddingTop: px(10),
              borderTop: `1px solid ${LINE}`,
              color: MUTED,
              fontSize: px(13),
            }}
          >
            <span>
              Costo ${ENTRY_FEE_MXN} por participación · {pot.participantes} pagado
              {pot.participantes === 1 ? '' : 's'}
              {pot.pendientes > 0 && ` · ${pot.pendientes} pendiente${pot.pendientes === 1 ? '' : 's'}`}
            </span>
            <span style={{ color: INK, fontWeight: 700, whiteSpace: 'nowrap' }}>
              Premio ${pot.premio}
            </span>
          </div>
          <div style={{ color: MUTED, fontSize: px(12), marginTop: px(6) }}>
            1 punto por acertar quién gana: Local, Empate o Visita.
          </div>
        </div>
      </div>
    )
  },
)
