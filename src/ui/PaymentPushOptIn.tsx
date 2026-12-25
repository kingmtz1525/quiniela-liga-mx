// Botón "Avísame cuando confirmen mi pago" en el bloque de pago del
// jugador (Cesar, 2026-12-25). Al tocarlo pide permiso de
// notificaciones, crea la suscripción Web Push y la guarda ligada al
// participante; cuando Cesar confirma el pago, la Edge Function
// quiniela-push manda el aviso. Si el navegador no soporta Web Push
// (iPhone sin instalar la app del jugador) no se muestra nada.
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { urlBase64ToUint8Array, VAPID_PUBLIC_KEY, webPushSupported } from '../lib/webPush'
import { BellIcon, CheckCircleIcon } from './icons'

type State = 'idle' | 'working' | 'on' | 'denied' | 'error' | 'unsupported'

function currentState(): State {
  if (
    !webPushSupported({
      serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
      PushManager: 'PushManager' in window ? window.PushManager : undefined,
      Notification: 'Notification' in window ? window.Notification : undefined,
    })
  ) {
    return 'unsupported'
  }
  if (Notification.permission === 'denied') return 'denied'
  return 'idle'
}

export function PaymentPushOptIn({ participantId }: { participantId: string }) {
  const [state, setState] = useState<State>(() => currentState())

  // Si ya hay suscripción en este teléfono, se marca como activado y se
  // re-liga a este participante (pudo registrarse con otro nombre).
  useEffect(() => {
    if (state !== 'idle' || Notification.permission !== 'granted') return
    let cancelled = false
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then(async (sub) => {
        if (!sub || cancelled) return
        await saveSubscription(participantId, sub)
        if (!cancelled) setState('on')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participantId])

  if (state === 'unsupported') return null

  async function enable() {
    setState('working')
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState('denied')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
        }))
      await saveSubscription(participantId, sub)
      setState('on')
    } catch {
      setState('error')
    }
  }

  if (state === 'on') {
    return (
      <p className="muted small" style={{ marginTop: '0.75rem', display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
        <CheckCircleIcon size={16} /> Aviso activado: te llegará una notificación cuando Cesar
        confirme tu pago.
      </p>
    )
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ marginTop: '0.75rem', width: '100%', minHeight: 48 }}
        onClick={enable}
        disabled={state === 'working'}
      >
        <BellIcon size={18} />
        {state === 'working' ? 'Activando…' : 'Avísame cuando confirmen mi pago'}
      </button>
      {state === 'denied' && (
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          Las notificaciones están bloqueadas en tu navegador. Actívalas en los ajustes del sitio
          para recibir el aviso.
        </p>
      )}
      {state === 'error' && (
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          No se pudo activar el aviso. Inténtalo de nuevo.
        </p>
      )}
    </>
  )
}

async function saveSubscription(participantId: string, sub: PushSubscription): Promise<void> {
  const json = sub.toJSON()
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Suscripción incompleta')
  }
  const row = {
    participant_id: participantId,
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    updated_at: new Date().toISOString(),
  }
  // INSERT plano y, si el endpoint ya existía, UPDATE: el upsert de
  // PostgREST (ON CONFLICT) exige política SELECT y la tabla no la
  // tiene a propósito (nadie enumera suscripciones ajenas); con upsert
  // el guardado fallaba siempre con RLS (Cesar, 2026-12-25).
  const { error } = await supabase.from('quiniela_push_subscriptions').insert(row)
  if (!error) return
  if (error.code !== '23505') throw error
  const { error: updateError } = await supabase
    .from('quiniela_push_subscriptions')
    .update(row)
    .eq('endpoint', json.endpoint)
  if (updateError) throw updateError
}
