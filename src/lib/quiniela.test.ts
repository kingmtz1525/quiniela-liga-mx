import { describe, expect, it } from 'vitest'
import {
  ADD_MATCH_DEADLINE_MINUTES,
  ADMIN_FEE_MXN,
  addMatchRejectionReason,
  adminNavActiveId,
  avatarHue,
  buildManualResult,
  applyLiveOverlay,
  buildInviteText,
  buildMatchFinishedText,
  buildReminderText,
  buildPaymentMessage,
  buildQuinielaRows,
  buildStandingsText,
  canAddMatch,
  canPick,
  cardScale,
  computeLiveStandings,
  computeProvisionalWinner,
  computeStandings,
  computeWinner,
  currentStreak,
  deriveResult,
  ENTRY_FEE_MXN,
  formatCardNumber,
  generateRoundCode,
  isAdminNavMode,
  isAdminPreview,
  isLocked,
  isPaid,
  joinNames,
  latestRound,
  LEAGUES,
  leagueLogoUrl,
  leagueNameForSlug,
  leagueOf,
  espnSlugForLeague,
  matchFinalText,
  missingParticipants,
  confirmedParticipants,
  ORGANIZER_WHATSAPP,
  ORGANIZER_WHATSAPP_DISPLAY,
  parseEspnScoreboard,
  pendingParticipants,
  paymentWhatsAppUrl,
  PAYMENT_CARD_NUMBER,
  pointsForPick,
  potSummary,
  provisionalResult,
  provisionalWinnerLine,
  quinielaImageFileName,
  roundForPosiciones,
  roundShareUrl,
  shouldPollLive,
  standingsImageFileName,
  splitRoundsByStatus,
  tabFromSearch,
  teamInitials,
  visibleStandingsRows,
  winnerImageFileName,
  winnerLine,
  type Match,
  type Participant,
  type Round,
  type EspnParsedMatch,
  type PickRow,
} from './quiniela'
import { teamColors, teamFullName, versusGradient } from './teamTheme'

function match(partial: Partial<Match> & { id: string }): Match {
  return {
    round_id: 'r1',
    espn_event_id: null,
    home_team: 'América',
    away_team: 'Chivas',
    home_short: 'AME',
    away_short: 'CHI',
    home_logo_url: null,
    away_logo_url: null,
    kickoff: '2026-12-06T20:00:00Z',
    home_score: null,
    away_score: null,
    status: 'scheduled',
    result: null,
    league: null,
    ...partial,
  }
}

function participant(
  id: string,
  name: string,
  submitted_at: string | null = null,
  payment_status: 'pendiente' | 'confirmado' = 'pendiente',
): Participant {
  return { id, round_id: 'r1', name, phone: null, submitted_at, payment_status }
}

describe('deriveResult', () => {
  it('local gana cuando mete más goles', () => {
    expect(deriveResult(2, 1)).toBe('home')
  })
  it('visita gana cuando mete más goles', () => {
    expect(deriveResult(0, 3)).toBe('away')
  })
  it('empate con mismo marcador', () => {
    expect(deriveResult(1, 1)).toBe('draw')
  })
  it('sin marcador no hay resultado', () => {
    expect(deriveResult(null, null)).toBeNull()
    expect(deriveResult(1, null)).toBeNull()
  })
})

describe('pointsForPick: 1 punto solo por acertar quién gana', () => {
  it('acierta local: 1 punto', () => {
    expect(pointsForPick('home', 'home')).toBe(1)
  })
  it('acierta empate: 1 punto', () => {
    expect(pointsForPick('draw', 'draw')).toBe(1)
  })
  it('acierta visita: 1 punto', () => {
    expect(pointsForPick('away', 'away')).toBe(1)
  })
  it('falla: 0 puntos', () => {
    expect(pointsForPick('home', 'away')).toBe(0)
    expect(pointsForPick('draw', 'home')).toBe(0)
  })
  it('partido sin terminar: 0 puntos', () => {
    expect(pointsForPick('home', null)).toBe(0)
    expect(pointsForPick(null, 'home')).toBe(0)
  })
})

describe('parseEspnScoreboard', () => {
  const payload = {
    events: [
      {
        id: '401931999',
        date: '2026-12-04T03:00Z',
        competitions: [
          {
            status: { type: { state: 'post', completed: true } },
            competitors: [
              { homeAway: 'home', score: '0', team: { displayName: 'Monterrey', abbreviation: 'MTY', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/220.png' } },
              { homeAway: 'away', score: '0', team: { displayName: 'Guadalajara', abbreviation: 'GDL', logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/219.png' } },
            ],
          },
        ],
      },
      {
        id: '401931987',
        date: '2026-12-07T02:07Z',
        competitions: [
          {
            status: { type: { state: 'pre', completed: false } },
            competitors: [
              { homeAway: 'home', score: null, team: { displayName: 'Guadalajara', abbreviation: 'GDL' } },
              { homeAway: 'away', score: null, team: { displayName: 'Monterrey', abbreviation: 'MTY' } },
            ],
          },
        ],
      },
      {
        id: '401932000',
        date: '2026-12-06T20:00Z',
        competitions: [
          {
            status: { type: { state: 'in', completed: false } },
            competitors: [
              { homeAway: 'home', score: '2', team: { displayName: 'Tigres', abbreviation: 'TIG' } },
              { homeAway: 'away', score: '1', team: { displayName: 'Toluca', abbreviation: 'TOL' } },
            ],
          },
        ],
      },
      { id: 'sin-competencia', date: '2026-12-06T20:00Z', competitions: [] },
    ],
  }

  it('convierte eventos de ESPN a partidos', () => {
    const parsed = parseEspnScoreboard(payload)
    expect(parsed).toHaveLength(3)
    expect(parsed[1].home_team).toBe('Guadalajara')
    expect(parsed[1].away_team).toBe('Monterrey')
    expect(parsed[1].home_short).toBe('GDL')
    expect(parsed[1].kickoff).toBe('2026-12-07T02:07Z')
  })

  it('guarda el logo de cada equipo desde ESPN', () => {
    const parsed = parseEspnScoreboard(payload)
    expect(parsed[0].home_logo_url).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/220.png')
    expect(parsed[0].away_logo_url).toBe('https://a.espncdn.com/i/teamlogos/soccer/500/219.png')
    expect(parsed[1].home_logo_url).toBeNull()
  })

  it('partido terminado: status finished y resultado empate 0-0', () => {
    const parsed = parseEspnScoreboard(payload)
    expect(parsed[0].status).toBe('finished')
    expect(parsed[0].home_score).toBe(0)
    expect(parsed[0].away_score).toBe(0)
    expect(parsed[0].result).toBe('draw')
  })

  it('partido programado: sin marcador ni resultado', () => {
    const parsed = parseEspnScoreboard(payload)
    expect(parsed[1].status).toBe('scheduled')
    expect(parsed[1].home_score).toBeNull()
    expect(parsed[1].result).toBeNull()
  })

  it('partido en vivo: status live y marcador parcial sin resultado', () => {
    const parsed = parseEspnScoreboard(payload)
    expect(parsed[2].status).toBe('live')
    expect(parsed[2].home_score).toBe(2)
    expect(parsed[2].result).toBeNull()
  })

  it('ignora eventos sin competencia y payloads vacíos', () => {
    expect(parseEspnScoreboard({ events: [] })).toEqual([])
    expect(parseEspnScoreboard(null)).toEqual([])
    expect(parseEspnScoreboard({})).toEqual([])
  })
})

describe('computeStandings', () => {
  const matches: Match[] = [
    match({ id: 'm1', status: 'finished', result: 'home', home_score: 2, away_score: 0 }),
    match({ id: 'm2', status: 'finished', result: 'draw', home_score: 1, away_score: 1 }),
    match({ id: 'm3', status: 'scheduled' }),
  ]
  const participants = [participant('p1', 'Cesar'), participant('p2', 'Ana'), participant('p3', 'Luis')]
  const picks: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'draw' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'home' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'draw' },
    { id: 'k7', participant_id: 'p3', match_id: 'm3', pick: 'away' },
  ]

  it('ordena por puntos desc y desempata por nombre', () => {
    const rows = computeStandings(participants, matches, picks)
    expect(rows.map((r) => r.participant.name)).toEqual(['Luis', 'Ana', 'Cesar'])
    expect(rows[0].points).toBe(2)
    expect(rows[1].points).toBe(1)
    expect(rows[2].points).toBe(1)
  })

  it('cuenta partidos jugados y pendientes', () => {
    const rows = computeStandings(participants, matches, picks)
    const luis = rows.find((r) => r.participant.name === 'Luis')!
    expect(luis.played).toBe(2)
    expect(luis.pending).toBe(1)
  })

  it('sin pronósticos todos quedan en 0', () => {
    const rows = computeStandings(participants, matches, [])
    expect(rows.every((r) => r.points === 0)).toBe(true)
  })
})

describe('canPick: bloqueo tras el inicio del partido', () => {
  const now = new Date('2026-12-06T19:00:00Z')

  it('se puede pronosticar antes del inicio', () => {
    expect(canPick(match({ id: 'm1', kickoff: '2026-12-06T20:00:00Z' }), now)).toBe(true)
  })
  it('no se puede pronosticar después del inicio', () => {
    expect(canPick(match({ id: 'm1', kickoff: '2026-12-06T18:00:00Z' }), now)).toBe(false)
  })
  it('no se puede pronosticar justo en el minuto del inicio', () => {
    expect(canPick(match({ id: 'm1', kickoff: '2026-12-06T19:00:00Z' }), now)).toBe(false)
  })
})

describe('canAddMatch: hasta 30 minutos antes del primer partido de la quiniela', () => {
  const now = new Date('2026-12-12T18:00:00Z')

  it('el límite es de 30 minutos', () => {
    expect(ADD_MATCH_DEADLINE_MINUTES).toBe(30)
  })
  it('quiniela vacía: rechaza un inicio en 29 minutos', () => {
    expect(canAddMatch('2026-12-12T18:29:00Z', [], now)).toBe(false)
  })
  it('quiniela vacía: permite un inicio en exactamente 30 minutos (límite incluido)', () => {
    expect(canAddMatch('2026-12-12T18:30:00Z', [], now)).toBe(true)
  })
  it('quiniela vacía: permite un inicio en 31 minutos', () => {
    expect(canAddMatch('2026-12-12T18:31:00Z', [], now)).toBe(true)
  })
  it('quiniela vacía: rechaza un inicio en el pasado', () => {
    expect(canAddMatch('2026-12-12T17:00:00Z', [], now)).toBe(false)
  })
  it('con un partido mañana, hoy sí se puede agregar otro', () => {
    expect(canAddMatch('2026-12-12T20:00:00Z', ['2026-12-13T19:00:00Z'], now)).toBe(true)
  })
  it('faltando 20 minutos para el primer partido, ya no se agrega aunque el nuevo sea mañana', () => {
    expect(canAddMatch('2026-12-13T19:00:00Z', ['2026-12-12T18:20:00Z'], now)).toBe(false)
  })
  it('faltando 31 minutos para el primer partido, todavía se puede agregar', () => {
    expect(canAddMatch('2026-12-13T19:00:00Z', ['2026-12-12T18:31:00Z'], now)).toBe(true)
  })
  it('agregar un partido más temprano que el existente, pero a más de 30 minutos', () => {
    expect(canAddMatch('2026-12-12T19:00:00Z', ['2026-12-12T21:00:00Z'], now)).toBe(true)
  })
  it('agregar un partido más temprano que el existente, a menos de 30 minutos: no', () => {
    expect(canAddMatch('2026-12-12T18:20:00Z', ['2026-12-12T21:00:00Z'], now)).toBe(false)
  })
  it('rechaza una fecha inválida', () => {
    expect(canAddMatch('no-es-una-fecha', [], now)).toBe(false)
  })
})

describe('addMatchRejectionReason: el motivo en palabras simples', () => {
  const now = new Date('2026-12-12T18:00:00Z')

  it('partido terminado', () => {
    expect(addMatchRejectionReason('2026-12-12T16:00:00Z', 'finished', [], now)).toBe(
      'Este partido ya terminó.',
    )
  })
  it('partido en juego', () => {
    expect(addMatchRejectionReason('2026-12-12T17:30:00Z', 'live', [], now)).toBe(
      'Este partido ya está en juego.',
    )
  })
  it('inicio en el pasado (aún programado)', () => {
    expect(addMatchRejectionReason('2026-12-12T17:00:00Z', 'scheduled', [], now)).toBe(
      'Este partido ya empezó.',
    )
  })
  it('quiniela vacía y empieza en menos de 30 minutos', () => {
    expect(addMatchRejectionReason('2026-12-12T18:20:00Z', 'scheduled', [], now)).toBe(
      'Este partido empieza en menos de 30 minutos.',
    )
  })
  it('ya pasó el límite: el primer partido empieza en 20 minutos', () => {
    expect(
      addMatchRejectionReason('2026-12-13T19:00:00Z', 'scheduled', ['2026-12-12T18:20:00Z'], now),
    ).toBe(
      'Ya no se pueden agregar partidos: solo hasta 30 minutos antes del primer partido de la quiniela.',
    )
  })
  it('válido: sin motivo', () => {
    expect(addMatchRejectionReason('2026-12-12T18:31:00Z', 'scheduled', [], now)).toBe('')
    expect(
      addMatchRejectionReason('2026-12-12T20:00:00Z', 'scheduled', ['2026-12-13T19:00:00Z'], now),
    ).toBe('')
  })
})

describe('generateRoundCode', () => {
  it('genera códigos de 6 caracteres sin caracteres confusos', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateRoundCode()
      expect(code).toMatch(/^[A-Z2-9]{6}$/)
      expect(code).not.toMatch(/[01IO]/)
    }
  })
  it('genera códigos distintos', () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateRoundCode()))
    expect(codes.size).toBeGreaterThan(15)
  })
})

describe('iniciales y color de fallback del logo', () => {
  it('usa la abreviatura cuando hay', () => {
    expect(teamInitials('Monterrey', 'MTY')).toBe('MTY')
  })
  it('sin abreviatura usa las iniciales del nombre', () => {
    expect(teamInitials('Guadalajara', null)).toBe('GU')
    expect(teamInitials('América', null)).toBe('AM')
  })
  it('el tono es estable para el mismo nombre', () => {
    expect(avatarHue('Cesar')).toBe(avatarHue('Cesar'))
    expect(avatarHue('Cesar')).toBeGreaterThanOrEqual(0)
    expect(avatarHue('Cesar')).toBeLessThan(360)
  })
})

describe('currentStreak: racha de aciertos seguidos', () => {
  const finished = (id: string, result: 'home' | 'draw' | 'away', kickoff: string) =>
    match({ id, status: 'finished', result, kickoff, home_score: 1, away_score: 0 })
  const ms: Match[] = [
    finished('m1', 'home', '2026-12-04T20:00:00Z'),
    finished('m2', 'draw', '2026-12-05T20:00:00Z'),
    finished('m3', 'home', '2026-12-06T20:00:00Z'),
    match({ id: 'm4', status: 'scheduled', kickoff: '2026-12-07T20:00:00Z' }),
  ]
  const allHits: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'draw' },
    { id: 'k3', participant_id: 'p1', match_id: 'm3', pick: 'home' },
  ]

  it('tres aciertos seguidos dan racha 3', () => {
    expect(currentStreak('p1', allHits, ms)).toBe(3)
  })
  it('un fallo en el último partido corta la racha a 0', () => {
    const picks: PickRow[] = [...allHits.slice(0, 2), { id: 'k3', participant_id: 'p1', match_id: 'm3', pick: 'away' }]
    expect(currentStreak('p1', picks, ms)).toBe(0)
  })
  it('un fallo en medio deja solo la racha posterior', () => {
    const picks: PickRow[] = [
      { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
      { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
      { id: 'k3', participant_id: 'p1', match_id: 'm3', pick: 'home' },
    ]
    expect(currentStreak('p1', picks, ms)).toBe(1)
  })
  it('sin pronósticos la racha es 0 y el partido programado no cuenta', () => {
    expect(currentStreak('p1', [], ms)).toBe(0)
    expect(currentStreak('p1', allHits, [match({ id: 'm4', status: 'scheduled' })])).toBe(0)
  })
  it('computeStandings incluye la racha en cada fila', () => {
    const rows = computeStandings([participant('p1', 'Cesar')], ms, allHits)
    expect(rows[0].streak).toBe(3)
    expect(rows[0].points).toBe(3)
  })
})

describe('teamTheme: colores de los clubes de Liga MX', () => {
  it('América es amarillo, Chivas es rojo', () => {
    expect(teamColors('América').primary).toBe('#FFDD00')
    expect(teamColors('Guadalajara').primary).toBe('#E31837')
    expect(teamColors('Chivas', 'CHI').primary).toBe('#E31837')
  })
  it('Cruz Azul, Tigres, Rayados, Pumas y Toluca tienen su color', () => {
    expect(teamColors('Cruz Azul').primary).toBe('#2B6DE8')
    expect(teamColors('Tigres UANL').primary).toBe('#FFDD00')
    expect(teamColors('Monterrey', 'MTY').primary).toBe('#0033A0')
    expect(teamColors('Pumas UNAM').primary).toBe('#C5A880')
    expect(teamColors('Toluca').primary).toBe('#E4002B')
  })
  it('la abreviatura también resuelve el club', () => {
    expect(teamColors('Monterrey', 'MTY').primary).toBe('#0033A0')
    expect(teamColors('Guadalajara', 'GDL').primary).toBe('#E31837')
  })
  it('un equipo fuera de la lista usa un tono estable derivado del nombre', () => {
    const a = teamColors('Equipo Inventado')
    const b = teamColors('Equipo Inventado')
    expect(a.primary).toBe(b.primary)
    expect(a.glow).toContain('0.45')
  })
  it('el gradiente de versus usa los colores de los dos equipos', () => {
    const g = versusGradient('América', 'Guadalajara', 'AME', 'GDL')
    expect(g).toContain('#FFDD00')
    expect(g).toContain('#E31837')
  })
})

describe('teamFullName: nombre completo en la tarjeta de la quiniela', () => {
  it('la abreviatura resuelve el nombre completo', () => {
    expect(teamFullName('Guadalajara', 'GDL')).toBe('Guadalajara')
    expect(teamFullName('Monterrey', 'MTY')).toBe('Monterrey')
    expect(teamFullName('América', 'AME')).toBe('América')
  })
  it('el apodo también resuelve el nombre completo', () => {
    expect(teamFullName('Chivas', 'CHI')).toBe('Guadalajara')
    expect(teamFullName('Rayados', 'MTY')).toBe('Monterrey')
    expect(teamFullName('Chivas')).toBe('Guadalajara')
  })
  it('nombres compuestos de ESPN se normalizan', () => {
    expect(teamFullName('Pumas UNAM')).toBe('Pumas UNAM')
    expect(teamFullName('Tigres UANL')).toBe('Tigres UANL')
    expect(teamFullName('Atlético San Luis')).toBe('Atlético San Luis')
    expect(teamFullName('FC Juárez')).toBe('Juárez')
  })
  it('San Luis no se confunde con Santos', () => {
    expect(teamFullName('Atlético San Luis', 'ASL')).toBe('Atlético San Luis')
    expect(teamFullName('Santos Laguna', 'SAN')).toBe('Santos Laguna')
  })
  it('un equipo de otra liga queda con su nombre guardado', () => {
    expect(teamFullName('Real Madrid', 'RMA')).toBe('Real Madrid')
    expect(teamFullName('Equipo Inventado')).toBe('Equipo Inventado')
  })
})

describe('potSummary: cuota $30 y $70 de administración', () => {
  it('la cuota es $30 y el admin siempre $70', () => {
    expect(ENTRY_FEE_MXN).toBe(30)
    expect(ADMIN_FEE_MXN).toBe(70)
  })
  it('sin participantes no hay bote ni premio', () => {
    expect(potSummary(0)).toEqual({ participantes: 0, pendientes: 0, recaudado: 0, admin: 70, premio: 0 })
  })
  it('1 participante: $30 recaudados, premio en 0 (no alcanza el admin)', () => {
    expect(potSummary(1)).toEqual({ participantes: 1, pendientes: 0, recaudado: 30, admin: 70, premio: 0 })
  })
  it('3 participantes: $90 recaudados, premio $20', () => {
    expect(potSummary(3)).toEqual({ participantes: 3, pendientes: 0, recaudado: 90, admin: 70, premio: 20 })
  })
  it('10 participantes: $300 recaudados, premio $230', () => {
    expect(potSummary(10)).toEqual({ participantes: 10, pendientes: 0, recaudado: 300, admin: 70, premio: 230 })
  })
  it('el premio nunca es negativo aunque falte para el admin', () => {
    expect(potSummary(2).premio).toBe(0)
    expect(potSummary(-5)).toEqual({ participantes: 0, pendientes: 0, recaudado: 0, admin: 70, premio: 0 })
  })
})

describe('potSummary: solo los pagos confirmados cuentan para el premio', () => {
  it('los pendientes no suman al bote, solo se informan', () => {
    expect(potSummary(2, 1)).toEqual({ participantes: 2, pendientes: 1, recaudado: 60, admin: 70, premio: 0 })
    expect(potSummary(3, 2)).toEqual({ participantes: 3, pendientes: 2, recaudado: 90, admin: 70, premio: 20 })
  })
  it('sin pagados no hay premio aunque haya muchos pendientes', () => {
    expect(potSummary(0, 5)).toEqual({ participantes: 0, pendientes: 5, recaudado: 0, admin: 70, premio: 0 })
  })
  it('5 pagados y 3 pendientes: premio $80 con 3 pendientes informados', () => {
    expect(potSummary(5, 3)).toEqual({ participantes: 5, pendientes: 3, recaudado: 150, admin: 70, premio: 80 })
  })
  it('los conteos negativos se tratan como 0', () => {
    expect(potSummary(3, -2).pendientes).toBe(0)
  })
})

describe('isPaid: estado del pago', () => {
  it('pendiente por defecto', () => {
    expect(isPaid(participant('p1', 'Cesar'))).toBe(false)
    expect(isPaid(null)).toBe(false)
    expect(isPaid(undefined)).toBe(false)
  })
  it('una fila vieja sin el campo (null/undefined) es pendiente', () => {
    const oldNull = { ...participant('p1', 'Cesar'), payment_status: null } as unknown as Participant
    const oldMissing = { ...participant('p1', 'Cesar'), payment_status: undefined } as unknown as Participant
    expect(isPaid(oldNull)).toBe(false)
    expect(isPaid(oldMissing)).toBe(false)
  })
  it('confirmado solo cuando payment_status es "confirmado"', () => {
    expect(isPaid(participant('p1', 'Cesar', null, 'confirmado'))).toBe(true)
    expect(isPaid(participant('p1', 'Cesar', null, 'pendiente'))).toBe(false)
  })
})

describe('resultado a mano por ganador (sin marcador)', () => {
  it('con Partido terminado marca el ganador y el partido como terminado', () => {
    expect(buildManualResult('home', true)).toEqual({
      result: 'home',
      status: 'finished',
      home_score: null,
      away_score: null,
    })
    expect(buildManualResult('draw', true)).toEqual({
      result: 'draw',
      status: 'finished',
      home_score: null,
      away_score: null,
    })
    expect(buildManualResult('away', true)).toEqual({
      result: 'away',
      status: 'finished',
      home_score: null,
      away_score: null,
    })
  })
  it('sin marcar terminado quita el resultado y vuelve a programado', () => {
    expect(buildManualResult('home', false)).toEqual({
      result: null,
      status: 'scheduled',
      home_score: null,
      away_score: null,
    })
  })
  it('terminado sin ganador no deja resultado', () => {
    expect(buildManualResult(null, true)).toEqual({
      result: null,
      status: 'scheduled',
      home_score: null,
      away_score: null,
    })
  })
})

describe('matchFinalText: texto del resultado final', () => {
  it('con marcador muestra el marcador', () => {
    expect(
      matchFinalText(
        match({ id: 'm1', home_score: 2, away_score: 1, status: 'finished', result: 'home' }),
      ),
    ).toBe('2 - 1')
  })
  it('sin marcador muestra el ganador (resultado a mano)', () => {
    expect(matchFinalText(match({ id: 'm1', status: 'finished', result: 'away' }))).toBe('Visita')
    expect(matchFinalText(match({ id: 'm1', status: 'finished', result: 'draw' }))).toBe('Empate')
    expect(matchFinalText(match({ id: 'm1', status: 'finished', result: 'home' }))).toBe('Local')
  })
  it('sin marcador ni resultado muestra —', () => {
    expect(matchFinalText(match({ id: 'm1', status: 'finished' }))).toBe('—')
  })
})

describe('aviso de pago por WhatsApp al organizador', () => {
  it('el mensaje lleva el nombre, la quiniela y el código, y confirma el pago (sin asumir comprobante: en efectivo no hay)', () => {
    const msg = buildPaymentMessage('Cesar', 'FINAL', '3GYGP6')
    expect(msg).toContain('Cesar')
    expect(msg).toContain('FINAL')
    expect(msg).toContain('3GYGP6')
    expect(msg).toContain('Te confirmo mi pago')
    expect(msg).not.toContain('comprobante')
  })
  it('el link va al WhatsApp del organizador con el mensaje prellenado', () => {
    // Número correcto de la quiniela (2026-12-06): 775 200 38 41. Cesar
    // primero dio el 775 220 38 41 por error y lo corrigió a las 19:42. El
    // viejo (771 755 39 67) sigue siendo el de los tickets de Modas Sophie.
    expect(ORGANIZER_WHATSAPP).toBe('527752003841')
    expect(ORGANIZER_WHATSAPP_DISPLAY).toBe('775 200 38 41')
    const url = paymentWhatsAppUrl('Cesar', 'FINAL', '3GYGP6')
    expect(url.startsWith('https://wa.me/527752003841?text=')).toBe(true)
    expect(decodeURIComponent(url)).toContain('ya envié mi quiniela FINAL (3GYGP6)')
  })
})

describe('pagos por confirmar: pendientes y confirmados', () => {
  const list = [
    participant('p1', 'Cesar', '2026-12-06T22:00:00Z', 'pendiente'),
    participant('p2', 'Ana', '2026-12-06T22:00:00Z', 'confirmado'),
    participant('p3', 'Luis', null, 'pendiente'),
    participant('p4', 'Sofía', null, 'confirmado'),
  ]
  it('pendientes son los no confirmados, incluidos los sin enviar', () => {
    expect(pendingParticipants(list).map((p) => p.id)).toEqual(['p1', 'p3'])
  })
  it('confirmados son solo los de pago confirmado', () => {
    expect(confirmedParticipants(list).map((p) => p.id)).toEqual(['p2', 'p4'])
  })
  it('sin participantes no hay pendientes ni confirmados', () => {
    expect(pendingParticipants([])).toEqual([])
    expect(confirmedParticipants([])).toEqual([])
  })
  it('una fila vieja sin payment_status se trata como pendiente', () => {
    const old = { ...participant('p5', 'Viejo'), payment_status: null } as Participant
    expect(pendingParticipants([old])).toHaveLength(1)
    expect(confirmedParticipants([old])).toHaveLength(0)
  })
})

describe('tarjeta digital de pago por transferencia', () => {
  it('formatCardNumber agrupa en bloques de 4', () => {
    expect(formatCardNumber('1234567812345678')).toBe('1234 5678 1234 5678')
    expect(formatCardNumber('1234 5678 1234 5678')).toBe('1234 5678 1234 5678')
  })
  it('el número de la tarjeta son 16 dígitos (sin escribirlo en el test)', () => {
    expect(PAYMENT_CARD_NUMBER).toMatch(/^\d{16}$/)
    const groups = formatCardNumber(PAYMENT_CARD_NUMBER).split(' ')
    expect(groups).toHaveLength(4)
    expect(groups.every((g) => g.length === 4)).toBe(true)
  })
})

describe('isLocked: quiniela bloqueada al enviar', () => {
  it('sin participante no hay bloqueo', () => {
    expect(isLocked(null)).toBe(false)
    expect(isLocked(undefined)).toBe(false)
  })
  it('sin enviar (submitted_at null) se puede seguir editando', () => {
    expect(isLocked(participant('p1', 'Cesar'))).toBe(false)
  })
  it('con submitted_at puesto queda bloqueada', () => {
    expect(isLocked(participant('p1', 'Cesar', '2026-12-06T22:00:00Z'))).toBe(true)
  })
  it('una fila vieja sin el campo (undefined) se trata como no enviada', () => {
    const old = { ...participant('p1', 'Cesar'), submitted_at: undefined } as unknown as Participant
    expect(isLocked(old)).toBe(false)
  })
})

describe('buildQuinielaRows: renglones de la quiniela de un participante', () => {
  const matches: Match[] = [
    match({ id: 'm1', status: 'finished', result: 'home', home_score: 2, away_score: 0 }),
    match({ id: 'm2', status: 'finished', result: 'draw', home_score: 1, away_score: 1 }),
    match({ id: 'm3', status: 'scheduled' }),
  ]
  const byMatch = new Map([
    ['m1', 'home' as const],
    ['m2', 'home' as const],
    ['m3', 'away' as const],
  ])

  it('marca acierto con 1 punto y fallo con 0', () => {
    const rows = buildQuinielaRows(matches, byMatch)
    expect(rows[0]).toMatchObject({ pick: 'home', hit: true, points: 1 })
    expect(rows[1]).toMatchObject({ pick: 'home', hit: false, points: 0 })
  })
  it('partido sin terminar: hit null aunque ya haya pronóstico', () => {
    const rows = buildQuinielaRows(matches, byMatch)
    expect(rows[2]).toMatchObject({ pick: 'away', hit: null, points: 0 })
  })
  it('sin pronóstico: pick null, hit null y 0 puntos', () => {
    const rows = buildQuinielaRows(matches, new Map([['m1', 'home' as const]]))
    expect(rows[1]).toMatchObject({ pick: null, hit: null, points: 0 })
    expect(rows[2]).toMatchObject({ pick: null, hit: null, points: 0 })
  })
  it('mantiene el orden de los partidos y uno por partido', () => {
    const rows = buildQuinielaRows(matches, new Map())
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => r.match.id)).toEqual(['m1', 'm2', 'm3'])
  })
  it('el bote del organizador usa solo los pagos confirmados (potSummary)', () => {
    expect(potSummary(5)).toEqual({ participantes: 5, pendientes: 0, recaudado: 150, admin: 70, premio: 80 })
    expect(potSummary(5, 2).premio).toBe(80)
    expect(potSummary(0).premio).toBe(0)
  })
})

describe('quinielaImageFileName: nombre del PNG descargable', () => {
  it('código en mayúsculas y nombre con guiones', () => {
    expect(quinielaImageFileName('HFYE4F', 'Cesar')).toBe('quiniela-HFYE4F-cesar.png')
  })
  it('quita acentos y espacios', () => {
    expect(quinielaImageFileName('abc123', 'César San Juan')).toBe('quiniela-ABC123-cesar-san-juan.png')
  })
  it('nombre vacío o raro no rompe el archivo', () => {
    expect(quinielaImageFileName('HFYE4F', '   ')).toBe('quiniela-HFYE4F-participante.png')
    expect(quinielaImageFileName('HFYE4F', 'Ana/María')).toBe('quiniela-HFYE4F-ana-maria.png')
  })
})

describe('ligas: partidos de otras ligas además de Liga MX', () => {
  it('las 8 ligas del selector, con su slug de ESPN (Otra sin slug)', () => {
    expect(LEAGUES.map((l) => l.name)).toEqual([
      'Liga MX',
      'LaLiga',
      'Premier League',
      'Serie A',
      'Bundesliga',
      'Ligue 1',
      'MLS',
      'Otra',
    ])
    expect(espnSlugForLeague('Liga MX')).toBe('mex.1')
    expect(espnSlugForLeague('LaLiga')).toBe('esp.1')
    expect(espnSlugForLeague('Premier League')).toBe('eng.1')
    expect(espnSlugForLeague('Serie A')).toBe('ita.1')
    expect(espnSlugForLeague('Bundesliga')).toBe('ger.1')
    expect(espnSlugForLeague('Ligue 1')).toBe('fra.1')
    expect(espnSlugForLeague('MLS')).toBe('usa.1')
    expect(espnSlugForLeague('Otra')).toBeNull()
    expect(espnSlugForLeague('Liga Inventada')).toBeNull()
  })
  it('el nombre de la liga por su slug de ESPN', () => {
    expect(leagueNameForSlug('mex.1')).toBe('Liga MX')
    expect(leagueNameForSlug('esp.1')).toBe('LaLiga')
    expect(leagueNameForSlug('eng.1')).toBe('Premier League')
    expect(leagueNameForSlug('slug-raro')).toBe('Liga MX')
  })
  it('el logo de cada liga en el CDN de ESPN (ids verificados)', () => {
    expect(leagueLogoUrl('Liga MX')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/22.png')
    expect(leagueLogoUrl('LaLiga')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/15.png')
    expect(leagueLogoUrl('Premier League')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/23.png')
    expect(leagueLogoUrl('Serie A')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/12.png')
    expect(leagueLogoUrl('Bundesliga')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/10.png')
    expect(leagueLogoUrl('Ligue 1')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/9.png')
    expect(leagueLogoUrl('MLS')).toBe('https://a.espncdn.com/i/leaguelogos/soccer/500/19.png')
    expect(leagueLogoUrl('Otra')).toBeNull()
    expect(leagueLogoUrl('Liga Inventada')).toBeNull()
  })
  it('leagueOf: la liga guardada, o Liga MX si la fila es vieja y no la trae', () => {
    expect(leagueOf(match({ id: 'm1', league: 'LaLiga' }))).toBe('LaLiga')
    expect(leagueOf(match({ id: 'm1', league: 'Liga MX' }))).toBe('Liga MX')
    expect(leagueOf(match({ id: 'm1', league: null }))).toBe('Liga MX')
    const oldRow = { ...match({ id: 'm1' }), league: undefined } as unknown as Match
    expect(leagueOf(oldRow)).toBe('Liga MX')
  })
  it('parseEspnScoreboard marca los partidos con la liga del scoreboard consultado', () => {
    const payload = {
      events: [
        {
          id: '1',
          date: '2026-12-06T20:00Z',
          competitions: [
            {
              status: { type: { state: 'pre', completed: false } },
              competitors: [
                { homeAway: 'home', score: null, team: { displayName: 'Real Madrid', abbreviation: 'RMA' } },
                { homeAway: 'away', score: null, team: { displayName: 'Barcelona', abbreviation: 'BAR' } },
              ],
            },
          ],
        },
      ],
    }
    expect(parseEspnScoreboard(payload, 'LaLiga')[0].league).toBe('LaLiga')
    expect(parseEspnScoreboard(payload)[0].league).toBe('Liga MX')
  })
})

describe('texto para compartir', () => {
  const standings = computeStandings(
    [participant('p1', 'Cesar'), participant('p2', 'Ana')],
    [match({ id: 'm1', status: 'finished', result: 'home' })],
    [
      { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
      { id: 'k2', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    ],
  )

  it('la tabla incluye medallas, nombres y puntos', () => {
    const text = buildStandingsText('Jornada 1', standings, 1, 1)
    expect(text).toContain('🥇 Cesar — 1 pt')
    expect(text).toContain('🥈 Ana — 0 pts')
    expect(text).toContain('Partidos terminados: 1/1')
  })

  it('el aviso de partido terminado incluye el marcador y la tabla', () => {
    const text = buildMatchFinishedText(
      'Jornada 1',
      match({ id: 'm1', status: 'finished', result: 'home', home_score: 2, away_score: 0 }),
      standings,
      1,
      1,
    )
    expect(text).toContain('Final: América 2 - 0 Chivas')
    expect(text).toContain('🥇 Cesar')
  })
})

describe('cardScale: escala de la tarjeta según su ancho en pantalla', () => {
  it('a 560 px la escala es 1 (diseño base de la tarjeta)', () => {
    expect(cardScale(560)).toBe(1)
  })

  it('a 1080 px la escala es 1080/560 (la descarga nítida no se toca)', () => {
    expect(cardScale(1080)).toBeCloseTo(1080 / 560, 10)
  })

  it('en escritorio (699 px) la escala sube proporcional', () => {
    expect(cardScale(699)).toBeCloseTo(699 / 560, 10)
  })

  it('en un teléfono (~330 px) la escala no baja de 0.72 para que se lea', () => {
    expect(cardScale(330)).toBe(0.72)
    expect(cardScale(200)).toBe(0.72)
  })
})

describe('computeWinner: ganador automático al terminar la quiniela', () => {
  // Dos partidos terminados (Local y Empate) y uno programado.
  const finishedMatches: Match[] = [
    match({ id: 'm1', status: 'finished', result: 'home', home_score: 2, away_score: 0 }),
    match({ id: 'm2', status: 'finished', result: 'draw', home_score: 1, away_score: 1 }),
  ]
  const unfinishedMatches: Match[] = [
    ...finishedMatches,
    match({ id: 'm3', status: 'scheduled' }),
  ]
  const people = [
    participant('p1', 'Cesar', null, 'confirmado'),
    participant('p2', 'Ana', null, 'confirmado'),
    participant('p3', 'Luis', null, 'confirmado'),
  ]
  const picksOneWinner: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'draw' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'draw' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'away' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'home' },
  ]
  const picksTieTwo: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'draw' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'away' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'home' },
  ]
  const picksTieAll: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'home' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'home' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'home' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'home' },
  ]
  const picksNobody: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'away' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'home' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'away' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'home' },
  ]

  it('un ganador: el de más puntos se lleva todo el premio', () => {
    const w = computeWinner(people, finishedMatches, picksOneWinner, 3)
    expect(w.finished).toBe(true)
    expect(w.winners.map((r) => r.participant.name)).toEqual(['Cesar'])
    expect(w.maxPoints).toBe(2)
    expect(w.tied).toBe(false)
    expect(w.prize).toBe(20) // 3 pagados × $30 − $70
    expect(w.prizePerWinner).toBe(20)
  })

  it('empate de 2: los dos ganan y el premio se reparte en partes iguales', () => {
    const w = computeWinner(people, finishedMatches, picksTieTwo, 3)
    expect(w.finished).toBe(true)
    expect(w.winners.map((r) => r.participant.name)).toEqual(['Ana', 'Cesar'])
    expect(w.maxPoints).toBe(1)
    expect(w.tied).toBe(true)
    expect(w.prizePerWinner).toBe(10)
  })

  it('empate de todos: los tres ganan y el premio se divide entre 3', () => {
    const w = computeWinner(people, finishedMatches, picksTieAll, 3)
    expect(w.winners).toHaveLength(3)
    expect(w.tied).toBe(true)
    expect(w.prizePerWinner).toBe(6) // $20 / 3, en pesos enteros
  })

  it('nadie acertó: quiniela terminada pero sin ganador', () => {
    const w = computeWinner(people, finishedMatches, picksNobody, 3)
    expect(w.finished).toBe(true)
    expect(w.winners).toEqual([])
    expect(w.maxPoints).toBe(0)
    expect(w.prizePerWinner).toBe(0)
  })

  it('quiniela sin terminar: no se declara ganador aunque alguien vaya ganando', () => {
    const w = computeWinner(people, unfinishedMatches, picksOneWinner, 3)
    expect(w.finished).toBe(false)
    expect(w.winners).toEqual([])
    expect(w.prizePerWinner).toBe(0)
  })

  it('sin partidos no hay quiniela terminada ni ganador', () => {
    const w = computeWinner(people, [], [], 3)
    expect(w.finished).toBe(false)
    expect(w.winners).toEqual([])
  })

  it('sin premio (pocos confirmados) el ganador se declara igual pero con $0', () => {
    const solo = [participant('p1', 'Cesar', null, 'confirmado')]
    const picks: PickRow[] = [
      { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
      { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'draw' },
    ]
    const w = computeWinner(solo, finishedMatches, picks, 1)
    expect(w.winners.map((r) => r.participant.name)).toEqual(['Cesar'])
    expect(w.prize).toBe(0) // 1 confirmado × $30 − $70 no alcanza
    expect(w.prizePerWinner).toBe(0)
  })

  it('el de más puntos no pagó: gana el mejor confirmado', () => {
    // Cesar (pendiente) tiene 2 aciertos, pero no puede ganar; Ana
    // (confirmada) tiene 1 y se lleva el premio sola.
    const mixed = [
      participant('p1', 'Cesar', null, 'pendiente'),
      participant('p2', 'Ana', null, 'confirmado'),
      participant('p3', 'Luis', null, 'confirmado'),
      participant('p4', 'Pedro', null, 'confirmado'),
    ]
    const picks: PickRow[] = [
      ...picksOneWinner,
      { id: 'k7', participant_id: 'p4', match_id: 'm1', pick: 'away' },
      { id: 'k8', participant_id: 'p4', match_id: 'm2', pick: 'home' },
    ]
    const w = computeWinner(mixed, finishedMatches, picks, 3, 1)
    expect(w.finished).toBe(true)
    expect(w.winners.map((r) => r.participant.name)).toEqual(['Ana'])
    expect(w.maxPoints).toBe(1)
    expect(w.tied).toBe(false)
    expect(w.prize).toBe(20) // 3 confirmados × $30 − $70
    expect(w.prizePerWinner).toBe(20)
    expect(winnerLine(w)).toBe('🏆 Ganador: Ana — 1 pt · Premio $20')
  })

  it('nadie confirmado acertó: sin ganador aunque un pendiente sí haya acertado', () => {
    // Cesar (pendiente) acertó los 2 partidos; Ana y Luis (confirmados) 0.
    const mixed = [
      participant('p1', 'Cesar', null, 'pendiente'),
      participant('p2', 'Ana', null, 'confirmado'),
      participant('p3', 'Luis', null, 'confirmado'),
    ]
    const picks: PickRow[] = [
      { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
      { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'draw' },
      { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
      { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'home' },
      { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'away' },
      { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'home' },
    ]
    const w = computeWinner(mixed, finishedMatches, picks, 2, 1)
    expect(w.finished).toBe(true)
    expect(w.winners).toEqual([])
    expect(w.maxPoints).toBe(0)
    expect(w.prizePerWinner).toBe(0)
    expect(winnerLine(w)).toBe('Sin ganador: ningún participante con pago confirmado acertó.')
  })

  it('sin ningún confirmado no hay ganador', () => {
    const allPending = [
      participant('p1', 'Cesar'),
      participant('p2', 'Ana'),
      participant('p3', 'Luis'),
    ]
    const w = computeWinner(allPending, finishedMatches, picksOneWinner, 0, 3)
    expect(w.finished).toBe(true)
    expect(w.winners).toEqual([])
    expect(w.maxPoints).toBe(0)
  })

  it('joinNames une nombres con "y" en español', () => {
    expect(joinNames([])).toBe('')
    expect(joinNames(['Ana'])).toBe('Ana')
    expect(joinNames(['Ana', 'Cesar'])).toBe('Ana y Cesar')
    expect(joinNames(['Ana', 'Cesar', 'Luis'])).toBe('Ana, Cesar y Luis')
  })

  it('winnerLine: un ganador, empate y sin ganador', () => {
    const one = computeWinner(people, finishedMatches, picksOneWinner, 3)
    expect(winnerLine(one)).toBe('🏆 Ganador: Cesar — 2 pts · Premio $20')
    const tie = computeWinner(people, finishedMatches, picksTieTwo, 3)
    expect(winnerLine(tie)).toBe('🏆 Empate entre Ana y Cesar — 1 pt c/u · Premio $10 c/u')
    const none = computeWinner(people, finishedMatches, picksNobody, 3)
    expect(winnerLine(none)).toBe('Sin ganador: nadie acertó ningún partido.')
    const open = computeWinner(people, unfinishedMatches, picksOneWinner, 3)
    expect(winnerLine(open)).toBe('')
  })

  it('el texto para publicar incluye la línea del ganador solo cuando terminó', () => {
    const standings = computeStandings(people, finishedMatches, picksOneWinner)
    const one = computeWinner(people, finishedMatches, picksOneWinner, 3)
    const text = buildStandingsText('FINAL', standings, 2, 2, one)
    expect(text).toContain('🏆 Ganador: Cesar — 2 pts · Premio $20')
    const open = computeWinner(people, unfinishedMatches, picksOneWinner, 3)
    const textOpen = buildStandingsText('FINAL', standings, 3, 2, open)
    expect(textOpen).not.toContain('Ganador')
    expect(textOpen).not.toContain('Empate entre')
  })
})

describe('isAdminPreview: franja "Volver a administrar" solo desde el admin', () => {
  it('?vista=admin es vista de participante desde el admin', () => {
    expect(isAdminPreview('?vista=admin')).toBe(true)
    expect(isAdminPreview('?vista=admin&x=1')).toBe(true)
  })

  it('el link público normal no muestra la franja', () => {
    expect(isAdminPreview('')).toBe(false)
    expect(isAdminPreview('?vista=otro')).toBe(false)
    expect(isAdminPreview('?x=1')).toBe(false)
  })
})

describe('splitRoundsByStatus: pestañas Activas/Historial', () => {
  const round = (id: string, status: 'open' | 'closed'): Round => ({
    id,
    title: id,
    code: 'ABC123',
    status,
    created_at: '2026-12-01T10:00:00.000Z',
  })

  it('separa abiertas y cerradas', () => {
    const { open, closed } = splitRoundsByStatus([
      round('a', 'open'),
      round('b', 'closed'),
      round('c', 'open'),
    ])
    expect(open.map((r) => r.id)).toEqual(['a', 'c'])
    expect(closed.map((r) => r.id)).toEqual(['b'])
  })

  it('sin jornadas, ambas listas quedan vacías', () => {
    expect(splitRoundsByStatus([])).toEqual({ open: [], closed: [] })
  })
})

describe('latestRound: jornada más reciente para Posiciones/Tabla', () => {
  const round = (id: string, created_at: string): Round => ({
    id,
    title: id,
    code: 'ABC123',
    status: 'open',
    created_at,
  })

  it('elige la de mayor fecha de creación aunque no venga primera', () => {
    const rounds = [
      round('vieja', '2026-12-01T10:00:00.000Z'),
      round('nueva', '2026-12-09T10:00:00.000Z'),
      round('media', '2026-12-05T10:00:00.000Z'),
    ]
    expect(latestRound(rounds)?.id).toBe('nueva')
    expect(latestRound([rounds[1], rounds[0]])?.id).toBe('nueva')
  })

  it('sin jornadas no hay destino', () => {
    expect(latestRound([])).toBeNull()
  })
})

describe('roundForPosiciones: Posiciones va a la abierta más reciente', () => {
  const round = (id: string, created_at: string, status: 'open' | 'closed'): Round => ({
    id,
    title: id,
    code: 'ABC123',
    status,
    created_at,
  })

  it('con una abierta más nueva que la cerrada, va a la abierta', () => {
    const rounds = [
      round('cerrada-vieja', '2026-12-01T10:00:00.000Z', 'closed'),
      round('abierta-nueva', '2026-12-09T10:00:00.000Z', 'open'),
    ]
    expect(roundForPosiciones(rounds)?.id).toBe('abierta-nueva')
  })

  it('aunque la cerrada sea la más reciente, va a la abierta', () => {
    const rounds = [
      round('abierta-vieja', '2026-12-01T10:00:00.000Z', 'open'),
      round('cerrada-nueva', '2026-12-09T10:00:00.000Z', 'closed'),
    ]
    expect(roundForPosiciones(rounds)?.id).toBe('abierta-vieja')
  })

  it('entre varias abiertas elige la más reciente', () => {
    const rounds = [
      round('abierta-media', '2026-12-05T10:00:00.000Z', 'open'),
      round('cerrada-nueva', '2026-12-09T10:00:00.000Z', 'closed'),
      round('abierta-vieja', '2026-12-01T10:00:00.000Z', 'open'),
    ]
    expect(roundForPosiciones(rounds)?.id).toBe('abierta-media')
  })

  it('sin abiertas va a la más reciente en general (última tabla)', () => {
    const rounds = [
      round('cerrada-vieja', '2026-12-01T10:00:00.000Z', 'closed'),
      round('cerrada-nueva', '2026-12-09T10:00:00.000Z', 'closed'),
    ]
    expect(roundForPosiciones(rounds)?.id).toBe('cerrada-nueva')
  })

  it('sin jornadas no hay destino (la barra manda a Quinielas)', () => {
    expect(roundForPosiciones([])).toBeNull()
  })
})

describe('tabFromSearch: pestaña inicial de la vista del participante', () => {
  it('?tab=tabla abre la Tabla', () => {
    expect(tabFromSearch('?vista=admin&tab=tabla')).toBe('tabla')
    expect(tabFromSearch('?tab=tabla')).toBe('tabla')
  })

  it('?tab=grupo abre Mi Quiniela', () => {
    expect(tabFromSearch('?tab=grupo')).toBe('grupo')
  })

  it('sin parámetro o con valor desconocido abre Jornada', () => {
    expect(tabFromSearch('')).toBe('jornada')
    expect(tabFromSearch('?vista=admin')).toBe('jornada')
    expect(tabFromSearch('?tab=otro')).toBe('jornada')
  })
})

describe('isAdminNavMode: modo Posiciones (?vista=admin&nav=admin)', () => {
  it('solo vista=admin Y nav=admin activan el modo', () => {
    expect(isAdminNavMode('?vista=admin&tab=tabla&nav=admin')).toBe(true)
    expect(isAdminNavMode('?nav=admin&vista=admin')).toBe(true)
  })

  it('?vista=admin sin nav=admin NO activa el modo (sigue "Ver como participante")', () => {
    expect(isAdminNavMode('?vista=admin&tab=tabla')).toBe(false)
    expect(isAdminNavMode('?vista=admin')).toBe(false)
  })

  it('sin vista=admin o sin parámetros no activa el modo', () => {
    expect(isAdminNavMode('?nav=admin')).toBe(false)
    expect(isAdminNavMode('?tab=tabla')).toBe(false)
    expect(isAdminNavMode('')).toBe(false)
    expect(isAdminNavMode('?vista=admin&nav=otro')).toBe(false)
  })
})

describe('adminNavActiveId: elemento activo de la barra inferior del admin', () => {
  it('en / es Quinielas (sin Home duplicado)', () => {
    expect(adminNavActiveId('/')).toBe('quinielas')
  })

  it('Perfil se activa por su ruta', () => {
    expect(adminNavActiveId('/admin/perfil')).toBe('perfil')
  })

  it('Pagos, Registradas y administrar jornada activan Quinielas', () => {
    expect(adminNavActiveId('/admin/pagos')).toBe('quinielas')
    expect(adminNavActiveId('/admin/registradas')).toBe('quinielas')
    expect(adminNavActiveId('/admin/abc123')).toBe('quinielas')
  })

  it('Posiciones está activa en /q/ con vista=admin&nav=admin', () => {
    expect(adminNavActiveId('/q/ABC123', '?vista=admin&tab=tabla&nav=admin')).toBe('tabla')
  })

  it('fuera del admin no activa ningún elemento', () => {
    expect(adminNavActiveId('/q/ABC123')).toBeNull()
    expect(adminNavActiveId('/q/ABC123', '?vista=admin&tab=tabla')).toBeNull()
    expect(adminNavActiveId('/q/ABC123', '?tab=tabla')).toBeNull()
  })
})

describe('tabla EN VIVO: puntos provisionales (Cesar, 2026-12-12)', () => {
  const ana = participant('p1', 'Ana', '2026-12-12T00:00:00Z', 'confirmado')
  const luis = participant('p2', 'Luis', '2026-12-12T00:00:00Z', 'confirmado')
  const pedro = participant('p3', 'Pedro', '2026-12-12T00:00:00Z', 'pendiente')
  const finished = match({ id: 'm1', status: 'finished', home_score: 2, away_score: 0, result: 'home' })
  const live = match({
    id: 'm2',
    status: 'live',
    home_score: 0,
    away_score: 1,
    clock: "67'",
    kickoff: '2026-12-13T02:07:00Z',
  })
  const picks: PickRow[] = [
    { id: 'k1', participant_id: 'p1', match_id: 'm1', pick: 'home' },
    { id: 'k2', participant_id: 'p1', match_id: 'm2', pick: 'home' },
    { id: 'k3', participant_id: 'p2', match_id: 'm1', pick: 'away' },
    { id: 'k4', participant_id: 'p2', match_id: 'm2', pick: 'away' },
    { id: 'k5', participant_id: 'p3', match_id: 'm1', pick: 'home' },
    { id: 'k6', participant_id: 'p3', match_id: 'm2', pick: 'away' },
  ]

  it('provisionalResult: oficial si terminó, el que va ganando si va en vivo', () => {
    expect(provisionalResult(finished)).toBe('home')
    expect(provisionalResult(live)).toBe('away')
    expect(provisionalResult(match({ id: 'm9' }))).toBeNull()
    expect(
      provisionalResult(match({ id: 'm8', status: 'live', home_score: 1, away_score: 1 })),
    ).toBe('draw')
  })

  it('suma el acierto en vivo como provisional sin tocar los oficiales', () => {
    const rows = computeLiveStandings([ana, luis, pedro], [finished, live], picks)
    const byName = new Map(rows.map((r) => [r.participant.name, r]))
    expect(byName.get('Ana')).toMatchObject({ officialPoints: 1, liveHits: 0, provisionalPoints: 1 })
    expect(byName.get('Luis')).toMatchObject({ officialPoints: 0, liveHits: 1, provisionalPoints: 1 })
    expect(byName.get('Pedro')).toMatchObject({ officialPoints: 1, liveHits: 1, provisionalPoints: 2 })
    // El líder provisional (Pedro, pendiente) va arriba en la tabla...
    expect(rows[0].participant.name).toBe('Pedro')
  })

  it('el líder provisional del premio es solo entre pagos confirmados', () => {
    const provisional = computeProvisionalWinner([ana, luis, pedro], [finished, live], picks, 2, 1)
    expect(provisional.hasLive).toBe(true)
    // Ana y Luis empatan a 1 provisional; Pedro tiene 2 pero no pagó.
    expect(provisional.leaders.map((r) => r.participant.name).sort()).toEqual(['Ana', 'Luis'])
    expect(provisional.tied).toBe(true)
    // Bote: 2 × $30 − $70 = $0; reparto $0 c/u.
    expect(provisional.prize).toBe(0)
    expect(provisionalWinnerLine(provisional)).toContain('Si así termina, empatan')
  })

  it('sin partido en vivo no hay líder provisional', () => {
    const provisional = computeProvisionalWinner([ana, luis], [finished], picks, 2)
    expect(provisional.hasLive).toBe(false)
    expect(provisional.leaders).toEqual([])
    expect(provisionalWinnerLine(provisional)).toBe('')
  })

  it('con bote, el premio provisional se reparte entre empatados', () => {
    const sofia = participant('p4', 'Sofia', '2026-12-12T00:00:00Z', 'confirmado')
    const all = [ana, luis, sofia]
    const provisional = computeProvisionalWinner(all, [finished, live], picks, 3)
    // 3 × $30 − $70 = $20 entre Ana y Luis = $10 c/u.
    expect(provisional.prize).toBe(20)
    expect(provisional.prizePerWinner).toBe(10)
  })

  it('applyLiveOverlay aplica marcador/minuto y respeta el resultado manual', () => {
    const espn: EspnParsedMatch[] = [
      {
        espn_event_id: 'e1',
        home_team: 'América',
        away_team: 'Chivas',
        home_short: 'AME',
        away_short: 'CHI',
        home_logo_url: null,
        away_logo_url: null,
        kickoff: live.kickoff,
        home_score: 1,
        away_score: 1,
        status: 'live',
        result: null,
        clock: "80'",
        league: 'Liga MX',
      },
    ]
    const scheduled = match({ id: 'm2', espn_event_id: 'e1', kickoff: live.kickoff })
    const [overlaid] = applyLiveOverlay([scheduled], espn)
    expect(overlaid).toMatchObject({ status: 'live', home_score: 1, away_score: 1, clock: "80'" })

    const manual = match({
      id: 'm3',
      espn_event_id: 'e1',
      status: 'finished',
      result: 'home',
      home_score: null,
      away_score: null,
    })
    const [kept] = applyLiveOverlay([manual], espn)
    expect(kept).toMatchObject({ status: 'finished', result: 'home', home_score: null })
  })

  it('shouldPollLive solo con partido empezado, sin terminar y de ESPN', () => {
    const now = new Date('2026-12-13T03:00:00Z')
    const inPlay = match({ id: 'm2', espn_event_id: 'e1', status: 'live', kickoff: '2026-12-13T02:07:00Z' })
    expect(shouldPollLive([inPlay], now)).toBe(true)
    // Aún no empieza: no se consulta.
    expect(shouldPollLive([{ ...inPlay, status: 'scheduled', kickoff: '2026-12-14T02:07:00Z' }], now)).toBe(false)
    // Ya terminó: no se consulta.
    expect(shouldPollLive([{ ...inPlay, status: 'finished' }], now)).toBe(false)
    // Sin evento de ESPN (a mano): no se consulta.
    expect(shouldPollLive([{ ...inPlay, espn_event_id: null }], now)).toBe(false)
    // Empezó hace más de 5 horas: ya no se consulta.
    expect(shouldPollLive([inPlay], new Date('2026-12-13T09:00:00Z'))).toBe(false)
  })

  it('parseEspnScoreboard trae el minuto en vivo', () => {
    const parsed = parseEspnScoreboard({
      events: [
        {
          id: 'e-live',
          date: '2026-12-13T02:07Z',
          competitions: [
            {
              status: { displayClock: "67'", type: { state: 'in', completed: false } },
              competitors: [
                { homeAway: 'home', score: '1', team: { displayName: 'Guadalajara', abbreviation: 'GDL' } },
                { homeAway: 'away', score: '0', team: { displayName: 'Cruz Azul', abbreviation: 'CAZ' } },
              ],
            },
          ],
        },
      ],
    })
    expect(parsed[0]).toMatchObject({ status: 'live', clock: "67'", home_score: 1, result: null })
  })
})

describe('recordatorio a los que faltan + invitar amigos (Cesar, 2026-12-12)', () => {
  const base = {
    roundTitle: 'FINAL',
    code: 'ABC123',
    url: 'https://quinielas-mx.pages.dev/q/ABC123',
    deadlineIso: '2026-12-14T02:07:00Z',
  }

  it('nadie falta: no hay texto (el admin avisa que ya están todos)', () => {
    expect(buildReminderText({ ...base, notSubmitted: [], notPaid: [] })).toBeNull()
  })

  it('solo falta pago: lista de pago sin lista de envío', () => {
    const text = buildReminderText({ ...base, notSubmitted: [], notPaid: ['Luis'] })
    expect(text).toContain('Faltan de pagar ($30): Luis')
    expect(text).not.toContain('Faltan de enviar')
    expect(text).toContain(base.url)
  })

  it('solo falta envío: lista de envío sin lista de pago', () => {
    const text = buildReminderText({ ...base, notSubmitted: ['Ana'], notPaid: [] })
    expect(text).toContain('Faltan de enviar su pronóstico: Ana')
    expect(text).not.toContain('Faltan de pagar')
  })

  it('varios nombres en ambas listas, separados y con hora límite', () => {
    const text = buildReminderText({
      ...base,
      notSubmitted: ['Ana', 'Luis', 'Pedro'],
      notPaid: ['Luis', 'Sofia'],
    })
    expect(text).toContain('Ana, Luis y Pedro')
    expect(text).toContain('Luis y Sofia')
    expect(text).toContain('primer partido empieza')
    expect(text).toContain('Quinielas MX')
  })

  it('missingParticipants separa envío y pago, ordenados por nombre', () => {
    const people = [
      participant('p1', 'Luis', null, 'pendiente'),
      participant('p2', 'Ana', '2026-12-12T00:00:00Z', 'pendiente'),
      participant('p3', 'Sofia', '2026-12-12T00:00:00Z', 'confirmado'),
    ]
    expect(missingParticipants(people)).toEqual({
      notSubmitted: ['Luis'],
      notPaid: ['Ana', 'Luis'],
    })
  })

  it('invitación con cuota, código y link', () => {
    const url = roundShareUrl('abc123', 'https://quinielas-mx.pages.dev/')
    expect(url).toBe('https://quinielas-mx.pages.dev/q/ABC123')
    const text = buildInviteText('FINAL', 'ABC123', url)
    expect(text).toContain('Cuota $30')
    expect(text).toContain(url)
    expect(text).toContain('Quinielas MX')
  })
})

describe('imagen de tabla/ganador para compartir', () => {
  it('tope de filas con "+N más"', () => {
    const rows = Array.from({ length: 20 }, (_, i) => i)
    expect(visibleStandingsRows(rows)).toEqual({ visible: rows.slice(0, 15), extra: 5 })
    expect(visibleStandingsRows([1, 2])).toEqual({ visible: [1, 2], extra: 0 })
  })

  it('nombres de archivo por código', () => {
    expect(standingsImageFileName('abc123')).toBe('tabla-quiniela-ABC123.png')
    expect(winnerImageFileName('abc123')).toBe('ganador-quiniela-ABC123.png')
  })
})
