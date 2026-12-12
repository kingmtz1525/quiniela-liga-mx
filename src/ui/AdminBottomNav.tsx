// Barra inferior del admin (Cesar, 2026-12-09): Quinielas, Posiciones
// y Perfil. Solo se muestra en las pantallas del admin; la vista del
// participante (/q/<código>) conserva su propia barra
// (Jornada/Tabla/Mi Quiniela) y el login no la muestra.
// - Posiciones abre la Tabla de la jornada ABIERTA más reciente (Cesar,
//   2026-12-12; sin abiertas, la más reciente en general) en MODO
//   POSICIONES (?vista=admin&tab=tabla&nav=admin): la Tabla dentro del
//   chrome del admin (appbar + esta barra), sin la franja "Vista de
//   participante".
//   Sin jornadas, va a la home, que muestra el estado vacío. Es un <a>
//   indirecto con location.href porque /q/ es la rama pública de App
//   (mismo patrón que "Ver como participante" en Home): el router del
//   admin no tiene esa ruta.
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { listRounds } from '../lib/data'
import { takeAdminCache } from '../lib/cache'
import { adminNavActiveId, roundForPosiciones } from '../lib/quiniela'
import { BallIcon, TrophyIcon, UserIcon } from '../ui/icons'

export default function AdminBottomNav() {
  const location = useLocation()
  const [loadingTabla, setLoadingTabla] = useState(false)
  const active = adminNavActiveId(location.pathname, location.search)

  async function goToTabla() {
    if (loadingTabla) return
    setLoadingTabla(true)
    try {
      // Caché primero (precarga en segundo plano): las jornadas suelen
      // estar ya en memoria y el salto es inmediato.
      const cached = takeAdminCache()
      const rounds = cached?.rounds ?? (await listRounds())
      const target = roundForPosiciones(rounds)
      window.location.href = target ? `/q/${target.code}?vista=admin&tab=tabla&nav=admin` : '/'
    } catch {
      window.location.href = '/'
    } finally {
      setLoadingTabla(false)
    }
  }

  return (
    <nav className="admin-bottom-nav" aria-label="Secciones del organizador">
      <Link to="/" className={`admin-nav-btn ${active === 'quinielas' ? 'admin-nav-on' : ''}`}>
        <span className="admin-nav-icon">
          <BallIcon size={20} />
        </span>
        Quinielas
      </Link>
      <button
        type="button"
        className={`admin-nav-btn ${active === 'tabla' ? 'admin-nav-on' : ''}`}
        onClick={() => void goToTabla()}
        disabled={loadingTabla}
        aria-busy={loadingTabla}
      >
        <span className="admin-nav-icon">
          <TrophyIcon size={20} />
        </span>
        Posiciones
      </button>
      <Link
        to="/admin/perfil"
        className={`admin-nav-btn ${active === 'perfil' ? 'admin-nav-on' : ''}`}
      >
        <span className="admin-nav-icon">
          <UserIcon size={20} />
        </span>
        Perfil
      </Link>
    </nav>
  )
}
