// Reads a web page on the phone and pulls out the article text with Mozilla Readability.
// Fast path: fetch the HTML, drop its scripts and parse it in a hidden WebView (about 1-2 s).
// If that finds no article (script-built pages, paywalls), load the real page in the WebView,
// with the user's cookies, and read it once its text is there.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { READABILITY_JS } from '../vendor/readability';
import { bytesToBase64 } from '../lib/mime';
import { readHtml } from '../lib/readHtml';
import type { Page } from '../lib/pipeline';
import { MIN_SUMMARY_CHARS } from '../shared/classify.js';

const TIMEOUT_MS = 25_000;
const FAST_FETCH_MS = 6_000;
const FAST_PARSE_MS = 5_000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

// Runs inside the page, once. Starts 1.2 s after the HTML is parsed (DOMContentLoaded), so it
// doesn't wait for ads and trackers; the full-load hook below is a fallback for pages that
// finish loading sooner. Whichever comes first reports.
const EXTRACT_FN = `
${READABILITY_JS}
window.__tldmExtract = function () {
  if (window.__tldmDone) return;
  window.__tldmDone = true;
  function done(msg) { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }
  try {
    var readerable = typeof isProbablyReaderable === 'function' ? isProbablyReaderable(document) : true;
    var art = new Readability(document.cloneNode(true)).parse();
    done({ ok: true, isArticle: !!(readerable && art && art.textContent), title: (art && art.title) || document.title, text: art ? art.textContent.replace(/\\n{3,}/g, '\\n\\n').trim() : '', lang: document.documentElement.lang || (art && art.lang) || '' });
  } catch (e) { done({ ok: false, error: String(e && e.message || e) }); }
};`;
const early = (delay: number) => `${EXTRACT_FN}
document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { window.__tldmExtract(); }, ${delay}); });
true;`;
const EARLY = early(1200);
const EARLY_FAST = early(0);

/** Fetches the page's HTML without running it. Null if it isn't HTML or doesn't come quickly. */
async function fetchHtml(url: string): Promise<{ html: string; baseUrl: string } | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FAST_FETCH_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'text/html,application/xhtml+xml' } });
    if (!res.ok || !/html/i.test(res.headers.get('content-type') ?? '')) return null;
    const raw = await res.text();
    const html = raw
      .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<(iframe|object|embed)\b[\s\S]*?(<\/\1\s*>|\/>)/gi, '')
      .replace(/<link\b[^>]*rel=["']?(preload|prefetch|modulepreload|stylesheet)[^>]*>/gi, '');
    return { html, baseUrl: res.url || url };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
const ON_LOAD = `(function () {
  if (window.__tldmExtract) { setTimeout(function () { window.__tldmExtract(); }, 300); return; }
  ${EXTRACT_FN}
  setTimeout(function () { window.__tldmExtract(); }, 1500);
})();
true;`;

type Reader = (url: string) => Promise<Page>;
const Ctx = createContext<Reader | null>(null);
export const usePageReader = () => {
  const r = useContext(Ctx);
  if (!r) throw new Error('PageReaderProvider missing');
  return r;
};

async function tryPdf(url: string): Promise<string | null> {
  if (!/\.pdf($|[?#])/i.test(url)) {
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (!head || !/application\/pdf/i.test(head.headers.get('content-type') ?? '')) return null;
  }
  const res = await fetch(url);
  if (!res.ok || !/pdf/i.test(res.headers.get('content-type') ?? 'application/pdf')) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > MAX_PDF_BYTES) throw new Error('the PDF is over 20 MB');
  return bytesToBase64(buf);
}

export function PageReaderProvider({ children }: { children: ReactNode }) {
  type Job = { key: number; fast: boolean; url: string; html?: string };
  const [job, setJob] = useState<Job | null>(null);
  const pending = useRef<{ resolve: (p: Page) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  const finish = (fn: (p: NonNullable<typeof pending.current>) => void) => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    setJob(null);
    fn(p);
  };

  const read = useCallback<Reader>(async (url) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('only web links can be read');
    const pdf = await tryPdf(url);
    if (pdf) return { isArticle: false, pdfBase64: pdf };
    const load = (j: Omit<Job, 'key'>, ms: number) =>
      new Promise<Page>((resolve, reject) => {
        pending.current?.reject(new Error('replaced by a newer share'));
        const timer = setTimeout(() => finish((p) => p.reject(new Error('the page took too long to load'))), ms);
        pending.current = { resolve, reject, timer };
        setJob({ ...j, key: Date.now() });
      });
    const fetched = await fetchHtml(url);
    let jsPage: Page | null = null;
    if (fetched) {
      // Plain JS first: no WebView, so it works with the app in the background too.
      try {
        jsPage = readHtml(fetched.html);
      } catch {
        jsPage = null;
      }
      if (jsPage?.isArticle && (jsPage.text?.length ?? 0) >= MIN_SUMMARY_CHARS) return jsPage;
    }
    if (AppState.currentState !== 'active') {
      // A hidden WebView doesn't load while TL;DM is in the background, so use what we have.
      if (jsPage) return jsPage;
      throw new Error("couldn't read the page while TL;DM was in the background");
    }
    if (fetched && !jsPage) {
      const page = await load({ fast: true, url: fetched.baseUrl, html: fetched.html }, FAST_PARSE_MS).catch(() => null);
      if (page?.isArticle && (page.text?.length ?? 0) >= MIN_SUMMARY_CHARS) return page;
    }
    return load({ fast: false, url }, TIMEOUT_MS);
  }, []);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { ok: boolean; error?: string } & Page;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    finish((p) => (msg.ok ? p.resolve({ isArticle: msg.isArticle, title: msg.title, text: msg.text, lang: msg.lang }) : p.reject(new Error(msg.error || 'could not read the page'))));
  };

  return (
    <Ctx.Provider value={read}>
      {children}
      {job && (
        <View style={{ width: 1, height: 1, opacity: 0, position: 'absolute' }} pointerEvents="none">
          <WebView
            key={job.key}
            source={job.html != null ? { html: job.html, baseUrl: job.url } : { uri: job.url }}
            injectedJavaScriptBeforeContentLoaded={job.fast ? EARLY_FAST : EARLY}
            injectedJavaScript={ON_LOAD}
            onMessage={onMessage}
            onHttpError={(e) => finish((p) => p.reject(new Error(`the site answered ${e.nativeEvent.statusCode}`)))}
            onError={(e) => finish((p) => p.reject(new Error(e.nativeEvent.description || 'the page failed to load')))}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            mediaPlaybackRequiresUserAction
            setSupportMultipleWindows={false}
            originWhitelist={['https://*', 'http://*']}
          />
        </View>
      )}
    </Ctx.Provider>
  );
}
