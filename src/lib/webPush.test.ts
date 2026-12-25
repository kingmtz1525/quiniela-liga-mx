import { describe, expect, it } from 'vitest'
import {
  buildPaymentConfirmedMessage,
  shouldNotifyPaymentConfirmed,
  urlBase64ToUint8Array,
  VAPID_PUBLIC_KEY,
  webPushSupported,
} from './webPush'

describe('shouldNotifyPaymentConfirmed', () => {
  const base = {
    type: 'UPDATE',
    table: 'quiniela_participants',
    record: { id: 'p1', payment_status: 'confirmado' },
    old_record: { id: 'p1', payment_status: 'pendiente' },
  }

  it('avisa en la transición pendiente -> confirmado', () => {
    expect(shouldNotifyPaymentConfirmed(base)).toBe(true)
  })

  it('no avisa si ya estaba confirmado', () => {
    expect(
      shouldNotifyPaymentConfirmed({
        ...base,
        old_record: { id: 'p1', payment_status: 'confirmado' },
      }),
    ).toBe(false)
  })

  it('no avisa en INSERT ni en otra tabla', () => {
    expect(shouldNotifyPaymentConfirmed({ ...base, type: 'INSERT' })).toBe(false)
    expect(shouldNotifyPaymentConfirmed({ ...base, table: 'quiniela_rounds' })).toBe(false)
  })

  it('no avisa sin id de participante', () => {
    expect(
      shouldNotifyPaymentConfirmed({
        ...base,
        record: { payment_status: 'confirmado' },
      }),
    ).toBe(false)
  })
})

describe('buildPaymentConfirmedMessage', () => {
  it('arma título, cuerpo y link a la quiniela', () => {
    const msg = buildPaymentConfirmedMessage('ABC123')
    expect(msg.title).toBe('Pago confirmado')
    expect(msg.body).toContain('confirmó tu pago')
    expect(msg.url).toBe('/q/ABC123')
  })

  it('sin código abre la raíz', () => {
    expect(buildPaymentConfirmedMessage(null).url).toBe('/')
  })
})

describe('urlBase64ToUint8Array', () => {
  it('la llave pública VAPID decodifica a 65 bytes con prefijo 0x04', () => {
    const bytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    expect(bytes.length).toBe(65)
    expect(bytes[0]).toBe(0x04)
  })
})

describe('webPushSupported', () => {
  it('exige serviceWorker, PushManager y Notification', () => {
    expect(webPushSupported({ serviceWorker: {}, PushManager: {}, Notification: {} })).toBe(true)
    expect(webPushSupported({ serviceWorker: {}, Notification: {} })).toBe(false)
    expect(webPushSupported({})).toBe(false)
  })
})
