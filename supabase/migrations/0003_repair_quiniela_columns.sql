-- QUINIELA LIGA MX | Migración 0003: reparar columnas faltantes
--
-- Por qué existe: la 0002 se reportó como "Success", pero la verificación
-- DIRECTA contra la API (2026-12-06 ~16:12 CST, con la llave pública)
-- demostró que el SQL ejecutado NO fue el del archivo 0002: las tablas
-- quedaron con un TERCER diseño (rounds con closes_at; matches con
-- position y SIN espn_event_id/home_short/away_short/home_score/away_score/
-- status; picks SIN created_at/updated_at; publications SIN match_id/
-- channel/text). La app no puede importar partidos de ESPN sin esas
-- columnas. Este archivo NO recrea tablas: solo agrega las columnas que
-- faltan (IF NOT EXISTS, seguro de correr dos veces), el índice único de
-- espn_event_id, el trigger anti-pronóstico-tardío y las políticas RLS.
-- La columna extra closes_at en rounds y position en matches se dejan
-- como están (no estorban a la app).
-- Al aplicar, verificar con REST: quiniela_matches?select=espn_event_id
-- debe dar 200, y quiniela_rounds debe seguir aceptando title/code.

-- rounds: closes_at existe pero no debe bloquear inserts (la app no lo manda).
alter table public.quiniela_rounds alter column closes_at drop not null;

-- matches: columnas que usa la app para importar de ESPN y sincronizar.
alter table public.quiniela_matches add column if not exists espn_event_id text;
alter table public.quiniela_matches add column if not exists home_short text;
alter table public.quiniela_matches add column if not exists away_short text;
alter table public.quiniela_matches add column if not exists home_score int;
alter table public.quiniela_matches add column if not exists away_score int;
alter table public.quiniela_matches add column if not exists status text not null default 'scheduled';
create unique index if not exists quiniela_matches_espn_idx
  on public.quiniela_matches (espn_event_id);

-- picks: columnas del diseño de la app.
alter table public.quiniela_picks add column if not exists created_at timestamptz not null default now();
alter table public.quiniela_picks add column if not exists updated_at timestamptz not null default now();

-- publications: columnas del diseño de la app.
alter table public.quiniela_publications add column if not exists match_id uuid references public.quiniela_matches(id) on delete set null;
alter table public.quiniela_publications add column if not exists channel text;
alter table public.quiniela_publications add column if not exists text text;

-- Trigger anti-pronóstico-tardío (la app también lo bloquea en pantalla).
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

-- RLS y permisos (idempotente: borra y recrea las políticas).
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

notify pgrst, 'reload schema';
