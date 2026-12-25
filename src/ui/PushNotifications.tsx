// Notificaciones push al organizador (Cesar, 2026-12-25): en la app
// Android instalada y con sesión admin, pide permiso, registra el
// teléfono en Firebase Cloud Messaging y guarda el token en Supabase
// (quiniela_push_tokens, migración 0008) para que la Edge Function
// quiniela-push le avise cuando alguien envíe su quiniela. Al tocar la
// notificación abre Pagos por confirmar.
//
// En navegador/PWA no hace nada. Si el binario instalado es viejo y no
// trae el plugin (APK anterior a la v1.4.0), todo degrada en silencio:
// ningún error visible, la app sigue igual que hoy.
import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { supabase } from '../lib/supabase'
import { PUSH_TARGET_PATH } from '../lib/push'

async function savePushToken(token: string): Promise<void> {
  // Upsert por token único: si el token rota, el nuevo se guarda y el
  // viejo lo limpia la Edge Function cuando FCM lo marque UNREGISTERED.
  await supabase.from('quiniela_push_tokens').upsert(
    {
      token,
      platform: Capacitor.getPlatform(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'token' },
  )
}

export function PushNotifications() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let cancelled = false
    const handles: { remove: () => Promise<void> }[] = []

    void (async () => {
      try {
        // Import dinámico: en web ni se carga, y en un binario viejo sin
        // el plugin el fallo cae en el catch silencioso de abajo.
        const { PushNotifications: Push } = await import('@capacitor/push-notifications')
        if (cancelled) return

        handles.push(
          await Push.addListener('registration', (token) => {
            void savePushToken(token.value).catch(() => undefined)
          }),
        )
        handles.push(
          await Push.addListener('registrationError', () => {
            // Sin registro no hay push; no se molesta a Cesar con errores.
          }),
        )
        handles.push(
          await Push.addListener('pushNotificationActionPerformed', (action) => {
            const path = action.notification.data?.path
            window.location.assign(
              typeof path === 'string' && path.startsWith('/') ? path : PUSH_TARGET_PATH,
            )
          }),
        )
        if (cancelled) return

        let permission = await Push.checkPermissions()
        if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
          permission = await Push.requestPermissions()
        }
        if (permission.receive !== 'granted' || cancelled) return
        await Push.register()
      } catch {
        // Binario sin plugin o sin Firebase configurado: silencio.
      }
    })()

    return () => {
      cancelled = true
      for (const handle of handles) void handle.remove().catch(() => undefined)
    }
  }, [])

  return null
}
