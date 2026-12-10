import { useId } from 'react';
import { useI18n } from '../i18n';
import { percent } from '../lib/format';

interface Props {
  used: number;
  total: number;
  size?: number;
}

/** Anillo de participación. Muestra cuántos han votado, nunca por quién. */
export function ParticipationRing({ used, total, size = 168 }: Props) {
  const id = useId();
  const { t } = useI18n();
  const pct = percent(used, total);
  const r = 70;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.min(1, pct / 100));

  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 168 168" width={size} height={size} role="img" aria-label={t('ring.aria', { pct })}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#64d2ff" />
            <stop offset="1" stopColor="#0a84ff" />
          </linearGradient>
        </defs>
        <circle cx="84" cy="84" r={r} className="ring-track" />
        <circle
          cx="84"
          cy="84"
          r={r}
          className="ring-bar"
          stroke={`url(#${id})`}
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 84 84)"
        />
      </svg>
      <div className="ring-center">
        <strong>{pct % 1 === 0 ? pct : pct.toFixed(1)}%</strong>
        <span>
          {t('ring.of', { used, total })}
        </span>
      </div>
    </div>
  );
}
