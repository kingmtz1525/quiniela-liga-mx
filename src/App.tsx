import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { registerOverlayCloser } from './lib/backButton'
import { countPendingPayments, countSubmittedQuinielas } from './lib/data'
import { scheduleAdminPreload } from './lib/preload'
import { isAdminNavMode } from './lib/quiniela'
import Login from './pages/Login'
import Home from './pages/Home'
import Profile from './pages/Profile'
import RoundAdmin from './pages/RoundAdmin'
import PendingPayments from './pages/PendingPayments'
import RegisteredQuinielas from './pages/RegisteredQuinielas'
import QuinielaPage from './pages/QuinielaPage'
import PlayerHome from './pages/PlayerHome'
import AdminBottomNav from './ui/AdminBottomNav'
import { PushNotifications } from './ui/PushNotifications'
import { PageSkeleton } from './ui/Skeleton'
import { QuinielasMxMark } from './ui/QuinielasMxMark'
import {
  BoltIcon,
  CardIcon,
  DishIcon,
  LogOutIcon,
  MenuIcon,
  TrophyIcon,
  XIcon,
} from './ui/icons'

// Menú lateral del admin (Cesar, 2026-12-06): el área de admin tiene dos
// apartados, "Pagos por confirmar" (solo para aceptar las quinielas que
// ya pagaron, de todas las quinielas, incluida la del propio Cesar) y
// "Quinielas registradas" (las quinielas ya enviadas de cada participante,
// para verlas completas). La lista de quinielas vive en la barra inferior
// ("Quinielas"), no en este menú (2026-12-09: se quitó de aquí para no
// repetirla). Los contadores se ven en el menú.
// Rutas del admin, compartidas por el AdminShell normal y por el modo
// Posiciones (?vista=admin&nav=admin): en ese modo la pantalla /q/ vive
// dentro del mismo router, así los enlaces del menú y de la barra inferior
// (navegación interna) no caen en blanco al salir de /q/.
function adminRouteElements(session: Session) {
  return [
    <Route key="home" path="/" element={<Home />} />,
    <Route key="pagos" path="/admin/pagos" element={<PendingPayments />} />,
    <Route key="registradas" path="/admin/registradas" element={<RegisteredQuinielas />} />,
    <Route key="perfil" path="/admin/perfil" element={<Profile email={session.user.email ?? null} />} />,
    <Route key="round" path="/admin/:roundId" element={<RoundAdmin />} />,
  ]
}

// Chrome del admin: appbar con menú y Salir, menú lateral y barra inferior,
// con el contenido como hijo. Lo usan el AdminShell normal y el modo
// Posiciones (la Tabla dentro del admin).
function AdminChrome({ session, children }: { session: Session; children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [submittedCount, setSubmittedCount] = useState(0)
  const location = useLocation()

  // Contadores del menú (se actualizan al navegar): pagos pendientes y
  // quinielas ya enviadas.
  useEffect(() => {
    countPendingPayments()
      .then(setPendingCount)
      .catch(() => undefined)
    countSubmittedQuinielas()
      .then(setSubmittedCount)
      .catch(() => undefined)
    // También al abrir el menú: confirmar un pago no cambia la ruta y
    // el contador quedaba viejo hasta navegar a otra pantalla.
  }, [location.pathname, drawerOpen])

  // Al navegar se cierra el menú; con Escape también.
  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])
  // Botón atrás de Android (APK): cierra el menú antes de volver atrás.
  useEffect(() => {
    if (!drawerOpen) return
    return registerOverlayCloser(() => setDrawerOpen(false))
  }, [drawerOpen])

  return (
    <div className="app admin-shell">
      {/* Push al organizador: solo nativo + sesión admin (este chrome). */}
      <PushNotifications />
      <header className="appbar">
        <button
          type="button"
          className="appbar-menu"
          onClick={() => setDrawerOpen(true)}
          aria-label="Abrir menú"
        >
          <MenuIcon size={24} />
        </button>
        <span className="appbar-logo">
          <QuinielasMxMark size={34} />
        </span>
        <Link className="appbar-title" to="/">
          QUINIELAS MX
        </Link>
        <span className="appbar-spacer" />
        <span className="muted small hide-mobile">{session.user.email}</span>
        <button
          type="button"
          className="btn btn-ghost appbar-exit"
          onClick={() => void supabase.auth.signOut()}
        >
          <LogOutIcon size={18} />
          <span className="appbar-exit-text">Salir</span>
        </button>
      </header>

      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <nav
            className="drawer"
            aria-label="Menú del organizador"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-micro">
              <BoltIcon size={14} />
              <span>Panel de Control</span>
              <button
                type="button"
                className="drawer-exit"
                onClick={() => void supabase.auth.signOut()}
                aria-label="Cerrar sesión"
              >
                <LogOutIcon size={14} />
                <span>Salir</span>
              </button>
            </div>
            <div className="drawer-head">
              <strong>Menú</strong>
              <button
                type="button"
                className="btn btn-ghost sheet-close drawer-close"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú"
              >
                <XIcon size={18} />
              </button>
            </div>
            <NavLink to="/admin/pagos" className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span className="drawer-icon-tile drawer-icon-tile--gold">
                <CardIcon size={22} />
              </span>
              <span className="drawer-item-text">
                <span className="drawer-item-title">Pagos por confirmar</span>
                <span className="drawer-item-sub">Validación de participantes</span>
              </span>
              {pendingCount > 0 && <span className="drawer-badge">{pendingCount}</span>}
            </NavLink>
            <NavLink to="/admin/registradas" className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span className="drawer-icon-tile drawer-icon-tile--gold">
                <TrophyIcon size={22} />
              </span>
              <span className="drawer-item-text">
                <span className="drawer-item-title">Quinielas registradas</span>
                <span className="drawer-item-sub">Historial de participaciones</span>
              </span>
              {submittedCount > 0 && <span className="drawer-badge">{submittedCount}</span>}
            </NavLink>
            <div className="drawer-status">
              <DishIcon size={20} />
              <span className="drawer-status-text">
                <strong>Modo Quinielas MX</strong>
                <span>Marcadores sincronizados con ESPN y control de pagos en tiempo real para tu grupo.</span>
                <span className="drawer-status-chips">
                  <span className="drawer-chip drawer-chip--live">
                    <span className="drawer-live-dot" aria-hidden="true" />
                    Live
                  </span>
                  <span className="drawer-chip">ESPN</span>
                  <span className="drawer-chip drawer-chip--on">Activado</span>
                </span>
              </span>
            </div>
            <footer className="drawer-foot">
              <span className="drawer-foot-mark">
                <QuinielasMxMark size={30} />
              </span>
              <span>Quinielas MX</span>
              <span className="drawer-pro">PRO</span>
            </footer>
          </nav>
        </div>
      )}

      <main className="content">{children}</main>

      <AdminBottomNav />
    </div>
  )
}

function AdminShell({ session }: { session: Session }) {
  return (
    <AdminChrome session={session}>
      <Routes>
        {adminRouteElements(session)}
        <Route path="*" element={<Home />} />
      </Routes>
    </AdminChrome>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        setSession(data.session)
        setReady(true)
      })
      .catch(() => {
        // Sin esto, un fallo al leer la sesión dejaba el esqueleto para
        // siempre: mejor caer al login, que sí tiene salida.
        setSession(null)
        setReady(true)
      })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  // Precarga en segundo plano (receta del POS, 2026-12-09): tras el
  // primer pintado y con la sesión lista, se calientan en idle la lista
  // de jornadas y los datos de la jornada abierta más reciente, para que
  // Home y Posiciones / "Ver como participante" pinten de inmediato.
  useEffect(() => {
    if (!ready || !session) return
    return scheduleAdminPreload()
  }, [ready, session])

  // Sin sesión, un link de modo Posiciones no puede mostrar el chrome del
  // admin (no hay cuenta para el appbar ni el menú): se vuelve a la vista
  // de participante normal (?vista=admin sin nav=admin), que sí tiene su
  // propia barra inferior. Solo aplica a ese link; la vista pública sin
  // parámetros no se toca.
  useEffect(() => {
    if (!ready || session) return
    if (!isAdminNavMode(window.location.search)) return
    const url = new URL(window.location.href)
    url.searchParams.delete('nav')
    window.location.replace(url.toString())
  }, [ready, session])

  // Entrada de la app instalada del jugador (/jugar): pública, sin login;
  // manda a la última quiniela visitada o pide el código. Nunca cae al
  // acceso de administrador.
  const isPlayerHome =
    window.location.pathname === '/jugar' || window.location.pathname.startsWith('/jugar/')
  if (isPlayerHome) {
    return (
      <BrowserRouter>
        <div className="app">
          <main className="content">
            <Routes>
              <Route path="/jugar" element={<PlayerHome />} />
              <Route path="*" element={<PlayerHome />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    )
  }

  // El link de la quiniela (/q/<código>) es público: no pide login.
  const isPublicQuiniela = window.location.pathname.startsWith('/q/')
  if (isPublicQuiniela) {
    const publicQuiniela = (
      <BrowserRouter>
        <div className="app">
          <main className="content">
            <Routes>
              <Route path="/q/:code" element={<QuinielaPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    )
    // Modo Posiciones (Cesar, 2026-12-09): ?vista=admin&nav=admin muestra
    // la Tabla dentro del chrome del admin (appbar + menú + barra inferior,
    // con Posiciones activa). Se espera a conocer la sesión para no mostrar
    // la vista pública un instante y luego cambiar; sin sesión el efecto
    // de arriba redirige a la vista de participante normal.
    if (isAdminNavMode(window.location.search)) {
      if (!ready || !session) return <PageSkeleton safe cards={2} />
      return (
        <BrowserRouter>
          <AdminChrome session={session}>
            <Routes>
              {adminRouteElements(session)}
              <Route path="/q/:code" element={<QuinielaPage />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </AdminChrome>
        </BrowserRouter>
      )
    }
    return publicQuiniela
  }

  if (!ready) return <PageSkeleton safe cards={2} />
  if (!session) return <Login />
  return (
    <BrowserRouter>
      <AdminShell session={session} />
    </BrowserRouter>
  )
}
