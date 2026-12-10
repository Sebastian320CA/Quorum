import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PublicLayout } from '../components/Layout';
import { useI18n } from '../i18n';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDocumentTitle } from '../lib/hooks';

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isRegister = mode === 'register';
  const { t } = useI18n();
  useDocumentTitle(isRegister ? t('auth.docRegister') : t('auth.docLogin'));
  const { organizer, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (organizer) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isRegister) await register(orgName, email, password, accepted);
      else await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.errGeneric'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="auth-wrap">
        <div className="glass card auth-card">
          <p className="eyebrow">{t('auth.eyebrow')}</p>
          <h1>{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h1>
          <p className="muted">{isRegister ? t('auth.registerText') : t('auth.loginText')}</p>

          <form onSubmit={submit} className="form">
            {isRegister && (
              <div className="field">
                <label className="label" htmlFor="org">
                  {t('auth.org')}
                </label>
                <input
                  id="org"
                  className="input"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder={t('auth.orgPh')}
                  autoComplete="organization"
                  required
                  minLength={2}
                  maxLength={80}
                />
              </div>
            )}
            <div className="field">
              <label className="label" htmlFor="email">
                {t('auth.email')}
              </label>
              <input
                id="email"
                className="input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPh')}
                autoComplete="email"
                required
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="password">
                {t('auth.password')}
              </label>
              <input
                id="password"
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isRegister ? t('auth.passwordPhNew') : '••••••••'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
                minLength={isRegister ? 8 : undefined}
              />
            </div>
            {isRegister ? (
              <label className="check-row consent">
                <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required />
                <span>
                  {t('auth.acceptPre')} <Link to="/terms" target="_blank">{t('legal.termsLink')}</Link>{' '}
                  {t('auth.acceptMid')} <Link to="/privacy" target="_blank">{t('legal.privacyLink')}</Link>
                </span>
              </label>
            ) : (
              <p className="small forgot-link">
                <Link to="/admin/olvide">{t('auth.forgotLink')}</Link>
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? t('auth.busy') : isRegister ? t('auth.submitRegister') : t('auth.submitLogin')}
            </button>
          </form>

          <p className="muted small center-text">
            {isRegister ? (
              <>
                {t('auth.haveAccount')} <Link to="/admin/login">{t('auth.signin')}</Link>
              </>
            ) : (
              <>
                {t('auth.first')} <Link to="/admin/registro">{t('auth.create')}</Link>
              </>
            )}
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
