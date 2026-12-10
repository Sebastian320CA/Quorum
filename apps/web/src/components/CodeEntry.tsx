import { useState, type FormEvent } from 'react';
import { formatCode, isValidCodeShape, normalizeCode } from '@quorum/shared';
import { ApiError, api, type LookupResult } from '../lib/api';

interface Props {
  /** Si se indica, el código debe pertenecer a esa votación. */
  expectSlug?: string;
  buttonLabel?: string;
  onResolved: (code: string, result: LookupResult) => void;
}

export function CodeEntry({ expectSlug, buttonLabel = 'Continuar', onResolved }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidCodeShape(value)) {
      setError('El código tiene 12 caracteres (letras y números), por ejemplo K7QM-4XD9-2HTB.');
      return;
    }
    setBusy(true);
    try {
      const result = await api.lookupCode(value);
      if (expectSlug && result.slug !== expectSlug) {
        setError('Este código pertenece a otra votación. Usa el enlace que te compartió el organizador.');
        return;
      }
      onResolved(formatCode(value), result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo validar el código.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="code-form" onSubmit={submit} noValidate>
      <label htmlFor="code-input" className="label">
        Código de votación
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
          {busy ? 'Validando…' : buttonLabel}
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
