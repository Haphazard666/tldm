// Copied from chrome-tldr proxy/src/share/emailhtml.js (keep in sync).
// Builds the email: a small, safe Markdown-to-HTML step for the summary
// (same subset as the extension's renderer), plus a plain-text twin.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function inline(text) {
  return esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\s][^_]*)_/g, '$1<em>$2</em>');
}

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;
export function blockDir(text) {
  const rest = text.replace(/^[\s*_:;.\-]*TL;?DR[\s*_:;.\-]*/i, '');
  for (const ch of rest) {
    if (RTL.test(ch)) return 'rtl';
    if (LTR.test(ch)) return 'ltr';
  }
  return 'auto';
}

export function markdownToHtml(md) {
  const out = [];
  let list = null;
  let para = [];
  const flush = () => {
    if (para.length) {
      const t = para.join(' ');
      out.push(`<p dir="${blockDir(t)}">${inline(t)}</p>`);
      para = [];
    }
  };
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    const bullet = line.match(/^\s*(?:[-*•])\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) {
      flush();
      close();
    } else if (heading) {
      flush();
      close();
      out.push(`<h3 dir="${blockDir(heading[2])}">${inline(heading[2])}</h3>`);
    } else if (bullet || numbered) {
      flush();
      const tag = bullet ? 'ul' : 'ol';
      if (list !== tag) {
        close();
        out.push(`<${tag}>`);
        list = tag;
      }
      const t = (bullet ?? numbered)[1];
      out.push(`<li dir="${blockDir(t)}">${inline(t)}</li>`);
    } else {
      close();
      para.push(line.trim());
    }
  }
  flush();
  close();
  return out.join('\n');
}

// TL;DM brand, email-safe: tables + inline styles, no web fonts or SVG (Gmail drops both).
// Phosphor is brand only; the one status colour here is warn yellow with its "!" symbol.
// Light keeps the dark header art (brand) but reads like a normal email; phosphor is too pale on white,
// so accents use the dim phosphor there. Warn stays yellow + "!" but darkened for contrast on white.
const THEMES = {
  dark: { page: '#050807', card: '#0A0C12', head: '#050807', text: '#E6EDF3', mute: '#8B949E', accent: '#3DFF6E', rule: '#1E8F3E', warn: '#E6B800', line: '#1C2128', code: '#050807', scheme: 'dark' },
  light: { page: '#F3F5F7', card: '#FFFFFF', head: '#050807', text: '#1F2328', mute: '#59636E', accent: '#1A7F37', rule: '#1E8F3E', warn: '#8A6D00', line: '#D8DEE4', code: '#EEF1F4', scheme: 'light' },
};
export const EMAIL_THEMES = Object.keys(THEMES);
const SANS = "'Plus Jakarta Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,Consolas,Menlo,monospace";

/** Inline styles for the tags markdownToHtml emits (email clients ignore <style> often enough). */
function styleSummary(html, C) {
  return html
    .replace(/<p dir/g, `<p style="margin:0 0 14px" dir`)
    .replace(/<h3 dir/g, `<h3 style="margin:18px 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${C.accent};font-family:${MONO}" dir`)
    .replace(/<(ul|ol)>/g, `<$1 style="margin:0 0 14px;padding-left:22px">`)
    .replace(/<li dir/g, `<li style="margin:0 0 10px" dir`)
    .replace(/<strong>/g, `<strong style="color:${C.accent};font-weight:700">`)
    .replace(/<code>/g, `<code style="font-family:${MONO};font-size:13px;background:${C.code};padding:1px 5px;border-radius:4px">`);
}

/**
 * @param {{ title: string, url?: string, summary?: string, body?: string, note?: string, meta?: string, assetBase?: string, theme?: string }} m
 *   summary = Markdown from the model; body = plain text sent as-is; note = why there is no summary;
 *   assetBase = public origin serving /app/icons/email-header.png (falls back to a text header).
 */
export function composeEmail({ title, url, summary, body, note, meta, assetBase, theme }) {
  const C = THEMES[theme] ?? THEMES.dark;
  const parts = [];
  const text = [];
  if (note) {
    parts.push(`<p style="margin:0 0 16px;padding:10px 14px;border:1px solid ${C.warn};border-radius:12px;color:${C.warn};font-size:14px">! ${esc(note)}</p>`);
    text.push(`! ${note}`, '');
  }
  if (summary) {
    parts.push(`<div style="font-size:15px;line-height:1.6">${styleSummary(markdownToHtml(summary), C)}</div>`);
    text.push(summary.trim(), '');
  }
  if (body) {
    parts.push(`<div dir="${blockDir(body)}" style="white-space:pre-wrap;font-size:15px;line-height:1.6">${esc(body)}</div>`);
    text.push(body, '');
  }
  if (url) {
    parts.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 0"><tr><td style="border:1px solid ${C.accent};border-radius:999px">` +
        `<a href="${esc(url)}" style="display:inline-block;padding:9px 18px;color:${C.accent};text-decoration:none;font-family:${MONO};font-size:12px;letter-spacing:.08em;font-weight:700">READ THE ORIGINAL &rarr;</a>` +
        `</td></tr></table>` +
        `<p dir="ltr" style="margin:10px 0 0;font-size:12px;color:${C.mute};overflow-wrap:anywhere">${esc(title || url)}</p>`,
    );
    text.push(`Original: ${url}`, '');
  }
  const footer = meta ? `Sent by TL;DM · ${meta}` : 'Sent by TL;DM';
  text.push(`-- ${footer}`);

  const base = (assetBase ?? '').replace(/\/+$/, '');
  const header = base
    ? `<img src="${esc(base)}/app/icons/email-header.png" width="600" alt="TL;DM: read it later. Allegedly." style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:14px 14px 0 0">`
    : `<div style="padding:22px 24px;font-family:${MONO};font-size:26px;font-weight:700;color:#3DFF6E;letter-spacing:.04em">TL;DM&#9608;</div>`;

  const html = `<!doctype html><html><head><meta name="color-scheme" content="${C.scheme}"><meta name="supported-color-schemes" content="${C.scheme}"></head>` +
    `<body style="margin:0;padding:0;background:${C.page}">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:16px 8px">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.card};border:1px solid ${C.line};border-radius:14px">` +
    `<tr><td style="background:${C.head};border-radius:14px 14px 0 0;border-bottom:1px solid ${C.rule}">${header}</td></tr>` +
    `<tr><td style="padding:24px;font-family:${SANS};color:${C.text}">${parts.join('\n')}</td></tr>` +
    `<tr><td style="padding:14px 24px;border-top:1px solid ${C.line};font-family:${MONO};font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${C.mute}">${esc(footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`;
  return { html, text: text.join('\n') };
}
