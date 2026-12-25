-- QUINIELAS MX | Migración 0008: tokens push del organizador
--
-- Pedido de Cesar (2026-12-25): cuando alguien envíe su quiniela, que
-- le llegue una notificación a su app Android instalada para revisar y
-- confirmar el pago sin que se le pase. Vía Firebase Cloud Messaging
-- (gratis). Esta migración solo crea dónde guardar el token FCM del
-- teléfono de Cesar; el aviso lo manda la Edge Function quiniela-push
-- disparada por un Database Webhook sobre quiniela_participants.
--
-- Qué hace (defensivo e idempotente: se puede correr dos veces):
-- 1. Crea quiniela_push_tokens (token único, plataforma, fechas).
-- 2. RLS activado: solo `authenticated` (Cesar, el único con cuenta)
--    puede leer/insertar/actualizar/borrar sus tokens. `anon` no tiene
--    ninguna política: ningún participante puede ver ni tocar tokens.
--    La Edge Function lee y limpia tokens con service role (salta RLS).
-- 3. Al final lista la tabla y sus políticas para verificar en el
--    editor SQL: deben verse las 4 políticas de authenticated y
--    ninguna de anon/public.

begin;

create table if not exists public.quiniela_push_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.quiniela_push_tokens enable row level security;

drop policy if exists quiniela_push_tokens_select on public.quiniela_push_tokens;
create policy quiniela_push_tokens_select
  on public.quiniela_push_tokens
  for select
  to authenticated
  using (true);

drop policy if exists quiniela_push_tokens_insert on public.quiniela_push_tokens;
create policy quiniela_push_tokens_insert
  on public.quiniela_push_tokens
  for insert
  to authenticated
  with check (true);

drop policy if exists quiniela_push_tokens_update on public.quiniela_push_tokens;
create policy quiniela_push_tokens_update
  on public.quiniela_push_tokens
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists quiniela_push_tokens_delete on public.quiniela_push_tokens;
create policy quiniela_push_tokens_delete
  on public.quiniela_push_tokens
  for delete
  to authenticated
  using (true);

commit;

-- Verificación: columnas de la tabla y políticas que quedaron. Deben
-- verse token/platform/created_at/updated_at y 4 políticas, todas para
-- el rol authenticated; ninguna para anon ni public.
select
  c.column_name as columna,
  c.data_type as tipo,
  c.is_nullable as acepta_null
from information_schema.columns c
where c.table_schema = 'public'
  and c.table_name = 'quiniela_push_tokens'
order by c.ordinal_position;

select
  p.policyname as politica,
  p.cmd as operacion,
  p.roles as roles
from pg_policies p
where p.schemaname = 'public'
  and p.tablename = 'quiniela_push_tokens'
order by p.policyname;
