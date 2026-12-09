import { useEffect, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { countPendingPayments, countSubmittedQuinielas } from './lib/data'
import Login from './pages/Login'
import Home from './pages/Home'
import RoundAdmin from './pages/RoundAdmin'
import PendingPayments from './pages/PendingPayments'
import RegisteredQuinielas from './pages/RegisteredQuinielas'
import QuinielaPage from './pages/QuinielaPage'
import { QuinielasMxMark } from './ui/QuinielasMxMark'
import {
  BallIcon,
  BanknoteIcon,
  BoltIcon,
  FileTextIcon,
  LogOutIcon,
  MenuIcon,
  SignalIcon,
  XIcon,
} from './ui/icons'

// Menú lateral del admin (Cesar, 2026-12-06): el área de admin tiene tres
// apartados, "Quinielas" (la lista actual), "Pagos por confirmar" (solo
// para aceptar las quinielas que ya pagaron, de todas las quinielas,
// incluida la del propio Cesar) y "Quinielas registradas" (las quinielas ya
// enviadas de cada participante, para verlas completas). Los contadores se
// ven en el menú.
function AdminShell({ session }: { session: Session }) {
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
  }, [location.pathname])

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

  return (
    <div className="app">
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
            <NavLink to="/" end className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span className="drawer-item">
                <BallIcon size={20} />
                <span>Quinielas</span>
              </span>
            </NavLink>
            <NavLink to="/admin/pagos" className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span className="drawer-item">
                <BanknoteIcon size={20} />
                <span>Pagos por confirmar</span>
              </span>
              {pendingCount > 0 && <span className="drawer-badge">{pendingCount}</span>}
            </NavLink>
            <NavLink to="/admin/registradas" className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span className="drawer-item">
                <FileTextIcon size={20} />
                <span>Quinielas registradas</span>
              </span>
              {submittedCount > 0 && <span className="drawer-badge">{submittedCount}</span>}
            </NavLink>
            <div className="drawer-status">
              <SignalIcon size={18} />
              <span><strong>Modo Quinielas MX</strong> · ESPN y pagos en tiempo real</span>
            </div>
            <footer className="drawer-foot">
              <span className="drawer-foot-mark">
                <QuinielasMxMark size={30} />
              </span>
              <span>Quinielas MX</span>
            </footer>
          </nav>
        </div>
      )}

      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/admin/pagos" element={<PendingPayments />} />
          <Route path="/admin/registradas" element={<RegisteredQuinielas />} />
          <Route path="/admin/:roundId" element={<RoundAdmin />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  // El link de la quiniela (/q/<código>) es público: no pide login.
  const isPublicQuiniela = window.location.pathname.startsWith('/q/')
  if (isPublicQuiniela) {
    return (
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
  }

  if (!ready) return <div className="page muted">Cargando…</div>
  if (!session) return <Login />
  return (
    <BrowserRouter>
      <AdminShell session={session} />
    </BrowserRouter>
  )
}
