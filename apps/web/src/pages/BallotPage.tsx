import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Countdown } from '../components/Countdown';
import { PublicLayout } from '../components/Layout';
import { Rich, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { copyText, downloadFile } from '../lib/format';
import { useDocumentTitle, useLiveElection } from '../lib/hooks';
import { clearVoterCode, loadVoterCode } from '../lib/session-code';

type CodeState = 'checking' | 'valid' | 'used' | 'invalid';

export default function BallotPage() {
  const { slug } = useParams();
  const { t, fmt } = useI18n();
  const { election, status, offsetMs, loading, error } = useLiveElection(slug);
  const [code] = useState(() => (slug ? loadVoterCode(slug) : null));
  const [codeState, setCodeState] = useState<CodeState>('checking');
  const [codeMsg, setCodeMsg] = useState('');
  const [choice, setChoice] = useState<string | 'blank' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useDocumentTitle(election ? t('ballot.docTitle', { title: election.title }) : t('ballot.docTitleDefault'));

  // Revalida el código al entrar (por si ya se usó en otra pestaña).
  useEffect(() => {
    if (!code) return;
    api
      .lookupCode(code)
      .then((r) => {
        if (r.slug !== slug) {
          setCodeState('invalid');
          setCodeMsg(t('ballot.otherElection'));
        } else setCodeState('valid');
      })
      .catch((e) => {
        const err = e as ApiError;
        setCodeState(err.code === 'code_used' ? 'used' : 'invalid');
        setCodeMsg(err.message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, slug]);

  if (!slug) return <Navigate to="/" replace />;
  if (!code && !receipt) return <Navigate to={`/e/${slug}`} replace />;

  if (loading || (codeState === 'checking' && !receipt)) {
    return (
      <PublicLayout>
        <div className="center-msg" aria-busy="true">
          <div className="spinner" /> {t('ballot.preparing')}
        </div>
      </PublicLayout>
    );
  }

  if (error || !election) {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>{t('ep.notFound')}</h1>
          <Link className="btn btn-primary" to="/">
            {t('ballot.backHome')}
          </Link>
        </div>
      </PublicLayout>
    );
  }

  // --- Comprobante tras votar ---
  if (receipt) {
    const saveReceipt = () =>
      downloadFile(
        `${slug}-receipt.txt`,
        t('ballot.receiptFile', {
          title: election.title,
          org: election.organization,
          receipt,
          url: `${window.location.origin}/e/${slug}`,
        }),
      );
    return (
      <PublicLayout>
        <section className="glass card success-card" aria-live="polite">
          <div className="check" aria-hidden="true">
            <svg viewBox="0 0 52 52">
              <circle cx="26" cy="26" r="24" />
              <path d="M15 27l8 8 14-17" />
            </svg>
          </div>
          <h1>{t('ballot.savedTitle')}</h1>
          <p className="muted">{t('ballot.savedText')}</p>
          <div className="receipt" aria-label={t('ballot.receiptAria')}>
            {receipt}
          </div>
          <div className="btn-row center">
            <button
              className="btn btn-ghost"
              onClick={async () => {
                setCopied(await copyText(receipt));
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? t('ballot.copied') : t('ballot.copy')}
            </button>
            <button className="btn btn-ghost" onClick={saveReceipt}>
              {t('ballot.download')}
            </button>
          </div>
          <p className="muted small">
            <Rich k="ballot.resultsOn" p={{ date: fmt.dateTime(election.endsAt) }} />
          </p>
          <Link className="btn btn-primary" to={`/e/${slug}`}>
            {t('ballot.viewElection')}
          </Link>
        </section>
      </PublicLayout>
    );
  }

  // --- Código inválido o ya usado ---
  if (codeState === 'used' || codeState === 'invalid') {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>{codeState === 'used' ? t('ballot.codeUsedTitle') : t('ballot.codeInvalidTitle')}</h1>
          <p className="muted">{codeMsg}</p>
          <Link className="btn btn-primary" to={`/e/${slug}`}>
            {t('ballot.back')}
          </Link>
        </div>
      </PublicLayout>
    );
  }

  // --- Votación no abierta ---
  if (status !== 'open') {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>{status === 'scheduled' ? t('ballot.notYetTitle') : t('ballot.closedTitle')}</h1>
          {status === 'scheduled' ? (
            <>
              <p className="muted">{t('ballot.canVoteIn')}</p>
              <Countdown target={Date.parse(election.startsAt)} offsetMs={offsetMs} />
            </>
          ) : (
            <p className="muted">{t('ballot.noMore')}</p>
          )}
          <Link className="btn btn-ghost" to={`/e/${slug}`}>
            {t('ballot.goElection')}
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const selectedName =
    choice === 'blank' ? t('ballot.blank') : (election.candidates.find((c) => c.id === choice)?.name ?? '');

  const submit = async () => {
    if (!choice || !code) return;
    setBusy(true);
    setVoteError(null);
    try {
      const r = await api.vote(code, choice === 'blank' ? null : choice);
      clearVoterCode(slug);
      setConfirming(false);
      setReceipt(r.receipt);
    } catch (e) {
      setConfirming(false);
      setVoteError(e instanceof ApiError ? e.message : t('ballot.sendErr'));
      if (e instanceof ApiError && e.code === 'code_used') setCodeState('used');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <header className="election-head">
        <p className="eyebrow">{t('ballot.eyebrow', { org: election.organization })}</p>
        <h1>{election.position}</h1>
        <p className="lead">{t('ballot.lead', { title: election.title })}</p>
      </header>

      <fieldset className="ballot" disabled={busy}>
        <legend className="sr-only">{t('ballot.options')}</legend>
        {election.candidates.map((c, i) => (
          <label className={`option glass${choice === c.id ? ' selected' : ''}`} key={c.id}>
            <input type="radio" name="choice" value={c.id} checked={choice === c.id} onChange={() => setChoice(c.id)} />
            <span className="option-index">{String(i + 1).padStart(2, '0')}</span>
            <span className="option-body">
              <strong>{c.name}</strong>
              {c.description && <small>{c.description}</small>}
            </span>
            <span className="option-radio" aria-hidden="true" />
          </label>
        ))}
        <label className={`option glass blank${choice === 'blank' ? ' selected' : ''}`}>
          <input type="radio" name="choice" value="blank" checked={choice === 'blank'} onChange={() => setChoice('blank')} />
          <span className="option-index">—</span>
          <span className="option-body">
            <strong>{t('ballot.blank')}</strong>
            <small>{t('ballot.blankHint')}</small>
          </span>
          <span className="option-radio" aria-hidden="true" />
        </label>
      </fieldset>

      {voteError && (
        <p className="form-error" role="alert">
          {voteError}
        </p>
      )}

      <div className="btn-row center">
        <button className="btn btn-primary btn-lg" disabled={!choice} onClick={() => setConfirming(true)}>
          {t('ballot.review')}
        </button>
      </div>

      {confirming && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal glass">
            <h2 id="confirm-title">{t('ballot.confirmTitle')}</h2>
            <p className="muted">{t('ballot.confirmFor')}</p>
            <p className="confirm-choice">{selectedName}</p>
            <p className="muted small">{t('ballot.confirmWarn')}</p>
            <div className="btn-row">
              <button className="btn btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>
                {t('ballot.back')}
              </button>
              <button className="btn btn-primary" onClick={submit} disabled={busy}>
                {busy ? t('ballot.sending') : t('ballot.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
