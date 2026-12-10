import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatCode, isValidReceiptShape, normalizeCode, type ElectionResults } from '@quorum/shared';
import { CodeEntry } from '../components/CodeEntry';
import { Countdown } from '../components/Countdown';
import { PublicLayout } from '../components/Layout';
import { ParticipationRing } from '../components/ParticipationRing';
import { ResultsView } from '../components/ResultsView';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { useDocumentTitle, useLiveElection } from '../lib/hooks';
import { saveVoterCode } from '../lib/session-code';

function ReceiptCheck({ slug }: { slug: string }) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidReceiptShape(value)) {
      setState({ ok: false, msg: 'El comprobante tiene 10 caracteres, por ejemplo K7QM4-XD92H.' });
      return;
    }
    setBusy(true);
    try {
      await api.verifyReceipt(slug, value);
      setState({ ok: true, msg: 'Tu voto está registrado y fue contado en esta votación.' });
    } catch (err) {
      setState({ ok: false, msg: err instanceof ApiError ? err.message : 'No se pudo verificar.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="code-form" onSubmit={submit} noValidate>
      <label htmlFor="receipt-input" className="label">
        Comprobante de voto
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
          {busy ? 'Verificando…' : 'Verificar'}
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
      .catch((e) => !cancelled && setResultsError(e instanceof ApiError ? e.message : 'No se pudieron cargar.'));
    return () => {
      cancelled = true;
    };
  }, [slug, status]);

  if (loading) {
    return (
      <PublicLayout>
        <div className="center-msg" aria-busy="true">
          <div className="spinner" /> Conectando con el centro de control…
        </div>
      </PublicLayout>
    );
  }

  if (error || !election || !slug) {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>Votación no encontrada</h1>
          <p className="muted">{error?.message ?? 'El enlace no es válido o la votación fue eliminada.'}</p>
          <Link className="btn btn-primary" to="/">
            Volver al inicio
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const target = status === 'scheduled' ? Date.parse(election.startsAt) : Date.parse(election.endsAt);
  const countdownLabel =
    status === 'scheduled' ? 'Apertura de urnas en' : status === 'open' ? 'Cierre de urnas en' : 'Votación finalizada';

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

      <section className="glass mission" aria-label="Cuenta regresiva">
        <p className="mission-label">{countdownLabel}</p>
        {status !== 'closed' ? (
          <Countdown target={target} offsetMs={offsetMs} warnLast={status === 'open'} onElapsed={refresh} />
        ) : (
          <p className="closed-note">
            Las urnas cerraron el <strong>{formatDateTime(election.closedAt ?? election.endsAt)}</strong>
          </p>
        )}
        <dl className="timeline">
          <div>
            <dt>Apertura</dt>
            <dd>{formatDateTime(election.startsAt)}</dd>
          </div>
          <div>
            <dt>Cierre</dt>
            <dd>{formatDateTime(election.endsAt)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid-2 align-start">
        <section className="glass card ring-card" aria-label="Participación">
          <h2 className="card-title">Participación</h2>
          {status === 'scheduled' ? (
            <p className="muted">
              {election.totalCodes} personas habilitadas. La participación en vivo aparece cuando abran las urnas.
            </p>
          ) : (
            <>
              <ParticipationRing used={election.usedCodes} total={election.totalCodes} />
              <p className="muted small">
                {status === 'open'
                  ? 'Se actualiza en vivo. Por transparencia y equidad, los resultados no se muestran hasta el cierre.'
                  : 'Votos emitidos sobre personas habilitadas.'}
              </p>
            </>
          )}
        </section>

        <section className="glass card" aria-label="Acción">
          {status === 'open' && (
            <>
              <h2 className="card-title">Emite tu voto</h2>
              <p className="muted">Ingresa tu código personal. Solo se puede usar una vez.</p>
              <CodeEntry
                expectSlug={slug}
                buttonLabel="Ir a la papeleta"
                onResolved={(code) => {
                  saveVoterCode(slug, code);
                  navigate(`/e/${slug}/votar`);
                }}
              />
            </>
          )}
          {status === 'scheduled' && (
            <>
              <h2 className="card-title">Aún no abre</h2>
              <p className="muted">
                Las urnas abren el <strong>{formatDateTime(election.startsAt)}</strong>. Ten a mano tu código: lo
                necesitarás para votar.
              </p>
            </>
          )}
          {status === 'closed' && (
            <>
              <h2 className="card-title">¿Se contó tu voto?</h2>
              <p className="muted">
                Escribe el comprobante que recibiste al votar para confirmar que quedó registrado. No revela por
                quién votaste.
              </p>
              <ReceiptCheck slug={slug} />
            </>
          )}
        </section>
      </div>

      <section className="glass card" aria-label="Candidatos">
        <h2 className="card-title">Candidatos</h2>
        <ul className="cand-list">
          {election.candidates.map((c, i) => (
            <li key={c.id}>
              <span className="cand-index">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <strong>{c.name}</strong>
                {c.description && <p className="muted small">{c.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {status === 'closed' && (
        <section className="section" aria-label="Resultados">
          <h2 className="section-title">Resultados oficiales</h2>
          {results ? (
            <ResultsView results={results} position={election.position} />
          ) : resultsError ? (
            <p className="form-error">{resultsError}</p>
          ) : (
            <div className="center-msg">
              <div className="spinner" /> Contando votos…
            </div>
          )}
        </section>
      )}
    </PublicLayout>
  );
}
