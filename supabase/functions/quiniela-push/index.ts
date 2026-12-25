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
  id?: string | null;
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

// ---------------------------------------------------------------------
// Aviso al jugador cuando Cesar confirma su pago (2026-12-25): Web Push
// (VAPID + aes128gcm, RFC 8291/8188) a las suscripciones guardadas en
// quiniela_push_subscriptions (migración 0009). La llave pública VAPID
// es la misma de src/lib/webPush.ts; la privada vive en el secreto
// VAPID_PRIVATE_KEY (solo el valor "d" en base64url).
// ---------------------------------------------------------------------

const VAPID_PUBLIC_KEY =
  "BFsr5SukvEUHuhz2Wt77pv23FWUO4hY2oO8a1eT6HKvt20dW68MN6gfAr4GcKrIsENft72abC0swii3HrBN2PGc";
const VAPID_SUBJECT = "mailto:cesar.1525.mtz@gmail.com";

// Misma decisión que src/lib/webPush.ts (shouldNotifyPaymentConfirmed).
function shouldNotifyPaymentConfirmed(event: WebhookEvent): boolean {
  if (event.table && event.table !== "quiniela_participants") return false;
  if (event.type !== "UPDATE") return false;
  if (!event.record?.id) return false;
  return (
    event.record.payment_status === "confirmado" &&
    event.old_record?.payment_status === "pendiente"
  );
}

function base64UrlDecode(text: string): Uint8Array {
  const padding = "=".repeat((4 - (text.length % 4)) % 4);
  const base64 = (text + padding).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

async function vapidJwt(endpoint: string, privateD: string): Promise<string> {
  const publicBytes = base64UrlDecode(VAPID_PUBLIC_KEY);
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(publicBytes.slice(1, 33)),
    y: base64UrlEncode(publicBytes.slice(33, 65)),
    d: privateD,
  };
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const header = base64UrlEncodeText(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = base64UrlEncodeText(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      sub: VAPID_SUBJECT,
    }),
  );
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function encryptWebPushPayload(
  subscription: PushSubscriptionRow,
  payload: string,
): Promise<Uint8Array> {
  const uaPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  const ephemeral = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const asPublic = new Uint8Array(
    await crypto.subtle.exportKey("raw", ephemeral.publicKey),
  );
  const uaKey = await crypto.subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: uaKey },
      ephemeral.privateKey,
      256,
    ),
  );
  const keyInfo = concatBytes(
    new TextEncoder().encode("WebPush: info"),
    new Uint8Array([0]),
    uaPublic,
    asPublic,
  );
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(
    salt,
    ikm,
    concatBytes(new TextEncoder().encode("Content-Encoding: aes128gcm"), new Uint8Array([0])),
    16,
  );
  const nonce = await hkdf(
    salt,
    ikm,
    concatBytes(new TextEncoder().encode("Content-Encoding: nonce"), new Uint8Array([0])),
    12,
  );
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plaintext = concatBytes(new TextEncoder().encode(payload), new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plaintext),
  );
  const recordSize = new Uint8Array([0, 0, 16, 0]); // 4096
  return concatBytes(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

async function notifyPaymentConfirmed(
  event: WebhookEvent,
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<Response> {
  const privateD = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!privateD) return json({ error: "Falta VAPID_PRIVATE_KEY" }, 500);

  const participantId = event.record?.id as string;
  const subsResponse = await fetch(
    `${supabaseUrl}/rest/v1/quiniela_push_subscriptions?select=endpoint,p256dh,auth&participant_id=eq.${participantId}`,
    { headers: supabaseRestHeaders(serviceRoleKey) },
  );
  if (!subsResponse.ok) {
    throw new Error(`No se pudieron leer las suscripciones (${subsResponse.status})`);
  }
  const subscriptions = (await subsResponse.json()) as PushSubscriptionRow[];
  if (subscriptions.length === 0) {
    return json({ notified: false, reason: "El jugador no activó el aviso" });
  }

  let roundCode: string | null = null;
  if (event.record?.round_id) {
    const roundResponse = await fetch(
      `${supabaseUrl}/rest/v1/quiniela_rounds?select=code&id=eq.${event.record.round_id}`,
      { headers: supabaseRestHeaders(serviceRoleKey) },
    );
    if (roundResponse.ok) {
      const rounds = (await roundResponse.json()) as { code?: string }[];
      roundCode = rounds[0]?.code ?? null;
    }
  }

  const payload = JSON.stringify({
    title: "Pago confirmado",
    body: "Cesar confirmó tu pago. Tu quiniela ya cuenta por el premio.",
    url: roundCode ? `/q/${roundCode}` : "/",
  });

  let sent = 0;
  let removed = 0;
  for (const subscription of subscriptions) {
    const body = await encryptWebPushPayload(subscription, payload);
    const jwt = await vapidJwt(subscription.endpoint, privateD);
    const response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: `vapid t=${jwt}, k=${VAPID_PUBLIC_KEY}`,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: "high",
      },
      body,
    });
    if (response.ok) {
      sent += 1;
      continue;
    }
    if (response.status === 404 || response.status === 410) {
      await fetch(
        `${supabaseUrl}/rest/v1/quiniela_push_subscriptions?endpoint=eq.${encodeURIComponent(subscription.endpoint)}`,
        { method: "DELETE", headers: supabaseRestHeaders(serviceRoleKey) },
      ).catch(() => undefined);
      removed += 1;
    }
  }
  return json({ notified: sent > 0, sent, removed, subscriptions: subscriptions.length });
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

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  // Pago confirmado -> aviso Web Push al jugador.
  if (shouldNotifyPaymentConfirmed(event)) {
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ error: "Faltan secretos de la función" }, 500);
    }
    try {
      return await notifyPaymentConfirmed(event, supabaseUrl, serviceRoleKey);
    } catch (error) {
      return json(
        { error: error instanceof Error ? error.message : "Error inesperado" },
        500,
      );
    }
  }

  if (!shouldNotifySubmission(event)) {
    return json({ notified: false, reason: "No es un envío nuevo ni un pago confirmado" });
  }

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
