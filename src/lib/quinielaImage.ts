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
  downloadDataUrl(await capturePng(node), fileName)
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
