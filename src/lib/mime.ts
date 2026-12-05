// Builds an RFC 5322 message for the Gmail API (uploadType=media, message/rfc822).
// Pure functions, no React Native imports, so node:test can cover them.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

export const utf8Base64 = (s: string): string => bytesToBase64(new TextEncoder().encode(s));

/** Base64 wrapped at 76 characters, as MIME bodies require. */
export const wrap76 = (b64: string): string => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

/** RFC 2047 encoded-word for headers that may hold non-ASCII (subject, file names). */
export function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ');
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${utf8Base64(clean)}?=`;
}

/** Only plain addresses: no names, no header injection. */
export const ADDRESS_RE = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;

export type Attachment = { fileName: string; mimeType: string; base64: string };

export function buildMime(opts: { to: string[]; subject: string; text: string; html: string; attachments?: Attachment[]; boundarySeed?: string }): string {
  const to = opts.to.map((a) => a.trim()).filter(Boolean);
  if (to.length === 0) throw new Error('No recipients set.');
  for (const a of to) if (!ADDRESS_RE.test(a)) throw new Error(`Not an email address: ${a}`);
  const seed = opts.boundarySeed ?? Math.random().toString(36).slice(2);
  const alt = `alt_${seed}`;
  const mixed = `mix_${seed}`;
  const alternative = [
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(utf8Base64(opts.text)),
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(utf8Base64(opts.html)),
    `--${alt}--`,
  ];
  const head = ['MIME-Version: 1.0', `To: ${to.join(', ')}`, `Subject: ${encodeHeader(opts.subject)}`];
  const files = opts.attachments ?? [];
  if (files.length === 0) return [...head, ...alternative, ''].join('\r\n');
  const parts = [...head, `Content-Type: multipart/mixed; boundary="${mixed}"`, '', `--${mixed}`, ...alternative];
  for (const f of files) {
    const name = encodeHeader(f.fileName || 'file').replace(/"/g, '');
    parts.push(
      `--${mixed}`,
      `Content-Type: ${/^[\w.+-]+\/[\w.+-]+$/.test(f.mimeType) ? f.mimeType : 'application/octet-stream'}; name="${name}"`,
      `Content-Disposition: attachment; filename="${name}"`,
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(f.base64),
    );
  }
  parts.push(`--${mixed}--`, '');
  return parts.join('\r\n');
}
