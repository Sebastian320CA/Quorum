// Tipos y utilidades compartidas entre la API y la web.

export type ElectionStatus = 'scheduled' | 'open' | 'closed';

export interface CandidateDTO {
  id: string;
  name: string;
  description: string;
}

/** Un cargo o decisión dentro de una votación, con sus candidatos. */
export interface PositionDTO {
  id: string;
  title: string;
  description: string;
  candidates: CandidateDTO[];
}

/** Datos públicos de una votación (lo que ve cualquiera con el enlace). */
export interface PublicElection {
  slug: string;
  title: string;
  description: string;
  /** Etiqueta derivada: los títulos de los cargos unidos con " · ". */
  position: string;
  organization: string;
  startsAt: string;
  endsAt: string;
  closedAt: string | null;
  status: ElectionStatus;
  /** Hora del servidor (ISO) para sincronizar la cuenta regresiva. */
  serverTime: string;
  positions: PositionDTO[];
  totalCodes: number;
  usedCodes: number;
}

/** Foto en vivo de la participación, enviada por SSE. Nunca incluye resultados. */
export interface LiveSnapshot {
  status: ElectionStatus;
  totalCodes: number;
  usedCodes: number;
  closedAt: string | null;
  serverTime: string;
}

export interface CandidateResult {
  id: string;
  name: string;
  description: string;
  votes: number;
}

export interface PositionResults {
  id: string;
  title: string;
  description: string;
  candidates: CandidateResult[];
  blankVotes: number;
  totalVotes: number;
  winnerIds: string[];
  isTie: boolean;
}

export interface ElectionResults {
  positions: PositionResults[];
  /** Papeletas emitidas (una por código usado). */
  ballotsCast: number;
  totalCodes: number;
  usedCodes: number;
}

export interface AuditEntry {
  id: number;
  event: string;
  detail: Record<string, unknown>;
  createdAt: string;
  hash: string;
  prevHash: string;
}

export interface AdminElectionSummary {
  id: string;
  slug: string;
  title: string;
  position: string;
  startsAt: string;
  endsAt: string;
  closedAt: string | null;
  status: ElectionStatus;
  totalCodes: number;
  usedCodes: number;
  positionCount: number;
  candidateCount: number;
}

export interface AdminElectionDetail extends PublicElection {
  id: string;
  results: ElectionResults | null;
  audit: AuditEntry[];
  auditValid: boolean;
}

export interface OrganizerDTO {
  id: string;
  email: string;
  orgName: string;
}

export interface PositionInput {
  title: string;
  description: string;
  candidates: { name: string; description: string }[];
}

export interface ElectionInput {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  positions: PositionInput[];
}

export interface CreateElectionInput extends ElectionInput {
  /** Códigos a generar ahora. 0 si se enviarán por correo después. */
  voterCount: number;
}

/** Una elección del votante en una papeleta. `candidateId: null` es voto en blanco. */
export interface BallotChoice {
  positionId: string;
  candidateId: string | null;
}

export interface InviteResult {
  sent: number;
  failed: string[];
}

export interface PublicConfig {
  contactEmail: string | null;
  operatorName: string | null;
  emailEnabled: boolean;
}

// ---------------------------------------------------------------------------
// Estado de la votación (se calcula siempre por fechas: no hace falta cron).
// ---------------------------------------------------------------------------

export function computeStatus(
  startsAt: Date | string,
  endsAt: Date | string,
  closedAt: Date | string | null,
  now: number = Date.now(),
): ElectionStatus {
  if (closedAt && new Date(closedAt).getTime() <= now) return 'closed';
  if (now >= new Date(endsAt).getTime()) return 'closed';
  if (now < new Date(startsAt).getTime()) return 'scheduled';
  return 'open';
}

/** Etiqueta corta para listas: "Presidente · Tesorero". */
export function positionLabel(positions: { title: string }[]): string {
  return positions.map((p) => p.title).join(' · ');
}

// ---------------------------------------------------------------------------
// Códigos de votación: 12 caracteres sin letras/números confusos (0 O 1 I L U).
// ---------------------------------------------------------------------------

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const CODE_LENGTH = 12;
export const RECEIPT_LENGTH = 10;

/** Quita guiones/espacios y pasa a mayúsculas. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Agrupa un código normalizado: XXXX-XXXX-XXXX (o XXXXX-XXXXX para comprobantes). */
export function formatCode(raw: string, group = 4): string {
  const clean = normalizeCode(raw);
  const parts: string[] = [];
  for (let i = 0; i < clean.length; i += group) parts.push(clean.slice(i, i + group));
  return parts.join('-');
}

export function isValidCodeShape(input: string): boolean {
  const clean = normalizeCode(input);
  return clean.length === CODE_LENGTH && [...clean].every((c) => CODE_ALPHABET.includes(c));
}

export function isValidReceiptShape(input: string): boolean {
  const clean = normalizeCode(input);
  return clean.length === RECEIPT_LENGTH && [...clean].every((c) => CODE_ALPHABET.includes(c));
}

export const LIMITS = {
  maxCodesPerElection: 5000,
  maxCodesPerRequest: 1000,
  maxPositions: 20,
  maxCandidatesPerPosition: 30,
  maxInviteEmails: 500,
} as const;
