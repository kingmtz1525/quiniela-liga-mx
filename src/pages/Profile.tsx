// Perfil del organizador (Cesar, 2026-12-09): cuenta de la sesión, nombre
// de la app y botón Salir con el mismo cierre de sesión del appbar/drawer.
// Solo datos reales (el correo viene de la sesión de Supabase).
import { supabase } from '../lib/supabase'
import { LogOutIcon, UserIcon } from '../ui/icons'

export default function Profile({ email }: { email: string | null }) {
  return (
    <div className="page admin-page-hud">
      <h1>Perfil</h1>
      <div className="card profile-card">
        <span className="profile-avatar" aria-hidden="true">
          <UserIcon size={28} />
        </span>
        <h2>Tu cuenta</h2>
        <p className="muted">Sesión del organizador</p>
        <p className="profile-email">
          <strong>{email ?? 'Sin correo en la sesión'}</strong>
        </p>
        <p className="muted small">Quinielas MX · app del grupo</p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void supabase.auth.signOut()}
        >
          <LogOutIcon size={18} />
          Salir
        </button>
      </div>
    </div>
  )
}
