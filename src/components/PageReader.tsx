// Reads a web page on the phone: a hidden WebView loads it (so the user's cookies and
// logged-in sites work) and Mozilla Readability pulls out the article text.
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { READABILITY_JS } from '../vendor/readability';
import { bytesToBase64 } from '../lib/mime';
import type { Page } from '../lib/pipeline';

const TIMEOUT_MS = 25_000;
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
const EARLY = `${EXTRACT_FN}
document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { window.__tldmExtract(); }, 1200); });
true;`;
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
  const [job, setJob] = useState<{ url: string; key: number } | null>(null);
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
    return new Promise<Page>((resolve, reject) => {
      pending.current?.reject(new Error('replaced by a newer share'));
      const timer = setTimeout(() => finish((p) => p.reject(new Error('the page took too long to load'))), TIMEOUT_MS);
      pending.current = { resolve, reject, timer };
      setJob({ url, key: Date.now() });
    });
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
            source={{ uri: job.url }}
            injectedJavaScriptBeforeContentLoaded={EARLY}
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
