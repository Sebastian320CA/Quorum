import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PublicLayout } from '../components/Layout';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDocumentTitle } from '../lib/hooks';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register';
  useDocumentTitle(isRegister ? 'Crear cuenta · Quorum' : 'Ingresar · Quorum');
  const { organizer, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (organizer) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isRegister) await register(orgName, email, password);
      else await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo completar la solicitud.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="auth-wrap">
        <div className="glass card auth-card">
          <p className="eyebrow">Panel de organizadores</p>
          <h1>{isRegister ? 'Crea tu cuenta' : 'Bienvenido de nuevo'}</h1>
          <p className="muted">
            {isRegister
              ? 'Registra tu organización para crear votaciones y generar códigos únicos.'
              : 'Ingresa para gestionar tus votaciones.'}
          </p>

          <form onSubmit={submit} className="form" noValidate={false}>
            {isRegister && (
              <div className="field">
                <label className="label" htmlFor="org">
                  Organización
                </label>
                <input
                  id="org"
                  className="input"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Ej. Universidad Santo Tomás"
                  autoComplete="organization"
                  required
                  minLength={2}
                  maxLength={80}
                />
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor="email">
                Correo
              </label>
              <input
                id="email"
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@organizacion.com"
                autoComplete="email"
                required
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="password">
                Contraseña
              </label>
              <input
                id="password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? 'Mínimo 8 caracteres' : '••••••••'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
                minLength={isRegister ? 8 : undefined}
              />
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? 'Un momento…' : isRegister ? 'Crear cuenta' : 'Entrar al sistema'}
            </button>
          </form>

          <p className="muted small center-text">
            {isRegister ? (
              <>
                ¿Ya tienes cuenta? <Link to="/admin/login">Ingresa</Link>
              </>
            ) : (
              <>
                ¿Primera vez? <Link to="/admin/registro">Crea una cuenta</Link>
              </>
            )}
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
