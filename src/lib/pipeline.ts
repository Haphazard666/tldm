// What happens to one share: classify, read, summarize, email. Pure orchestration with injected
// side effects, so node:test can run it without a phone. Mirrors the proxy's share pipeline.
import { normalizeShare, classifyShare, isPdf, youTubeWatchUrl, MIN_SUMMARY_CHARS } from '../shared/classify.js';
import { composeEmail } from '../shared/emailhtml.js';
import { MODELS, PROVIDERS, READS_PDF, imagesFor, type Provider, type SummaryOptions } from './ai.ts';
import { isTikTok, readTikTok, tiktokTitle, type TikTok } from './tiktok.ts';
import type { Attachment } from './mime.ts';

export type SharedFile = { path: string; mimeType: string; fileName: string; size?: number | null };
export type Share = { text?: string | null; url?: string | null; title?: string | null; files?: SharedFile[] | null };
export type Status = 'sent' | 'sent_plain' | 'sent_fallback' | 'failed';
/** Milliseconds per step, shown in Recent so slow sends can be traced. */
export type Timings = { page?: number; ai?: number; mail?: number; total?: number };
export type Result = { status: Status; kind: string; title: string; url?: string; note?: string; timings?: Timings };

export type Prefs = {
  recipients: string[];
  subjectPrefix: string;
  provider: Provider;
  model: string;
  style: string;
  length: string;
  language: string;
  emailTheme: 'dark' | 'light';
};
export type Keys = Partial<Record<Provider, string>>;
/** The start of a page's text, cut at a word, for emails sent without a summary. A bare link
 *  with no text tends to land in Spam. */
export function excerpt(text: string | undefined, max = 700): string | undefined {
  const t = (text ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) return undefined;
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${cut.slice(0, sp > max * 0.6 ? sp : max).trimEnd()}…`;
}

export type Page = { isArticle: boolean; title?: string; text?: string; lang?: string; pdfBase64?: string };

export type Deps = {
  prefs: Prefs;
  keys: Keys;
  readPage: (url: string) => Promise<Page>;
  readFileBase64: (path: string) => Promise<string>;
  summarize: (o: SummaryOptions) => Promise<string>;
  sendMail: (m: { to: string[]; subject: string; text: string; html: string; attachments?: Attachment[] }) => Promise<void>;
  /** Reads a TikTok post; defaults to the plain-fetch reader in tiktok.ts. */
  readTikTok?: (url: string, opts: { video: boolean }) => Promise<TikTok>;
};

/** Email header art lives with the TL;DM web app (Gmail can't show SVG or inline fonts). */
export const ASSET_BASE = 'https://tldm.haphazard.one';
export const MAX_ATTACH_BYTES = 20 * 1024 * 1024;

/** The preferred provider if it has a key and can do the job, else the first other one that can. */
export function chooseProvider(prefs: Prefs, keys: Keys, needs?: 'youtube' | 'pdf'): Provider | null {
  if (needs === 'youtube') return keys.gemini ? 'gemini' : null;
  const order = [prefs.provider, ...PROVIDERS.filter((p) => p !== prefs.provider)];
  return order.find((p) => keys[p] && (needs !== 'pdf' || READS_PDF.includes(p))) ?? null;
}

const modelFor = (prefs: Prefs, provider: Provider) => (MODELS[provider].includes(prefs.model) ? prefs.model : MODELS[provider][0]);

export async function runShare(share: Share, deps: Deps): Promise<Result> {
  const timings: Timings = {};
  const timed = <A extends unknown[], R>(step: keyof Timings, fn: (...a: A) => Promise<R>) => async (...a: A) => {
    const t = Date.now();
    try {
      return await fn(...a);
    } finally {
      timings[step] = (timings[step] ?? 0) + Date.now() - t;
    }
  };
  const d: Deps = { ...deps, readPage: timed('page', deps.readPage), readTikTok: timed('page', deps.readTikTok ?? ((u: string, o: { video: boolean }) => readTikTok(u, o))), summarize: timed('ai', deps.summarize), sendMail: timed('mail', deps.sendMail) };
  const { prefs, keys } = d;
  const files = (share.files ?? []).filter((f) => f?.path);
  const base = normalizeShare({ url: share.url ?? '', text: share.text ?? '', title: share.title ?? '' });
  let kind = files.length ? 'file' : classifyShare(base);
  if (kind === 'link' && isTikTok(base.url)) kind = 'tiktok';
  let title = base.title || base.url || files[0]?.fileName || 'Shared item';
  let status: Status = 'sent';
  let summary: string | undefined;
  let body: string | undefined;
  let note: string | undefined;
  let meta: string | undefined;
  const attachments: Attachment[] = [];
  const ai = (provider: Provider, extra: Partial<SummaryOptions>) => {
    meta = `${provider} · ${modelFor(prefs, provider)}`;
    return d.summarize({ provider, apiKey: keys[provider]!, model: modelFor(prefs, provider), style: prefs.style, length: prefs.length, language: prefs.language, ...extra });
  };
  const noKey = 'Not summarized: add an AI key (Claude, Gemini, OpenAI or Grok) in TL;DM settings.';
  const hasAnyKey = PROVIDERS.some((p) => keys[p]);
  const noPdfKey = () => (hasAnyKey ? 'Not summarized: PDFs need a Claude or Gemini key.' : noKey);

  try {
    if (kind === 'empty') throw new Error('Nothing to send.');

    if (kind === 'file') {
      for (const f of files) {
        if ((f.size ?? 0) > MAX_ATTACH_BYTES) {
          note = `${f.fileName} is over ${MAX_ATTACH_BYTES / 1024 / 1024} MB, so it was left out.`;
          continue;
        }
        attachments.push({ fileName: f.fileName, mimeType: f.mimeType, base64: await d.readFileBase64(f.path) });
      }
      body = base.text || base.url || undefined;
      const pdf = files.length === 1 && isPdf(files[0].mimeType, files[0].fileName) ? attachments[0] : undefined;
      if (pdf) {
        kind = 'pdf';
        const provider = chooseProvider(prefs, keys, 'pdf');
        if (!provider) {
          status = 'sent_plain';
          note = noPdfKey();
        } else {
          try {
            summary = await ai(provider, { title, media: 'pdf', attachment: { kind: 'pdf', data: pdf.base64 } });
          } catch (e) {
            status = 'sent_fallback';
            note = `Not summarized: ${(e as Error).message}`;
          }
        }
      } else {
        status = 'sent_plain';
      }
    } else if (kind === 'youtube') {
      const provider = chooseProvider(prefs, keys, 'youtube');
      if (!provider) {
        status = 'sent_plain';
        note = 'Not summarized: YouTube videos need a free Gemini key. Add one in TL;DM Settings (how: tldm.app/gemini.html).';
      } else {
        try {
          summary = await ai(provider, { title, url: base.url, media: 'youtube', attachment: { kind: 'youtube', url: youTubeWatchUrl(base.url) } });
        } catch (e) {
          status = 'sent_fallback';
          note = `Not summarized: ${(e as Error).message}`;
        }
      }
    } else if (kind === 'tiktok') {
      let t: TikTok | undefined;
      try {
        t = await d.readTikTok!(base.url, { video: !!keys.gemini });
      } catch (e) {
        status = 'sent_fallback';
        note = `Couldn't read the TikTok post: ${(e as Error).message}`;
      }
      if (t) {
        // TikTok's own share text ("Check out … on TikTok") says nothing; the caption does.
        title = tiktokTitle(t);
        const spoken = t.transcript ? `\n\nTranscript of the video:\n${t.transcript}` : '';
        const text = `${t.author ? `Posted by @${t.author.replace(/^@/, '')}\n` : ''}Caption: ${t.caption || '(none)'}${spoken}`;
        const caption = t.caption ? `Caption: ${t.caption}` : undefined;
        const problems = t.problems.length ? `${t.problems.join('. ')}.` : undefined;
        if (t.video && keys.gemini) {
          try {
            summary = await ai('gemini', { text, title, url: t.url, media: 'tiktok', attachment: { kind: 'video', mimeType: t.video.mimeType, data: t.video.data } });
          } catch (e) {
            t.problems.push(`the video couldn't be watched (${(e as Error).message})`);
          }
        }
        if (!summary) {
          const provider = chooseProvider(prefs, keys);
          const pics = provider ? imagesFor(provider, t.images) : [];
          const enough = pics.length > 0 || !!t.transcript || t.caption.length >= 200;
          if (!provider) {
            status = 'sent_plain';
            note = noKey;
            body = caption;
          } else if (!enough) {
            status = 'sent_plain';
            body = caption;
            note = t.type === 'video'
              ? (keys.gemini ? `Not summarized: TikTok gave no way to watch this video and it has no captions.${problems ? ` ${problems}` : ''}` : 'Not summarized: this video has no captions. To have TikTok videos watched, add a free Gemini key in TL;DM Settings (how: tldm.app/gemini.html).')
              : `Not summarized: the slides couldn't be read.${problems ? ` ${problems}` : ''}`;
          } else {
            try {
              summary = await ai(provider, { text, title, url: t.url, media: 'tiktok', attachment: pics.length ? { kind: 'images', images: pics } : undefined });
              if (t.type === 'video' && !keys.gemini) note = 'Summarized from the video\'s captions and cover. Add a free Gemini key in Settings to have the video itself watched.';
              else if (t.problems.length) note = `${t.problems.join('. ')}.`;
            } catch (e) {
              status = 'sent_fallback';
              body = caption;
              note = `Not summarized: ${(e as Error).message}`;
            }
          }
        } else if (problems) {
          note = problems;
        }
      }
    } else if (kind === 'link') {
      let page: Page | undefined;
      try {
        page = await d.readPage(base.url);
      } catch (e) {
        status = 'sent_fallback';
        note = `Couldn't read the page: ${(e as Error).message}`;
      }
      if (page) {
        if (page.title) title = base.title || page.title;
        const provider = chooseProvider(prefs, keys);
        if (page.pdfBase64) {
          kind = 'pdf';
          const pdfProvider = chooseProvider(prefs, keys, 'pdf');
          if (!pdfProvider) {
            status = 'sent_plain';
            note = noPdfKey();
          } else {
            try {
              summary = await ai(pdfProvider, { title, url: base.url, media: 'pdf', attachment: { kind: 'pdf', data: page.pdfBase64 } });
            } catch (e) {
              status = 'sent_fallback';
              note = `Not summarized: ${(e as Error).message}`;
            }
          }
        } else if (!page.isArticle || (page.text?.length ?? 0) < MIN_SUMMARY_CHARS) {
          status = 'sent_plain';
          body = excerpt(page.text);
        } else if (!provider) {
          status = 'sent_plain';
          note = noKey;
          body = excerpt(page.text);
        } else {
          try {
            summary = await ai(provider, { text: page.text, title, url: base.url, pageLang: page.lang });
          } catch (e) {
            status = 'sent_fallback';
            note = `Not summarized: ${(e as Error).message}`;
          }
        }
      }
    } else if (kind === 'text') {
      body = base.text;
      title = base.title || base.text.split('\n')[0].slice(0, 80);
      const provider = chooseProvider(prefs, keys);
      if (!provider) {
        status = 'sent_plain';
        note = noKey;
      } else {
        try {
          summary = await ai(provider, { text: base.text, title: base.title || undefined });
        } catch (e) {
          status = 'sent_fallback';
          note = `Not summarized: ${(e as Error).message}`;
        }
      }
    } else {
      // note: short text, sent as-is
      body = base.text;
      title = base.title || base.text.split('\n')[0].slice(0, 80);
      status = 'sent_plain';
    }

    const email = composeEmail({ title, url: base.url || undefined, summary, body, note, meta, assetBase: ASSET_BASE, theme: prefs.emailTheme });
    const subject = `${prefs.subjectPrefix ?? ''}${title}`.slice(0, 200);
    await d.sendMail({ to: prefs.recipients, subject, text: email.text, html: email.html, attachments });
    return { status, kind, title, url: base.url || undefined, note, timings };
  } catch (e) {
    return { status: 'failed', kind, title, url: base.url || undefined, note: `Email not sent: ${(e as Error).message}`, timings };
  }
}
