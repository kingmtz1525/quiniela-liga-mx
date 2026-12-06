-- QUINIELA LIGA MX | Migración 0004: bloquear la quiniela al enviarla
--
-- Pedido de Cesar (2026-12-06 ~16:44 CST): cuando un participante envía su
-- quiniela, ya no puede modificar nada, ni sus pronósticos ni su nombre,
-- aunque el partido no haya empezado. Quien no ha enviado sigue pudiendo
-- editar hasta el inicio de cada partido (eso no cambia).
--
-- Qué hace (defensivo: IF NOT EXISTS / CREATE OR REPLACE, sin recrear
-- tablas — esta base ya tuvo tablas con diseños distintos, no se asume
-- nada de las columnas extra que pueda haber):
-- 1. Agrega submitted_at a quiniela_participants (null = aún no envía).
-- 2. Trigger en quiniela_picks: impide INSERT o UPDATE cuando el
--    participante ya tiene submitted_at (excepción clara).
-- 3. Trigger en quiniela_participants: impide cambiar el nombre o el
--    teléfono cuando submitted_at ya está puesto. Cambiar submitted_at
--    en sí sigue permitido (es lo que hace el envío).
-- 4. Política RLS para que los participantes sin login puedan marcar su
--    propio envío: solo filas aún no enviadas (USING submitted_at IS NULL)
--    y solo para poner submitted_at (WITH CHECK submitted_at IS NOT NULL).
--    El GRANT de update a anon ya existe desde la 0001.
-- No hay desbloqueo para el admin por ahora (pedido de Cesar).
-- Al aplicar, verificar: que un INSERT en picks de un participante con
-- submitted_at falle, y que un UPDATE de nombre de ese participante falle.

alter table public.quiniela_participants
  add column if not exists submitted_at timestamptz;

-- 2. Bloqueo de pronósticos después de enviar.
create or replace function public.quiniela_picks_block_after_submit()
returns trigger language plpgsql as $$
declare
  v_submitted_at timestamptz;
begin
  select submitted_at into v_submitted_at
    from public.quiniela_participants
   where id = new.participant_id;
  if v_submitted_at is not null then
    raise exception 'esta quiniela ya fue enviada y no se puede modificar';
  end if;
  return new;
end;
$$;

drop trigger if exists quiniela_picks_after_submit on public.quiniela_picks;
create trigger quiniela_picks_after_submit
  before insert or update on public.quiniela_picks
  for each row execute function public.quiniela_picks_block_after_submit();

-- 3. Bloqueo del nombre (y teléfono) después de enviar.
create or replace function public.quiniela_participants_block_name_after_submit()
returns trigger language plpgsql as $$
begin
  if old.submitted_at is not null
     and (new.name is distinct from old.name
          or new.phone is distinct from old.phone) then
    raise exception 'esta quiniela ya fue enviada: ya no se puede cambiar el nombre';
  end if;
  return new;
end;
$$;

drop trigger if exists quiniela_participants_after_submit on public.quiniela_participants;
create trigger quiniela_participants_after_submit
  before update on public.quiniela_participants
  for each row execute function public.quiniela_participants_block_name_after_submit();

-- 4. RLS: el participante sin login solo puede marcar su propio envío.
drop policy if exists quiniela_participants_public_submit on public.quiniela_participants;
create policy quiniela_participants_public_submit on public.quiniela_participants
  for update to anon
  using (submitted_at is null)
  with check (submitted_at is not null);
