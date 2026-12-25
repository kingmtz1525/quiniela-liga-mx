// quiniela-push — Edge Function de Quinielas MX (Deno).
//
// Pedido de Cesar (2026-12-25): cuando un participante envía su
// quiniela y queda con pago pendiente, a Cesar le llega una
// notificación push en su app Android instalada para revisar y
// confirmar sin que se le pase.
//
// Flujo: un Database Webhook de Supabase sobre quiniela_participants
// (evento UPDATE; ver el paso exacto en GOAL.md) llama a esta función
// con el payload { type, table, record, old_record }. Aquí se filtra
// que sea un envío NUEVO con pago pendiente, se leen los tokens FCM de
// quiniela_push_tokens (migración 0008) con service role y se manda el
// push por FCM HTTP v1 a cada token. Tokens muertos (UNREGISTERED) se
// borran de la tabla.
//
// Secretos (nunca en el código):
// - FIREBASE_SERVICE_ACCOUNT_JSON: JSON completo de la cuenta de
//   servicio de Firebase (client_email, private_key, project_id).
// - QUINIELA_PUSH_WEBHOOK_SECRET (opcional pero recomendado): si está,
//   el webhook debe mandar el header x-webhook-secret con ese valor.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase solo.
//
// Despliegue (lo hace el agente principal con aprobación de Cesar):
//   supabase functions deploy quiniela-push --no-verify-jwt
//   supabase secrets set FIREBASE_SERVICE_ACCOUNT_JSON='<json>'
// --no-verify-jwt porque quien llama es el Database Webhook, no un
// usuario con sesión; el secreto compartido de arriba es la llave.

interface ParticipantRecord {
  name?: string | null;
  round_id?: string | null;
  submitted_at?: string | null;
  payment_status?: string | null;
}

interface WebhookEvent {
  type?: string | null;
  table?: string | null;
  record?: ParticipantRecord | null;
  old_record?: ParticipantRecord | null;
}

// Misma decisión que src/lib/push.ts (shouldNotifySubmission): Deno no
// importa desde src/, así que va replicada; si cambia una, la otra.
function shouldNotifySubmission(event: WebhookEvent): boolean {
  if (event.table && event.table !== "quiniela_participants") return false;
  const record = event.record;
  if (!record || !record.submitted_at) return false;
  if (record.payment_status !== "pendiente") return false;
  if (event.type === "INSERT") return true;
  if (event.type === "UPDATE") return !event.old_record?.submitted_at;
  return false;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlEncodeText(text: string): string {
  return base64UrlEncode(new TextEncoder().encode(text));
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

// Token OAuth2 para FCM: JWT RS256 firmado con la llave de la cuenta
// de servicio (WebCrypto, sin dependencias) canjeado en Google.
async function mintFcmAccessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncodeText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64UrlEncodeText(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claims}`;

  const pem = account.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s/g, "");
  const keyBytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!response.ok) {
    throw new Error(`Google rechazó la cuenta de servicio (${response.status})`);
  }
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google no devolvió access_token");
  return data.access_token;
}

function supabaseRestHeaders(serviceRoleKey: string): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

async function readPushTokens(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<string[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/quiniela_push_tokens?select=token`,
    { headers: supabaseRestHeaders(serviceRoleKey) },
  );
  if (!response.ok) {
    throw new Error(`No se pudieron leer los tokens (${response.status})`);
  }
  const rows = (await response.json()) as { token: string }[];
  return rows.map((row) => row.token).filter(Boolean);
}

async function deletePushToken(
  supabaseUrl: string,
  serviceRoleKey: string,
  token: string,
): Promise<void> {
  await fetch(
    `${supabaseUrl}/rest/v1/quiniela_push_tokens?token=eq.${encodeURIComponent(token)}`,
    { method: "DELETE", headers: supabaseRestHeaders(serviceRoleKey) },
  ).catch(() => undefined);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return json({ error: "Solo POST" }, 405);

  const webhookSecret = Deno.env.get("QUINIELA_PUSH_WEBHOOK_SECRET");
  if (webhookSecret && request.headers.get("x-webhook-secret") !== webhookSecret) {
    return json({ error: "Secreto de webhook inválido" }, 401);
  }

  let event: WebhookEvent;
  try {
    event = (await request.json()) as WebhookEvent;
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }

  if (!shouldNotifySubmission(event)) {
    return json({ notified: false, reason: "No es un envío nuevo con pago pendiente" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const serviceAccountJson = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!supabaseUrl || !serviceRoleKey || !serviceAccountJson) {
    return json({ error: "Faltan secretos de la función" }, 500);
  }

  try {
    const account = JSON.parse(serviceAccountJson) as ServiceAccount;
    const tokens = await readPushTokens(supabaseUrl, serviceRoleKey);
    if (tokens.length === 0) {
      return json({ notified: false, reason: "Sin tokens registrados todavía" });
    }

    const name = (event.record?.name ?? "").trim() || "Alguien";
    const accessToken = await mintFcmAccessToken(account);
    let sent = 0;
    let removed = 0;

    for (const token of tokens) {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token,
              notification: {
                title: "Quiniela enviada",
                body: `${name} envió su quiniela. Pago pendiente de confirmar.`,
              },
              data: { type: "quiniela_enviada", path: "/admin/pagos" },
              android: { priority: "high" },
            },
          }),
        },
      );
      if (response.ok) {
        sent += 1;
        continue;
      }
      const errorBody = (await response.json().catch(() => null)) as {
        error?: { status?: string; details?: { errorCode?: string }[] };
      } | null;
      const errorCode =
        errorBody?.error?.details?.find((d) => d.errorCode)?.errorCode ??
        errorBody?.error?.status ??
        null;
      if (errorCode === "UNREGISTERED" || errorCode === "INVALID_ARGUMENT" || response.status === 404) {
        await deletePushToken(supabaseUrl, serviceRoleKey, token);
        removed += 1;
      }
    }

    return json({ notified: sent > 0, sent, removed, tokens: tokens.length });
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Error inesperado" },
      500,
    );
  }
});
