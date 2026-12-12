// Marca QUINIELAS MX (logo nuevo de Cesar, 2026-12-12): escudo circular
// con balón coronado, "QUINIELAS MX" y listón tricolor, servido como PNG
// con esquinas transparentes desde public/logo-quinielas-mx.png. Misma
// API que el SVG anterior: solo cambia el dibujo, no los usos.
export function QuinielasMxMark({ size = 40 }: { size?: number }) {
  return (
    <img
      className="quinielas-mx-mark"
      src="/logo-quinielas-mx.png"
      width={size}
      height={size}
      alt="Quinielas MX"
      draggable={false}
    />
  )
}
