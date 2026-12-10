import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PublicLayout } from '../components/Layout';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';

export default function ResetPassword() {
  const { t } = useI18n();
  useDocumentTitle(t('reset.docTitle'));
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== repeat) return setError(t('reset.mismatch'));
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('auth.errGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const invalidToken = !/^[0-9a-f]{64}$/.test(token);

  return (
    <PublicLayout>
      <section className="auth-wrap">
        <div className="glass card auth-card">
          <p className="eyebrow">{t('auth.eyebrow')}</p>
          <h1>{t('reset.title')}</h1>
          {done ? (
            <>
              <p className="form-ok" role="status">
                {t('reset.done')}
              </p>
              <Link className="btn btn-primary btn-block" to="/admin/login">
                {t('reset.toLogin')}
              </Link>
            </>
          ) : invalidToken ? (
            <>
              <p className="form-error">{t('reset.noToken')}</p>
              <Link className="btn btn-primary btn-block" to="/admin/olvide">
                {t('reset.requestNew')}
              </Link>
            </>
          ) : (
            <>
              <p className="muted">{t('reset.text')}</p>
              <form className="form" onSubmit={submit}>
                <div className="field">
                  <label className="label" htmlFor="new-password">
                    {t('reset.newPassword')}
                  </label>
                  <input
                    id="new-password"
                    className="input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('auth.passwordPhNew')}
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="repeat-password">
                    {t('reset.confirm')}
                  </label>
                  <input
                    id="repeat-password"
                    className="input"
                    type="password"
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                </div>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
                  {busy ? t('auth.busy') : t('reset.submit')}
                </button>
              </form>
            </>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
