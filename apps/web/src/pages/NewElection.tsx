import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminLayout } from '../components/Layout';
import { ElectionForm, defaultValues } from '../components/ElectionForm';
import { ApiError, api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { savePendingCodes } from '../lib/pending-codes';

export default function NewElection() {
  useDocumentTitle('Nueva votación · Quorum');
  const navigate = useNavigate();
  const [initial] = useState(defaultValues);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">Nueva misión</p>
          <h1>Crear votación</h1>
        </div>
      </div>
      <ElectionForm
        initial={initial}
        withVoterCount
        submitLabel="Crear votación y generar códigos"
        busy={busy}
        error={error}
        onSubmit={async (input, voterCount) => {
          setBusy(true);
          setError(null);
          try {
            const res = await api.createElection({ ...input, voterCount });
            savePendingCodes(res.id, res.codes);
            navigate(`/admin/votaciones/${res.id}`, { replace: true });
          } catch (e) {
            setError(e instanceof ApiError ? e.message : 'No se pudo crear la votación.');
            setBusy(false);
          }
        }}
      />
    </AdminLayout>
  );
}
