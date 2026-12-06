-- QUINIELA LIGA MX | Migración 0001: tablas de la quiniela
--
-- Cómo aplicar: en el panel de Supabase abre el Editor SQL, crea una consulta
-- nueva, pega todo este archivo y pulsa Run. No borra ningún dato existente:
-- solo crea tablas nuevas en el mismo proyecto del POS.
--
-- Qué hace:
-- 1. `quiniela_rounds`: una ronda = una jornada o fase (ej. "Jornada 1
--    Clausura 2027"). Cada ronda tiene un `code` corto de 6 caracteres para
--    el link público /q/<code>.
-- 2. `quiniela_matches`: partidos de la ronda, con el id del evento en ESPN
--    (`espn_event_id`, único), equipos, sus logos (URL de ESPN, guardada al
--    importar), hora de inicio, marcador, estado
--    (scheduled/live/finished) y resultado ('home'|'draw'|'away').
-- 3. `quiniela_participants`: participantes por nombre (sin cuenta). Único
--    por ronda sin distinguir mayúsculas: (round_id, lower(name)).
-- 4. `quiniela_picks`: un pronóstico por participante y partido
--    ('home'|'draw'|'away'). 1 punto por acertar quién gana; 0 si falla.
-- 5. `quiniela_publications`: registro de cada publicación de la tabla
--    (canal 'telegram' o 'whatsapp').
-- 6. Un trigger impide crear o cambiar un pronóstico después del inicio
--    del partido (la app también lo bloquea en pantalla, con mensaje claro).
--
-- RLS: el grupo es de amigos y el link es la puerta, sin datos sensibles.
-- Cualquiera con el link puede VER rondas, partidos, participantes y
-- pronósticos, y puede registrarse y pronosticar. Solo el usuario
-- autenticado (admin, Cesar) puede crear/editar/borrar rondas y partidos
-- y poner resultados a mano.
--
-- PENDIENTE de aplicar (2026-12-06): al aplicar, verificar que existan las
-- 5 tablas, que un pronóstico después del kickoff sea rechazado por el
-- trigger, y que un participante sin login pueda leer una ronda por código.

create table if not exists public.quiniela_rounds (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  code text not null unique,
  status text not null default 'open',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  constraint quiniela_rounds_title_check check (length(title) between 1 and 80),
  constraint quiniela_rounds_code_check check (code ~ '^[A-Z2-9]{6}$'),
  constraint quiniela_rounds_status_check check (status in ('open', 'closed'))
);

create table if not exists public.quiniela_matches (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.quiniela_rounds(id) on delete cascade,
  espn_event_id text unique,
  home_team text not null,
  away_team text not null,
  home_short text,
  away_short text,
  home_logo_url text,
  away_logo_url text,
  kickoff timestamptz not null,
  home_score int,
  away_score int,
  status text not null default 'scheduled',
  result text,
  constraint quiniela_matches_teams_check check (length(home_team) between 1 and 80 and length(away_team) between 1 and 80),
  constraint quiniela_matches_status_check check (status in ('scheduled', 'live', 'finished')),
  constraint quiniela_matches_result_check check (result is null or result in ('home', 'draw', 'away')),
  constraint quiniela_matches_scores_check check (
    (home_score is null and away_score is null)
    or (home_score is not null and away_score is not null and home_score >= 0 and away_score >= 0)
  )
);

create table if not exists public.quiniela_participants (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.quiniela_rounds(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now(),
  constraint quiniela_participants_name_check check (length(name) between 1 and 40)
);
create unique index if not exists quiniela_participants_round_name_idx
  on public.quiniela_participants (round_id, lower(name));

create table if not exists public.quiniela_picks (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.quiniela_participants(id) on delete cascade,
  match_id uuid not null references public.quiniela_matches(id) on delete cascade,
  pick text not null,
  updated_at timestamptz not null default now(),
  constraint quiniela_picks_pick_check check (pick in ('home', 'draw', 'away')),
  constraint quiniela_picks_unique unique (participant_id, match_id)
);

create table if not exists public.quiniela_publications (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.quiniela_rounds(id) on delete cascade,
  match_id uuid references public.quiniela_matches(id) on delete set null,
  channel text not null,
  text text not null,
  created_at timestamptz not null default now(),
  constraint quiniela_publications_channel_check check (channel in ('telegram', 'whatsapp'))
);

-- Bloqueo por partido: ningún pronóstico se crea ni se cambia después del
-- inicio del partido. La app también lo revisa antes de guardar.
create or replace function public.quiniela_picks_check_kickoff()
returns trigger language plpgsql as $$
declare
  v_kickoff timestamptz;
begin
  select kickoff into v_kickoff
    from public.quiniela_matches
   where id = new.match_id;
  if v_kickoff is null then
    raise exception 'partido no encontrado';
  end if;
  if v_kickoff <= now() then
    raise exception 'este partido ya empezó: ya no se puede pronosticar';
  end if;
  return new;
end;
$$;

drop trigger if exists quiniela_picks_kickoff on public.quiniela_picks;
create trigger quiniela_picks_kickoff
  before insert or update on public.quiniela_picks
  for each row execute function public.quiniela_picks_check_kickoff();

alter table public.quiniela_rounds enable row level security;
alter table public.quiniela_matches enable row level security;
alter table public.quiniela_participants enable row level security;
alter table public.quiniela_picks enable row level security;
alter table public.quiniela_publications enable row level security;

revoke all on table public.quiniela_rounds from public, anon;
revoke all on table public.quiniela_matches from public, anon;
revoke all on table public.quiniela_participants from public, anon;
revoke all on table public.quiniela_picks from public, anon;
revoke all on table public.quiniela_publications from public, anon;
grant select on table public.quiniela_rounds to anon, authenticated;
grant select on table public.quiniela_matches to anon, authenticated;
grant select on table public.quiniela_participants to anon, authenticated;
grant select on table public.quiniela_picks to anon, authenticated;
grant select on table public.quiniela_publications to anon, authenticated;
grant select, insert, update, delete on table public.quiniela_rounds to authenticated;
grant select, insert, update, delete on table public.quiniela_matches to authenticated;
grant select, insert, update, delete on table public.quiniela_participants to authenticated;
grant select, insert, update, delete on table public.quiniela_picks to authenticated;
grant select, insert on table public.quiniela_publications to authenticated;
grant insert, update on table public.quiniela_participants to anon;
grant insert, update on table public.quiniela_picks to anon;

-- Lectura pública (el link es la puerta del grupo de amigos).
drop policy if exists quiniela_rounds_public_read on public.quiniela_rounds;
create policy quiniela_rounds_public_read on public.quiniela_rounds
  for select to anon, authenticated using (true);

drop policy if exists quiniela_matches_public_read on public.quiniela_matches;
create policy quiniela_matches_public_read on public.quiniela_matches
  for select to anon, authenticated using (true);

drop policy if exists quiniela_participants_public_read on public.quiniela_participants;
create policy quiniela_participants_public_read on public.quiniela_participants
  for select to anon, authenticated using (true);

drop policy if exists quiniela_picks_public_read on public.quiniela_picks;
create policy quiniela_picks_public_read on public.quiniela_picks
  for select to anon, authenticated using (true);

drop policy if exists quiniela_publications_public_read on public.quiniela_publications;
create policy quiniela_publications_public_read on public.quiniela_publications
  for select to anon, authenticated using (true);

-- Participantes sin login: registrarse y pronosticar.
drop policy if exists quiniela_participants_public_join on public.quiniela_participants;
create policy quiniela_participants_public_join on public.quiniela_participants
  for insert to anon with check (true);

drop policy if exists quiniela_picks_public_pick on public.quiniela_picks;
create policy quiniela_picks_public_pick on public.quiniela_picks
  for insert to anon with check (true);

drop policy if exists quiniela_picks_public_repick on public.quiniela_picks;
create policy quiniela_picks_public_repick on public.quiniela_picks
  for update to anon using (true) with check (true);

-- Admin autenticado: todo (rondas, partidos, resultados a mano, publicaciones).
drop policy if exists quiniela_rounds_admin on public.quiniela_rounds;
create policy quiniela_rounds_admin on public.quiniela_rounds
  for all to authenticated using (true) with check (true);

drop policy if exists quiniela_matches_admin on public.quiniela_matches;
create policy quiniela_matches_admin on public.quiniela_matches
  for all to authenticated using (true) with check (true);

drop policy if exists quiniela_participants_admin on public.quiniela_participants;
create policy quiniela_participants_admin on public.quiniela_participants
  for all to authenticated using (true) with check (true);

drop policy if exists quiniela_picks_admin on public.quiniela_picks;
create policy quiniela_picks_admin on public.quiniela_picks
  for all to authenticated using (true) with check (true);

drop policy if exists quiniela_publications_admin on public.quiniela_publications;
create policy quiniela_publications_admin on public.quiniela_publications
  for all to authenticated using (true) with check (true);

create index if not exists quiniela_matches_round_kickoff_idx
  on public.quiniela_matches (round_id, kickoff);
create index if not exists quiniela_matches_espn_idx
  on public.quiniela_matches (espn_event_id);
create index if not exists quiniela_participants_round_idx
  on public.quiniela_participants (round_id);
create index if not exists quiniela_picks_match_idx
  on public.quiniela_picks (match_id);
create index if not exists quiniela_publications_round_idx
  on public.quiniela_publications (round_id, created_at desc);
