import { useState } from 'react';
import { useI18n } from '../i18n';
import { copyText, downloadFile } from '../lib/format';

interface Props {
  codes: string[];
  election: { title: string; organization: string; slug: string; startsAt: string; endsAt: string };
  onAcknowledge: () => void;
}

/**
 * Muestra los códigos recién generados. Por seguridad solo se guarda su hash:
 * después de confirmar, no hay forma de volver a verlos.
 */
export function CodesPanel({ codes, election, onAcknowledge }: Props) {
  const { t, fmt } = useI18n();
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const link = `${window.location.origin}/e/${election.slug}`;

  const copyAll = async () => {
    setCopied(await copyText(codes.join('\n')));
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadCsv = () =>
    downloadFile(
      `${t('codes.csvName')}-${election.slug}.csv`,
      [t('codes.csvHeader'), ...codes.map((c, i) => `${i + 1},${c},${link}`)].join('\n'),
      'text/csv',
    );

  return (
    <>
      <section className="glass card codes-panel no-print" aria-label={t('codes.aria')}>
        <div className="codes-head">
          <div>
            <p className="eyebrow">{t('codes.eyebrow')}</p>
            <h2>{t('codes.heading', { n: codes.length })}</h2>
          </div>
          <div className="btn-row">
            <button className="btn btn-ghost btn-sm" onClick={copyAll}>
              {copied ? t('codes.copiedAll') : t('codes.copyAll')}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={downloadCsv}>
              {t('codes.csv')}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>
              {t('codes.print')}
            </button>
          </div>
        </div>

        <p className="notice" role="note">
          <strong>{t('codes.noticeStrong')}</strong> {t('codes.notice')}
        </p>

        <ul className="code-grid">
          {codes.map((c, i) => (
            <li key={c}>
              <span className="code-n">{String(i + 1).padStart(2, '0')}</span>
              <code>{c}</code>
            </li>
          ))}
        </ul>

        <label className="check-row">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>{t('codes.saved')}</span>
        </label>
        <button className="btn btn-primary" disabled={!confirmed} onClick={onAcknowledge}>
          {t('codes.hide')}
        </button>
      </section>

      {/* Hoja imprimible: una tarjeta por código */}
      <div className="print-only print-sheet" aria-hidden="true">
        {codes.map((c) => (
          <div className="ticket" key={c}>
            <div className="ticket-org">{election.organization}</div>
            <div className="ticket-title">{election.title}</div>
            <div className="ticket-label">{t('ticket.label')}</div>
            <div className="ticket-code">{c}</div>
            <div className="ticket-foot">
              {t('ticket.voteAt')} <strong>{link}</strong>
              <br />
              {t('ticket.range', { from: fmt.dateTime(election.startsAt), to: fmt.dateTime(election.endsAt) })}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
