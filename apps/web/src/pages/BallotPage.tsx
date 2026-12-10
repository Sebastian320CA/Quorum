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
  // positionId -> candidateId | 'blank'
  const [choices, setChoices] = useState<Record<string, string>>({});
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

  const done = election.positions.filter((p) => choices[p.id]).length;
  const complete = done === election.positions.length;
  const nameFor = (positionId: string) => {
    const picked = choices[positionId];
    if (picked === 'blank') return t('ballot.blank');
    return election.positions.find((p) => p.id === positionId)?.candidates.find((c) => c.id === picked)?.name ?? '';
  };

  const submit = async () => {
    if (!complete || !code) return;
    setBusy(true);
    setVoteError(null);
    try {
      const r = await api.vote(
        code,
        election.positions.map((p) => ({
          positionId: p.id,
          candidateId: choices[p.id] === 'blank' ? null : choices[p.id]!,
        })),
      );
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

  const pick = (positionId: string, value: string) => setChoices((prev) => ({ ...prev, [positionId]: value }));
  const many = election.positions.length > 1;

  return (
    <PublicLayout>
      <header className="election-head">
        <p className="eyebrow">{t('ballot.eyebrow', { org: election.organization })}</p>
        <h1>{many ? election.title : election.positions[0]?.title}</h1>
        <p className="lead">{t('ballot.lead', { title: many ? election.position : election.title })}</p>
        {many && (
          <p className="ballot-progress" role="status">
            <span className="progress" aria-hidden="true">
              <span style={{ width: `${(done / election.positions.length) * 100}%` }} />
            </span>
            {t('ballot.progress', { done, total: election.positions.length })}
          </p>
        )}
      </header>

      {election.positions.map((pos, pi) => (
        <fieldset className="ballot" key={pos.id} disabled={busy}>
          <legend className="ballot-legend">
            {many && <span className="eyebrow">{t('ballot.positionOf', { n: pi + 1, total: election.positions.length })}</span>}
            {many && <span className="ballot-title">{pos.title}</span>}
            {!many && <span className="sr-only">{t('ballot.options')}</span>}
          </legend>
          {pos.description && <p className="muted small">{pos.description}</p>}
          {pos.candidates.map((c, i) => (
            <label className={`option glass${choices[pos.id] === c.id ? ' selected' : ''}`} key={c.id}>
              <input
                type="radio"
                name={`choice-${pos.id}`}
                value={c.id}
                checked={choices[pos.id] === c.id}
                onChange={() => pick(pos.id, c.id)}
              />
              <span className="option-index">{String(i + 1).padStart(2, '0')}</span>
              <span className="option-body">
                <strong>{c.name}</strong>
                {c.description && <small>{c.description}</small>}
              </span>
              <span className="option-radio" aria-hidden="true" />
            </label>
          ))}
          <label className={`option glass blank${choices[pos.id] === 'blank' ? ' selected' : ''}`}>
            <input
              type="radio"
              name={`choice-${pos.id}`}
              value="blank"
              checked={choices[pos.id] === 'blank'}
              onChange={() => pick(pos.id, 'blank')}
            />
            <span className="option-index">—</span>
            <span className="option-body">
              <strong>{t('ballot.blank')}</strong>
              <small>{t('ballot.blankHint')}</small>
            </span>
            <span className="option-radio" aria-hidden="true" />
          </label>
        </fieldset>
      ))}

      {voteError && (
        <p className="form-error" role="alert">
          {voteError}
        </p>
      )}
      {many && !complete && <p className="muted small center-text">{t('ballot.missing')}</p>}

      <div className="btn-row center">
        <button className="btn btn-primary btn-lg" disabled={!complete} onClick={() => setConfirming(true)}>
          {t('ballot.review')}
        </button>
      </div>

      {confirming && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal glass">
            <h2 id="confirm-title">{t('ballot.confirmTitle')}</h2>
            <p className="muted">{many ? t('ballot.confirmIntro') : t('ballot.confirmFor')}</p>
            <ul className="confirm-list">
              {election.positions.map((p) => (
                <li key={p.id}>
                  {many && <span className="muted small">{p.title}</span>}
                  <strong className="confirm-choice">{nameFor(p.id)}</strong>
                </li>
              ))}
            </ul>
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
