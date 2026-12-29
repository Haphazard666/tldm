import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTikTok, vttToText, sniffImage, readTikTok, tiktokTitle, isTikTok, type TikTok } from '../src/lib/tiktok.ts';
import { runShare, type Deps, type Prefs } from '../src/lib/pipeline.ts';
import { summarize } from '../src/lib/ai.ts';

const page = (item: object) => `<html><head></head><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } } })}</script></body></html>`;
const PHOTO = { id: '1', desc: 'Five tips for sleep #sleep #fyp', author: { uniqueId: 'doc.sleep' }, imagePost: { title: 'Sleep better', images: [
  { imageURL: { urlList: ['https://p16.tiktokcdn.com/a~tplv-photomode-image.heic', 'https://p16.tiktokcdn.com/a~tplv-photomode-image.jpeg'] } },
  { imageURL: { urlList: ['https://p16.tiktokcdn.com/b.jpeg'] } },
] }, video: { cover: 'https://p16.tiktokcdn.com/cover.jpeg' } };
const VIDEO = { id: '2', desc: 'How rockets land', author: { uniqueId: 'space' }, video: { duration: 42, playAddr: 'https://v16.tiktok.com/v.mp4', cover: 'https://p16.tiktokcdn.com/c.jpeg',
  subtitleInfos: [{ LanguageCodeName: 'eng-US', Url: 'https://v16.tiktok.com/s.vtt', Format: 'webvtt', Source: 'ASR' }] } };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

test('tiktok: hosts', () => {
  assert.ok(isTikTok('https://vm.tiktok.com/ZGdVAqM1E/'));
  assert.ok(isTikTok('https://www.tiktok.com/@a/video/1'));
  assert.ok(!isTikTok('https://nottiktok.com/x'));
});

test('tiktok: photo post parsed, JPEG picked over HEIC', () => {
  const p = parseTikTok(page(PHOTO), 'https://www.tiktok.com/@doc.sleep/photo/1')!;
  assert.equal(p.type, 'photo');
  assert.deepEqual(p.imageUrls, ['https://p16.tiktokcdn.com/a~tplv-photomode-image.jpeg', 'https://p16.tiktokcdn.com/b.jpeg']);
  assert.equal(p.caption, 'Sleep better\nFive tips for sleep #sleep #fyp');
  assert.equal(p.author, 'doc.sleep');
  assert.equal(tiktokTitle(p), '@doc.sleep: Sleep better');
});

test('tiktok: phone-site key (webapp.reflow.video.detail) is read too', () => {
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.app-context': {}, 'webapp.reflow.video.detail': { statusCode: 0, itemInfo: { itemStruct: { ...PHOTO, video: { playAddr: '', duration: 0, subtitleInfos: [] } } } } } })}</script>`;
  const p = parseTikTok(html, 'u')!;
  assert.equal(p.type, 'photo');
  assert.equal(p.imageUrls.length, 2);
});

test('tiktok: video post parsed with captions; bare page gives null', () => {
  const p = parseTikTok(page(VIDEO), 'u')!;
  assert.equal(p.type, 'video');
  assert.equal(p.videoUrl, 'https://v16.tiktok.com/v.mp4');
  assert.equal(p.subtitles[0].asr, true);
  assert.equal(parseTikTok('<html>nothing</html>', 'u'), null);
});

test('tiktok: vtt to text and image sniffing', () => {
  assert.equal(vttToText('WEBVTT\n\n1\n00:00.000 --> 00:01.000\nHello <b>there</b>\n\n2\n00:01.000 --> 00:02.000\nHello there\n\n00:02.000 --> 00:03.000\nrockets land'), 'Hello there rockets land');
  assert.equal(sniffImage(JPEG), 'image/jpeg');
  assert.equal(sniffImage(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])), 'image/heic');
});

function fakeFetch(routes: Record<string, () => Response>) {
  const seen: string[] = [];
  const f = (async (url: string) => {
    seen.push(url);
    const r = routes[url];
    return r ? r() : new Response('nope', { status: 404 });
  }) as unknown as typeof fetch;
  return { f, seen };
}

test('tiktok: readTikTok downloads slides; video only when asked, else captions + cover', async () => {
  const photo = fakeFetch({
    'https://vm.tiktok.com/x/': () => new Response(page(PHOTO)),
    'https://p16.tiktokcdn.com/a~tplv-photomode-image.jpeg': () => new Response(JPEG),
    'https://p16.tiktokcdn.com/b.jpeg': () => new Response(JPEG),
  });
  const p = await readTikTok('https://vm.tiktok.com/x/', { video: false, fetchImpl: photo.f });
  assert.equal(p.images.length, 2);
  assert.equal(p.images[0].mimeType, 'image/jpeg');

  const routes = {
    'https://vm.tiktok.com/y/': () => new Response(page(VIDEO)),
    'https://v16.tiktok.com/v.mp4': () => new Response(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70])),
    'https://v16.tiktok.com/s.vtt': () => new Response('WEBVTT\n\n00:00.000 --> 00:01.000\nfirst stage comes back'),
    'https://p16.tiktokcdn.com/c.jpeg': () => new Response(JPEG),
  };
  const noVid = fakeFetch(routes);
  const v1 = await readTikTok('https://vm.tiktok.com/y/', { video: false, fetchImpl: noVid.f });
  assert.equal(v1.video, undefined);
  assert.equal(v1.transcript, 'first stage comes back');
  assert.equal(v1.images.length, 1);
  assert.ok(!noVid.seen.includes('https://v16.tiktok.com/v.mp4'));
  const vid = fakeFetch(routes);
  const v2 = await readTikTok('https://vm.tiktok.com/y/', { video: true, fetchImpl: vid.f });
  assert.equal(v2.video?.mimeType, 'video/mp4');
});

const prefs: Prefs = { recipients: ['me@example.com'], subjectPrefix: '', provider: 'claude', model: '', style: 'tldr_bullets', length: 'short', language: 'auto', emailTheme: 'dark' };
const img = { mimeType: 'image/jpeg', data: '/9j/' };
const tt = (over: Partial<TikTok>): TikTok => ({ url: 'https://www.tiktok.com/@a/photo/1', type: 'photo', caption: 'Sleep tips', author: 'a', imageUrls: [], subtitles: [], images: [], problems: [], ...over });
function deps(keys: Deps['keys'], t: TikTok) {
  const calls: any[] = [];
  const asked: any[] = [];
  const sent: any[] = [];
  const d: Deps = {
    prefs, keys,
    readPage: async () => { throw new Error('should not read as a page'); },
    readFileBase64: async () => '',
    readTikTok: async (_u, o) => { asked.push(o); return t; },
    summarize: async (o) => { calls.push(o); return '**TL;DR:** ok'; },
    sendMail: async (m) => { sent.push(m); },
  };
  return { d, calls, asked, sent };
}

test('pipeline: TikTok slides go to the AI as images', async () => {
  const { d, calls, asked, sent } = deps({ claude: 'k' }, tt({ images: [img, img] }));
  const r = await runShare({ text: 'Check this https://vm.tiktok.com/ZGdVAqM1E/' }, d);
  assert.equal(r.kind, 'tiktok');
  assert.equal(r.status, 'sent');
  assert.deepEqual(asked[0], { video: false });
  assert.equal(calls[0].media, 'tiktok');
  assert.equal(calls[0].attachment.kind, 'images');
  assert.equal(calls[0].attachment.images.length, 2);
  assert.match(calls[0].text, /Caption: Sleep tips/);
  assert.equal(sent[0].subject, '@a: Sleep tips');
});

test('pipeline: TikTok video goes to Gemini as video when there is a Gemini key', async () => {
  const { d, calls, asked } = deps({ claude: 'k', gemini: 'g' }, tt({ type: 'video', video: { mimeType: 'video/mp4', data: 'AAAA' } }));
  const r = await runShare({ url: 'https://www.tiktok.com/@a/video/2' }, d);
  assert.equal(r.status, 'sent');
  assert.deepEqual(asked[0], { video: true });
  assert.equal(calls[0].provider, 'gemini');
  assert.equal(calls[0].attachment.kind, 'video');
});

test('pipeline: TikTok video without Gemini is summarized from its captions, with a note', async () => {
  const { d, calls } = deps({ claude: 'k' }, tt({ type: 'video', transcript: 'first stage comes back', images: [img] }));
  const r = await runShare({ url: 'https://www.tiktok.com/@a/video/2' }, d);
  assert.equal(r.status, 'sent');
  assert.match(calls[0].text, /Transcript of the video:\nfirst stage comes back/);
  assert.match(r.note!, /Gemini/);
});

test('pipeline: TikTok video with nothing to read is sent with its caption', async () => {
  const { d, calls, sent } = deps({ claude: 'k' }, tt({ type: 'video' }));
  const r = await runShare({ url: 'https://www.tiktok.com/@a/video/2' }, d);
  assert.equal(r.status, 'sent_plain');
  assert.equal(calls.length, 0);
  assert.match(r.note!, /no captions/);
  assert.match(sent[0].text, /Sleep tips/);
});

function capture() {
  const bodies: any[] = [];
  const f = (async (url: string, init: any) => {
    bodies.push({ url, body: JSON.parse(init.body) });
    const out = url.includes('anthropic') ? { content: [{ type: 'text', text: 'ok' }] }
      : url.includes('googleapis') ? { candidates: [{ content: { parts: [{ text: 'ok' }] } }] }
      : { choices: [{ message: { content: 'ok' } }] };
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, bodies };
}
const base = { apiKey: 'k', style: 'tldr_bullets', length: 'short', language: 'auto', text: 'Caption: x', media: 'tiktok' as const };
const pics = { kind: 'images' as const, images: [img, { mimeType: 'image/heic', data: 'AAAA' }] };

test('ai: images reach each provider in its own shape (HEIC only for Gemini)', async () => {
  const c = capture();
  await summarize({ ...base, provider: 'claude', model: 'claude-sonnet-5-5', attachment: pics, fetchImpl: c.f });
  await summarize({ ...base, provider: 'openai', model: 'gpt-6.1-terra', attachment: pics, fetchImpl: c.f });
  await summarize({ ...base, provider: 'gemini', model: 'gemini-3.5-flash', attachment: pics, fetchImpl: c.f });
  await summarize({ ...base, provider: 'gemini', model: 'gemini-3.5-flash', attachment: { kind: 'video', mimeType: 'video/mp4', data: 'AAAA' }, fetchImpl: c.f });
  const cl = c.bodies[0].body.messages[0].content;
  assert.equal(cl.length, 2);
  assert.equal(cl[0].type, 'image');
  assert.match(cl[1].text, /<post>/);
  const oa = c.bodies[1].body.messages[1].content;
  assert.equal(oa[0].image_url.url, 'data:image/jpeg;base64,/9j/');
  assert.equal(oa.length, 2);
  assert.equal(c.bodies[2].body.contents[0].parts.length, 3);
  assert.equal(c.bodies[3].body.contents[0].parts[0].inlineData.mimeType, 'video/mp4');
  assert.match(c.bodies[0].body.system, /TikTok post/);
  await assert.rejects(summarize({ ...base, provider: 'claude', model: 'claude-sonnet-5-5', attachment: { kind: 'video', mimeType: 'video/mp4', data: 'A' }, fetchImpl: c.f }), /Gemini/);
});
