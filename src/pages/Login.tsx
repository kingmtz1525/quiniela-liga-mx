import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Field } from '../ui/ui'
import { QuinielasMxMark } from '../ui/QuinielasMxMark'
import { LogInIcon } from '../ui/icons'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) setError('No se pudo entrar. Revisa el correo y la contraseña.')
    } catch {
      // Un fallo de red lanzaba sin catch y el botón quedaba en
      // "Guardando…" para siempre.
      setError('No se pudo entrar. Revisa tu conexión e inténtalo de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <div className="login-mark">
          <QuinielasMxMark size={96} />
        </div>
        <h1 className="login-title">QUINIELAS MX</h1>
        <p className="muted login-sub">Solo el admin entra aquí. Los participantes usan el link de la quiniela.</p>
        <form className="stack" onSubmit={submit}>
          <Field label="Correo">
            <input
              type="email"
              className="input"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              required
            />
          </Field>
          <Field label="Contraseña">
            <input
              type="password"
              className="input"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tu contraseña"
              required
            />
          </Field>
          {error && <p className="bad">{error}</p>}
          <Button type="submit" busy={busy}>
            <LogInIcon size={18} />
            Entrar
          </Button>
        </form>
      </div>
    </div>
  )
}
