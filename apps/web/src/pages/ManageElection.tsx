import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { computeStatus, type AdminElectionDetail, type AuditEntry } from '@quorum/shared';
import { CodesPanel } from '../components/CodesPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { InviteDialog } from '../components/InviteDialog';
import { Countdown } from '../components/Countdown';
import { AdminLayout } from '../components/Layout';
import { ParticipationRing } from '../components/ParticipationRing';
import { ResultsView } from '../components/ResultsView';
import { StatusBadge } from '../components/StatusBadge';
import { Rich, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { copyText } from '../lib/format';
import { useDocumentTitle, useNow, usePublicConfig } from '../lib/hooks';
import { clearPendingCodes, loadPendingCodes, savePendingCodes } from '../lib/pending-codes';

function AuditPanel({ entries, valid }: { entries: AuditEntry[]; valid: boolean }) {
  const { t, fmt } = useI18n();
  const [showAll, setShowAll] = useState(false);
  const interesting = entries.filter((e) => e.event !== 'vote_cast');
  const votes = entries.length - interesting.length;
  const list = showAll ? entries : interesting;

  const label = (e: AuditEntry): string => {
    switch (e.event) {
      case 'election_created':
        return t('audit.created', { p: String(e.detail.positions ?? 1), n: String(e.detail.candidates ?? '?') });
      case 'election_updated':
        return t('audit.updated');
      case 'codes_issued':
        return t('audit.codes', { n: String(e.detail.count ?? '?') });
      case 'codes_revoked':
        return t('audit.revoked', { n: String(e.detail.count ?? '?') });
      case 'vote_cast':
        return t('audit.vote');
      case 'election_closed':
        return e.detail.reason === 'manual' ? t('audit.closedManual') : t('audit.closedScheduled');
      default:
        return e.event;
    }
  };

  return (
    <section className="glass card" aria-label={t('audit.title')}>
      <div className="audit-head">
        <h2 className="card-title">{t('audit.title')}</h2>
        <span className={`chip ${valid ? 'chip-ok' : 'chip-bad'}`}>{valid ? t('audit.valid') : t('audit.broken')}</span>
      </div>
      <p className="muted small">{t('audit.note')}</p>
      <ol className="audit-list">
        {list.map((e) => (
          <li key={e.id}>
            <span className="audit-time">{fmt.dateTime(e.createdAt)}</span>
            <span className="audit-text">{label(e)}</span>
            <code className="audit-hash" title={e.hash}>
              {e.hash.slice(0, 10)}
            </code>
          </li>
        ))}
      </ol>
      {votes > 0 && (
        <button className="btn btn-ghost btn-sm" onClick={() => setShowAll((s) => !s)}>
          {showAll ? t('audit.hideVotes') : t('audit.showVotes', { n: votes })}
        </button>
      )}
    </section>
  );
}

export default function ManageElection() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, fmt, lang } = useI18n();
  const location = useLocation();
  const config = usePublicConfig();
  const [inviting, setInviting] = useState(() => Boolean((location.state as { invite?: boolean } | null)?.invite));
  const [detail, setDetail] = useState<AdminElectionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>(() => (id ? loadPendingCodes(id) : []));
  const [dialog, setDialog] = useState<'close' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [extra, setExtra] = useState(5);
  const [copied, setCopied] = useState(false);
  const now = useNow(0, 500);

  useDocumentTitle(detail ? `${detail.title} · Quorum` : t('m.docDefault'));

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setDetail(await api.getElection(id));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('m.loadErr'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // El estado de navegación ({ invite: true }) solo debe abrir el diálogo una vez: se limpia
  // para que recargar la página no lo vuelva a mostrar.
  useEffect(() => {
    if ((location.state as { invite?: boolean } | null)?.invite) {
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresco periódico de participación mientras la votación no esté cerrada.
  const status = detail ? computeStatus(detail.startsAt, detail.endsAt, detail.closedAt, now) : null;
  useEffect(() => {
    if (!detail || detail.status === 'closed') return;
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [detail, load]);
  // Y al cruzar apertura/cierre.
  useEffect(() => {
    if (detail && status && status !== detail.status) void load();
  }, [status, detail, load]);

  if (error) {
    return (
      <AdminLayout>
        <div className="glass card center-card">
          <h1>{t('m.unavailable')}</h1>
          <p className="muted">{error}</p>
          <Link className="btn btn-primary" to="/admin">
            {t('m.backPanel')}
          </Link>
        </div>
      </AdminLayout>
    );
  }
  if (!detail || !id || !status) {
    return (
      <AdminLayout>
        <div className="center-msg">
          <div className="spinner" /> {t('app.loading')}
        </div>
      </AdminLayout>
    );
  }

  const link = `${window.location.origin}/e/${detail.slug}`;
  const target = status === 'scheduled' ? Date.parse(detail.startsAt) : Date.parse(detail.endsAt);
  const offsetMs = Date.parse(detail.serverTime) - Date.now();
  const pendingCodes = detail.totalCodes - detail.usedCodes;
  const countdownLabel =
    status === 'scheduled' ? t('ep.cdScheduled') : status === 'open' ? t('ep.cdOpen') : t('ep.cdClosed');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : t('m.actionErr'));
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
              {t('m.back')}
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
                  {t('m.edit')}
                </Link>
                <button className="btn btn-ghost btn-danger-ghost" onClick={() => setDialog('delete')}>
                  {t('m.delete')}
                </button>
              </>
            )}
            {status === 'open' && (
              <button className="btn btn-danger" onClick={() => setDialog('close')}>
                {t('m.closeNow')}
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        )}

        <section className="glass card share" aria-label={t('m.shareTitle')}>
          <div>
            <h2 className="card-title">{t('m.shareTitle')}</h2>
            <p className="muted small">{t('m.shareNote')}</p>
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
              {copied ? t('m.copied') : t('m.copy')}
            </button>
            <a className="btn btn-ghost btn-sm" href={link} target="_blank" rel="noreferrer">
              {t('m.open')}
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
        <section className="glass mission" aria-label={t('m.missionAria')}>
          <p className="mission-label">{countdownLabel}</p>
          {status !== 'closed' ? (
            <Countdown target={target} offsetMs={offsetMs} warnLast={status === 'open'} />
          ) : (
            <p className="closed-note">
              <Rich k="m.closedOn" p={{ date: fmt.dateTime(detail.closedAt ?? detail.endsAt) }} />
            </p>
          )}
          <dl className="timeline">
            <div>
              <dt>{t('ep.opens')}</dt>
              <dd>{fmt.dateTime(detail.startsAt)}</dd>
            </div>
            <div>
              <dt>{t('ep.closes')}</dt>
              <dd>{fmt.dateTime(detail.endsAt)}</dd>
            </div>
          </dl>
        </section>

        <div className="grid-2 align-start">
          <section className="glass card ring-card" aria-label={t('m.participation')}>
            <h2 className="card-title">{t('m.participation')}</h2>
            <ParticipationRing used={detail.usedCodes} total={detail.totalCodes} />
            <dl className="stats">
              <div>
                <dt>{t('m.issued')}</dt>
                <dd>{detail.totalCodes}</dd>
              </div>
              <div>
                <dt>{t('m.voted')}</dt>
                <dd>{detail.usedCodes}</dd>
              </div>
              <div>
                <dt>{t('m.pending')}</dt>
                <dd>{pendingCodes}</dd>
              </div>
            </dl>
          </section>

          <section className="glass card" aria-label={t('m.codesTitle')}>
            <h2 className="card-title">{t('m.codesTitle')}</h2>
            {status === 'closed' ? (
              <p className="muted">{t('m.codesClosed')}</p>
            ) : (
              <>
                <p className="muted small">{t('m.codesMore')}</p>
                <form className="inline-form" onSubmit={addCodes}>
                  <label className="sr-only" htmlFor="extra">
                    {t('m.extraLabel')}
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
                    {t('m.generate')}
                  </button>
                </form>
                {config?.emailEnabled && (
                  <button className="btn btn-primary" onClick={() => setInviting(true)}>
                    ✉ {t('invite.button')}
                  </button>
                )}
              </>
            )}
            <div className="notice subtle">
              <Rich k="m.noReveal" />
            </div>
          </section>
        </div>

        <section className="glass card" aria-label={t('m.candidates')}>
          <h2 className="card-title">{t('m.candidates')}</h2>
          {detail.positions.map((p) => (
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

        <section className="section" aria-label={t('m.results')}>
          <h2 className="section-title">{t('m.results')}</h2>
          {status === 'closed' && detail.results ? (
            <>
              <ResultsView results={detail.results} />
              <div className="glass card report-card">
                <div>
                  <h3>{t('report.download')}</h3>
                  <p className="muted small">{t('report.hint')}</p>
                </div>
                <a className="btn btn-primary" href={api.reportUrl(detail.slug, lang)} target="_blank" rel="noreferrer">
                  PDF
                </a>
              </div>
            </>
          ) : (
            <div className="glass card hidden-results">
              <div className="lock" aria-hidden="true">
                🔒
              </div>
              <h3>{t('m.sealedTitle')}</h3>
              <p className="muted">{t('m.sealedText')}</p>
            </div>
          )}
        </section>

        <AuditPanel entries={detail.audit} valid={detail.auditValid} />
      </div>

      {inviting && (
        <InviteDialog
          electionId={id}
          onClose={() => setInviting(false)}
          onSent={() => {
            void load();
          }}
        />
      )}
      {dialog === 'close' && (
        <ConfirmDialog
          title={t('m.dlgCloseTitle')}
          confirmLabel={t('m.dlgCloseConfirm')}
          danger
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={() =>
            run(async () => {
              await api.closeElection(id);
              await load();
            })
          }
        >
          <p>{t('m.dlgCloseText', { n: pendingCodes })}</p>
        </ConfirmDialog>
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('m.dlgDeleteTitle')}
          confirmLabel={t('m.dlgDeleteConfirm')}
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
          <p>{t('m.dlgDeleteText')}</p>
        </ConfirmDialog>
      )}
    </AdminLayout>
  );
}
