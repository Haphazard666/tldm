// Copied from chrome-tldr proxy/src/share/classify.js (keep in sync).
// Decides what a share is, before anything is fetched.

const URL_RE = /https?:\/\/[^\s<>"']+/i;

/** Below this much readable text, a page or note is sent as-is, not summarized. */
export const MIN_SUMMARY_CHARS = 500;

export function isYouTube(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return url.pathname.length > 1;
    if (host !== 'youtube.com') return false;
    return url.pathname === '/watch' ? url.searchParams.has('v') : /^\/(shorts|live|embed)\/[\w-]+/.test(url.pathname);
  } catch {
    return false;
  }
}

/** The plain watch URL for any YouTube link shape (youtu.be, /shorts/, /live/, /embed/), which Gemini accepts. */
export function youTubeWatchUrl(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (url.pathname === '/watch') id = url.searchParams.get('v') ?? '';
    else id = (/^\/(?:shorts|live|embed)\/([\w-]+)/.exec(url.pathname) ?? [])[1] ?? '';
    return id ? `https://www.youtube.com/watch?v=${id}` : raw;
  } catch {
    return raw;
  }
}

/**
 * Android apps share links in many shapes: a bare URL, "Title https://…",
 * or the URL in a separate field. Returns { url, title, text } with the link
 * pulled out when the rest is just a short caption.
 */
export function normalizeShare({ url, text, title } = {}) {
  url = (url ?? '').trim();
  text = (text ?? '').trim();
  title = (title ?? '').trim();
  if (!url && text) {
    const m = text.match(URL_RE);
    if (m) {
      const rest = text.replace(m[0], '').trim();
      if (rest.length < 200) {
        return { url: m[0].replace(/[).,;]+$/, ''), title: title || rest, text: '' };
      }
    }
  }
  if (url && text === url) text = '';
  return { url, title, text };
}

/** @returns {'youtube'|'link'|'text'|'note'|'empty'} */
export function classifyShare({ url, text }) {
  if (url) return isYouTube(url) ? 'youtube' : 'link';
  if (!text) return 'empty';
  return text.length >= MIN_SUMMARY_CHARS ? 'text' : 'note';
}

/** By MIME type or file name (the app never sniffs bytes). */
export function isPdf(mimeType, fileName) {
  return /application\/pdf/i.test(mimeType ?? '') || /\.pdf$/i.test(fileName ?? '');
}
