import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminLayout } from '../components/Layout';
import { ElectionForm, type ElectionFormValues } from '../components/ElectionForm';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { toLocalInput } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';

export default function EditElection() {
  const { t } = useI18n();
  useDocumentTitle(t('edit.docTitle'));
  const { id } = useParams();
  const navigate = useNavigate();
  const [initial, setInitial] = useState<ElectionFormValues | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api
      .getElection(id)
      .then((e) => {
        if (e.status !== 'scheduled') {
          setLoadError(t('edit.onlyScheduled'));
          return;
        }
        setInitial({
          title: e.title,
          description: e.description,
          startsAt: toLocalInput(new Date(e.startsAt)),
          endsAt: toLocalInput(new Date(e.endsAt)),
          voterCount: e.totalCodes,
          delivery: 'manual',
          positions: e.positions.map((p) => ({
            title: p.title,
            description: p.description,
            candidates: p.candidates.map((c) => ({ name: c.name, description: c.description })),
          })),
        });
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : t('edit.loadErr')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t('edit.eyebrow')}</p>
          <h1>{t('edit.title')}</h1>
        </div>
        <Link className="btn btn-ghost" to={`/admin/votaciones/${id}`}>
          {t('edit.cancel')}
        </Link>
      </div>
      {loadError && <p className="form-error">{loadError}</p>}
      {!initial && !loadError && (
        <div className="center-msg">
          <div className="spinner" /> {t('app.loading')}
        </div>
      )}
      {initial && id && (
        <ElectionForm
          initial={initial}
          withVoters={false}
          submitLabel={() => t('edit.submit')}
          busy={busy}
          error={error}
          onSubmit={async (input) => {
            setBusy(true);
            setError(null);
            try {
              await api.updateElection(id, input);
              navigate(`/admin/votaciones/${id}`, { replace: true });
            } catch (e) {
              setError(e instanceof ApiError ? e.message : t('edit.err'));
              setBusy(false);
            }
          }}
        />
      )}
    </AdminLayout>
  );
}
