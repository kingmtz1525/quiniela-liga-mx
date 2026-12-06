# Quiniela Liga MX

Quiniela de la Liga MX para un grupo de amigos: cada participante llena su
quiniela desde un link compartido por WhatsApp, todo se registra en un solo
lugar, los resultados se jalan automático de internet y la tabla de
posiciones se actualiza sola. Todo gratis, como el POS.

## Reglas (decididas por Cesar, 2026-12-06)

- **1 punto SOLO por acertar quién gana** (Local / Empate / Visita). 0 si falla.
  Sin puntos por marcador exacto: el participante no escribe marcador, solo
  elige Local / Empate / Visita.
- **Resultados automáticos de internet**: API pública de ESPN
  (`site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard`, sin llave),
  verificada el 2026-12-06 (HTTP 200, Apertura 2026 semifinales). Si ESPN
  falla, el admin pone el resultado a mano.
- **Cada partido con el logo de cada equipo**: la URL del logo viene en
  `competitors[].team.logo` de ESPN y se guarda en la BD al importar. Si un
  logo no carga, se muestran las iniciales del equipo en un círculo de color.
- **Publicar la tabla cada que termina un partido**: automático por Telegram
  (bot gratis) y compartir manual por WhatsApp. WhatsApp NO puede publicar
  solo en un grupo gratis (necesita Business API de paga): la app genera el
  texto y abre `wa.me` para compartirlo.
- Grupo cerrado de amigos. Liga MX varonil.

## Estado (v0, 2026-12-06)

- Admin (login Supabase, Cesar es dueño): crear ronda, importar partidos
  desde ESPN por fecha, editar/borrar partido, cerrar/reabrir ronda, poner
  resultado a mano, botón "Sincronizar resultados ahora".
- Link por ronda `/q/<código>`: el participante pone su nombre (si ya existe,
  lo recupera por nombre), ve cada partido como tarjeta grande con los logos
  de los equipos y "VS" en el centro, elige Local/Empate/Visita con botones
  grandes (con el logo del equipo), ve su progreso ("Llevas 4 de 9") y le da
  a **Enviar quiniela** (botón grande fijo abajo). Al enviar ve la
  confirmación con el resumen de sus pronósticos con logos. Puede cambiar
  cada pronóstico hasta que empiece su partido (la BD también lo bloquea con
  trigger).
- Sincronización: al abrir la app y con el botón manual se consulta ESPN, se
  actualizan marcador/estado de los partidos terminados y se recalculan los
  puntos. Edge Function `quiniela-sync` hace lo mismo en servidor y, si hay
  bot de Telegram configurado, manda la tabla al grupo.
- Tabla de posiciones en vivo: puntos desc, desempate por aciertos y luego
  nombre; medallas 🥇🥈🥉, avatares con iniciales y logos en cada renglón.
  Vista por participante (✓/✗ por partido) y vista de todos los pronósticos
  por partido (admin).
- PWA instalable ("Quiniela MX"), móvil primero, en español.

## Desarrollo

```bash
cp .env.example .env   # ya trae la URL y la clave pública del proyecto
npm install
npm run dev            # http://localhost:5173
npm test               # Vitest
npm run build          # tsc + vite build
npm run lint           # ESLint
```

## Base de datos

La migración `supabase/migrations/0001_quiniela_tables.sql` crea las 5
tablas propias (`quiniela_rounds`, `quiniela_matches`,
`quiniela_participants`, `quiniela_picks`, `quiniela_publications`) con RLS
(el link es la puerta del grupo: lectura pública y pronósticos sin login;
el admin autenticado puede todo) y un trigger que impide pronosticar
después del inicio del partido.
**Está pendiente de aplicar** en el proyecto de Supabase (mismo proyecto del
POS): sin ella, la app muestra el error de conexión al abrir cualquier
sección. No toca ninguna tabla del POS, del checador ni de MIS FINANZAS.

## Telegram (publicación automática)

1. Hablar con [@BotFather](https://t.me/BotFather) en Telegram, crear el bot
   y guardar el token.
2. Agregar el bot al grupo y sacar el `chat_id` del grupo (con
   [@RawDataBot](https://t.me/RawDataBot) o viendo el `chat.id` de un mensaje).
3. Desplegar la función y poner los secrets:
   ```bash
   supabase functions deploy quiniela-sync
   supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=...
   ```
4. Programarla cada 15 min en días de partido: pg_cron en Supabase o un
   workflow de GitHub Actions que haga POST a la URL de la función.
   **No está programada todavía.** Sin bot configurado, la función igual
   sincroniza y devuelve el texto; la app muestra el botón de WhatsApp.

## Publicación (pendiente)

- Crear el repo `kingmtz1525/quiniela-liga-mx` en GitHub (público, como el POS)
  y publicar el andamio.
- Aplicar la migración `0001_quiniela_tables.sql` con aprobación de Cesar.
- Conectar Cloudflare Pages al repo para el despliegue automático.
- Configurar el bot de Telegram con Cesar (pasos arriba).
