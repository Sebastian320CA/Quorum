import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { InviteResult } from '@quorum/shared';
import { useI18n, type Lang } from '../i18n';
import { ApiError, api } from '../lib/api';

interface Props {
  electionId: string;
  onClose: () => void;
  /** Se llama tras enviar para refrescar los contadores. */
  onSent: () => void;
}

/** Pega correos y Quorum envía a cada persona un código único. Los correos no se guardan. */
export function InviteDialog({ electionId, onClose, onSent }: Props) {
  const { t, lang: uiLang } = useI18n();
  const [text, setText] = useState('');
  const [lang, setLang] = useState<Lang>(uiLang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const emails = useMemo(
    () => [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))],
    [text],
  );

  useEffect(() => {
    areaRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (emails.length === 0) return setError(t('invite.noneValid'));
    setBusy(true);
    setError(null);
    try {
      const r = await api.inviteByEmail(electionId, emails, lang);
      setResult(r);
      onSent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('m.actionErr'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="invite-title">
      <div className="modal modal-wide glass">
        <h2 id="invite-title">{t('invite.title')}</h2>

        {result ? (
          <>
            <p className="form-ok" role="status">
              {t('invite.done', { n: result.sent })}
            </p>
            {result.failed.length > 0 && (
              <div>
                <p className="form-error">{t('invite.failed')}</p>
                <p className="mono-list">{result.failed.join(', ')}</p>
                <p className="muted small">{t('invite.failedHint')}</p>
              </div>
            )}
            <div className="btn-row">
              <button className="btn btn-primary" onClick={onClose}>
                {t('invite.close')}
              </button>
            </div>
          </>
        ) : (
          <form className="form" onSubmit={submit}>
            <p className="muted">{t('invite.text')}</p>
            <div className="field">
              <label className="label" htmlFor="invite-emails">
                {t('invite.emails')}
              </label>
              <textarea
                id="invite-emails"
                ref={areaRef}
                className="input mono"
                rows={7}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('invite.emailsPh')}
                spellCheck={false}
                disabled={busy}
              />
              <span className="muted small">{t('invite.count', { n: emails.length })}</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="invite-lang">
                {t('invite.lang')}
              </label>
              <select
                id="invite-lang"
                className="input input-narrow"
                value={lang}
                onChange={(e) => setLang(e.target.value as Lang)}
                disabled={busy}
              >
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="btn-row">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                {t('dlg.cancel')}
              </button>
              <button className="btn btn-primary" type="submit" disabled={busy || emails.length === 0}>
                {busy ? t('invite.sending') : t('invite.send', { n: emails.length })}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
