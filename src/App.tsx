import { useEffect, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Home from './pages/Home'
import RoundAdmin from './pages/RoundAdmin'
import QuinielaPage from './pages/QuinielaPage'
import { LigaMxMark } from './ui/LigaMxMark'

function AdminShell({ session }: { session: Session }) {
  return (
    <div className="app">
      <header className="appbar">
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
      <nav className="main-nav">
        <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'nav-link-on' : ''}`}>
          Rondas
        </NavLink>
      </nav>
      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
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
