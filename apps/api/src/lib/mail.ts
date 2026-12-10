import type { Request } from 'express';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import type { Lang } from '../i18n.js';

const transporter = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Envía un correo. Sin SMTP_URL (solo en desarrollo) lo imprime en la consola
 * para poder probar los enlaces sin configurar nada.
 */
export async function sendMail(mail: Mail): Promise<void> {
  if (!transporter) {
    console.log(`\n[correo de desarrollo] Para: ${mail.to}\nAsunto: ${mail.subject}\n${mail.text}\n`);
    return;
  }
  await transporter.sendMail({ from: config.mailFrom, ...mail });
}

/**
 * URL base para los enlaces de los correos. En producción sale de APP_URL;
 * en desarrollo, de la solicitud. Nunca se confía en la cabecera Host en producción
 * (evita que un atacante provoque correos con enlaces a su propio dominio).
 */
export function publicBaseUrl(req: Request): string {
  if (config.appUrl) return config.appUrl;
  return `${req.protocol}://${req.get('host')}`;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(lang: Lang, bodyHtml: string): string {
  const footer =
    lang === 'es'
      ? 'Enviado por Quorum. Si no esperabas este mensaje, puedes ignorarlo.'
      : 'Sent by Quorum. If you were not expecting this message, you can ignore it.';
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0b1020">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px;border:1px solid #e3e8f4">
<div style="font-weight:700;font-size:18px;color:#0a84ff;margin-bottom:16px">Quorum</div>
${bodyHtml}
<p style="margin:24px 0 0;font-size:12px;color:#6b7694">${footer}</p>
</div></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:20px 0"><a href="${esc(href)}" style="background:#0a84ff;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;display:inline-block">${esc(label)}</a></p>`;

export function resetPasswordMail(lang: Lang, to: string, link: string): Mail {
  if (lang === 'es') {
    const subject = 'Restablece tu contraseña de Quorum';
    const text = `Recibimos una solicitud para restablecer tu contraseña.\n\nAbre este enlace (vale 1 hora y solo se puede usar una vez):\n${link}\n\nSi no fuiste tú, ignora este mensaje: tu contraseña no cambia.`;
    const html = layout(
      lang,
      `<h2 style="margin:0 0 8px">Restablece tu contraseña</h2>
<p>Recibimos una solicitud para restablecer la contraseña de tu cuenta.</p>${button(link, 'Elegir nueva contraseña')}
<p style="font-size:13px;color:#6b7694">El enlace vale 1 hora y solo se puede usar una vez. Si no fuiste tú, ignora este mensaje: tu contraseña no cambia.</p>`,
    );
    return { to, subject, text, html };
  }
  const subject = 'Reset your Quorum password';
  const text = `We received a request to reset your password.\n\nOpen this link (valid for 1 hour, single use):\n${link}\n\nIf this was not you, ignore this message: your password will not change.`;
  const html = layout(
    lang,
    `<h2 style="margin:0 0 8px">Reset your password</h2>
<p>We received a request to reset the password of your account.</p>${button(link, 'Choose a new password')}
<p style="font-size:13px;color:#6b7694">The link is valid for 1 hour and can be used once. If this was not you, ignore this message: your password will not change.</p>`,
  );
  return { to, subject, text, html };
}

export interface InviteInfo {
  organization: string;
  title: string;
  code: string;
  link: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
}

function formatWhen(lang: Lang, date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeStyle: 'short', timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' }).format(date) + ' UTC';
  }
}

export function inviteMail(lang: Lang, to: string, info: InviteInfo): Mail {
  const opens = formatWhen(lang, info.startsAt, info.timeZone);
  const closes = formatWhen(lang, info.endsAt, info.timeZone);
  if (lang === 'es') {
    const subject = `Tu código para votar: ${info.title}`;
    const text = `${info.organization} te invita a votar en "${info.title}".\n\nTu código personal (un solo uso, no lo compartas):\n${info.code}\n\nVota en: ${info.link}\nLas urnas abren: ${opens}\nLas urnas cierran: ${closes}\n\nTu voto es secreto: el código no queda asociado a tu correo.`;
    const html = layout(
      lang,
      `<h2 style="margin:0 0 8px">${esc(info.title)}</h2>
<p><strong>${esc(info.organization)}</strong> te invita a votar.</p>
<p style="margin:16px 0 4px;font-size:13px;color:#6b7694">Tu código personal (un solo uso, no lo compartas)</p>
<p style="font-family:ui-monospace,Menlo,monospace;font-size:24px;font-weight:700;letter-spacing:2px;background:#f4f6fb;border:1px dashed #b9c3de;border-radius:12px;padding:14px;text-align:center;margin:0">${esc(info.code)}</p>
${button(info.link, 'Ir a votar')}
<p style="font-size:14px;margin:0"><strong>Abre:</strong> ${esc(opens)}<br><strong>Cierra:</strong> ${esc(closes)}</p>
<p style="font-size:13px;color:#6b7694">Tu voto es secreto: el código no queda asociado a tu correo.</p>`,
    );
    return { to, subject, text, html };
  }
  const subject = `Your voting code: ${info.title}`;
  const text = `${info.organization} invites you to vote in "${info.title}".\n\nYour personal code (single use, do not share it):\n${info.code}\n\nVote at: ${info.link}\nPolls open: ${opens}\nPolls close: ${closes}\n\nYour vote is secret: the code is not linked to your email address.`;
  const html = layout(
    lang,
    `<h2 style="margin:0 0 8px">${esc(info.title)}</h2>
<p><strong>${esc(info.organization)}</strong> invites you to vote.</p>
<p style="margin:16px 0 4px;font-size:13px;color:#6b7694">Your personal code (single use, do not share it)</p>
<p style="font-family:ui-monospace,Menlo,monospace;font-size:24px;font-weight:700;letter-spacing:2px;background:#f4f6fb;border:1px dashed #b9c3de;border-radius:12px;padding:14px;text-align:center;margin:0">${esc(info.code)}</p>
${button(info.link, 'Go to the vote')}
<p style="font-size:14px;margin:0"><strong>Opens:</strong> ${esc(opens)}<br><strong>Closes:</strong> ${esc(closes)}</p>
<p style="font-size:13px;color:#6b7694">Your vote is secret: the code is not linked to your email address.</p>`,
  );
  return { to, subject, text, html };
}
