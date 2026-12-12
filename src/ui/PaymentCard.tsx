import { useState } from 'react'
import {
  ENTRY_FEE_MXN,
  formatCardNumber,
  PAYMENT_CARD_BANK,
  PAYMENT_CARD_NUMBER,
} from '../lib/quiniela'
import { CheckIcon, CopyIcon } from './icons'

/**
 * Tarjeta digital de pago por transferencia (Cesar, 2026-12-06): diseño
 * limpio inspirado en su tarjeta BBVA Débito — fondo azul, VISA Débito y el
 * número como texto grande y legible (NO es foto), con botón para copiar el
 * número. El número sale de PAYMENT_CARD_NUMBER; no se escribe a mano aquí.
 */
export function PaymentCard() {
  const [copied, setCopied] = useState(false)

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(PAYMENT_CARD_NUMBER)
      setCopied(true)
    } catch {
      // Respaldo para navegadores sin acceso al portapapeles.
      const ta = document.createElement('textarea')
      ta.value = PAYMENT_CARD_NUMBER
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      try {
        // execCommand devuelve false si no copió: no anunciar éxito falso.
        if (document.execCommand('copy')) setCopied(true)
      } catch {
        // Sin respaldo: el número se puede copiar a mano, está a la vista.
      }
      document.body.removeChild(ta)
    }
    window.setTimeout(() => setCopied(false), 2500)
  }

  return (
    <div className="payment-wrap">
      <div
        className="payment-card"
        role="img"
        aria-label={`Tarjeta ${PAYMENT_CARD_BANK} para pagar la quiniela por transferencia`}
      >
        <div className="payment-card-top">
          <span className="payment-card-bank">{PAYMENT_CARD_BANK}</span>
          <span className="payment-card-visa">
            VISA
            <small>Débito</small>
          </span>
        </div>
        <div className="payment-card-chip" aria-hidden="true" />
        <p className="payment-card-number">{formatCardNumber(PAYMENT_CARD_NUMBER)}</p>
        <p className="payment-card-foot">Transferencia · Monto: ${ENTRY_FEE_MXN}</p>
      </div>
      <button type="button" className="btn btn-ghost payment-copy-btn" onClick={() => void copyNumber()}>
        {copied ? (
          <>
            <CheckIcon size={18} />
            Número copiado
          </>
        ) : (
          <>
            <CopyIcon size={18} />
            Copiar número de tarjeta
          </>
        )}
      </button>
    </div>
  )
}
