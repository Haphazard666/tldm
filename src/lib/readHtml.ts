// Reads article text from fetched HTML in plain JS (no WebView), so it also works while TL;DM
// is in the background, where a hidden WebView may never load.
import { parseHTML } from 'linkedom';
import { Readability, isProbablyReaderable } from '@mozilla/readability';
import type { Page } from './pipeline';

export function readHtml(html: string): Page {
  const { document } = parseHTML(html);
  const lang = document.documentElement?.getAttribute('lang') || '';
  const readerable = isProbablyReaderable(document as unknown as Document);
  const art = new Readability(document as unknown as Document).parse();
  const text = (art?.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  return { isArticle: !!(readerable && text), title: art?.title || document.title || undefined, text, lang: lang || art?.lang || '' };
}
