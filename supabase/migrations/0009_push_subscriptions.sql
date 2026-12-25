-- 0009: suscripciones Web Push del jugador (Cesar, 2026-12-25).
-- Cuando Cesar confirma el pago, al jugador que aceptó notificaciones
-- en la app del jugador le llega "Pago confirmado". La suscripción se
-- liga al participante; el envío lo hace la Edge Function quiniela-push
-- con service role (lee y borra suscripciones muertas).
--
-- RLS: el jugador es anon (identidad solo por nombre, como el resto de
-- la quiniela). Puede insertar y actualizar su suscripción (upsert por
-- endpoint al cambiar de nombre/quiniela en el mismo teléfono), pero
-- NO leer ni borrar: nadie puede enumerar endpoints ajenos.

create table if not exists public.quiniela_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.quiniela_participants (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quiniela_push_subscriptions_participant_idx
  on public.quiniela_push_subscriptions (participant_id);

alter table public.quiniela_push_subscriptions enable row level security;

drop policy if exists "jugador inserta su suscripcion" on public.quiniela_push_subscriptions;
create policy "jugador inserta su suscripcion"
  on public.quiniela_push_subscriptions
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "jugador actualiza su suscripcion" on public.quiniela_push_subscriptions;
create policy "jugador actualiza su suscripcion"
  on public.quiniela_push_subscriptions
  for update
  to anon, authenticated
  using (true)
  with check (true);

-- Verificación: debe devolver la tabla con RLS activa y 2 políticas.
select relname, relrowsecurity from pg_class where relname = 'quiniela_push_subscriptions';
select policyname, cmd, roles from pg_policies where tablename = 'quiniela_push_subscriptions';
