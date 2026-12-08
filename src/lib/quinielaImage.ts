// Descarga de la tarjeta de la quiniela como imagen PNG, con la librería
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
import { toPng } from 'html-to-image'

export async function downloadQuinielaImage(node: HTMLElement, fileName: string): Promise<void> {
  // Las fuentes (Space Grotesk para títulos, Inter para el cuerpo) deben estar cargadas, si no la imagen sale con otra
  // tipografía y se ve borrosa o descuadrada.
  try {
    await document.fonts.ready
  } catch {
    // Si el navegador no soporta document.fonts, se sigue igual.
  }
  let dataUrl: string
  try {
    dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 3 })
  } catch {
    dataUrl = await toPng(node, { cacheBust: true, pixelRatio: 3, skipFonts: true })
  }
  const link = document.createElement('a')
  link.download = fileName
  link.href = dataUrl
  document.body.appendChild(link)
  link.click()
  link.remove()
}
