// Aviso al jugador cuando Cesar confirma su pago (2026-12-25): el
// participante acepta notificaciones en la app del jugador (Web Push,
// gratis) y al pasar su pago a confirmado le llega "Tu pago fue
// confirmado". La suscripción se guarda en quiniela_push_subscriptions
// (migración 0009) ligada a su participant_id; el envío lo hace la
// Edge Function quiniela-push con la llave privada VAPID (secreto en
// Supabase, nunca aquí). La llave pública sí va en el cliente: es la
// que el navegador usa para crear la suscripción.
//
// Este módulo es lógica pura y testeable. La conexión con el navegador
// vive en ui/PaymentPushOptIn y la decisión replicada en la Edge
// Function (Deno no importa desde src/); si cambia una, cambiar la otra.

/** Llave pública VAPID (base64url, punto P-256 sin comprimir). */
export const VAPID_PUBLIC_KEY =
  'BFsr5SukvEUHuhz2Wt77pv23FWUO4hY2oO8a1eT6HKvt20dW68MN6gfAr4GcKrIsENft72abC0swii3HrBN2PGc'

export interface PaymentEventRecord {
  id?: string | null
  name?: string | null
  round_id?: string | null
  payment_status?: string | null
}

export interface PaymentWebhookEvent {
  type?: string | null
  table?: string | null
  record?: PaymentEventRecord | null
  old_record?: PaymentEventRecord | null
}

/**
 * ¿Este evento amerita avisar al jugador? Solo la transición de pago
 * pendiente a confirmado en un UPDATE. Confirmar dos veces o cualquier
 * otra actualización no avisa.
 */
export function shouldNotifyPaymentConfirmed(event: PaymentWebhookEvent): boolean {
  if (event.table && event.table !== 'quiniela_participants') return false
  if (event.type !== 'UPDATE') return false
  if (!event.record?.id) return false
  return (
    event.record.payment_status === 'confirmado' &&
    event.old_record?.payment_status === 'pendiente'
  )
}

export interface PaymentConfirmedMessage {
  title: string
  body: string
  url: string
}

/** Texto exacto del aviso; el link abre la quiniela del jugador. */
export function buildPaymentConfirmedMessage(
  roundCode: string | null | undefined,
): PaymentConfirmedMessage {
  return {
    title: 'Pago confirmado',
    body: 'Cesar confirmó tu pago. Tu quiniela ya cuenta por el premio.',
    url: roundCode ? `/q/${roundCode}` : '/',
  }
}

/** base64url -> bytes, para applicationServerKey de pushManager. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** ¿El navegador puede recibir Web Push? (iOS: solo app instalada). */
export function webPushSupported(env: {
  serviceWorker?: unknown
  PushManager?: unknown
  Notification?: unknown
}): boolean {
  return Boolean(env.serviceWorker && env.PushManager && env.Notification)
}
