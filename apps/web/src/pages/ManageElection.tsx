import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { computeStatus, type AdminElectionDetail, type AuditEntry } from '@quorum/shared';
import { CodesPanel } from '../components/CodesPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Countdown } from '../components/Countdown';
import { AdminLayout } from '../components/Layout';
import { ParticipationRing } from '../components/ParticipationRing';
import { ResultsView } from '../components/ResultsView';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';
import { copyText, formatDateTime } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';
import { clearPendingCodes, loadPendingCodes, savePendingCodes } from '../lib/pending-codes';

const EVENT_LABELS: Record<string, (d: Record<string, unknown>) => string> = {
  election_created: (d) => `Votación creada con ${d.candidates ?? '?'} candidatos`,
  election_updated: () => 'Configuración editada antes de la apertura',
  codes_issued: (d) => `${d.count ?? '?'} códigos emitidos`,
  vote_cast: () => 'Voto emitido',
  election_closed: (d) => (d.reason === 'manual' ? 'Urnas cerradas por el organizador' : 'Urnas cerradas por fecha'),
};

function AuditPanel({ entries, valid }: { entries: AuditEntry[]; valid: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const interesting = entries.filter((e) => e.event !== 'vote_cast');
  const votes = entries.length - interesting.length;
  const list = showAll ? entries : interesting;

  return (
    <section className="glass card" aria-label="Auditoría">
      <div className="audit-head">
        <h2 className="card-title">Registro de auditoría</h2>
        <span className={`chip ${valid ? 'chip-ok' : 'chip-bad'}`}>
          {valid ? '✓ Cadena íntegra' : '⚠ Cadena alterada'}
        </span>
      </div>
      <p className="muted small">
        Cada evento incluye la huella del anterior. Si alguien modifica o borra un registro, la cadena se rompe y se
        detecta aquí. Los votos aparecen sin ningún dato que los identifique.
      </p>
      <ol className="audit-list">
        {list.map((e) => (
          <li key={e.id}>
            <span className="audit-time">{formatDateTime(e.createdAt)}</span>
            <span className="audit-text">{(EVENT_LABELS[e.event] ?? (() => e.event))(e.detail)}</span>
            <code className="audit-hash" title={e.hash}>
              {e.hash.slice(0, 10)}
            </code>
          </li>
        ))}
      </ol>
      {votes > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Ocultar votos individuales' : `Mostrar ${votes} votos emitidos en el registro`}
        </button>
      )}
    </section>
  );
}

export default function ManageElection() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<AdminElectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>(() => (id ? loadPendingCodes(id) : []));
  const [dialog, setDialog] = useState<'close' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [extra, setExtra] = useState(5);
  const [copied, setCopied] = useState(false);
  const now = useNow(0, 500);

  useDocumentTitle(detail ? `${detail.title} · Quorum` : 'Votación · Quorum');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setDetail(await api.getElection(id));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la votación.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresco periódico de participación mientras la votación no esté cerrada.
  const status = detail ? computeStatus(detail.startsAt, detail.endsAt, detail.closedAt, now) : null;
  useEffect(() => {
    if (!detail || detail.status === 'closed') return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [detail, load]);
  // Y al cruzar apertura/cierre.
  useEffect(() => {
    if (detail && status && status !== detail.status) void load();
  }, [status, detail, load]);

  if (error) {
    return (
      <AdminLayout>
        <div className="glass card center-card">
          <h1>No disponible</h1>
          <p className="muted">{error}</p>
          <Link className="btn btn-primary" to="/admin">
            Volver al panel
          </Link>
        </div>
      </AdminLayout>
    );
  }
  if (!detail || !id || !status) {
    return (
      <AdminLayout>
        <div className="center-msg">
          <div className="spinner" /> Cargando…
        </div>
      </AdminLayout>
    );
  }

  const link = `${window.location.origin}/e/${detail.slug}`;
  const target = status === 'scheduled' ? Date.parse(detail.startsAt) : Date.parse(detail.endsAt);
  const offsetMs = Date.parse(detail.serverTime) - Date.now();
  const pendingCodes = detail.totalCodes - detail.usedCodes;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
      setDialog(null);
    }
  };

  const addCodes = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await api.addCodes(id, extra);
      savePendingCodes(id, r.codes);
      setPending((p) => [...p, ...r.codes]);
      await load();
    });
  };

  return (
    <AdminLayout>
      <div className="no-print">
        <div className="page-head">
          <div>
            <Link to="/admin" className="back-link">
              ← Mis votaciones
            </Link>
            <h1>{detail.title}</h1>
            <div className="head-meta">
              <StatusBadge status={status} />
              <span className="chip">{detail.position}</span>
            </div>
          </div>
          <div className="btn-row">
            {status === 'scheduled' && (
              <>
                <Link className="btn btn-ghost" to={`/admin/votaciones/${id}/editar`}>
                  Editar
                </Link>
                <button className="btn btn-ghost btn-danger-ghost" onClick={() => setDialog('delete')}>
                  Eliminar
                </button>
              </>
            )}
            {status === 'open' && (
              <button className="btn btn-danger" onClick={() => setDialog('close')}>
                Cerrar urnas ahora
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        )}

        <section className="glass card share" aria-label="Enlace para votantes">
          <div>
            <h2 className="card-title">Enlace para votantes</h2>
            <p className="muted small">Compártelo junto con los códigos. Cada persona usa su propio código.</p>
          </div>
          <div className="share-row">
            <code className="share-link">{link}</code>
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                setCopied(await copyText(link));
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? '¡Copiado!' : 'Copiar'}
            </button>
            <a className="btn btn-ghost btn-sm" href={link} target="_blank" rel="noreferrer">
              Abrir
            </a>
          </div>
        </section>
      </div>

      {pending.length > 0 && (
        <CodesPanel
          codes={pending}
          election={detail}
          onAcknowledge={() => {
            clearPendingCodes(id);
            setPending([]);
          }}
        />
      )}

      <div className="no-print">
        <section className="glass mission" aria-label="Estado de la misión">
          <p className="mission-label">
            {status === 'scheduled' ? 'Apertura de urnas en' : status === 'open' ? 'Cierre de urnas en' : 'Votación finalizada'}
          </p>
          {status !== 'closed' ? (
            <Countdown target={target} offsetMs={offsetMs} warnLast={status === 'open'} />
          ) : (
            <p className="closed-note">
              Cerró el <strong>{formatDateTime(detail.closedAt ?? detail.endsAt)}</strong>
            </p>
          )}
          <dl className="timeline">
            <div>
              <dt>Apertura</dt>
              <dd>{formatDateTime(detail.startsAt)}</dd>
            </div>
            <div>
              <dt>Cierre</dt>
              <dd>{formatDateTime(detail.endsAt)}</dd>
            </div>
          </dl>
        </section>

        <div className="grid-2 align-start">
          <section className="glass card ring-card" aria-label="Participación">
            <h2 className="card-title">Participación</h2>
            <ParticipationRing used={detail.usedCodes} total={detail.totalCodes} />
            <dl className="stats">
              <div>
                <dt>Emitidos</dt>
                <dd>{detail.totalCodes}</dd>
              </div>
              <div>
                <dt>Han votado</dt>
                <dd>{detail.usedCodes}</dd>
              </div>
              <div>
                <dt>Pendientes</dt>
                <dd>{pendingCodes}</dd>
              </div>
            </dl>
          </section>

          <section className="glass card" aria-label="Códigos">
            <h2 className="card-title">Códigos de votación</h2>
            {status === 'closed' ? (
              <p className="muted">La votación cerró, ya no se pueden emitir más códigos.</p>
            ) : (
              <>
                <p className="muted small">
                  ¿Se perdió uno o se suman más votantes? Genera códigos nuevos. Los anteriores siguen siendo
                  válidos.
                </p>
                <form className="inline-form" onSubmit={addCodes}>
                  <label className="sr-only" htmlFor="extra">
                    Cantidad de códigos nuevos
                  </label>
                  <input
                    id="extra"
                    className="input input-narrow"
                    type="number"
                    min={1}
                    max={1000}
                    value={Number.isNaN(extra) ? '' : extra}
                    onChange={(e) => setExtra(e.target.value === '' ? NaN : Number(e.target.value))}
                    required
                  />
                  <button className="btn btn-ghost" type="submit" disabled={busy}>
                    Generar códigos
                  </button>
                </form>
              </>
            )}
            <div className="notice subtle">
              <strong>Los códigos no se pueden volver a ver.</strong> Solo guardamos su huella para que nadie, ni
              siquiera el equipo de Quorum, pueda votar con ellos.
            </div>
          </section>
        </div>

        <section className="glass card" aria-label="Candidatos">
          <h2 className="card-title">Candidatos</h2>
          <ul className="cand-list">
            {detail.candidates.map((c, i) => (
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

        <section className="section" aria-label="Resultados">
          <h2 className="section-title">Resultados</h2>
          {status === 'closed' && detail.results ? (
            <ResultsView results={detail.results} position={detail.position} />
          ) : (
            <div className="glass card hidden-results">
              <div className="lock" aria-hidden="true">
                🔒
              </div>
              <h3>Resultados sellados</h3>
              <p className="muted">
                Se revelan automáticamente cuando cierren las urnas. Hasta entonces nadie puede ver quién va
                ganando, tampoco tú. Así se evita influir en los votantes.
              </p>
            </div>
          )}
        </section>

        <AuditPanel entries={detail.audit} valid={detail.auditValid} />
      </div>

      {dialog === 'close' && (
        <ConfirmDialog
          title="¿Cerrar las urnas ahora?"
          confirmLabel="Cerrar y publicar resultados"
          danger
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() => run(async () => void (await api.closeElection(id), await load()))}
        >
          <p>
            Nadie más podrá votar y los resultados se publicarán de inmediato. Hay {pendingCodes} códigos sin usar.
            Esta acción no se puede deshacer.
          </p>
        </ConfirmDialog>
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title="¿Eliminar esta votación?"
          confirmLabel="Eliminar"
          danger
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            run(async () => {
              await api.deleteElection(id);
              clearPendingCodes(id);
              navigate('/admin', { replace: true });
            })
          }
        >
          <p>Se borrarán los candidatos y los códigos. Los códigos ya repartidos dejarán de funcionar.</p>
        </ConfirmDialog>
      )}
    </AdminLayout>
  );
}
