// Injected into the tab on click. Reads the live page (after scripts ran and the user logged in),
// so it sees what the user sees. Exposes one function for the background to call.
import { Readability, isProbablyReaderable } from '@mozilla/readability';

declare global { var __tldmRead: () => { isArticle: boolean; title?: string; text: string; lang: string; isPdf: boolean } }

globalThis.__tldmRead = () => {
  const isPdf = document.contentType === 'application/pdf';
  const lang = document.documentElement.lang || '';
  if (isPdf) return { isArticle: false, title: document.title, text: '', lang, isPdf };
  const readerable = isProbablyReaderable(document);
  const art = new Readability(document.cloneNode(true) as Document).parse();
  const text = (art?.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  return { isArticle: !!(readerable && text), title: art?.title || document.title || undefined, text, lang: lang || art?.lang || '', isPdf };
};
