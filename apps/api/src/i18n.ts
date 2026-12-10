import type { Request } from 'express';
import { LIMITS } from '@quorum/shared';

export type Lang = 'es' | 'en';

const L = LIMITS;

/** Catálogo de mensajes de la API. La clave también se envía como `code` al cliente. */
const messages = {
  // Generales
  invalid_input: { es: 'Datos inválidos', en: 'Invalid data' },
  bad_request: { es: 'Solicitud mal formada', en: 'Malformed request' },
  internal: { es: 'Error interno del servidor', en: 'Internal server error' },
  not_found: { es: 'No encontrado', en: 'Not found' },
  unsupported_media: { es: 'Content-Type debe ser application/json', en: 'Content-Type must be application/json' },
  rate_limited: { es: 'Demasiados intentos. Espera unos minutos.', en: 'Too many attempts. Please wait a few minutes.' },

  // Sesión
  unauthorized: { es: 'Inicia sesión para continuar', en: 'Sign in to continue' },
  not_authenticated: { es: 'No autenticado', en: 'Not signed in' },
  bad_credentials: { es: 'Correo o contraseña incorrectos', en: 'Incorrect email or password' },
  email_taken: { es: 'Ya existe una cuenta con ese correo', en: 'An account with that email already exists' },

  // Votaciones
  election_not_found: { es: 'Votación no encontrada', en: 'Election not found' },
  not_editable: { es: 'Solo puedes editar antes de que abra la votación', en: 'You can only edit before voting opens' },
  not_open: { es: 'Solo se puede cerrar una votación abierta', en: 'Only an open election can be closed' },
  not_deletable: {
    es: 'Solo puedes eliminar una votación que aún no abre',
    en: 'You can only delete an election that has not opened yet',
  },
  election_closed_codes: { es: 'La votación ya cerró', en: 'The election is already closed' },
  codes_cap: {
    es: `El máximo es ${L.maxCodesPerElection} códigos por votación`,
    en: `The maximum is ${L.maxCodesPerElection} codes per election`,
  },
  slug_failed: { es: 'No se pudo generar el enlace de la votación', en: 'Could not generate the election link' },
  results_hidden: {
    es: 'Los resultados se publican cuando cierra la votación',
    en: 'Results are published when the election closes',
  },
  receipt_not_found: {
    es: 'No encontramos ese comprobante en esta votación',
    en: 'We could not find that receipt in this election',
  },

  reset_invalid: {
    es: 'Este enlace no es válido o ya venció. Solicita uno nuevo.',
    en: 'This link is invalid or has expired. Request a new one.',
  },
  email_disabled: {
    es: 'El envío de correos no está configurado en este servidor',
    en: 'Email sending is not configured on this server',
  },
  report_not_ready: {
    es: 'El acta solo está disponible cuando cierra la votación',
    en: 'The report is only available once the election closes',
  },

  // Voto
  code_invalid: {
    es: 'Ese código no existe. Revisa que esté bien escrito.',
    en: 'That code does not exist. Check that it is typed correctly.',
  },
  code_used: { es: 'Este código ya fue utilizado.', en: 'This code has already been used.' },
  election_scheduled: { es: 'La votación aún no ha abierto.', en: 'Voting has not opened yet.' },
  election_closed: { es: 'La votación ya cerró.', en: 'Voting has already closed.' },
  ballot_incomplete: {
    es: 'Elige una opción (o voto en blanco) en cada cargo.',
    en: 'Choose an option (or a blank vote) for every position.',
  },
  bad_option: {
    es: 'Esa opción no pertenece a esta votación.',
    en: 'That option does not belong to this election.',
  },

  // Validación
  v_org_short: { es: 'El nombre de la organización es muy corto', en: 'The organization name is too short' },
  v_email: { es: 'Correo no válido', en: 'Invalid email' },
  v_password_short: {
    es: 'La contraseña debe tener al menos 8 caracteres',
    en: 'The password must be at least 8 characters long',
  },
  v_password_required: { es: 'Escribe tu contraseña', en: 'Enter your password' },
  v_title_short: { es: 'El título es muy corto', en: 'The title is too short' },
  v_position_required: { es: 'Indica el cargo o decisión', en: 'Enter the position or decision' },
  v_candidate_name: { es: 'Cada candidato necesita un nombre', en: 'Every candidate needs a name' },
  v_candidates_min: { es: 'Cada cargo necesita al menos un candidato', en: 'Each position needs at least one candidate' },
  v_candidates_max: {
    es: `Máximo ${L.maxCandidatesPerPosition} candidatos por cargo`,
    en: `Maximum ${L.maxCandidatesPerPosition} candidates per position`,
  },
  v_positions_min: { es: 'Agrega al menos un cargo', en: 'Add at least one position' },
  v_positions_max: { es: `Máximo ${L.maxPositions} cargos`, en: `Maximum ${L.maxPositions} positions` },
  v_voters_required: { es: 'Indica cuántas personas votarán', en: 'Enter how many people will vote' },
  v_voters_int: { es: 'Debe ser un número entero', en: 'Must be a whole number' },
  v_voters_min: { es: 'No puede ser negativo', en: 'It cannot be negative' },
  v_voters_max: { es: `Máximo ${L.maxCodesPerElection} votantes`, en: `Maximum ${L.maxCodesPerElection} voters` },
  v_date_invalid: { es: 'Fecha no válida', en: 'Invalid date' },
  v_ends_before_start: {
    es: 'El cierre debe ser posterior a la apertura',
    en: 'Closing must be after opening',
  },
  v_ends_past: { es: 'La fecha de cierre ya pasó', en: 'The closing date has already passed' },
  v_dup_candidates: { es: 'Hay candidatos con el mismo nombre', en: 'Some candidates have the same name' },
  v_count_required: { es: 'Indica la cantidad', en: 'Enter the amount' },
  v_count_min: { es: 'Mínimo 1 código', en: 'Minimum 1 code' },
  v_count_max: {
    es: `Máximo ${L.maxCodesPerRequest} por solicitud`,
    en: `Maximum ${L.maxCodesPerRequest} per request`,
  },
  v_code_format: { es: 'El código no tiene el formato correcto', en: 'The code format is not valid' },
  v_emails_required: { es: 'Agrega al menos un correo', en: 'Add at least one email address' },
  v_emails_max: {
    es: `Máximo ${L.maxInviteEmails} correos por envío`,
    en: `Maximum ${L.maxInviteEmails} emails per batch`,
  },
  v_emails_invalid: { es: 'Hay correos con formato no válido:', en: 'Some email addresses are not valid:' },
  v_password_match: { es: 'Contraseña no válida', en: 'Invalid password' },
  v_terms: {
    es: 'Debes aceptar los términos y la política de privacidad',
    en: 'You must accept the terms and the privacy policy',
  },
  v_receipt_format: { es: 'El comprobante no tiene el formato correcto', en: 'The receipt format is not valid' },
} as const;

export type MessageKey = keyof typeof messages;

export function isMessageKey(key: string): key is MessageKey {
  return key in messages;
}

/** Idioma pedido por el cliente: cabecera X-Lang o, si no hay, Accept-Language. */
export function langOf(req: Request): Lang {
  const explicit = String(req.headers['x-lang'] ?? '').toLowerCase();
  if (explicit.startsWith('es')) return 'es';
  if (explicit.startsWith('en')) return 'en';
  return String(req.headers['accept-language'] ?? '')
    .toLowerCase()
    .startsWith('es')
    ? 'es'
    : 'en';
}

export function tr(lang: Lang, key: string): string {
  return isMessageKey(key) ? messages[key][lang] : messages.invalid_input[lang];
}
