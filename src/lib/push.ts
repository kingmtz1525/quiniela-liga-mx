// Notificaciones push al organizador (Cesar, 2026-12-25): cuando un
// participante envía su quiniela y queda con pago pendiente, a Cesar le
// llega una notificación en su app Android instalada (Firebase Cloud
// Messaging) para revisar y confirmar sin que se le pase.
//
// Este módulo es lógica pura y testeable: no importa Capacitor ni
// Supabase. La conexión con el plugin vive en ui/PushNotifications y el
// envío en la Edge Function supabase/functions/quiniela-push, que trae
// la misma decisión replicada (Deno no importa desde src/); si cambia
// una, cambiar la otra.

/** Pantalla que abre la notificación al tocarla: Pagos por confirmar. */
export const PUSH_TARGET_PATH = '/admin/pagos'

export interface ParticipantEventRecord {
  name?: string | null
  round_id?: string | null
  submitted_at?: string | null
  payment_status?: string | null
}

export interface ParticipantWebhookEvent {
  type?: string | null
  table?: string | null
  record?: ParticipantEventRecord | null
  old_record?: ParticipantEventRecord | null
}

/**
 * ¿Este evento de quiniela_participants amerita push? Solo un envío
 * NUEVO con pago pendiente:
 * - UPDATE donde submitted_at pasa de null a no null, o INSERT que ya
 *   nace enviado (defensivo; el flujo normal crea y luego envía).
 * - payment_status 'pendiente' (si ya estuviera confirmado no hay nada
 *   que revisar).
 * Cualquier otra actualización (confirmar pago, pronósticos, nombre)
 * no avisa.
 */
export function shouldNotifySubmission(event: ParticipantWebhookEvent): boolean {
  if (event.table && event.table !== 'quiniela_participants') return false
  const record = event.record
  if (!record || !record.submitted_at) return false
  if (record.payment_status !== 'pendiente') return false
  if (event.type === 'INSERT') return true
  if (event.type === 'UPDATE') return !event.old_record?.submitted_at
  return false
}

export interface PushMessage {
  title: string
  body: string
  data: Record<string, string>
}

/** Texto exacto de la notificación; el nombre va tal como se registró. */
export function buildPushMessage(participantName: string | null | undefined): PushMessage {
  const name = (participantName ?? '').trim() || 'Alguien'
  return {
    title: 'Quiniela enviada',
    body: `${name} envió su quiniela. Pago pendiente de confirmar.`,
    data: { type: 'quiniela_enviada', path: PUSH_TARGET_PATH },
  }
}

/**
 * Payload FCM HTTP v1 para un token. Prioridad alta para que llegue
 * aunque el teléfono esté en reposo; el data.path lo lee la app al
 * tocar la notificación y abre Pagos por confirmar.
 */
export function buildFcmPayload(token: string, message: PushMessage) {
  return {
    message: {
      token,
      notification: { title: message.title, body: message.body },
      data: message.data,
      android: { priority: 'high' as const },
    },
  }
}

/**
 * ¿La respuesta de FCM dice que el token ya no sirve (app desinstalada
 * o token rotado)? Esos tokens se borran de quiniela_push_tokens para
 * no seguir intentando.
 */
export function isDeadFcmToken(status: number, errorCode: string | null | undefined): boolean {
  if (errorCode === 'UNREGISTERED' || errorCode === 'INVALID_ARGUMENT') return true
  return status === 404
}
