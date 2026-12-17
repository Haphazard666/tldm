import { MODELS, PROVIDERS, PROVIDER_NAME, KEY_PAGE, checkKey, type Provider } from '../../src/lib/ai.ts';
import type { Keys } from '../../src/lib/pipeline.ts';
import { DEFAULTS, clearRecent, loadKeys, loadRecent, loadSettings, saveKeys, saveSettings, type Settings } from './settings.ts';
import { connect, disconnect, isConnected } from './gmail.ts';
import { parseRecipients, recentLine } from './status.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LINK_ORIGINS = { origins: ['https://*/*', 'http://*/*'] };

const CHOICES: Record<string, [string, string][]> = {
  style: [['tldr_bullets', 'TL;DR + bullets'], ['bullets', 'Bullets'], ['paragraph', 'Paragraph']],
  length: [['short', 'Short'], ['medium', 'Medium'], ['detailed', 'Detailed']],
  language: [['auto', 'Same as the content'], ['en', 'English'], ['he', 'עברית']],
  emailTheme: [['dark', 'Dark'], ['light', 'Light']],
  provider: PROVIDERS.map((p) => [p, PROVIDER_NAME[p]]),
};

let settings: Settings = DEFAULTS;
let keys: Keys = {};

function fill(sel: HTMLSelectElement, opts: [string, string][], value: string) {
  sel.replaceChildren(...opts.map(([v, l]) => new Option(l, v, false, v === value)));
}

function fillModels() {
  const p = $<HTMLSelectElement>('provider').value as Provider;
  const models = MODELS[p];
  fill($('model'), models.map((m) => [m, m]), models.includes(settings.model) ? settings.model : models[0]);
}

function renderKeys() {
  $('keys').replaceChildren(...PROVIDERS.map((p) => {
    const wrap = document.createElement('div');
    wrap.className = 'key';
    const label = Object.assign(document.createElement('label'), { textContent: `${PROVIDER_NAME[p]} key`, htmlFor: `key_${p}` });
    const input = Object.assign(document.createElement('input'), { id: `key_${p}`, type: 'password', value: keys[p] ?? '', autocomplete: 'off', spellcheck: false });
    const get = Object.assign(document.createElement('button'), { textContent: 'Get a key', type: 'button' });
    get.onclick = () => chrome.tabs.create({ url: KEY_PAGE[p] });
    const check = Object.assign(document.createElement('button'), { textContent: 'Check', type: 'button' });
    const msg = Object.assign(document.createElement('span'), { className: 'msg', role: 'status' });
    check.onclick = async () => {
      msg.textContent = 'Checking…';
      msg.className = 'msg';
      const err = await checkKey(p, input.value);
      msg.textContent = err ? `✕ ${err}` : '✓ Key works.';
      msg.className = `msg ${err ? 'bad' : 'ok'}`;
    };
    input.oninput = markDirty;
    wrap.append(label, input, get, check, msg);
    return wrap;
  }));
}

function markDirty() {
  $('save').classList.add('dirty');
  $('saved').textContent = 'Unsaved changes';
  $('saved').className = 'msg warn';
}

async function save() {
  const recipients = parseRecipients($<HTMLTextAreaElement>('recipients').value);
  if (recipients.invalid.length) {
    $('saved').textContent = `✕ Not saved. Check: ${recipients.invalid.join(', ')}`;
    $('saved').className = 'msg bad';
    return;
  }
  const v = (id: string) => $<HTMLInputElement>(id).value;
  settings = {
    ...settings,
    recipients: recipients.valid,
    subjectPrefix: v('subjectPrefix'),
    provider: v('provider') as Provider,
    model: v('model'),
    style: v('style'),
    length: v('length'),
    language: v('language'),
    emailTheme: v('emailTheme') as Settings['emailTheme'],
  };
  keys = Object.fromEntries(PROVIDERS.flatMap((p) => { const k = v(`key_${p}`).trim(); return k ? [[p, k]] : []; }));
  await Promise.all([saveSettings(settings), saveKeys(keys)]);
  $<HTMLTextAreaElement>('recipients').value = settings.recipients.join('\n');
  $('save').classList.remove('dirty');
  $('saved').textContent = '✓ Saved';
  $('saved').className = 'msg ok';
}

async function renderGmail() {
  const on = await isConnected();
  $('gmailState').textContent = on ? '✓ Connected' : '○ Not connected';
  $('gmailState').className = `state ${on ? 'ok' : 'warn'}`;
  $('gmailConnect').hidden = on;
  $('gmailDisconnect').hidden = !on;
}

async function renderLinks() {
  const on = await chrome.permissions.contains(LINK_ORIGINS);
  $('linksState').textContent = on ? '✓ On' : '○ Off';
  $('linksState').className = `state ${on ? 'ok' : 'warn'}`;
  $('linksAllow').hidden = on;
  $('linksRevoke').hidden = !on;
}

async function renderRecent() {
  const items = await loadRecent();
  const list = $('recent');
  if (!items.length) {
    list.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'Nothing sent yet.', className: 'when' }));
    return;
  }
  list.replaceChildren(...items.map((r) => {
    const line = recentLine(r);
    const li = document.createElement('li');
    const state = Object.assign(document.createElement('span'), { textContent: `${line.symbol} ${line.word}`, className: line.tone });
    const when = Object.assign(document.createElement('span'), { textContent: ` · ${new Date(r.at).toLocaleString()} · `, className: 'when' });
    const title = r.url ? Object.assign(document.createElement('a'), { href: r.url, textContent: r.title, target: '_blank', rel: 'noopener' }) : document.createTextNode(r.title);
    li.append(state, when, title);
    if (r.note) li.append(Object.assign(document.createElement('div'), { textContent: r.note, className: 'when' }));
    return li;
  }));
}

async function init() {
  [settings, keys] = await Promise.all([loadSettings(), loadKeys()]);
  for (const [id, opts] of Object.entries(CHOICES)) fill($(id), opts, String(settings[id as keyof Settings]));
  fillModels();
  $<HTMLTextAreaElement>('recipients').value = settings.recipients.join('\n');
  $<HTMLInputElement>('subjectPrefix').value = settings.subjectPrefix;
  renderKeys();
  $('version').textContent = `TL;DM for Chrome ${chrome.runtime.getManifest().version}`;
  document.querySelectorAll('input, select, textarea').forEach((el) => el.addEventListener('input', markDirty));
  $('provider').addEventListener('change', fillModels);
  $('save').onclick = save;
  $('gmailConnect').onclick = async () => {
    try { await connect(); } catch (e) { $('gmailState').textContent = `✕ ${(e as Error).message}`; $('gmailState').className = 'state bad'; return; }
    renderGmail();
  };
  $('gmailDisconnect').onclick = async () => { await disconnect(); renderGmail(); };
  $('linksAllow').onclick = async () => { await chrome.permissions.request(LINK_ORIGINS); renderLinks(); };
  $('linksRevoke').onclick = async () => { await chrome.permissions.remove(LINK_ORIGINS); renderLinks(); };
  $('clearRecent').onclick = async () => { await clearRecent(); renderRecent(); };
  chrome.storage.onChanged.addListener((c) => { if (c.recent) renderRecent(); });
  renderGmail();
  renderLinks();
  renderRecent();
}

init();
