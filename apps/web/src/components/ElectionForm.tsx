import { useState, type FormEvent } from 'react';
import { LIMITS, type ElectionInput } from '@quorum/shared';
import { useI18n, type MessageKey } from '../i18n';
import { fromLocalInput, toLocalInput } from '../lib/format';
import { usePublicConfig } from '../lib/hooks';

export interface PositionValues {
  title: string;
  description: string;
  candidates: { name: string; description: string }[];
}

export type Delivery = 'manual' | 'email';

export interface ElectionFormValues {
  title: string;
  description: string;
  startsAt: string; // valor datetime-local
  endsAt: string;
  voterCount: number;
  delivery: Delivery;
  positions: PositionValues[];
}

const emptyPosition = (): PositionValues => ({
  title: '',
  description: '',
  candidates: [
    { name: '', description: '' },
    { name: '', description: '' },
  ],
});

export function defaultValues(): ElectionFormValues {
  const start = new Date(Date.now() + 10 * 60_000);
  start.setSeconds(0, 0);
  start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5);
  const end = new Date(start.getTime() + 24 * 3_600_000);
  return {
    title: '',
    description: '',
    startsAt: toLocalInput(start),
    endsAt: toLocalInput(end),
    voterCount: 30,
    delivery: 'manual',
    positions: [emptyPosition()],
  };
}

const PRESETS: [MessageKey, number][] = [
  ['form.p1h', 1],
  ['form.p6h', 6],
  ['form.p1d', 24],
  ['form.p3d', 72],
  ['form.p1w', 168],
];

interface Props {
  initial: ElectionFormValues;
  /** Solo al crear: número de votantes y forma de entregar los códigos. */
  withVoters: boolean;
  submitLabel: (delivery: Delivery) => string;
  busy: boolean;
  error: string | null;
  onSubmit: (input: ElectionInput, extra: { voterCount: number; delivery: Delivery }) => void;
}

export function ElectionForm({ initial, withVoters, submitLabel, busy, error, onSubmit }: Props) {
  const { t } = useI18n();
  const config = usePublicConfig();
  const [v, setV] = useState(initial);
  const [localError, setLocalError] = useState<string | null>(null);

  const set = <K extends keyof ElectionFormValues>(key: K, value: ElectionFormValues[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const updatePosition = (pi: number, fn: (p: PositionValues) => PositionValues) =>
    setV((prev) => ({ ...prev, positions: prev.positions.map((p, i) => (i === pi ? fn(p) : p)) }));

  const setCandidate = (pi: number, ci: number, field: 'name' | 'description', value: string) =>
    updatePosition(pi, (p) => ({
      ...p,
      candidates: p.candidates.map((c, i) => (i === ci ? { ...c, [field]: value } : c)),
    }));

  const applyPreset = (hours: number) => {
    const start = new Date(v.startsAt);
    if (Number.isNaN(start.getTime())) return;
    set('endsAt', toLocalInput(new Date(start.getTime() + hours * 3_600_000)));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const positions = v.positions.map((p) => ({
      title: p.title.trim(),
      description: p.description.trim(),
      candidates: p.candidates
        .map((c) => ({ name: c.name.trim(), description: c.description.trim() }))
        .filter((c) => c.name),
    }));
    if (positions.some((p) => !p.title)) return setLocalError(t('form.errPositionTitle'));
    if (positions.some((p) => p.candidates.length < 1)) return setLocalError(t('form.errCand'));
    if (!v.startsAt || !v.endsAt) return setLocalError(t('form.errDates'));
    if (new Date(v.endsAt) <= new Date(v.startsAt)) return setLocalError(t('form.errOrder'));
    if (new Date(v.endsAt) <= new Date()) return setLocalError(t('form.errPast'));
    onSubmit(
      {
        title: v.title.trim(),
        description: v.description.trim(),
        startsAt: fromLocalInput(v.startsAt),
        endsAt: fromLocalInput(v.endsAt),
        positions,
      },
      { voterCount: v.delivery === 'email' ? 0 : v.voterCount, delivery: v.delivery },
    );
  };

  const shownError = localError ?? error;
  const emailOk = config?.emailEnabled ?? false;

  return (
    <form className="form glass card form-card" onSubmit={submit}>
      <fieldset className="fieldset" disabled={busy}>
        <legend>{t('form.legendElection')}</legend>
        <div className="field">
          <label className="label" htmlFor="title">
            {t('form.title')}
          </label>
          <input
            id="title"
            className="input"
            value={v.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder={t('form.titlePh')}
            required
            minLength={3}
            maxLength={120}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="description">
            {t('form.description')} <span className="optional">{t('form.optional')}</span>
          </label>
          <textarea
            id="description"
            className="input"
            rows={3}
            value={v.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={1000}
            placeholder={t('form.descPh')}
          />
        </div>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>{t('form.legendSchedule')}</legend>
        <div className="grid-2 tight">
          <div className="field">
            <label className="label" htmlFor="starts">
              {t('form.opens')}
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
              {t('form.closes')}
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
        <div className="presets" role="group" aria-label={t('form.durationAria')}>
          <span className="muted small">{t('form.duration')}</span>
          {PRESETS.map(([label, hours]) => (
            <button type="button" className="chip chip-btn" key={label} onClick={() => applyPreset(hours)}>
              {t(label)}
            </button>
          ))}
        </div>
        <p className="muted small">{t('form.autoNote')}</p>
      </fieldset>

      <fieldset className="fieldset" disabled={busy}>
        <legend>{t('form.legendPositions')}</legend>
        <p className="muted small">{t('form.positionsHint')}</p>

        {v.positions.map((p, pi) => (
          <div className="position-block" key={pi}>
            <div className="position-head">
              <span className="eyebrow">{t('form.positionN', { n: pi + 1 })}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => set('positions', v.positions.filter((_, i) => i !== pi))}
                disabled={v.positions.length <= 1}
                aria-label={t('form.removePosition', { n: pi + 1 })}
              >
                ✕
              </button>
            </div>
            <div className="field">
              <label className="label" htmlFor={`pos-title-${pi}`}>
                {t('form.positionTitle')}
              </label>
              <input
                id={`pos-title-${pi}`}
                className="input"
                value={p.title}
                onChange={(e) => updatePosition(pi, (x) => ({ ...x, title: e.target.value }))}
                placeholder={t('form.positionTitlePh')}
                required
                minLength={2}
                maxLength={120}
              />
            </div>
            <input
              className="input"
              value={p.description}
              onChange={(e) => updatePosition(pi, (x) => ({ ...x, description: e.target.value }))}
              placeholder={t('form.positionDescPh')}
              aria-label={t('form.positionDescPh')}
              maxLength={500}
            />

            <p className="label">{t('form.legendCandidates')}</p>
            {p.candidates.map((c, ci) => (
              <div className="cand-edit" key={ci}>
                <span className="cand-index">{String(ci + 1).padStart(2, '0')}</span>
                <div className="cand-fields">
                  <input
                    className="input"
                    value={c.name}
                    onChange={(e) => setCandidate(pi, ci, 'name', e.target.value)}
                    placeholder={t('form.candNamePh')}
                    aria-label={t('form.candNameAria', { n: ci + 1 })}
                    maxLength={100}
                  />
                  <input
                    className="input"
                    value={c.description}
                    onChange={(e) => setCandidate(pi, ci, 'description', e.target.value)}
                    placeholder={t('form.candDescPh')}
                    aria-label={t('form.candDescAria', { n: ci + 1 })}
                    maxLength={300}
                  />
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => updatePosition(pi, (x) => ({ ...x, candidates: x.candidates.filter((_, i) => i !== ci) }))}
                  disabled={p.candidates.length <= 1}
                  aria-label={t('form.remove', { n: ci + 1 })}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={p.candidates.length >= LIMITS.maxCandidatesPerPosition}
              onClick={() =>
                updatePosition(pi, (x) => ({ ...x, candidates: [...x.candidates, { name: '', description: '' }] }))
              }
            >
              {t('form.addCand')}
            </button>
          </div>
        ))}

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={v.positions.length >= LIMITS.maxPositions}
            onClick={() => set('positions', [...v.positions, emptyPosition()])}
          >
            {t('form.addPosition')}
          </button>
        </div>
        <p className="muted small">{t('form.blankNote')}</p>
      </fieldset>

      {withVoters && (
        <fieldset className="fieldset" disabled={busy}>
          <legend>{t('form.legendVoters')}</legend>

          {emailOk && (
            <div className="delivery" role="radiogroup" aria-label={t('form.delivery')}>
              {(['manual', 'email'] as const).map((d) => (
                <label className={`choice${v.delivery === d ? ' selected' : ''}`} key={d}>
                  <input
                    type="radio"
                    name="delivery"
                    value={d}
                    checked={v.delivery === d}
                    onChange={() => set('delivery', d)}
                  />
                  <span>
                    <strong>{d === 'manual' ? t('form.deliveryManual') : t('form.deliveryEmail')}</strong>
                    <small>{d === 'manual' ? t('form.deliveryManualHint') : t('form.deliveryEmailHint')}</small>
                  </span>
                </label>
              ))}
            </div>
          )}

          {v.delivery === 'manual' && (
            <div className="field">
              <label className="label" htmlFor="voters">
                {t('form.howMany')}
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
                {t('form.codesNote', { n: Number.isFinite(v.voterCount) && v.voterCount > 0 ? v.voterCount : 'N' })}
              </p>
            </div>
          )}
        </fieldset>
      )}

      {shownError && (
        <p className="form-error" role="alert">
          {shownError}
        </p>
      )}
      <div className="btn-row">
        <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
          {busy ? t('form.saving') : submitLabel(v.delivery)}
        </button>
      </div>
    </form>
  );
}
