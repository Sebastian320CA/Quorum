import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { computeStatus, type AdminElectionSummary } from '@quorum/shared';
import { AdminLayout } from '../components/Layout';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';
import { formatDateTime, percent, relativeTime } from '../lib/format';
import { useDocumentTitle, useNow } from '../lib/hooks';

export default function Dashboard() {
  useDocumentTitle('Mis votaciones · Quorum');
  const [items, setItems] = useState<AdminElectionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(0, 15_000);

  useEffect(() => {
    api
      .listElections()
      .then(setItems)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudieron cargar las votaciones.'));
  }, []);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">Panel</p>
          <h1>Mis votaciones</h1>
        </div>
        <Link className="btn btn-primary" to="/admin/nueva">
          + Nueva votación
        </Link>
      </div>

      {error && <p className="form-error">{error}</p>}
      {!items && !error && (
        <div className="center-msg">
          <div className="spinner" /> Cargando…
        </div>
      )}

      {items && items.length === 0 && (
        <div className="glass card center-card">
          <h2>Aún no tienes votaciones</h2>
          <p className="muted">Crea la primera: define candidatos, fechas y cuántas personas votarán.</p>
          <Link className="btn btn-primary" to="/admin/nueva">
            Crear mi primera votación
          </Link>
        </div>
      )}

      <div className="grid-2">
        {items?.map((e) => {
          const status = computeStatus(e.startsAt, e.endsAt, e.closedAt, now);
          const when =
            status === 'scheduled'
              ? `Abre ${relativeTime(Date.parse(e.startsAt), now)}`
              : status === 'open'
                ? `Cierra ${relativeTime(Date.parse(e.endsAt), now)}`
                : `Cerró ${relativeTime(Date.parse(e.closedAt ?? e.endsAt), now)}`;
          const pct = percent(e.usedCodes, e.totalCodes);
          return (
            <Link to={`/admin/votaciones/${e.id}`} className="glass card election-card" key={e.id}>
              <div className="ec-top">
                <StatusBadge status={status} />
                <span className="muted small">{when}</span>
              </div>
              <h3>{e.title}</h3>
              <p className="muted">{e.position}</p>
              <div className="progress" aria-label={`Participación ${pct}%`}>
                <div style={{ width: `${pct}%` }} />
              </div>
              <div className="ec-foot">
                <span>
                  {e.usedCodes}/{e.totalCodes} han votado
                </span>
                <span className="muted small">{formatDateTime(e.startsAt)}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </AdminLayout>
  );
}
