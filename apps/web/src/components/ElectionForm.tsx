import { useState, type FormEvent } from 'react';
import { LIMITS, type ElectionInput } from '@quorum/shared';
import { fromLocalInput, toLocalInput } from '../lib/format';

export interface ElectionFormValues {
  title: string;
  position: string;
  description: string;
  startsAt: string; // valor datetime-local
  endsAt: string;
  voterCount: number;
  candidates: { name: string; description: string }[];
}

export function defaultValues(): ElectionFormValues {
  const start = new Date(Date.now() + 10 * 60_000);
  start.setSeconds(0, 0);
  start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5);
  const end = new Date(start.getTime() + 24 * 3_600_000);
  return {
    title: '',
    position: '',
    description: '',
    startsAt: toLocalInput(start),
    endsAt: toLocalInput(end),
    voterCount: 30,
    candidates: [
      { name: '', description: '' },
      { name: '', description: '' },
    ],
  };
}

const PRESETS: [string, number][] = [
  ['1 hora', 1],
  ['6 horas', 6],
  ['1 día', 24],
  ['3 días', 72],
  ['1 semana', 168],
];

interface Props {
  initial: ElectionFormValues;
  /** Si es false (edición) no se muestra el número de votantes. */
  withVoterCount: boolean;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (input: ElectionInput, voterCount: number) => void;
}

export function ElectionForm({ initial, withVoterCount, submitLabel, busy, error, onSubmit }: Props) {
  const [v, setV] = useState(initial);
  const [localError, setLocalError] = useState<string | null>(null);

  const set = <K extends keyof ElectionFormValues>(key: K, value: ElectionFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const setCandidate = (i: number, field: 'name' | 'description', value: string) =>
    setV((prev) => ({
      ...prev,
      candidates: prev.candidates.map((c, idx) => (idx === i ? { ...c, [field]: value } : c)),
    }));

  const applyPreset = (hours: number) => {
    const start = new Date(v.startsAt);
    if (Number.isNaN(start.getTime())) return;
    set('endsAt', toLocalInput(new Date(start.getTime() + hours * 3_600_000)));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const candidates = v.candidates
      .map((c) => ({ name: c.name.trim(), description: c.description.trim() }))
      .filter((c) => c.name);
    if (candidates.length < 1) return setLocalError('Agrega al menos un candidato con nombre.');
    if (!v.startsAt || !v.endsAt) return setLocalError('Indica las fechas de apertura y cierre.');
    if (new Date(v.endsAt) <= new Date(v.startsAt)) return setLocalError('El cierre debe ser posterior a la apertura.');
    if (new Date(v.endsAt) <= new Date()) return setLocalError('La fecha de cierre ya pasó.');
    onSubmit(
      {
        title: v.title.trim(),
        position: v.position.trim(),
        description: v.description.trim(),
        startsAt: fromLocalInput(v.startsAt),
        endsAt: fromLocalInput(v.endsAt),
        candidates,
      },
      v.voterCount,
    );
  };

  const shownError = localError ?? error;

  return (
    <form className="form glass card form-card" onSubmit={submit}>
      <fieldset className="fieldset" disabled={busy}>
        <legend>La votación</legend>
        <div className="field">
          <label className="label" htmlFor="title">
            Título
          </label>
          <input
            id="title"
            className="input"
            value={v.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="Ej. Elección de representante estudiantil 2027"
            required
            minLength={3}
            maxLength={120}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="position">
            Cargo o decisión
          </label>
          <input
            id="position"
            className="input"
            value={v.position}
            onChange={(e) => set('position', e.target.value)}
            placeholder="Ej. Representante al Consejo Académico"
            required
            minLength={2}
            maxLength={120}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="description">
            Descripción <span className="optional">(opcional)</span>
          </label>
          <textarea
            id="description"
            className="input"
            rows={3}
            value={v.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={1000}
            placeholder="Contexto que los votantes deben conocer"
          />
        </div>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Cronograma</legend>
        <div className="grid-2 tight">
          <div className="field">
            <label className="label" htmlFor="starts">
              Apertura de urnas
            </label>
            <input
              id="starts"
              className="input"
              type="datetime-local"
              value={v.startsAt}
              onChange={(e) => set('startsAt', e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="ends">
              Cierre de urnas
            </label>
            <input
              id="ends"
              className="input"
              type="datetime-local"
              value={v.endsAt}
              onChange={(e) => set('endsAt', e.target.value)}
              required
            />
          </div>
        </div>
        <div className="presets" role="group" aria-label="Duración rápida">
          <span className="muted small">Duración:</span>
          {PRESETS.map(([label, hours]) => (
            <button type="button" className="chip chip-btn" key={label} onClick={() => applyPreset(hours)}>
              {label}
            </button>
          ))}
        </div>
        <p className="muted small">
          Las urnas abren y cierran solas a esas horas. No necesitas hacer nada más. Hora de tu dispositivo.
        </p>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>Candidatos</legend>
        {v.candidates.map((c, i) => (
          <div className="cand-edit" key={i}>
            <span className="cand-index">{String(i + 1).padStart(2, '0')}</span>
            <div className="cand-fields">
              <input
                className="input"
                value={c.name}
                onChange={(e) => setCandidate(i, 'name', e.target.value)}
                placeholder="Nombre del candidato"
                aria-label={`Nombre del candidato ${i + 1}`}
                maxLength={100}
              />
              <input
                className="input"
                value={c.description}
                onChange={(e) => setCandidate(i, 'description', e.target.value)}
                placeholder="Descripción breve (opcional)"
                aria-label={`Descripción del candidato ${i + 1}`}
                maxLength={300}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => set('candidates', v.candidates.filter((_, idx) => idx !== i))}
              disabled={v.candidates.length <= 1}
              aria-label={`Quitar candidato ${i + 1}`}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={v.candidates.length >= LIMITS.maxCandidates}
          onClick={() => set('candidates', [...v.candidates, { name: '', description: '' }])}
        >
          + Agregar candidato
        </button>
        <p className="muted small">El voto en blanco se agrega automáticamente.</p>
      </fieldset>

      {withVoterCount && (
        <fieldset className="fieldset" disabled={busy}>
          <legend>Votantes</legend>
          <div className="field">
            <label className="label" htmlFor="voters">
              ¿Cuántas personas van a votar?
            </label>
            <input
              id="voters"
              className="input input-narrow"
              type="number"
              inputMode="numeric"
              min={1}
              max={LIMITS.maxCodesPerElection}
              value={Number.isNaN(v.voterCount) ? '' : v.voterCount}
              onChange={(e) => set('voterCount', e.target.value === '' ? NaN : Number(e.target.value))}
              required
            />
            <p className="muted small">
              Generaremos {Number.isFinite(v.voterCount) && v.voterCount > 0 ? v.voterCount : 'N'} códigos únicos e
              irrepetibles, uno por votante. Los verás una sola vez al crear la votación.
            </p>
          </div>
        </fieldset>
      )}

      {shownError && (
        <p className="form-error" role="alert">
          {shownError}
        </p>
      )}
      <div className="btn-row">
        <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
          {busy ? 'Guardando…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
