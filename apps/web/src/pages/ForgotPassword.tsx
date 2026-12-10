import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/Layout';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';

export default function ForgotPassword() {
  const { t } = useI18n();
  useDocumentTitle(t('forgot.docTitle'));
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? (err.code === 'email_disabled' ? t('forgot.disabled') : err.message) : t('auth.errGeneric'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <section className="auth-wrap">
        <div className="glass card auth-card">
          <p className="eyebrow">{t('auth.eyebrow')}</p>
          <h1>{t('forgot.title')}</h1>
          {sent ? (
            <p className="form-ok" role="status">
              {t('forgot.sent')}
            </p>
          ) : (
            <>
              <p className="muted">{t('forgot.text')}</p>
              <form className="form" onSubmit={submit}>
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
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
                  {busy ? t('forgot.sending') : t('forgot.submit')}
                </button>
              </form>
            </>
          )}
          <p className="muted small center-text">
            <Link to="/admin/login">{t('forgot.back')}</Link>
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
