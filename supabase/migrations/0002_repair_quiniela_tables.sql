-- QUINIELA LIGA MX | Migración 0002: reparar las tablas de la quiniela
--
-- Por qué existe: la 0001 se aplicó con "Success" el 2026-12-06, pero las 5
-- tablas quiniela_* YA existían en el proyecto con OTRO diseño viejo
-- (quiniela_rounds tenía season/round_number/name/starts_at/ends_at en vez
-- de title/code; quiniela_matches tenía kickoff_at sin logos ni result;
-- quiniela_participants tenía display_name/email; quiniela_publications
-- tenía published_at/summary_json). Como la 0001 usa CREATE TABLE IF NOT
-- EXISTS, la creación se saltó en silencio y la app falló con "Could not
-- find the 'code' column of 'quiniela_rounds' in the schema cache".
-- Verificado 2026-12-06 ~16:07 CST: las 4 tablas principales tenían 0 filas
-- (rounds, matches, participants, picks), así que no se pierde ningún dato
-- al reemplazarlas. Ese diseño viejo no viene de esta app (no está en el
-- código ni en la 0001); su origen se desconoce.
--
-- Qué hace: borra las 5 tablas viejas (CASCADE, con sus políticas y
-- triggers viejos) y las vuelve a crear con el diseño exacto de la 0001,
-- que es el que usa la app (title/code en rounds, logos y result en
-- matches, name en participants, trigger anti-pronóstico-tardío, RLS).
-- Al aplicar, verificar: quiniela_rounds tiene title, code y created_by;
-- y correr NOTIFY pgrst, 'reload schema'; para refrescar la caché.

drop table if exists public.quiniela_publications cascade;
drop table if exists public.quiniela_picks cascade;
drop table if exists public.quiniela_participants cascade;
drop table if exists public.quiniela_matches cascade;
drop table if exists public.quiniela_rounds cascade;

create table public.quiniela_rounds (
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

create table public.quiniela_matches (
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

create table public.quiniela_participants (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.quiniela_rounds(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now(),
  constraint quiniela_participants_name_check check (length(name) between 1 and 40)
);
create unique index if not exists quiniela_participants_round_name_idx
  on public.quiniela_participants (round_id, lower(name));

create table public.quiniela_picks (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.quiniela_participants(id) on delete cascade,
  match_id uuid not null references public.quiniela_matches(id) on delete cascade,
  pick text not null,
  updated_at timestamptz not null default now(),
  constraint quiniela_picks_pick_check check (pick in ('home', 'draw', 'away')),
  constraint quiniela_picks_unique unique (participant_id, match_id)
);

create table public.quiniela_publications (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.quiniela_rounds(id) on delete cascade,
  match_id uuid references public.quiniela_matches(id) on delete set null,
  channel text not null,
  text text not null,
  created_at timestamptz not null default now(),
  constraint quiniela_publications_channel_check check (channel in ('telegram', 'whatsapp'))
);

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

drop policy if exists quiniela_participants_public_join on public.quiniela_participants;
create policy quiniela_participants_public_join on public.quiniela_participants
  for insert to anon with check (true);

drop policy if exists quiniela_picks_public_pick on public.quiniela_picks;
create policy quiniela_picks_public_pick on public.quiniela_picks
  for insert to anon with check (true);

drop policy if exists quiniela_picks_public_repick on public.quiniela_picks;
create policy quiniela_picks_public_repick on public.quiniela_picks
  for update to anon using (true) with check (true);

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
