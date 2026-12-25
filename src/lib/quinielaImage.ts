// Descarga/compartido de tarjetas como imagen PNG, con la librería
// gratuita html-to-image (MIT, sin servicios externos). Los logos de ESPN
// se incrustan porque su CDN responde Access-Control-Allow-Origin: *.
//
// Nitidez (Cesar, 2026-12-06 ~17:16 CST): la tarjeta se captura desde una
// instancia oculta a 1080 px de ancho (todas sus medidas escalan con ese
// ancho, nada se renderiza chico y luego se escala), se espera a que las
// fuentes carguen (document.fonts.ready) antes de convertir y se usa
// pixelRatio 3. Si la primera conversión falla (p. ej. por las fuentes de
// Google), se reintenta sin incrustar fuentes: la imagen sale con la fuente
// del sistema, pero sale.
import { toBlob, toPng } from 'html-to-image'
import { Capacitor } from '@capacitor/core'

async function capturePng(node: HTMLElement): Promise<string> {
  // Las fuentes (Montserrat para títulos, Inter para el cuerpo) deben estar
  // cargadas, si no la imagen sale con otra tipografía y se ve borrosa o
  // descuadrada.
  try {
    await document.fonts.ready
  } catch {
    // Si el navegador no soporta document.fonts, se sigue igual.
  }
  try {
    return await toPng(node, { cacheBust: true, pixelRatio: 3 })
  } catch {
    return toPng(node, { cacheBust: true, pixelRatio: 3, skipFonts: true })
  }
}

async function captureBlob(node: HTMLElement): Promise<Blob> {
  try {
    await document.fonts.ready
  } catch {
    // Si el navegador no soporta document.fonts, se sigue igual.
  }
  let blob: Blob | null
  try {
    blob = await toBlob(node, { cacheBust: true, pixelRatio: 3 })
  } catch {
    blob = await toBlob(node, { cacheBust: true, pixelRatio: 3, skipFonts: true })
  }
  if (!blob) throw new Error('No se pudo generar la imagen.')
  return blob
}

function downloadDataUrl(dataUrl: string, fileName: string): void {
  const link = document.createElement('a')
  link.download = fileName
  link.href = dataUrl
  document.body.appendChild(link)
  link.click()
  link.remove()
}

export async function downloadQuinielaImage(node: HTMLElement, fileName: string): Promise<void> {
  // En la APK instalada la descarga por enlace no hace nada visible en
  // el WebView (Cesar, 2026-12-25): se abre el menú de compartir del
  // teléfono con la imagen, desde donde puede guardarla o mandarla.
  if (Capacitor.isNativePlatform()) {
    await shareNativeImage(await captureBlob(node), fileName)
    return
  }
  downloadDataUrl(await capturePng(node), fileName)
}

/**
 * Comparte la imagen desde la APK: escribe el PNG en la caché de la
 * app y abre el menú de compartir nativo (WhatsApp, guardar, etc.).
 * Los plugins se importan dinámico para no cargar en web/PWA.
 */
async function shareNativeImage(
  blob: Blob,
  fileName: string,
  shareText?: string,
): Promise<ShareImageResult> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  const base64 = await blobToBase64(blob)
  const written = await Filesystem.writeFile({
    path: fileName,
    data: base64,
    directory: Directory.Cache,
  })
  try {
    await Share.share({
      title: 'Quinielas MX',
      text: shareText,
      files: [written.uri],
      dialogTitle: 'Compartir imagen',
    })
    return 'shared'
  } catch (e) {
    // Cancelar el menú nativo llega como error "Share canceled".
    if (e instanceof Error && /cancel/i.test(e.message)) return 'cancelled'
    throw e
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result as string
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export type ShareImageResult = 'shared' | 'downloaded' | 'cancelled'

/**
 * Comparte la tarjeta como imagen con el menú del teléfono
 * (navigator.share con archivo) cuando se puede; si el teléfono no lo
 * permite, descarga el PNG. Si la persona cancela el menú, no se
 * descarga nada (canceló a propósito).
 */
export async function shareQuinielaImage(
  node: HTMLElement,
  fileName: string,
  shareText?: string,
): Promise<ShareImageResult> {
  const blob = await captureBlob(node)
  // APK instalada: menú de compartir nativo. El navigator.share del
  // WebView no comparte archivos y la descarga de respaldo no se ve
  // por ningún lado (Cesar, 2026-12-25).
  if (Capacitor.isNativePlatform()) {
    return shareNativeImage(blob, fileName, shareText)
  }
  const file = new File([blob], fileName, { type: 'image/png' })
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean
    share?: (data: ShareData) => Promise<void>
  }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: shareText, title: 'Quinielas MX' })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // Otro fallo del menú de compartir: se descarga como respaldo.
    }
  }
  downloadDataUrl(URL.createObjectURL(blob), fileName)
  return 'downloaded'
}
