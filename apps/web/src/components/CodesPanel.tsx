import { useState } from 'react';
import { copyText, downloadFile, formatDateTime } from '../lib/format';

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
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const link = `${window.location.origin}/e/${election.slug}`;

  const copyAll = async () => {
    setCopied(await copyText(codes.join('\n')));
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadCsv = () =>
    downloadFile(
      `codigos-${election.slug}.csv`,
      ['numero,codigo,enlace', ...codes.map((c, i) => `${i + 1},${c},${link}`)].join('\n'),
      'text/csv',
    );

  return (
    <>
      <section className="glass card codes-panel no-print" aria-label="Códigos de votación">
        <div className="codes-head">
          <div>
            <p className="eyebrow">Códigos de votación</p>
            <h2>{codes.length} códigos únicos listos para repartir</h2>
          </div>
          <div className="btn-row">
            <button className="btn btn-ghost btn-sm" onClick={copyAll}>
              {copied ? '¡Copiados!' : 'Copiar todos'}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={downloadCsv}>
              Descargar CSV
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>
              Imprimir tarjetas
            </button>
          </div>
        </div>

        <p className="notice" role="note">
          <strong>Guárdalos ahora.</strong> Por seguridad Quorum solo conserva una huella de cada código, así que
          después no podrás volver a verlos. Si se pierden, puedes generar códigos nuevos.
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
          <span>Ya guardé o entregué los códigos</span>
        </label>
        <button className="btn btn-primary" disabled={!confirmed} onClick={onAcknowledge}>
          Ocultar códigos
        </button>
      </section>

      {/* Hoja imprimible: una tarjeta por código */}
      <div className="print-only print-sheet" aria-hidden="true">
        {codes.map((c) => (
          <div className="ticket" key={c}>
            <div className="ticket-org">{election.organization}</div>
            <div className="ticket-title">{election.title}</div>
            <div className="ticket-label">Tu código de votación (uso único)</div>
            <div className="ticket-code">{c}</div>
            <div className="ticket-foot">
              Vota en <strong>{link}</strong>
              <br />
              Del {formatDateTime(election.startsAt)} al {formatDateTime(election.endsAt)}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
