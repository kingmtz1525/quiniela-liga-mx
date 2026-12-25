-- 0010: nombres únicos por quiniela (Cesar, 2026-12-25).
-- Respaldo en la base contra registros duplicados al mismo tiempo:
-- mismo nombre (sin distinguir mayúsculas ni espacios de los extremos)
-- no puede existir dos veces en la misma quiniela. La comparación con
-- acentos ("Cesar" = "CÉSAR") la hace el cliente antes de insertar
-- (src/lib/names.ts), porque unaccent no está garantizado en el plan
-- gratuito y ya existe un par histórico CÉSAR/Cesar en una quiniela.

create unique index if not exists quiniela_participants_round_name_idx
  on public.quiniela_participants (round_id, lower(btrim(name)));

-- Verificación: debe devolver el índice único.
select indexname, indexdef from pg_indexes
where tablename = 'quiniela_participants'
  and indexname = 'quiniela_participants_round_name_idx';
