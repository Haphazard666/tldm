import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMime, encodeHeader, utf8Base64 } from '../src/lib/mime.ts';
import { runShare, chooseProvider, type Deps, type Prefs } from '../src/lib/pipeline.ts';
import { summarize, checkKey } from '../src/lib/ai.ts';

const prefs: Prefs = { recipients: ['me@example.com'], subjectPrefix: 'TL;DM: ', provider: 'claude', model: '', style: 'tldr_bullets', length: 'short', language: 'auto', emailTheme: 'dark' };
const LONG = 'word '.repeat(200);

function deps(over: Partial<Deps> = {}) {
  const sent: any[] = [];
  const calls: any[] = [];
  const d: Deps = {
    prefs,
    keys: { claude: 'sk-test' },
    readPage: async () => ({ isArticle: true, title: 'Page', text: LONG, lang: 'en' }),
    readFileBase64: async () => 'JVBERi0=',
    summarize: async (o) => { calls.push(o); return '**TL;DR:** ok'; },
    sendMail: async (m) => { sent.push(m); },
    ...over,
  };
  return { d, sent, calls };
}

test('mime: utf8 subject is encoded, bodies base64, attachments mixed', () => {
  assert.equal(encodeHeader('hello'), 'hello');
  assert.match(encodeHeader('שלום'), /^=\?UTF-8\?B\?/);
  const m = buildMime({ to: ['a@b.co'], subject: 'x', text: 't', html: '<p>h</p>', attachments: [{ fileName: 'a.pdf', mimeType: 'application/pdf', base64: 'AAAA' }], boundarySeed: 's' });
  assert.match(m, /multipart\/mixed; boundary="mix_s"/);
  assert.ok(m.includes(utf8Base64('<p>h</p>')));
  assert.throws(() => buildMime({ to: ['bad\r\nBcc: x@y.z'], subject: 's', text: '', html: '' }), /Not an email/);
  assert.throws(() => buildMime({ to: [], subject: 's', text: '', html: '' }), /No recipients/);
});

test('article link is read and summarized, then emailed', async () => {
  const { d, sent, calls } = deps();
  const r = await runShare({ text: 'https://example.com/a' }, d);
  assert.equal(r.status, 'sent');
  assert.equal(calls[0].provider, 'claude');
  assert.equal(calls[0].model, 'claude-sonnet-5-5');
  assert.equal(sent[0].subject, 'TL;DM: Page');
  assert.match(sent[0].html, /TL;DR:/);
});

test('non-article link goes as-is; read failure sends the link with a note', async () => {
  let { d, sent, calls } = deps({ readPage: async () => ({ isArticle: false }) });
  assert.equal((await runShare({ url: 'https://example.com/x' }, d)).status, 'sent_plain');
  assert.equal(calls.length, 0);
  ({ d, sent } = deps({ readPage: async () => { throw new Error('timeout'); } }));
  const r = await runShare({ url: 'https://example.com/x' }, d);
  assert.equal(r.status, 'sent_fallback');
  assert.match(sent[0].text, /Couldn't read the page: timeout/);
});

test('youtube needs gemini; claude-only sends the link with a note', async () => {
  let { d, calls } = deps();
  let r = await runShare({ url: 'https://youtu.be/abc' }, d);
  assert.equal(r.status, 'sent_plain');
  assert.match(r.note!, /Gemini/);
  ({ d, calls } = deps({ keys: { claude: 'k', gemini: 'g' } }));
  r = await runShare({ url: 'https://www.youtube.com/watch?v=abc' }, d);
  assert.equal(calls[0].provider, 'gemini');
  assert.equal(calls[0].attachment.kind, 'youtube');
});

test('pdf file is summarized and attached; images go as-is', async () => {
  let { d, sent, calls } = deps();
  let r = await runShare({ files: [{ path: 'file:///a.pdf', mimeType: 'application/pdf', fileName: 'a.pdf', size: 10 }] }, d);
  assert.equal(r.kind, 'pdf');
  assert.equal(calls[0].attachment.kind, 'pdf');
  assert.equal(sent[0].attachments.length, 1);
  ({ d, sent, calls } = deps());
  r = await runShare({ files: [{ path: 'file:///a.jpg', mimeType: 'image/jpeg', fileName: 'a.jpg' }] }, d);
  assert.equal(r.status, 'sent_plain');
  assert.equal(calls.length, 0);
});

test('short note sent as-is; long text summarized; no key → note; mail failure → failed', async () => {
  let { d, calls } = deps();
  assert.equal((await runShare({ text: 'buy milk' }, d)).status, 'sent_plain');
  assert.equal(calls.length, 0);
  ({ d, calls } = deps());
  assert.equal((await runShare({ text: LONG }, d)).status, 'sent');
  ({ d } = deps({ keys: {} }));
  assert.match((await runShare({ text: LONG }, d)).note!, /add an AI key/);
  ({ d } = deps({ sendMail: async () => { throw new Error('401'); } }));
  assert.equal((await runShare({ text: 'x' }, d)).status, 'failed');
  ({ d } = deps({ summarize: async () => { throw new Error('boom'); } }));
  assert.equal((await runShare({ text: LONG }, d)).status, 'sent_fallback');
});

test('provider choice falls back to the other key', () => {
  assert.equal(chooseProvider(prefs, { gemini: 'g' }), 'gemini');
  assert.equal(chooseProvider(prefs, {}), null);
});

test('ai: claude request shape and error mapping', async () => {
  let seen: any;
  const ok = async (url: any, init: any) => { seen = { url, init }; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'sum' }] }), { status: 200 }); };
  const out = await summarize({ provider: 'claude', apiKey: 'k', model: 'claude-haiku-5-5', style: 'bullets', length: 'short', language: 'auto', text: 'hi', fetchImpl: ok as any });
  assert.equal(out, 'sum');
  assert.equal(seen.init.headers['x-api-key'], 'k');
  const bad = async () => new Response('{}', { status: 401 });
  await assert.rejects(summarize({ provider: 'gemini', apiKey: 'k', model: 'm', style: 'bullets', length: 'short', language: 'auto', text: 'hi', fetchImpl: bad as any }), /rejected your API key/);
});

test('a link that is a PDF is summarized as a document', async () => {
  const { d, calls } = deps({ readPage: async () => ({ isArticle: false, pdfBase64: 'JVBERi0=' }) });
  const r = await runShare({ url: 'https://example.com/paper.pdf' }, d);
  assert.equal(r.kind, 'pdf');
  assert.equal(calls[0].attachment.kind, 'pdf');
});

test('PDFs and videos pick a provider that can read them', () => {
  const p = { ...prefs, provider: 'openai' as const };
  assert.equal(chooseProvider(p, { openai: 'o', claude: 'c' }), 'openai');
  assert.equal(chooseProvider(p, { openai: 'o', claude: 'c' }, 'pdf'), 'claude');
  assert.equal(chooseProvider(p, { openai: 'o', xai: 'x' }, 'pdf'), null);
  assert.equal(chooseProvider(p, { xai: 'x' }), 'xai');
  assert.equal(chooseProvider(p, { xai: 'x' }, 'youtube'), null);
});

test('OpenAI and Grok use Chat Completions with a bearer key', async () => {
  for (const [provider, host] of [['openai', 'api.openai.com'], ['xai', 'api.x.ai']] as const) {
    let seen: any;
    const ok = async (url: string, init: any) => {
      seen = { url, init, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: ' Short. ' } }] }) };
    };
    const out = await summarize({ provider, apiKey: 'k', model: 'm', style: 'bullets', length: 'short', language: 'auto', text: 'hi', fetchImpl: ok as any });
    assert.equal(out, 'Short.');
    assert.equal(seen.url, `https://${host}/v1/chat/completions`);
    assert.equal(seen.init.headers.authorization, 'Bearer k');
    assert.equal(seen.body.messages[0].role, 'system');
    assert.ok(provider === 'openai' ? seen.body.max_completion_tokens : seen.body.max_tokens);
  }
  const bad = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'no' } }) });
  await assert.rejects(summarize({ provider: 'xai', apiKey: 'k', model: 'm', style: 'bullets', length: 'short', language: 'auto', text: 'hi', fetchImpl: bad as any }), /Grok rejected your API key/);
  await assert.rejects(summarize({ provider: 'openai', apiKey: 'k', model: 'm', style: 'bullets', length: 'short', language: 'auto', attachment: { kind: 'pdf', data: 'x' }, fetchImpl: bad as any }), /can't read PDFs/);
});

test('runShare records how long each step took', async () => {
  const slow = (ms: number, v: any) => () => new Promise((r) => setTimeout(() => r(v), ms));
  const d: Deps = {
    prefs, keys: { claude: 'k' },
    readPage: slow(30, { isArticle: true, title: 'T', text: 'word '.repeat(400) }) as any,
    readFileBase64: async () => '',
    summarize: slow(20, 'Summary.') as any,
    sendMail: slow(10, undefined) as any,
  };
  const r = await runShare({ url: 'https://example.com/a' }, d);
  assert.equal(r.status, 'sent');
  assert.ok(r.timings!.page! >= 25 && r.timings!.ai! >= 15 && r.timings!.mail! >= 5, JSON.stringify(r.timings));
});

test('checkKey uses free model lists and maps a bad key', async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const ok = (async (url: string, init: { headers: Record<string, string> }) => { seen.push({ url, headers: init.headers }); return new Response('{}', { status: 200 }); }) as unknown as typeof fetch;
  assert.equal(await checkKey('gemini', ' AIza123 ', ok), null);
  assert.match(seen[0].url, /generativelanguage\.googleapis\.com\/v1beta\/models/);
  assert.equal(seen[0].headers['x-goog-api-key'], 'AIza123');
  assert.equal(await checkKey('claude', 'sk-ant', ok), null);
  assert.equal(seen[1].headers['x-api-key'], 'sk-ant');
  assert.equal(await checkKey('xai', 'xai-1', ok), null);
  assert.equal(seen[2].url, 'https://api.x.ai/v1/models');
  assert.equal(seen[2].headers.authorization, 'Bearer xai-1');
  const bad = (async () => new Response('{}', { status: 400 })) as unknown as typeof fetch;
  assert.match((await checkKey('gemini', 'nope', bad))!, /rejected that key/);
  assert.match((await checkKey('openai', '', ok))!, /Paste a key/);
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.match((await checkKey('openai', 'sk', down))!, /Couldn't reach OpenAI/);
});

test('excerpt cuts long text at a word and keeps short text whole', async () => {
  const { excerpt } = await import('../src/lib/pipeline.ts');
  assert.equal(excerpt(undefined), undefined);
  assert.equal(excerpt('  short text  '), 'short text');
  const e = excerpt('alpha beta gamma delta '.repeat(100), 50)!;
  assert.ok(e.length <= 51 && e.endsWith('…') && !e.includes('  '));
});

test('a non-article page is sent as-is with an excerpt of its text', async () => {
  const { d, sent } = deps({ readPage: async () => ({ isArticle: false, title: 'Repo', text: 'Install with npm. Then run the server.' }) });
  const r = await runShare({ url: 'https://example.com/repo' }, d);
  assert.equal(r.status, 'sent_plain');
  assert.match(sent[0].text, /Install with npm/);
});

test('readHtml pulls article text out of plain HTML without a WebView', async () => {
  const { readHtml } = await import('../src/lib/readHtml.ts');
  const para = '<p>' + 'This is a sentence about night trains in Europe, and why they are back. '.repeat(12) + '</p>';
  const page = readHtml(`<html lang="en"><head><title>Night trains</title></head><body><nav>menu</nav><article><h1>Night trains</h1>${para}${para}${para}</article></body></html>`);
  assert.equal(page.isArticle, true);
  assert.equal(page.lang, 'en');
  assert.match(page.text ?? '', /night trains in Europe/);
});

test('YouTube links of every shape become a watch URL for Gemini', async () => {
  const { youTubeWatchUrl } = await import('../src/shared/classify.js');
  const want = 'https://www.youtube.com/watch?v=djbJ8Gf8_30';
  assert.equal(youTubeWatchUrl('https://youtube.com/live/djbJ8Gf8_30?si=abc'), want);
  assert.equal(youTubeWatchUrl('https://youtu.be/djbJ8Gf8_30?si=abc'), want);
  assert.equal(youTubeWatchUrl('https://m.youtube.com/shorts/djbJ8Gf8_30'), want);
  assert.equal(youTubeWatchUrl('https://www.youtube.com/watch?v=djbJ8Gf8_30&t=5'), want);
  assert.equal(youTubeWatchUrl('https://example.com/x'), 'https://example.com/x');
});

test('the send animation labels a share by title, file, site or text', async () => {
  const { shareLabel } = await import('../src/lib/label.ts');
  assert.equal(shareLabel({ title: 'Night trains', url: 'https://x.com/a' }), 'Night trains');
  assert.equal(shareLabel({ url: 'https://www.nytimes.com/a/b' }), 'nytimes.com');
  assert.equal(shareLabel({ files: [{ path: '/x', mimeType: 'application/pdf', fileName: 'lease.pdf' }] }), 'lease.pdf');
  assert.equal(shareLabel({ text: '  hello there ' }), 'hello there');
});
