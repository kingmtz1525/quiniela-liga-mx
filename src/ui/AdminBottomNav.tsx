// Barra inferior del admin (Cesar, 2026-12-09): Home, Quinielas,
// Posiciones/Tabla, Mis Grupos y Perfil. Solo se muestra en las pantallas
// del admin; la vista del participante (/q/<código>) conserva su propia
// barra (Jornada/Tabla/Mi Quiniela) y el login no la muestra.
// - Quinielas lleva a la home con #quinielas, que desplaza a la sección.
// - Posiciones/Tabla abre la Tabla de la jornada más reciente en la vista
//   del participante (?vista=admin&tab=tabla); sin jornadas, va a la home,
//   que muestra el estado vacío. Es un <a> indirecto con location.href
//   porque /q/ es la rama pública de App (mismo patrón que "Ver como
//   participante" en Home): el router del admin no tiene esa ruta.
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { listRounds } from '../lib/data'
import { adminNavActiveId, latestRound } from '../lib/quiniela'
import { BallIcon, HomeIcon, TrophyIcon, UserIcon, UsersIcon } from '../ui/icons'

export default function AdminBottomNav() {
  const location = useLocation()
  const [loadingTabla, setLoadingTabla] = useState(false)
  const active = adminNavActiveId(location.pathname, location.hash)

  async function goToTabla() {
    if (loadingTabla) return
    setLoadingTabla(true)
    try {
      const latest = latestRound(await listRounds())
      window.location.href = latest ? `/q/${latest.code}?vista=admin&tab=tabla` : '/'
    } catch {
      window.location.href = '/'
    } finally {
      setLoadingTabla(false)
    }
  }

  return (
    <nav className="admin-bottom-nav" aria-label="Secciones del organizador">
      <Link to="/" className={`admin-nav-btn ${active === 'home' ? 'admin-nav-on' : ''}`}>
        <span className="admin-nav-icon">
          <HomeIcon size={22} />
        </span>
        Home
      </Link>
      <Link
        to="/#quinielas"
        className={`admin-nav-btn ${active === 'quinielas' ? 'admin-nav-on' : ''}`}
      >
        <span className="admin-nav-icon">
          <BallIcon size={22} />
        </span>
        Quinielas
      </Link>
      <button
        type="button"
        className="admin-nav-btn"
        onClick={() => void goToTabla()}
        disabled={loadingTabla}
      >
        <span className="admin-nav-icon">
          <TrophyIcon size={22} />
        </span>
        {loadingTabla ? 'Cargando…' : 'Posiciones'}
      </button>
      <Link
        to="/admin/grupos"
        className={`admin-nav-btn ${active === 'grupos' ? 'admin-nav-on' : ''}`}
      >
        <span className="admin-nav-icon">
          <UsersIcon size={22} />
        </span>
        Mis Grupos
      </Link>
      <Link
        to="/admin/perfil"
        className={`admin-nav-btn ${active === 'perfil' ? 'admin-nav-on' : ''}`}
      >
        <span className="admin-nav-icon">
          <UserIcon size={22} />
        </span>
        Perfil
      </Link>
    </nav>
  )
}
