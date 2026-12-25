import { describe, expect, it } from 'vitest'
import {
  PUSH_TARGET_PATH,
  buildFcmPayload,
  buildPushMessage,
  isDeadFcmToken,
  shouldNotifySubmission,
} from './push'

const enviadoPendiente = {
  name: 'OCTAVIO',
  round_id: 'r1',
  submitted_at: '2026-12-25T19:00:00Z',
  payment_status: 'pendiente',
}

describe('shouldNotifySubmission', () => {
  it('avisa en el UPDATE que envía la quiniela con pago pendiente', () => {
    expect(
      shouldNotifySubmission({
        type: 'UPDATE',
        table: 'quiniela_participants',
        record: enviadoPendiente,
        old_record: { ...enviadoPendiente, submitted_at: null },
      }),
    ).toBe(true)
  })

  it('no avisa si ya estaba enviada (p. ej. al confirmar el pago)', () => {
    expect(
      shouldNotifySubmission({
        type: 'UPDATE',
        table: 'quiniela_participants',
        record: { ...enviadoPendiente, payment_status: 'confirmado' },
        old_record: enviadoPendiente,
      }),
    ).toBe(false)
    expect(
      shouldNotifySubmission({
        type: 'UPDATE',
        table: 'quiniela_participants',
        record: enviadoPendiente,
        old_record: enviadoPendiente,
      }),
    ).toBe(false)
  })

  it('no avisa sin envío o con pago ya confirmado', () => {
    expect(
      shouldNotifySubmission({
        type: 'UPDATE',
        table: 'quiniela_participants',
        record: { ...enviadoPendiente, submitted_at: null },
        old_record: { ...enviadoPendiente, submitted_at: null },
      }),
    ).toBe(false)
    expect(
      shouldNotifySubmission({
        type: 'INSERT',
        table: 'quiniela_participants',
        record: { ...enviadoPendiente, payment_status: 'confirmado' },
        old_record: null,
      }),
    ).toBe(false)
  })

  it('avisa si nace ya enviada y pendiente; ignora otras tablas y DELETE', () => {
    expect(
      shouldNotifySubmission({
        type: 'INSERT',
        table: 'quiniela_participants',
        record: enviadoPendiente,
        old_record: null,
      }),
    ).toBe(true)
    expect(
      shouldNotifySubmission({
        type: 'UPDATE',
        table: 'quiniela_matches',
        record: enviadoPendiente,
        old_record: { ...enviadoPendiente, submitted_at: null },
      }),
    ).toBe(false)
    expect(
      shouldNotifySubmission({
        type: 'DELETE',
        table: 'quiniela_participants',
        record: null,
        old_record: enviadoPendiente,
      }),
    ).toBe(false)
    expect(shouldNotifySubmission({})).toBe(false)
  })
})

describe('buildPushMessage / buildFcmPayload', () => {
  it('arma el texto exacto con el nombre y la ruta de Pagos', () => {
    const message = buildPushMessage('OCTAVIO')
    expect(message.title).toBe('Quiniela enviada')
    expect(message.body).toBe('OCTAVIO envió su quiniela. Pago pendiente de confirmar.')
    expect(message.data.path).toBe(PUSH_TARGET_PATH)
    expect(buildPushMessage('  ').body).toContain('Alguien envió')
    expect(buildPushMessage(null).body).toContain('Alguien envió')
  })

  it('payload FCM v1 con token, prioridad alta y data', () => {
    const payload = buildFcmPayload('token-123', buildPushMessage('SOPHIE'))
    expect(payload.message.token).toBe('token-123')
    expect(payload.message.notification.title).toBe('Quiniela enviada')
    expect(payload.message.android.priority).toBe('high')
    expect(payload.message.data).toEqual({ type: 'quiniela_enviada', path: '/admin/pagos' })
  })
})

describe('isDeadFcmToken', () => {
  it('UNREGISTERED / INVALID_ARGUMENT / 404 se borran; el resto no', () => {
    expect(isDeadFcmToken(404, 'UNREGISTERED')).toBe(true)
    expect(isDeadFcmToken(400, 'INVALID_ARGUMENT')).toBe(true)
    expect(isDeadFcmToken(404, null)).toBe(true)
    expect(isDeadFcmToken(500, 'INTERNAL')).toBe(false)
    expect(isDeadFcmToken(401, 'UNAUTHENTICATED')).toBe(false)
  })
})
