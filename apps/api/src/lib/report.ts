import PDFDocument from 'pdfkit';
import type { AuditEntry, ElectionResults, PublicElection } from '@quorum/shared';
import type { Lang } from '../i18n.js';

const T = {
  es: {
    kind: 'Acta oficial de la votación',
    organization: 'Organiza',
    opens: 'Apertura',
    closes: 'Cierre previsto',
    closedAt: 'Cierre efectivo',
    eligible: 'Votantes habilitados',
    cast: 'Papeletas emitidas',
    turnout: 'Participación',
    results: 'Resultados',
    winner: 'Ganador',
    tie: 'Empate',
    noVotes: 'Sin votos emitidos',
    votes: 'votos',
    blank: 'Voto en blanco',
    blankBeat: 'El voto en blanco superó al candidato con más votos.',
    audit: 'Registro de auditoría',
    chainOk: 'Cadena de auditoría íntegra',
    chainBad: 'ATENCIÓN: la cadena de auditoría fue alterada',
    finalHash: 'Huella final de la cadena',
    voteEvents: 'papeletas registradas en la cadena (sin datos que identifiquen al votante)',
    generated: 'Generado el',
    page: 'Página',
    timeZone: 'Zona horaria de las fechas',
    of: 'de',
    note: 'El voto es secreto: ninguna papeleta se puede vincular con una persona. Cada evento de la cadena incluye la huella del anterior; si un registro se altera, la cadena deja de ser válida.',
    events: {
      election_created: 'Votación creada',
      election_updated: 'Configuración editada antes de la apertura',
      codes_issued: 'Códigos emitidos',
      codes_revoked: 'Códigos descartados (no se pudieron enviar)',
      election_closed: 'Urnas cerradas y conteo sellado',
    } as Record<string, string>,
  },
  en: {
    kind: 'Official election report',
    organization: 'Organized by',
    opens: 'Opened',
    closes: 'Scheduled close',
    closedAt: 'Actual close',
    eligible: 'Eligible voters',
    cast: 'Ballots cast',
    turnout: 'Turnout',
    results: 'Results',
    winner: 'Winner',
    tie: 'Tie',
    noVotes: 'No votes cast',
    votes: 'votes',
    blank: 'Blank vote',
    blankBeat: 'The blank vote beat the candidate with the most votes.',
    audit: 'Audit log',
    chainOk: 'Audit chain intact',
    chainBad: 'WARNING: the audit chain was tampered with',
    finalHash: 'Final chain fingerprint',
    voteEvents: 'ballots recorded in the chain (no data that identifies the voter)',
    generated: 'Generated on',
    page: 'Page',
    timeZone: 'Time zone of the dates',
    of: 'of',
    note: 'The ballot is secret: no ballot can be linked to a person. Every event in the chain includes the fingerprint of the previous one; if a record is altered, the chain stops being valid.',
    events: {
      election_created: 'Election created',
      election_updated: 'Settings edited before opening',
      codes_issued: 'Codes issued',
      codes_revoked: 'Codes discarded (could not be delivered)',
      election_closed: 'Polls closed and tally sealed',
    } as Record<string, string>,
  },
} as const;

/** Las fuentes estándar del PDF cubren Latin-1 (español e inglés). Lo demás se reemplaza. */
const safe = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\u0000-\u00ff]/g, '?');

const BLUE = '#0a6fd6';
const MUTED = '#5b6584';
const INK = '#0b1020';

export interface ReportInput {
  lang: Lang;
  election: PublicElection;
  results: ElectionResults;
  audit: AuditEntry[];
  auditValid: boolean;
  timeZone?: string;
}

export function buildReport(input: ReportInput): PDFKit.PDFDocument {
  const { lang, election, results, audit, auditValid } = input;
  const t = T[lang];
  let timeZone = input.timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat(lang, { timeZone });
  } catch {
    timeZone = 'UTC';
  }
  const when = (iso: string | Date) =>
    new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeStyle: 'short', timeZone }).format(new Date(iso)) +
    (timeZone === 'UTC' ? ' UTC' : ` (${timeZone})`);

  const whenShort = (iso: string | Date) =>
    new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso));

  const doc = new PDFDocument({
    size: 'A4',
    margin: 50,
    bufferPages: true,
    info: { Title: safe(`${t.kind}: ${election.title}`), Author: 'Quorum', Creator: 'Quorum' },
  });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  const ensure = (h: number) => {
    if (doc.y + h > doc.page.height - doc.page.margins.bottom - 20) doc.addPage();
  };
  const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);

  // Encabezado
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(11).text('QUORUM', left, 50);
  doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(safe(t.kind.toUpperCase()), left, 66);
  doc.moveDown(1.2);
  doc.fillColor(INK).font('Helvetica-Bold').fontSize(22).text(safe(election.title), { width });
  doc.moveDown(0.3);
  doc.fillColor(MUTED).font('Helvetica').fontSize(11).text(safe(`${t.organization}: ${election.organization}`));
  if (election.description) {
    doc.moveDown(0.4).fillColor(INK).fontSize(10.5).text(safe(election.description), { width });
  }

  // Datos generales
  doc.moveDown(1);
  const rows: [string, string][] = [
    [t.opens, when(election.startsAt)],
    [t.closes, when(election.endsAt)],
    [t.closedAt, when(election.closedAt ?? election.endsAt)],
    [t.eligible, String(results.totalCodes)],
    [t.cast, String(results.ballotsCast)],
    [t.turnout, `${pct(results.usedCodes, results.totalCodes)}%`],
  ];
  for (const [k, v] of rows) {
    const y = doc.y;
    doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(safe(k), left, y, { width: 170 });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(10).text(safe(v), left + 175, y, { width: width - 175 });
    doc.moveDown(0.25);
  }

  // Resultados por cargo
  doc.moveDown(0.8);
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(14).text(safe(t.results), left, doc.y);
  for (const p of results.positions) {
    ensure(110 + p.candidates.length * 30);
    doc.moveDown(0.8);
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(13).text(safe(p.title), left, doc.y, { width });

    const winners = p.candidates.filter((c) => p.winnerIds.includes(c.id));
    let line: string = t.noVotes;
    if (p.totalVotes > 0 && winners.length > 0) {
      line = p.isTie
        ? `${t.tie}: ${winners.map((w) => w.name).join(' / ')} (${winners[0]!.votes} ${t.votes})`
        : `${t.winner}: ${winners[0]!.name} - ${winners[0]!.votes} ${t.votes} (${pct(winners[0]!.votes, p.totalVotes)}%)`;
    }
    doc.moveDown(0.15).fillColor(BLUE).font('Helvetica-Bold').fontSize(10.5).text(safe(line), left, doc.y, { width });
    if (winners[0] && p.blankVotes > winners[0].votes) {
      doc.fillColor('#a15c00').font('Helvetica').fontSize(9.5).text(safe(t.blankBeat), { width });
    }
    doc.moveDown(0.4);

    const maxVotes = Math.max(1, ...p.candidates.map((c) => c.votes), p.blankVotes);
    const bar = (label: string, votes: number, color: string) => {
      ensure(30);
      const y = doc.y;
      doc.fillColor(INK).font('Helvetica').fontSize(10).text(safe(label), left, y, { width: width - 120, lineBreak: false });
      doc.fillColor(MUTED).text(`${votes}  (${pct(votes, p.totalVotes)}%)`, left, y, { width, align: 'right' });
      const by = y + 14;
      doc.roundedRect(left, by, width, 6, 3).fill('#e8ecf6');
      if (votes > 0) doc.roundedRect(left, by, Math.max(6, (votes / maxVotes) * width), 6, 3).fill(color);
      doc.y = by + 14;
    };
    for (const c of [...p.candidates].sort((a, b) => b.votes - a.votes)) {
      bar(c.name, c.votes, p.winnerIds.includes(c.id) ? BLUE : '#7d96c9');
    }
    bar(t.blank, p.blankVotes, '#9aa3bb');
  }

  // Auditoría
  ensure(140);
  doc.moveDown(1);
  doc.fillColor(BLUE).font('Helvetica-Bold').fontSize(14).text(safe(t.audit), left, doc.y);
  doc.moveDown(0.4);
  doc
    .fillColor(auditValid ? '#1a7f37' : '#c62828')
    .font('Helvetica-Bold')
    .fontSize(10.5)
    .text(safe(auditValid ? `[OK] ${t.chainOk}` : t.chainBad), left, doc.y);
  const last = audit[audit.length - 1];
  if (last) {
    doc.fillColor(MUTED).font('Helvetica').fontSize(9).text(safe(`${t.finalHash}:`), left, doc.y + 2);
    doc.fillColor(INK).font('Courier').fontSize(8).text(last.hash, left, doc.y, { width });
  }
  doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text(safe(`${t.timeZone}: ${timeZone}`), left, doc.y + 2);
  doc.moveDown(0.6);

  const important = audit.filter((e) => e.event !== 'vote_cast');
  const voteEvents = audit.length - important.length;
  for (const e of important) {
    ensure(22);
    const y = doc.y;
    doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text(safe(whenShort(e.createdAt)), left, y, { width: 135, lineBreak: false });
    const countText =
      typeof e.detail.count === 'number' ? ` (${e.detail.count})` : '';
    doc.fillColor(INK).fontSize(9).text(safe((t.events[e.event] ?? e.event) + countText), left + 140, y, { width: width - 140 - 85 });
    doc.fillColor(BLUE).font('Courier').fontSize(8).text(e.hash.slice(0, 12), left, y, { width, align: 'right' });
    doc.y = Math.max(doc.y, y + 14);
  }
  if (voteEvents > 0) {
    ensure(20);
    doc.moveDown(0.2).fillColor(MUTED).font('Helvetica').fontSize(9).text(safe(`${voteEvents} ${t.voteEvents}`), left, doc.y, { width });
  }

  ensure(60);
  doc.moveDown(1).fillColor(MUTED).font('Helvetica-Oblique').fontSize(8.5).text(safe(t.note), left, doc.y, { width });

  // Pie de página con numeración
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const y = doc.page.height - 38;
    doc.page.margins.bottom = 0; // evita que el pie provoque una página nueva
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    doc.text(safe(`Quorum  |  ${t.generated} ${when(new Date())}`), left, y, { width: width - 80, lineBreak: false });
    doc.text(`${t.page} ${i + 1} ${t.of} ${range.count}`, left, y, { width, align: 'right', lineBreak: false });
  }
  return doc;
}
