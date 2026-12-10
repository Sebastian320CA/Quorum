import crypto from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH, RECEIPT_LENGTH, formatCode, normalizeCode } from '@quorum/shared';
import { config } from '../config.js';

function randomFromAlphabet(length: number): string {
  // Muestreo por rechazo para evitar sesgo de módulo.
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < length) {
    const bytes = crypto.randomBytes(length * 2);
    for (const b of bytes) {
      if (b < limit) out += CODE_ALPHABET[b % n];
      if (out.length === length) break;
    }
  }
  return out;
}

/** Código de votación: XXXX-XXXX-XXXX */
export function generateVotingCode(): string {
  return formatCode(randomFromAlphabet(CODE_LENGTH), 4);
}

/** Comprobante del votante: XXXXX-XXXXX */
export function generateReceipt(): string {
  return formatCode(randomFromAlphabet(RECEIPT_LENGTH), 5);
}

/** HMAC con pepper del servidor: en la base de datos nunca queda el código en claro. */
export function hashSecret(input: string, scope: 'code' | 'receipt', electionId?: string): string {
  return crypto
    .createHmac('sha256', config.codePepper)
    .update(`${scope}:${electionId ?? ''}:${normalizeCode(input)}`)
    .digest('hex');
}

export function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

export function randomSuffix(length = 4): string {
  const chars = 'abcdefghjkmnpqrstvwxyz23456789';
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}
