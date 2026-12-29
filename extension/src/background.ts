// TL;DM service worker: toolbar click or right-click → the app's own pipeline
// (classify, read, summarize, email), with Chrome-side reading, storage and Gmail.
import { runShare, MAX_ATTACH_BYTES, type Page, type Share } from '../../src/lib/pipeline.ts';
import { summarize } from '../../src/lib/ai.ts';
import { bytesToBase64 } from '../../src/lib/mime.ts';
import { readHtml } from '../../src/lib/readHtml.ts';
import { BADGE, MENU, badgeTitle, isSendable, shareFor } from './status.ts';
import { addRecent, loadKeys, loadSettings } from './settings.ts';
import { sendMail } from './gmail.ts';

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU.page, title: 'Send this page to my inbox', contexts: ['page'] });
    chrome.contextMenus.create({ id: MENU.link, title: 'Send this link to my inbox', contexts: ['link'] });
    chrome.contextMenus.create({ id: MENU.selection, title: 'Send the selected text to my inbox', contexts: ['selection'] });
  });
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.action.onClicked.addListener((tab) => send(shareFor(undefined, {}, tab), tab));
chrome.contextMenus.onClicked.addListener((info, tab) => send(shareFor(String(info.menuItemId), info, tab), tab));

async function badge(tabId: number | undefined, key: keyof typeof BADGE, title?: string) {
  const b = BADGE[key];
  await chrome.action.setBadgeBackgroundColor({ tabId, color: b.color });
  await chrome.action.setBadgeText({ tabId, text: b.text });
  await chrome.action.setTitle({ tabId, title: title ?? b.title });
}

async function send(share: Share, tab?: chrome.tabs.Tab) {
  const tabId = tab?.id;
  const prefs = await loadSettings();
  if (!prefs.recipients.length) {
    chrome.runtime.openOptionsPage();
    return;
  }
  if (share.url && !isSendable(share.url)) {
    await badge(tabId, 'failed', 'TL;DM: Chrome does not let extensions read this page.');
    return;
  }
  await badge(tabId, 'busy');
  const result = await runShare(share, {
    prefs,
    keys: await loadKeys(),
    readPage: (url) => readPage(url, tab),
    readFileBase64: async () => { throw new Error('Files are not supported here.'); },
    summarize,
    sendMail,
  });
  await addRecent({ ...result, id: crypto.randomUUID(), at: Date.now() });
  await badge(tabId, result.status, badgeTitle(result));
}

/** The open tab is read in place (what the user sees); any other link is fetched. */
async function readPage(url: string, tab?: chrome.tabs.Tab): Promise<Page> {
  if (tab?.id !== undefined && tab.url === url) {
    const page = await readTab(tab.id).catch(() => null);
    if (page && !page.isPdf) return page;
  }
  return fetchPage(url);
}

async function readTab(tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['reader.js'] });
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: () => globalThis.__tldmRead() });
  return res?.result ?? null;
}

async function fetchPage(url: string): Promise<Page> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'include', redirect: 'follow' });
  } catch {
    throw new Error('TL;DM may not open links on its own yet. Turn on "Read links" in TL;DM options.');
  }
  if (!res.ok) throw new Error(`the site answered ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (/application\/pdf/i.test(type) || /\.pdf($|\?)/i.test(new URL(res.url).pathname)) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > MAX_ATTACH_BYTES) throw new Error('the PDF is over 20 MB');
    return { isArticle: false, pdfBase64: bytesToBase64(buf) };
  }
  return readHtml(await res.text());
}
