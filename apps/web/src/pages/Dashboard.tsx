import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { computeStatus, type AdminElectionSummary } from '@quorum/shared';
import { AdminLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { percent } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';

export default function Dashboard() {
  const { t, fmt } = useI18n();
  useDocumentTitle(t('dash.docTitle'));
  const [items, setItems] = useState<AdminElectionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(0, 15_000);

  useEffect(() => {
    api
      .listElections()
      .then(setItems)
      .catch((e) => setError(e instanceof ApiError ? e.message : t('dash.loadErr')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t('dash.eyebrow')}</p>
          <h1>{t('dash.title')}</h1>
        </div>
        <Link className="btn btn-primary" to="/admin/nueva">
          {t('dash.new')}
        </Link>
      </div>

      {error && <p className="form-error">{error}</p>}
      {!items && !error && (
        <div className="center-msg">
          <div className="spinner" /> {t('dash.loading')}
        </div>
      )}

      {items && items.length === 0 && (
        <div className="glass card center-card">
          <h2>{t('dash.emptyTitle')}</h2>
          <p className="muted">{t('dash.emptyText')}</p>
          <Link className="btn btn-primary" to="/admin/nueva">
            {t('dash.emptyCta')}
          </Link>
        </div>
      )}

      <div className="grid-2">
        {items?.map((e) => {
          const status = computeStatus(e.startsAt, e.endsAt, e.closedAt, now);
          const when =
            status === 'scheduled'
              ? t('dash.opens', { when: fmt.relative(Date.parse(e.startsAt), now) })
              : status === 'open'
                ? t('dash.closesIn', { when: fmt.relative(Date.parse(e.endsAt), now) })
                : t('dash.closedAgo', { when: fmt.relative(Date.parse(e.closedAt ?? e.endsAt), now) });
          const pct = percent(e.usedCodes, e.totalCodes);
          return (
            <Link to={`/admin/votaciones/${e.id}`} className="glass card election-card" key={e.id}>
              <div className="ec-top">
                <StatusBadge status={status} />
                <span className="muted small">{when}</span>
              </div>
              <h3>{e.title}</h3>
              <p className="muted">{e.position}</p>
              <div className="progress" aria-label={t('ring.aria', { pct })}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <div className="ec-foot">
                <span>{t('dash.voted', { used: e.usedCodes, total: e.totalCodes })}</span>
                <span className="muted small">{fmt.dateTime(e.startsAt)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </AdminLayout>
  );
}
