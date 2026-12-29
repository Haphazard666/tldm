// Reads a public TikTok post on the phone: caption, photo slides, video and captions (subtitles).
// TikTok pages ship the post as JSON in a <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"> tag,
// so a plain fetch is enough (no WebView), which also works while TL;DM is in the background.
// No React Native imports, so node:test can cover it.
import { bytesToBase64 } from './mime.ts';

export type TikTokPost = {
  id?: string;
  url: string;
  type: 'photo' | 'video';
  caption: string;
  author?: string;
  imageUrls: string[];
  videoUrl?: string;
  coverUrl?: string;
  durationSec?: number;
  subtitles: { lang: string; url: string; asr: boolean }[];
};
export type MediaFile = { mimeType: string; data: string };
export type TikTok = TikTokPost & {
  images: MediaFile[];
  video?: MediaFile;
  transcript?: string;
  /** Why a part could not be read, for the email note. */
  problems: string[];
};

export const TIKTOK_HOST_RE = /(^|\.)tiktok\.com$/i;
export const MAX_IMAGES = 20;
const MAX_IMAGES_BYTES = 15 * 1024 * 1024;
/** Gemini takes inline media up to about 20 MB per request, base64 included. */
export const MAX_VIDEO_BYTES = 14 * 1024 * 1024;
const FETCH_MS = 15_000;
const VIDEO_MS = 60_000;
// TikTok answers an app's default user agent with a bare page, so look like the phone's browser.
const UA = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const MEDIA_HEADERS = { 'user-agent': UA, referer: 'https://www.tiktok.com/' };

export function isTikTok(raw: string): boolean {
  try {
    return TIKTOK_HOST_RE.test(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/** The post as TikTok's page describes it, or null when the page has no post data. */
export function parseTikTok(html: string, url: string): TikTokPost | null {
  const m = /<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  let item: any;
  try {
    if (m) {
      // The key varies: 'webapp.video-detail' on the desktop site, 'webapp.reflow.video.detail' on
      // the phone site (what TL;DM gets). Take any scope entry that carries a post.
      const scope = JSON.parse(m[1])?.__DEFAULT_SCOPE__ ?? {};
      const keys = ['webapp.video-detail', 'webapp.reflow.video.detail', ...Object.keys(scope)];
      for (const k of keys) {
        item = scope[k]?.itemInfo?.itemStruct;
        if (item) break;
      }
    }
    if (!item) {
      // Older pages: SIGI_STATE with an ItemModule keyed by post id.
      const s = /<script[^>]*id=["']SIGI_STATE["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
      const mod = s ? JSON.parse(s[1])?.ItemModule : null;
      item = mod ? Object.values(mod)[0] : null;
    }
  } catch {
    return null;
  }
  if (!item || typeof item !== 'object') return null;
  const v = item.video ?? {};
  const images: string[] = (item.imagePost?.images ?? [])
    .map((im: any) => pickUrl(im?.imageURL?.urlList ?? im?.displayImage?.urlList ?? []))
    .filter(Boolean)
    .slice(0, MAX_IMAGES);
  const subs = [
    ...(v.subtitleInfos ?? []).map((s: any) => ({ lang: String(s.LanguageCodeName ?? s.LanguageID ?? ''), url: String(s.Url ?? ''), asr: s.Source === 'ASR', fmt: String(s.Format ?? 'webvtt') })),
    ...(v.claInfo?.captionInfos ?? []).map((s: any) => ({ lang: String(s.language ?? s.languageCode ?? ''), url: String(s.url ?? s.urlList?.[0] ?? ''), asr: true, fmt: 'webvtt' })),
  ].filter((s) => /^https?:/.test(s.url) && /vtt/i.test(s.fmt)).map(({ fmt: _f, ...s }) => s);
  const play = str(v.playAddr) || str(v.PlayAddrStruct?.UrlList?.[0]) || str(v.bitrateInfo?.[0]?.PlayAddr?.UrlList?.[0]) || str(v.downloadAddr);
  const caption = [str(item.imagePost?.title), str(item.desc)].filter((x, i, a) => x && a.indexOf(x) === i).join('\n');
  return {
    id: str(item.id) || undefined,
    url,
    type: images.length ? 'photo' : 'video',
    caption,
    author: str(item.author?.uniqueId) || str(item.author) || undefined,
    imageUrls: images,
    videoUrl: images.length ? undefined : play || undefined,
    coverUrl: str(v.cover) || str(v.originCover) || pickUrl(item.imagePost?.cover?.imageURL?.urlList ?? []) || undefined,
    durationSec: Number(v.duration) || undefined,
    subtitles: subs,
  };
}

const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

/** TikTok lists each picture in several formats; JPEG is the one every AI accepts. */
function pickUrl(list: unknown[]): string {
  const urls = list.filter((u): u is string => typeof u === 'string' && /^https?:/.test(u));
  return urls.find((u) => /jpe?g/i.test(u)) ?? urls[0] ?? '';
}

/** WebVTT to plain spoken text: no header, cue numbers, timings, tags or repeated lines. */
export function vttToText(vtt: string): string {
  const out: string[] = [];
  for (const block of vtt.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n').filter((l) => l && !/^WEBVTT|^NOTE|^\d+$|-->/.test(l));
    for (const l of lines) {
      const t = l.replace(/<[^>]+>/g, '').trim();
      if (t && out[out.length - 1] !== t) out.push(t);
    }
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

/** What the bytes are, from their first bytes (TikTok's content-type headers aren't reliable). */
export function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  const tag = String.fromCharCode(...b.slice(8, 12));
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && tag === 'WEBP') return 'image/webp';
  if (String.fromCharCode(...b.slice(4, 8)) === 'ftyp' && /hei|mif|avif/.test(tag)) return tag.startsWith('avif') ? 'image/avif' : 'image/heic';
  return null;
}

async function timedFetch(f: typeof fetch, url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await f(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function getBytes(f: typeof fetch, url: string, max: number, ms = FETCH_MS): Promise<Uint8Array | null> {
  const res = await timedFetch(f, url, { headers: MEDIA_HEADERS }, ms).catch(() => null);
  if (!res?.ok) return null;
  if (Number(res.headers.get('content-length') ?? 0) > max) return null;
  const buf = new Uint8Array(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
  return buf.length && buf.length <= max ? buf : null;
}

/**
 * Fetches the post and the parts the AI needs. `video` downloads the video itself (only Gemini
 * watches videos); without it a video is read from its captions and cover picture.
 */
export async function readTikTok(url: string, opts: { video: boolean; fetchImpl?: typeof fetch }): Promise<TikTok> {
  const f = opts.fetchImpl ?? fetch;
  // The phone keeps the cookies TikTok sets here, and its video links need them.
  const res = await timedFetch(f, url, { headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' } }, FETCH_MS);
  if (!res.ok) throw new Error(`TikTok answered ${res.status}`);
  const finalUrl = res.url || url;
  let post = parseTikTok(await res.text(), finalUrl);
  const problems: string[] = [];
  if (!post) {
    // No post data (TikTok sometimes serves a bare page): oEmbed still gives the caption and cover.
    const o = await timedFetch(f, `https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`, { headers: { 'user-agent': UA } }, FETCH_MS)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!o?.title && !o?.thumbnail_url) throw new Error("couldn't read this TikTok post (it may be private or removed)");
    post = { url: finalUrl, type: 'video', caption: String(o.title ?? ''), author: o.author_unique_id || o.author_name || undefined, imageUrls: [], coverUrl: o.thumbnail_url || undefined, subtitles: [] };
    problems.push("TikTok didn't share the post's slides or video, so only its caption and cover were read");
  }
  const out: TikTok = { ...post, images: [], problems };

  let total = 0;
  for (const u of post.imageUrls) {
    const b = await getBytes(f, u, 5 * 1024 * 1024);
    const mimeType = b && sniffImage(b);
    if (!b || !mimeType) continue;
    if (total + b.length > MAX_IMAGES_BYTES) break;
    total += b.length;
    out.images.push({ mimeType, data: bytesToBase64(b) });
  }
  if (post.imageUrls.length && out.images.length < post.imageUrls.length) {
    problems.push(`${post.imageUrls.length - out.images.length} of ${post.imageUrls.length} slides couldn't be downloaded`);
  }

  if (post.type === 'video') {
    if (opts.video && post.videoUrl) {
      const b = await getBytes(f, post.videoUrl, MAX_VIDEO_BYTES, VIDEO_MS);
      if (b) out.video = { mimeType: 'video/mp4', data: bytesToBase64(b) };
    }
    const sub = post.subtitles.find((s) => s.asr && /^en/i.test(s.lang)) ?? post.subtitles.find((s) => s.asr) ?? post.subtitles[0];
    if (sub && !out.video) {
      const r = await timedFetch(f, sub.url, { headers: MEDIA_HEADERS }, FETCH_MS).catch(() => null);
      const text = r?.ok ? vttToText(await r.text()) : '';
      if (text) out.transcript = text;
    }
    if (!out.video && post.coverUrl) {
      const b = await getBytes(f, post.coverUrl, 5 * 1024 * 1024);
      const mimeType = b && sniffImage(b);
      if (b && mimeType) out.images.push({ mimeType, data: bytesToBase64(b) });
    }
  }
  return out;
}

/** The email subject: who posted it and the start of the caption. */
export function tiktokTitle(t: Pick<TikTokPost, 'author' | 'caption' | 'type'>): string {
  const first = t.caption.split('\n')[0].replace(/\s*#\S+/g, '').trim();
  const who = t.author ? `@${t.author.replace(/^@/, '')}` : 'TikTok';
  const cap = first.length > 70 ? `${first.slice(0, 70).replace(/\s+\S*$/, '')}…` : first;
  return cap ? `${who}: ${cap}` : `${who} · TikTok ${t.type === 'photo' ? 'photos' : 'video'}`;
}
