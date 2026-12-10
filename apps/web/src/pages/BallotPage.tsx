import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Countdown } from '../components/Countdown';
import { PublicLayout } from '../components/Layout';
import { ApiError, api } from '../lib/api';
import { copyText, downloadFile, formatDateTime } from '../lib/format';
import { useDocumentTitle, useLiveElection } from '../lib/hooks';
import { clearVoterCode, loadVoterCode } from '../lib/session-code';

type CodeState = 'checking' | 'valid' | 'used' | 'invalid';

export default function BallotPage() {
  const { slug } = useParams();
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

  useDocumentTitle(election ? `Papeleta · ${election.title}` : 'Papeleta · Quorum');

  // Revalida el código al entrar (por si ya se usó en otra pestaña).
  useEffect(() => {
    if (!code) return;
    api
      .lookupCode(code)
      .then((r) => {
        if (r.slug !== slug) {
          setCodeState('invalid');
          setCodeMsg('Este código pertenece a otra votación.');
        } else setCodeState('valid');
      })
      .catch((e) => {
        const err = e as ApiError;
        setCodeState(err.code === 'code_used' ? 'used' : 'invalid');
        setCodeMsg(err.message);
      });
  }, [code, slug]);

  if (!slug) return <Navigate to="/" replace />;
  if (!code && !receipt) return <Navigate to={`/e/${slug}`} replace />;

  if (loading || (codeState === 'checking' && !receipt)) {
    return (
      <PublicLayout>
        <div className="center-msg" aria-busy="true">
          <div className="spinner" /> Preparando tu papeleta…
        </div>
      </PublicLayout>
    );
  }

  if (error || !election) {
    return (
      <PublicLayout>
        <div className="glass card center-card">
          <h1>Votación no encontrada</h1>
          <Link className="btn btn-primary" to="/">
            Volver al inicio
          </Link>
        </div>
      </PublicLayout>
    );
  }

  // --- Comprobante tras votar ---
  if (receipt) {
    const saveReceipt = () =>
      downloadFile(
        `comprobante-${slug}.txt`,
        `Quorum · Comprobante de voto\n\nVotación: ${election.title}\nOrganiza: ${election.organization}\nComprobante: ${receipt}\n\nVerifica que tu voto fue contado en:\n${window.location.origin}/e/${slug}\n\nEste comprobante no revela por quién votaste.\n`,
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
          <h1>¡Voto registrado!</h1>
          <p className="muted">Tu voto es secreto y quedó guardado. Conserva este comprobante para verificarlo luego.</p>
          <div className="receipt" aria-label="Comprobante">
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
              {copied ? '¡Copiado!' : 'Copiar'}
            </button>
            <button className="btn btn-ghost" onClick={saveReceipt}>
              Descargar
            </button>
          </div>
          <p className="muted small">
            Los resultados se publicarán el <strong>{formatDateTime(election.endsAt)}</strong>, cuando cierren las
            urnas.
          </p>
          <Link className="btn btn-primary" to={`/e/${slug}`}>
            Ver la votación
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
          <h1>{codeState === 'used' ? 'Código ya utilizado' : 'Código no válido'}</h1>
          <p className="muted">{codeMsg}</p>
          <Link className="btn btn-primary" to={`/e/${slug}`}>
            Volver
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
          <h1>{status === 'scheduled' ? 'Las urnas aún no abren' : 'La votación ya cerró'}</h1>
          {status === 'scheduled' ? (
            <>
              <p className="muted">Podrás votar con tu código en:</p>
              <Countdown target={Date.parse(election.startsAt)} offsetMs={offsetMs} />
            </>
          ) : (
            <p className="muted">Ya no se aceptan más votos.</p>
          )}
          <Link className="btn btn-ghost" to={`/e/${slug}`}>
            Ir a la página de la votación
          </Link>
        </div>
      </PublicLayout>
    );
  }

  const selectedName =
    choice === 'blank' ? 'Voto en blanco' : election.candidates.find((c) => c.id === choice)?.name ?? '';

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
      setVoteError(e instanceof ApiError ? e.message : 'No se pudo registrar el voto.');
      if (e instanceof ApiError && e.code === 'code_used') setCodeState('used');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <header className="election-head">
        <p className="eyebrow">{election.organization} · Papeleta</p>
        <h1>{election.position}</h1>
        <p className="lead">{election.title}. Elige una opción. Tu voto es secreto.</p>
      </header>

      <fieldset className="ballot" disabled={busy}>
        <legend className="sr-only">Opciones de voto</legend>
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
            <strong>Voto en blanco</strong>
            <small>No apoyo a ningún candidato</small>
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
          Revisar mi voto
        </button>
      </div>

      {confirming && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal glass">
            <h2 id="confirm-title">Confirma tu voto</h2>
            <p className="muted">Vas a votar por:</p>
            <p className="confirm-choice">{selectedName}</p>
            <p className="muted small">Una vez enviado no podrás cambiarlo ni volver a usar tu código.</p>
            <div className="btn-row">
              <button className="btn btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>
                Volver
              </button>
              <button className="btn btn-primary" onClick={submit} disabled={busy}>
                {busy ? 'Enviando…' : 'Confirmar voto'}
              </button>
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
