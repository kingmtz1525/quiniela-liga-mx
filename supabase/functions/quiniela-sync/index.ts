// quiniela-sync — Edge Function de la Quiniela Liga MX (Deno).
//
// Hace en el servidor lo mismo que la app hace en el navegador:
// 1. Consulta el scoreboard público de ESPN (sin llave, gratis) y actualiza
//    marcador/estado/resultado de los partidos sin terminar.
// 2. Cuando un partido recién termina, arma el texto de la tabla y, SI están
//    los secrets TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID, lo manda al grupo
//    de Telegram con la Bot API. Si no están, no falla: solo devuelve el
//    texto para compartirlo a mano por WhatsApp.
// 3. Registra cada publicación en quiniela_publications.
//
// Acciones (POST JSON):
// - { "action": "sync", "round_id": "<uuid>" } — sincroniza esa ronda
//   (sin round_id, sincroniza todas las rondas abiertas).
// - { "action": "publish", "round_id": "<uuid>", "match_id": "<uuid>|null" }
//   — arma el texto de la tabla y lo manda a Telegram si está configurado.
//
// Despliegue (cuando Cesar lo apruebe):
//   supabase functions deploy quiniela-sync
//   supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=...
// Programarla cada 15 min en días de partido: pg_cron en Supabase
// (select net.http_post(...)) o un workflow de GitHub Actions con curl.
// NO está programada todavía: la app también sincroniza al abrir y con el
// botón "Sincronizar resultados ahora".
import { createClient } from "npm:@supabase/supabase-js@2";

const ESPN_URL =
  "https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard";

type Pick = "home" | "draw" | "away";
type MatchStatus = "scheduled" | "live" | "finished";

interface Match {
  id: string;
  round_id: string;
  espn_event_id: string | null;
  home_team: string;
  away_team: string;
  kickoff: string;
  home_score: number | null;
  away_score: number | null;
  status: MatchStatus;
  result: Pick | null;
}

interface Participant {
  id: string;
  name: string;
}

interface PickRow {
  participant_id: string;
  match_id: string;
  pick: Pick;
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

function deriveResult(
  home: number | null,
  away: number | null,
): Pick | null {
  if (home === null || away === null) return null;
  if (home > away) return "home";
  if (home < away) return "away";
  return "draw";
}

function parseScore(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

interface EspnParsed {
  espn_event_id: string;
  home_score: number | null;
  away_score: number | null;
  status: MatchStatus;
  result: Pick | null;
}

function parseScoreboard(payload: unknown): EspnParsed[] {
  if (!payload || typeof payload !== "object") return [];
  const events = (payload as { events?: unknown[] }).events;
  if (!Array.isArray(events)) return [];
  const out: EspnParsed[] = [];
  for (const event of events) {
    if (!event || typeof event !== "object") continue;
    const ev = event as {
      id?: unknown;
      competitions?: Array<{
        status?: { type?: { state?: string; completed?: boolean } };
        competitors?: Array<{
          homeAway?: string;
          score?: string | null;
        }>;
      }>;
    };
    const competition = ev.competitions?.[0];
    if (!competition || typeof ev.id !== "string") continue;
    const home = competition.competitors?.find((c) => c.homeAway === "home");
    const away = competition.competitors?.find((c) => c.homeAway === "away");
    if (!home || !away) continue;
    const state = competition.status?.type?.state;
    const completed = competition.status?.type?.completed === true;
    const status: MatchStatus =
      state === "post" || completed
        ? "finished"
        : state === "in"
          ? "live"
          : "scheduled";
    const homeScore = parseScore(home.score);
    const awayScore = parseScore(away.score);
    out.push({
      espn_event_id: ev.id,
      home_score: homeScore,
      away_score: awayScore,
      status,
      result: status === "finished" ? deriveResult(homeScore, awayScore) : null,
    });
  }
  return out;
}

function dateKey(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  return parts.replaceAll("-", "");
}

interface StandingRow {
  name: string;
  points: number;
}

function computeStandings(
  participants: Participant[],
  matches: Match[],
  picks: PickRow[],
): StandingRow[] {
  const finished = new Map(
    matches.filter((m) => m.status === "finished").map((m) => [m.id, m]),
  );
  const rows = participants.map((p) => {
    let points = 0;
    for (const k of picks) {
      if (k.participant_id !== p.id) continue;
      const m = finished.get(k.match_id);
      if (m && m.result && k.pick === m.result) points += 1;
    }
    return { name: p.name, points };
  });
  rows.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "es"));
  return rows;
}

function standingsText(
  roundTitle: string,
  standings: StandingRow[],
  total: number,
  finished: number,
): string {
  const lines = [
    `🏆 Tabla Quiniela — ${roundTitle}`,
    `Partidos terminados: ${finished}/${total}`,
    "",
  ];
  if (standings.length === 0) lines.push("Aún no hay participantes.");
  else {
    standings.forEach((row, i) => {
      const medal =
        i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : `${i + 1}. `;
      lines.push(`${medal}${row.name} — ${row.points} pt${row.points === 1 ? "" : "s"}`);
    });
  }
  lines.push("", "⚽ Quiniela Liga MX");
  return lines.join("\n");
}

async function sendTelegram(text: string): Promise<boolean> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") {
    return json({ ok: false, message: "Método no permitido" }, 405);
  }

  let body: Record<string, unknown>
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, message: "Solicitud no válida" }, 400);
  }
  const roundId = typeof body.round_id === "string" ? body.round_id : null;
  const matchId = typeof body.match_id === "string" ? body.match_id : null;
  const action = body.action === "publish" ? "publish" : "sync";

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  async function loadRoundData(id: string) {
    const [{ data: round }, { data: matches }, { data: participants }] =
      await Promise.all([
        db.from("quiniela_rounds").select("id, title").eq("id", id).single(),
        db
          .from("quiniela_matches")
          .select("*")
          .eq("round_id", id)
          .order("kickoff", { ascending: true }),
        db.from("quiniela_participants").select("id, name").eq("round_id", id),
      ]);
    const ids = ((participants ?? []) as Participant[]).map((p) => p.id);
    let picks: PickRow[] = [];
    if (ids.length > 0) {
      const { data } = await db
        .from("quiniela_picks")
        .select("participant_id, match_id, pick")
        .in("participant_id", ids);
      picks = (data ?? []) as PickRow[];
    }
    return {
      round: round as { id: string; title: string } | null,
      matches: (matches ?? []) as Match[],
      participants: (participants ?? []) as Participant[],
      picks,
    };
  }

  if (action === "publish") {
    if (!roundId) return json({ ok: false, message: "Falta round_id" }, 400);
    const { round, matches, participants, picks } = await loadRoundData(roundId);
    if (!round) return json({ ok: false, message: "Ronda no encontrada" }, 404);
    const standings = computeStandings(participants, matches, picks);
    const finished = matches.filter((m) => m.status === "finished").length;
    let text = standingsText(round.title, standings, matches.length, finished);
    if (matchId) {
      const m = matches.find((x) => x.id === matchId);
      if (m && m.home_score !== null && m.away_score !== null) {
        text =
          `⚽ Final: ${m.home_team} ${m.home_score} - ${m.away_score} ${m.away_team}\n\n` +
          text;
      }
    }
    const sent = await sendTelegram(text);
    if (sent) {
      await db
        .from("quiniela_publications")
        .insert({ round_id: roundId, match_id: matchId, channel: "telegram", text });
    }
    return json({ ok: true, sent, telegram: sent, text });
  }

  // ---- sync ----
  let roundIds: string[]
  if (roundId) {
    roundIds = [roundId];
  } else {
    const { data } = await db
      .from("quiniela_rounds")
      .select("id")
      .eq("status", "open");
    roundIds = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
  }

  let updated = 0;
  let newlyFinished = 0;
  let telegramSent = false;
  const failedDates: string[] = [];

  for (const id of roundIds) {
    const { round, matches } = await loadRoundData(id);
    if (!round) continue;
    const dates = new Set<string>();
    for (const m of matches) {
      if (m.status !== "finished") dates.add(dateKey(m.kickoff));
    }
    dates.add(dateKey(new Date().toISOString()));

    const byEvent = new Map<string, EspnParsed>();
    for (const date of dates) {
      try {
        const res = await fetch(`${ESPN_URL}?dates=${date}`);
        if (!res.ok) throw new Error(`ESPN ${res.status}`);
        for (const p of parseScoreboard(await res.json())) {
          byEvent.set(p.espn_event_id, p);
        }
      } catch {
        failedDates.push(date);
      }
    }

    const finishedNow: Match[] = [];
    for (const m of matches) {
      if (!m.espn_event_id) continue;
      const fresh = byEvent.get(m.espn_event_id);
      if (!fresh) continue;
      const changed =
        fresh.status !== m.status ||
        fresh.home_score !== m.home_score ||
        fresh.away_score !== m.away_score ||
        fresh.result !== m.result;
      if (!changed) continue;
      const { error } = await db
        .from("quiniela_matches")
        .update({
          home_score: fresh.home_score,
          away_score: fresh.away_score,
          status: fresh.status,
          result: fresh.result,
        })
        .eq("id", m.id);
      if (error) continue;
      updated += 1;
      if (fresh.status === "finished" && m.status !== "finished") {
        newlyFinished += 1;
        finishedNow.push({ ...m, ...fresh });
      }
    }

    // Publicar la tabla por Telegram cuando un partido recién termina.
    if (finishedNow.length > 0) {
      const fresh = await loadRoundData(id);
      const standings = computeStandings(
        fresh.participants,
        fresh.matches,
        fresh.picks,
      );
      const finished = fresh.matches.filter((m) => m.status === "finished").length;
      for (const m of finishedNow) {
        const score =
          m.home_score !== null && m.away_score !== null
            ? `${m.home_score} - ${m.away_score}`
            : "—";
        const text =
          `⚽ Final: ${m.home_team} ${score} ${m.away_team}\n\n` +
          standingsText(round.title, standings, fresh.matches.length, finished);
        const sent = await sendTelegram(text);
        if (sent) {
          telegramSent = true;
          await db.from("quiniela_publications").insert({
            round_id: id,
            match_id: m.id,
            channel: "telegram",
            text,
          });
        }
      }
    }
  }

  return json({
    ok: true,
    updated,
    newlyFinished,
    telegram: telegramSent,
    failedDates,
  });
});
