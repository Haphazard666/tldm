import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BADGE, MENU, badgeTitle, isSendable, parseRecipients, recentLine, shareFor } from '../extension/src/status.ts';
import { classifyShare, normalizeShare } from '../src/shared/classify.js';

const manifest = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));

test('extension: toolbar click sends the open tab as a link', () => {
  const s = shareFor(undefined, {}, { url: 'https://example.com/a', title: 'A' });
  assert.deepEqual(s, { url: 'https://example.com/a', title: 'A' });
  assert.equal(classifyShare(normalizeShare(s as any)), 'link');
});

test('extension: right-click on a link sends that link, not the page', () => {
  const s = shareFor(MENU.link, { linkUrl: 'https://youtu.be/abc', pageUrl: 'https://example.com' }, { url: 'https://example.com' });
  assert.equal(s.url, 'https://youtu.be/abc');
  assert.equal(classifyShare(normalizeShare(s as any)), 'youtube');
});

test('extension: a selection is sent as text, titled with its page', () => {
  const s = shareFor(MENU.selection, { selectionText: 'x'.repeat(600) }, { url: 'https://e.com', title: 'Page' });
  assert.equal(s.url, undefined);
  assert.equal(s.title, 'Selection (from Page)');
  assert.equal(classifyShare(normalizeShare(s as any)), 'text');
});

test('extension: chrome:// and Web Store pages are not sendable', () => {
  assert.equal(isSendable('chrome://settings'), false);
  assert.equal(isSendable('https://chromewebstore.google.com/detail/x'), false);
  assert.equal(isSendable('https://example.com'), true);
  assert.equal(isSendable(undefined), false);
});

test('extension: every badge has its own symbol, and status never rides on colour alone', () => {
  const texts = Object.entries(BADGE).filter(([k]) => k !== 'sent_fallback').map(([, b]) => b.text);
  assert.equal(new Set(texts).size, texts.length);
  assert.match(badgeTitle({ status: 'failed', kind: 'link', title: 't', note: 'Email not sent: x' }), /not sent\nEmail not sent: x/);
  assert.deepEqual(recentLine({ status: 'sent_plain' }), { symbol: '!', word: 'Sent, no summary', tone: 'warn' });
  assert.equal(recentLine({ status: 'failed' }).symbol, '✕');
});

test('extension: recipients split on lines, commas and semicolons; bad ones are reported', () => {
  assert.deepEqual(parseRecipients('a@b.co\nc@d.io, a@b.co; nope'), { valid: ['a@b.co', 'c@d.io'], invalid: ['nope'] });
});

test('extension: manifest asks only for what it needs', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'contextMenus', 'identity', 'scripting', 'storage']);
  assert.ok(!manifest.host_permissions.some((h: string) => h.includes('*://*')), 'no blanket host access at install');
  assert.deepEqual(manifest.oauth2.scopes, ['https://www.googleapis.com/auth/gmail.send']);
});

test('extension: Claude calls opt in to browser access (the extension has a chrome-extension:// origin)', async () => {
  const { summarize, checkKey } = await import('../src/lib/ai.ts');
  const seen: Record<string, string>[] = [];
  const fetchImpl = (async (_u: string, init: any) => {
    seen.push(init.headers);
    return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }], data: [] }), { status: 200 });
  }) as typeof fetch;
  await summarize({ provider: 'claude', apiKey: 'k', model: 'claude-sonnet-5-5', style: 'tldr_bullets', length: 'short', language: 'auto', text: 'x', fetchImpl });
  await checkKey('claude', 'k', fetchImpl);
  assert.ok(seen.every((h) => h['anthropic-dangerous-direct-browser-access'] === 'true'));
});
