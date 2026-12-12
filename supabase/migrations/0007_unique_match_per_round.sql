-- QUINIELAS MX | Migración 0007: único de partido por quiniela
--
-- Auditoría 2026-12-12, aprobada por Cesar el mismo día: importar de
-- ESPN podía "robarle" un partido a otra quiniela. La raíz: las
-- migraciones 0001/0002 definieron espn_event_id con único GLOBAL
-- (columna unique + índice único quiniela_matches_espn_idx) y la 0003
-- re-agregó la columna sin único pero creó el mismo índice único
-- global. Con un único global, el mismo partido de ESPN no puede vivir
-- en dos quinielas: el upsert viejo movía la fila a la quiniela nueva
-- y la primera se quedaba sin ese partido. La app ya no hace upsert
-- (inserta solo los nuevos de ESTA quiniela), pero la base debe
-- permitir el mismo partido en varias quinielas y a la vez impedir
-- duplicarlo dentro de la misma.
--
-- Qué hace (defensivo e idempotente: se puede correr dos veces):
-- 1. Elimina cualquier restricción UNIQUE y cualquier índice único que
--    sea SOLO sobre (espn_event_id), si existe, buscándolo en el
--    catálogo (pg_constraint/pg_index) sin asumir su nombre: la tabla
--    viva puede traer el de la columna, el índice de 0001/0002/0003,
--    ambos o ninguno.
-- 2. Crea el único compuesto (round_id, espn_event_id) si no existe
--    ya uno equivalente. Los partidos capturados a mano tienen
--    espn_event_id NULL y en Postgres los NULL no chocan entre sí, así
--    que varios partidos manuales por quiniela siguen permitidos.
-- 3. Al final lista las restricciones/índices únicos de
--    quiniela_matches para confirmar el resultado en el editor SQL:
--    debe aparecer el único (round_id, espn_event_id) y ya ninguno
--    sobre (espn_event_id) solo (la llave primaria se queda).
-- No se tocan datos ni las demás tablas: hoy hay 1 solo partido con
-- espn_event_id y sin duplicados, así que el único compuesto se crea
-- sin conflicto.

begin;

-- 1. Fuera el único global sobre (espn_event_id), con el nombre que tenga.
do $$
declare
  v_attnum smallint;
  r record;
begin
  select attnum into v_attnum
  from pg_attribute
  where attrelid = 'public.quiniela_matches'::regclass
    and attname = 'espn_event_id'
    and not attisdropped;

  if v_attnum is null then
    raise notice 'quiniela_matches no tiene columna espn_event_id; nada que eliminar';
    return;
  end if;

  -- 1a. Restricciones UNIQUE sobre solo espn_event_id (p. ej. la que
  -- crea la definición de columna `espn_event_id text unique`).
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.quiniela_matches'::regclass
      and contype = 'u'
      and conkey = array[v_attnum]
  loop
    execute format('alter table public.quiniela_matches drop constraint %I', r.conname);
    raise notice 'Restricción única global eliminada: %', r.conname;
  end loop;

  -- 1b. Índices únicos independientes sobre solo espn_event_id (p. ej.
  -- quiniela_matches_espn_idx de 0001/0002/0003). Se excluyen la llave
  -- primaria y los índices que respaldan una restricción (esos caen
  -- con su restricción en 1a).
  for r in
    select n.nspname as schemaname, i.relname as indexname
    from pg_index x
    join pg_class i on i.oid = x.indexrelid
    join pg_namespace n on n.oid = i.relnamespace
    where x.indrelid = 'public.quiniela_matches'::regclass
      and x.indisunique
      and not x.indisprimary
      and x.indnkeyatts = 1
      and x.indkey[0] = v_attnum
      and x.indexprs is null
      and not exists (
        select 1 from pg_constraint c where c.conindid = x.indexrelid
      )
  loop
    execute format('drop index if exists %I.%I', r.schemaname, r.indexname);
    raise notice 'Índice único global eliminado: %.%', r.schemaname, r.indexname;
  end loop;
end $$;

-- 2. Único compuesto (round_id, espn_event_id), si no existe ya uno
-- equivalente (en cualquier orden de columnas).
do $$
declare
  v_round smallint;
  v_espn smallint;
  v_exists boolean;
begin
  select attnum into v_round
  from pg_attribute
  where attrelid = 'public.quiniela_matches'::regclass
    and attname = 'round_id'
    and not attisdropped;

  select attnum into v_espn
  from pg_attribute
  where attrelid = 'public.quiniela_matches'::regclass
    and attname = 'espn_event_id'
    and not attisdropped;

  if v_round is null or v_espn is null then
    raise exception 'Faltan columnas round_id/espn_event_id en quiniela_matches; no se crea el único compuesto';
  end if;

  select exists (
    select 1
    from pg_index x
    where x.indrelid = 'public.quiniela_matches'::regclass
      and x.indisunique
      and x.indnkeyatts = 2
      and x.indexprs is null
      and x.indpred is null
      and (
        (x.indkey[0] = v_round and x.indkey[1] = v_espn)
        or (x.indkey[0] = v_espn and x.indkey[1] = v_round)
      )
  ) into v_exists;

  if v_exists then
    raise notice 'Ya existía un único (round_id, espn_event_id); no se crea otro';
  else
    execute 'create unique index quiniela_matches_round_espn_idx
               on public.quiniela_matches (round_id, espn_event_id)';
    raise notice 'Índice único compuesto creado: quiniela_matches_round_espn_idx';
  end if;
end $$;

commit;

-- 3. Verificación: únicos que quedan en quiniela_matches. Debe verse el
-- compuesto (round_id, espn_event_id) y ninguno sobre (espn_event_id)
-- solo; la llave primaria (id) se queda como está.
select
  i.relname as indice,
  case
    when c.conname is not null then 'restricción ' || c.conname
    else 'índice'
  end as tipo,
  pg_get_indexdef(i.oid) as definicion
from pg_index x
join pg_class i on i.oid = x.indexrelid
left join pg_constraint c on c.conindid = x.indexrelid
where x.indrelid = 'public.quiniela_matches'::regclass
  and x.indisunique
order by i.relname;
