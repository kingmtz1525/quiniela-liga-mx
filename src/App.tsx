import { useEffect, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { countPendingPayments } from './lib/data'
import Login from './pages/Login'
import Home from './pages/Home'
import RoundAdmin from './pages/RoundAdmin'
import PendingPayments from './pages/PendingPayments'
import QuinielaPage from './pages/QuinielaPage'
import { LigaMxMark } from './ui/LigaMxMark'

// Menú lateral del admin (Cesar, 2026-12-06): el área de admin tiene dos
// apartados, "Quinielas" (la lista actual) y "Pagos por confirmar" (solo
// para aceptar las quinielas que ya pagaron, de todas las quinielas,
// incluida la del propio Cesar). El contador de pendientes se ve en el menú.
function AdminShell({ session }: { session: Session }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const location = useLocation()

  // Contador de pagos pendientes en el menú (se actualiza al navegar).
  useEffect(() => {
    countPendingPayments()
      .then(setPendingCount)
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
          ☰
        </button>
        <span className="appbar-logo">
          <LigaMxMark size={34} />
        </span>
        <Link className="appbar-title" to="/">
          QUINIELA LIGA MX
        </Link>
        <span className="appbar-spacer" />
        <span className="muted small hide-mobile">{session.user.email}</span>
        <button type="button" className="link" onClick={() => void supabase.auth.signOut()}>
          Salir
        </button>
      </header>

      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <nav
            className="drawer"
            aria-label="Menú del organizador"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <strong>Menú</strong>
              <button
                type="button"
                className="btn btn-ghost sheet-close"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú"
              >
                ✕
              </button>
            </div>
            <NavLink to="/" end className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span>📋 Quinielas</span>
            </NavLink>
            <NavLink to="/admin/pagos" className={({ isActive }) => `drawer-link${isActive ? ' drawer-link-on' : ''}`}>
              <span>💰 Pagos por confirmar</span>
              {pendingCount > 0 && <span className="drawer-badge">{pendingCount}</span>}
            </NavLink>
          </nav>
        </div>
      )}

      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/admin/pagos" element={<PendingPayments />} />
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
