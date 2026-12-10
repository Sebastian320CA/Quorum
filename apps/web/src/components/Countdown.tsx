import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n';
import { useNow } from '../lib/hooks';

interface Props {
  /** Instante objetivo (ms epoch). */
  target: number;
  /** Diferencia reloj servidor - reloj local. */
  offsetMs: number;
  /** Se llama una vez al llegar a cero. */
  onElapsed?: () => void;
  /** Resalta en ámbar los últimos 10 minutos. */
  warnLast?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function Countdown({ target, offsetMs, onElapsed, warnLast }: Props) {
  const { t } = useI18n();
  const now = useNow(offsetMs, 250);
  const remaining = Math.max(0, target - now);
  const total = Math.floor(remaining / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  const fired = useRef(false);
  useEffect(() => {
    if (remaining === 0 && !fired.current) {
      fired.current = true;
      onElapsed?.();
    }
    if (remaining > 0) fired.current = false;
  }, [remaining, onElapsed]);

  const warn = warnLast && remaining > 0 && remaining <= 10 * 60 * 1000;
  const parts: [string, string][] = [
    [days > 99 ? String(days) : pad(days), t('cd.days')],
    [pad(hours), t('cd.hours')],
    [pad(minutes), t('cd.min')],
    [pad(seconds), t('cd.sec')],
  ];

  return (
    <div
      className={`countdown${warn ? ' warn' : ''}`}
      role="timer"
      aria-label={t('cd.aria', { d: days, h: hours, m: minutes, s: seconds })}
    >
      {parts.map(([value, label], i) => (
        <div className="cd-group" key={label}>
          <div className="cd-cell">
            <span className="cd-num" aria-hidden="true">
              {value}
            </span>
            <span className="cd-label" aria-hidden="true">
              {label}
            </span>
          </div>
          {i < parts.length - 1 && (
            <span className="cd-sep" aria-hidden="true">
              :
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
