import { useState, type FormEvent } from 'react';
import { formatCode, isValidCodeShape, normalizeCode } from '@quorum/shared';
import { useI18n } from '../i18n';
import { ApiError, api, type LookupResult } from '../lib/api';

interface Props {
  /** Si se indica, el código debe pertenecer a esa votación. */
  expectSlug?: string;
  buttonLabel?: string;
  onResolved: (code: string, result: LookupResult) => void;
}

export function CodeEntry({ expectSlug, buttonLabel, onResolved }: Props) {
  const { t } = useI18n();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidCodeShape(value)) {
      setError(t('code.errShape'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.lookupCode(value);
      if (expectSlug && result.slug !== expectSlug) {
        setError(t('code.errOther'));
        return;
      }
      onResolved(formatCode(value), result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('code.errGeneric'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="code-form" onSubmit={submit} noValidate>
      <label htmlFor="code-input" className="label">
        {t('code.label')}
      </label>
      <div className="code-row">
        <input
          id="code-input"
          className="input input-code"
          value={value}
          onChange={(e) => setValue(formatCode(normalizeCode(e.target.value).slice(0, 12)))}
          placeholder="XXXX-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          maxLength={14}
          aria-invalid={!!error}
          aria-describedby={error ? 'code-error' : undefined}
        />
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? t('code.checking') : (buttonLabel ?? t('code.continue'))}
        </button>
      </div>
      {error && (
        <p id="code-error" className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
