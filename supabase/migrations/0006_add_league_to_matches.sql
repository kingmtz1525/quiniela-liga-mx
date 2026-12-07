-- QUINIELA LIGA MX | Migración 0006: liga por partido
--
-- Pedido de Cesar (2026-12-06 ~21:09 CST): poder agregar partidos de la
-- semana aunque sean de otras ligas (LaLiga, Premier League, Serie A,
-- Bundesliga, Ligue 1, MLS u Otra), por si algún equipo no juega, para
-- completar la quiniela. Hoy todos los partidos son de Liga MX (la
-- importación es de ESPN mex.1).
--
-- Qué hace (defensivo: IF NOT EXISTS, sin tocar nada más):
-- 1. Agrega league a quiniela_matches (texto, default 'Liga MX'): las
--    filas viejas quedan como Liga MX. La app guarda la liga al importar
--    de ESPN (según el scoreboard consultado) y al capturar a mano, y la
--    muestra en la tarjeta del partido.
-- No se toca el trigger de bloqueo por kickoff ni las demás tablas.
-- Al aplicar, verificar: que la columna league exista con default
-- 'Liga MX', que un partido viejo lea como Liga MX y que un partido nuevo
-- de otra liga guarde su liga.

alter table public.quiniela_matches
  add column if not exists league text default 'Liga MX';
