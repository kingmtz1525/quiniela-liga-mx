-- QUINIELA LIGA MX | Migración 0005: confirmación de pago
--
-- Pedido de Cesar (2026-12-06 ~17:16 CST): si alguien envía su quiniela
-- sin pagar, luego si pierde no querrá pagar y si gana sí querrá cobrar.
-- Cuando alguien envía su quiniela, Cesar debe poder confirmar que pagó.
-- Sin confirmación, ese participante no participa por el premio.
--
-- Qué hace (defensivo: IF NOT EXISTS / CREATE OR REPLACE, sin recrear
-- tablas — esta base ya tuvo tablas con diseños distintos, no se asume
-- nada de las columnas extra que pueda haber):
-- 1. Agrega payment_status a quiniela_participants ('pendiente' por
--    default; los participantes viejos quedan en 'pendiente') con check
--    constraint (solo 'pendiente' o 'confirmado').
-- 2. RPC SECURITY DEFINER confirm_quiniela_payment(participant_id): solo
--    pone payment_status='confirmado' (no toca nombre, teléfono ni
--    submitted_at, así que pasa el trigger de la 0004 que bloquea cambios
--    de nombre tras enviar). Solo la puede ejecutar `authenticated` (Cesar,
--    el único con cuenta); se revoca de public/anon para que ningún
--    participante sin login pueda confirmarse el pago a sí mismo.
-- El aviso a Cesar llega por WhatsApp: el participante manda su
-- comprobante al número del organizador con un mensaje prellenado (la app
-- genera el link wa.me); además el pendiente siempre se ve en el admin.
-- No hay botón de rechazo ni de borrado (no pedido).
-- Al aplicar, verificar: que payment_status exista con default
-- 'pendiente', que el RPC confirme el pago de un participante de prueba
-- sin tocar su nombre, y que un participante enviado siga bloqueado para
-- cambiar nombre/pronósticos (0004 intacta).

alter table public.quiniela_participants
  add column if not exists payment_status text default 'pendiente';

update public.quiniela_participants
   set payment_status = 'pendiente'
 where payment_status is null;

alter table public.quiniela_participants
  alter column payment_status set default 'pendiente';

alter table public.quiniela_participants
  alter column payment_status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'quiniela_participants_payment_status_check'
      and conrelid = 'public.quiniela_participants'::regclass
  ) then
    alter table public.quiniela_participants
      add constraint quiniela_participants_payment_status_check
      check (payment_status in ('pendiente', 'confirmado'));
  end if;
end $$;

-- 2. Confirmar el pago (solo el admin con cuenta; SECURITY DEFINER para
--    no abrir una política RLS amplia de update sobre participantes).
create or replace function public.confirm_quiniela_payment(participant_id uuid)
returns public.quiniela_participants
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.quiniela_participants;
begin
  update public.quiniela_participants
     set payment_status = 'confirmado'
   where id = participant_id
  returning * into v_row;
  if v_row is null then
    raise exception 'participante no encontrado';
  end if;
  return v_row;
end;
$$;

revoke all on function public.confirm_quiniela_payment(uuid) from public;
grant execute on function public.confirm_quiniela_payment(uuid) to authenticated;
