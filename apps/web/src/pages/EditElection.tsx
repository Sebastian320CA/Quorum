import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminLayout } from '../components/Layout';
import { ElectionForm, type ElectionFormValues } from '../components/ElectionForm';
import { ApiError, api } from '../lib/api';
import { toLocalInput } from '../lib/format';
import { useDocumentTitle } from '../lib/hooks';

export default function EditElection() {
  useDocumentTitle('Editar votación · Quorum');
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
          setLoadError('Solo puedes editar una votación antes de que abran las urnas.');
          return;
        }
        setInitial({
          title: e.title,
          position: e.position,
          description: e.description,
          startsAt: toLocalInput(new Date(e.startsAt)),
          endsAt: toLocalInput(new Date(e.endsAt)),
          voterCount: e.totalCodes,
          candidates: e.candidates.map((c) => ({ name: c.name, description: c.description })),
        });
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : 'No se pudo cargar.'));
  }, [id]);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">Ajustes previos al lanzamiento</p>
          <h1>Editar votación</h1>
        </div>
        <Link className="btn btn-ghost" to={`/admin/votaciones/${id}`}>
          Cancelar
        </Link>
      </div>
      {loadError && <p className="form-error">{loadError}</p>}
      {!initial && !loadError && (
        <div className="center-msg">
          <div className="spinner" /> Cargando…
        </div>
      )}
      {initial && id && (
        <ElectionForm
          initial={initial}
          withVoterCount={false}
          submitLabel="Guardar cambios"
          busy={busy}
          error={error}
          onSubmit={async (input) => {
            setBusy(true);
            setError(null);
            try {
              await api.updateElection(id, input);
              navigate(`/admin/votaciones/${id}`, { replace: true });
            } catch (e) {
              setError(e instanceof ApiError ? e.message : 'No se pudo guardar.');
              setBusy(false);
            }
          }}
        />
      )}
    </AdminLayout>
  );
}
