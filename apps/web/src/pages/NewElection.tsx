import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminLayout } from '../components/Layout';
import { ElectionForm, defaultValues } from '../components/ElectionForm';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { savePendingCodes } from '../lib/pending-codes';

export default function NewElection() {
  const { t } = useI18n();
  useDocumentTitle(t('new.docTitle'));
  const navigate = useNavigate();
  const [initial] = useState(defaultValues);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <p className="eyebrow">{t('new.eyebrow')}</p>
          <h1>{t('new.title')}</h1>
        </div>
      </div>
      <ElectionForm
        initial={initial}
        withVoters
        submitLabel={(d) => (d === 'email' ? t('new.submitEmail') : t('new.submit'))}
        busy={busy}
        error={error}
        onSubmit={async (input, { voterCount, delivery }) => {
          setBusy(true);
          setError(null);
          try {
            const res = await api.createElection({ ...input, voterCount });
            if (res.codes.length > 0) savePendingCodes(res.id, res.codes);
            // Con envío por correo se abre directamente el diálogo para pegar las direcciones.
            navigate(`/admin/votaciones/${res.id}`, { replace: true, state: delivery === 'email' ? { invite: true } : undefined });
          } catch (e) {
            setError(e instanceof ApiError ? e.message : t('new.err'));
            setBusy(false);
          }
        }}
      />
    </AdminLayout>
  );
}
