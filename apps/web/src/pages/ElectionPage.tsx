import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatCode, isValidReceiptShape, normalizeCode, type ElectionResults } from '@quorum/shared';
import { CodeEntry } from '../components/CodeEntry';
import { Countdown } from '../components/Countdown';
import { PublicLayout } from '../components/Layout';
import { ParticipationRing } from '../components/ParticipationRing';
import { ResultsView } from '../components/ResultsView';
import { StatusBadge } from '../components/StatusBadge';
import { Rich, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { useDocumentTitle, useLiveElection } from '../lib/hooks';
import { saveVoterCode } from '../lib/session-code';

function ReceiptCheck({ slug }: { slug: string }) {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const [state, setState] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidReceiptShape(value)) {
      setState({ ok: false, msg: t('receipt.errShape') });
      return;
    }
    setBusy(true);
    try {
      await api.verifyReceipt(slug, value);
      setState({ ok: true, msg: t('receipt.ok') });
    } catch (err) {
      setState({ ok: false, msg: err instanceof ApiError ? err.message : t('receipt.errGeneric') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="code-form" onSubmit={submit} noValidate>
      <label htmlFor="receipt-input" className="label">
        {t('receipt.label')}
      </label>
      <div className="code-row">
        <input
          id="receipt-input"
          className="input input-code"
          value={value}
          placeholder="XXXXX-XXXXX"
          maxLength={11}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setValue(formatCode(normalizeCode(e.target.value).slice(0, 10), 5))}
        />
        <button className="btn btn-ghost" type="submit" disabled={busy}>
          {busy ? t('receipt.verifying') : t('receipt.verify')}
        </button>
      </div>
      {state && (
        <p className={state.ok ? 'form-ok' : 'form-error'} role="status">
          {state.msg}
        </p>
      )}
    </form>
  );
}

export default function ElectionPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { t, fmt, lang } = useI18n();
  const { election, status, offsetMs, error, loading, refresh } = useLiveElection(slug);
  const [results, setResults] = useState<ElectionResults | null>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);

  useDocumentTitle(election ? `${election.title} · Quorum` : 'Quorum');

  // Los resultados solo se piden cuando la votación está cerrada.
  useEffect(() => {
    if (!slug || status !== 'closed') return;
    let cancelled = false;
    api
      .results(slug)
      .then((r) => !cancelled && setResults(r.results))
      .catch((e) => !cancelled && setResultsError(e instanceof ApiError ? e.message : t('ep.resultsErr')));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, status]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="center-msg" aria-busy="true">
          <div className="spinner" /> {t('ep.connecting')}
        </div>
      </PublicLayout>
    );
  }

  if (error || !election || !slug) {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>{t('ep.notFound')}</h1>
          <p className="muted">{error?.message ?? t('ep.notFoundText')}</p>
          <Link className="btn btn-primary" to="/">
            {t('ep.backHome')}
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const target = status === 'scheduled' ? Date.parse(election.startsAt) : Date.parse(election.endsAt);
  const countdownLabel =
    status === 'scheduled' ? t('ep.cdScheduled') : status === 'open' ? t('ep.cdOpen') : t('ep.cdClosed');

  return (
    <PublicLayout>
      <header className="election-head">
        <p className="eyebrow">{election.organization}</p>
        <h1>{election.title}</h1>
        <div className="head-meta">
          <StatusBadge status={status} />
          <span className="chip">{election.position}</span>
        </div>
        {election.description && <p className="lead">{election.description}</p>}
      </header>

      <section className="glass mission" aria-label={t('ep.countdownAria')}>
        <p className="mission-label">{countdownLabel}</p>
        {status !== 'closed' ? (
          <Countdown target={target} offsetMs={offsetMs} warnLast={status === 'open'} onElapsed={refresh} />
        ) : (
          <p className="closed-note">
            <Rich k="ep.closedOn" p={{ date: fmt.dateTime(election.closedAt ?? election.endsAt) }} />
          </p>
        )}
        <dl className="timeline">
          <div>
            <dt>{t('ep.opens')}</dt>
            <dd>{fmt.dateTime(election.startsAt)}</dd>
          </div>
          <div>
            <dt>{t('ep.closes')}</dt>
            <dd>{fmt.dateTime(election.endsAt)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid-2 align-start">
        <section className="glass card ring-card" aria-label={t('ep.participation')}>
          <h2 className="card-title">{t('ep.participation')}</h2>
          {status === 'scheduled' ? (
            <p className="muted">{t('ep.scheduledPart', { n: election.totalCodes })}</p>
          ) : (
            <>
              <ParticipationRing used={election.usedCodes} total={election.totalCodes} />
              <p className="muted small">{status === 'open' ? t('ep.liveNote') : t('ep.closedNote')}</p>
            </>
          )}
        </section>

        <section className="glass card">
          {status === 'open' && (
            <>
              <h2 className="card-title">{t('ep.castTitle')}</h2>
              <p className="muted">{t('ep.castHint')}</p>
              <CodeEntry
                expectSlug={slug}
                buttonLabel={t('ep.toBallot')}
                onResolved={(code) => {
                  saveVoterCode(slug, code);
                  navigate(`/e/${slug}/votar`);
                }}
              />
            </>
          )}
          {status === 'scheduled' && (
            <>
              <h2 className="card-title">{t('ep.notOpenTitle')}</h2>
              <p className="muted">
                <Rich k="ep.notOpenText" p={{ date: fmt.dateTime(election.startsAt) }} />
              </p>
            </>
          )}
          {status === 'closed' && (
            <>
              <h2 className="card-title">{t('ep.verifyTitle')}</h2>
              <p className="muted">{t('ep.verifyText')}</p>
              <ReceiptCheck slug={slug} />
            </>
          )}
        </section>
      </div>

      <section className="glass card" aria-label={t('ep.candidates')}>
        <h2 className="card-title">{t('ep.candidates')}</h2>
        {election.positions.map((p) => (
          <div className="position-list" key={p.id}>
            <h3>{p.title}</h3>
            {p.description && <p className="muted small">{p.description}</p>}
            <ul className="cand-list">
              {p.candidates.map((c, i) => (
                <li key={c.id}>
                  <span className="cand-index">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>{c.name}</strong>
                    {c.description && <p className="muted small">{c.description}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {status === 'closed' && (
        <section className="section" aria-label={t('ep.resultsTitle')}>
          <h2 className="section-title">{t('ep.resultsTitle')}</h2>
          {results ? (
            <>
              <ResultsView results={results} />
              <div className="glass card report-card">
                <div>
                  <h3>{t('report.download')}</h3>
                  <p className="muted small">{t('report.hint')}</p>
                </div>
                <a className="btn btn-primary" href={api.reportUrl(slug, lang)} target="_blank" rel="noreferrer">
                  PDF
                </a>
              </div>
            </>
          ) : resultsError ? (
            <p className="form-error">{resultsError}</p>
          ) : (
            <div className="center-msg">
              <div className="spinner" /> {t('ep.counting')}
            </div>
          )}
        </section>
      )}
    </PublicLayout>
  );
}
