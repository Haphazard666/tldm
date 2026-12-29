// Calls Claude, Gemini, OpenAI or Grok (xAI) directly with the user's own key (no proxy).
// Non-streaming: the result goes into an email, nobody watches it type.
import { buildPrompt } from '../shared/prompt.js';

export type Provider = 'claude' | 'gemini' | 'openai' | 'xai';
export const PROVIDERS: Provider[] = ['claude', 'gemini', 'openai', 'xai'];
export const PROVIDER_NAME: Record<Provider, string> = { claude: 'Claude', gemini: 'Gemini', openai: 'OpenAI', xai: 'Grok' };
/** Providers that read PDFs natively. OpenAI and Grok get only page text. */
export const READS_PDF: Provider[] = ['claude', 'gemini'];
export type MediaFile = { mimeType: string; data: string };
export type Attachment =
  | { kind: 'pdf'; data: string }
  | { kind: 'youtube'; url: string }
  /** Pictures sent with the text (TikTok photo slides, a video's cover). */
  | { kind: 'images'; images: MediaFile[] }
  /** A short video file, Gemini only. */
  | { kind: 'video'; mimeType: string; data: string };
/** Picture types each provider takes. Gemini also reads HEIC. */
const IMAGE_TYPES: Record<Provider, RegExp> = {
  claude: /^image\/(jpeg|png|gif|webp)$/,
  openai: /^image\/(jpeg|png|gif|webp)$/,
  xai: /^image\/(jpeg|png)$/,
  gemini: /^image\/(jpeg|png|webp|heic|heif)$/,
};
export const imagesFor = (provider: Provider, images: MediaFile[]) => images.filter((i) => IMAGE_TYPES[provider].test(i.mimeType));
export type SummaryOptions = {
  provider: Provider;
  apiKey: string;
  model: string;
  style: string;
  length: string;
  language: string;
  text?: string;
  title?: string;
  url?: string;
  pageLang?: string;
  media?: 'pdf' | 'youtube' | 'tiktok';
  attachment?: Attachment;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
};

export const MODELS: Record<Provider, string[]> = {
  claude: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
  gemini: ['gemini-3.5-flash', 'gemini-3.1-flash-lite'],
  openai: ['gpt-6.1-terra', 'gpt-6-luna', 'gpt-6.2-sol'],
  xai: ['grok-4.7', 'grok-4.3'],
};

// OpenAI and xAI share the Chat Completions shape.
const CHAT_BASE: Record<'openai' | 'xai', string> = { openai: 'https://api.openai.com/v1', xai: 'https://api.x.ai/v1' };

// The Chrome extension calls Anthropic from a chrome-extension:// origin, which the API refuses
// without this opt-in. The app sends no Origin, so it changes nothing there.
const BROWSER_OK = { 'anthropic-dangerous-direct-browser-access': 'true' };

export class AiError extends Error {}

const MAX_INPUT_CHARS = 120_000;

export async function summarize(o: SummaryOptions): Promise<string> {
  const f = o.fetchImpl ?? fetch;
  let text = o.text ?? '';
  const truncated = text.length > MAX_INPUT_CHARS;
  if (truncated) text = text.slice(0, MAX_INPUT_CHARS);
  const p = buildPrompt({ text, title: o.title, url: o.url, style: o.style, length: o.length, language: o.language, pageLang: o.pageLang, truncated, media: o.media });
  if (o.provider === 'claude') {
    if (o.attachment?.kind === 'youtube' || o.attachment?.kind === 'video') throw new AiError('Claude cannot watch videos. Videos need a Gemini key.');
    const content = o.attachment?.kind === 'pdf'
      ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: o.attachment.data } }, { type: 'text', text: p.user }]
      : o.attachment?.kind === 'images'
        ? [...imagesFor('claude', o.attachment.images).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mimeType, data: i.data } })), { type: 'text', text: p.user }]
        : [{ type: 'text', text: p.user }];
    const res = await f('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: o.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': o.apiKey, 'anthropic-version': '2023-06-01', ...BROWSER_OK },
      body: JSON.stringify({ model: o.model, max_tokens: p.maxTokens, system: p.system, messages: [{ role: 'user', content }], output_config: { effort: 'low' } }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiError(describe('Claude', res.status, body?.error?.message));
    if (body.stop_reason === 'refusal') throw new AiError('The model declined to summarize this.');
    const out = (body.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim();
    if (!out) throw new AiError('Claude returned an empty summary.');
    return out;
  }
  if (o.provider === 'openai' || o.provider === 'xai') {
    const name = PROVIDER_NAME[o.provider];
    if (o.attachment && o.attachment.kind !== 'images') throw new AiError(`${name} can't read ${o.attachment.kind === 'pdf' ? 'PDFs' : 'videos'} here. Add a ${o.attachment.kind === 'pdf' ? 'Claude or Gemini' : 'Gemini'} key.`);
    const pics = o.attachment?.kind === 'images' ? imagesFor(o.provider, o.attachment.images) : [];
    const userContent = pics.length
      ? [...pics.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mimeType};base64,${i.data}` } })), { type: 'text', text: p.user }]
      : p.user;
    // Reasoning tokens count toward the cap, so leave headroom (as with Gemini).
    const cap = p.maxTokens * 4;
    const res = await f(`${CHAT_BASE[o.provider]}/chat/completions`, {
      method: 'POST',
      signal: o.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${o.apiKey}` },
      body: JSON.stringify({
        model: o.model,
        messages: [{ role: 'system', content: p.system }, { role: 'user', content: userContent }],
        ...(o.provider === 'openai' ? { max_completion_tokens: cap, reasoning_effort: 'low' } : { max_tokens: cap }),
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new AiError(describe(name, res.status, body?.error?.message ?? body?.error));
    const msg = body.choices?.[0]?.message;
    if (msg?.refusal) throw new AiError('The model declined to summarize this.');
    const out = String(msg?.content ?? '').trim();
    if (!out) throw new AiError(`${name} returned an empty summary.`);
    return out;
  }
  const parts = o.attachment?.kind === 'pdf'
    ? [{ inlineData: { mimeType: 'application/pdf', data: o.attachment.data } }, { text: p.user }]
    : o.attachment?.kind === 'youtube'
      ? [{ fileData: { fileUri: o.attachment.url } }, { text: p.user }]
      : o.attachment?.kind === 'video'
        ? [{ inlineData: { mimeType: o.attachment.mimeType, data: o.attachment.data } }, { text: p.user }]
        : o.attachment?.kind === 'images'
          ? [...imagesFor('gemini', o.attachment.images).map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } })), { text: p.user }]
          : [{ text: p.user }];
  const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(o.model)}:generateContent`, {
    method: 'POST',
    signal: o.signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: p.system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { maxOutputTokens: p.maxTokens * 4, thinkingConfig: { thinkingLevel: 'LOW' } },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiError(describe('Gemini', res.status, body?.error?.message));
  const out = (body.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('').trim();
  if (!out) throw new AiError('Gemini returned an empty summary.');
  return out;
}

function describe(name: string, status: number, detail?: unknown): string {
  if (status === 401 || status === 403) return `${name} rejected your API key. Check it in Settings.`;
  if (status === 404) return `That ${name} model is not available for your key.`;
  if (status === 429) return `${name} is rate limiting your key. Try again shortly.`;
  if (status === 529 || status === 503) return `${name} is overloaded. Try again shortly.`;
  return `${name} returned an error (${status})${typeof detail === 'string' && detail ? `: ${detail.slice(0, 120)}` : ''}.`;
}

/** Where to make a key, opened straight from the setup wizard. */
export const KEY_PAGE: Record<Provider, string> = {
  gemini: 'https://aistudio.google.com/apikey',
  claude: 'https://console.anthropic.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  xai: 'https://console.x.ai',
};

/** Checks a key with the provider's free model list. Returns null when it works, else a message. */
export async function checkKey(provider: Provider, key: string, fetchImpl?: typeof fetch): Promise<string | null> {
  const f = fetchImpl ?? fetch;
  const k = key.trim();
  if (!k) return 'Paste a key first.';
  const name = PROVIDER_NAME[provider];
  const req: [string, Record<string, string>] =
    provider === 'claude' ? ['https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': k, 'anthropic-version': '2023-06-01', ...BROWSER_OK }]
    : provider === 'gemini' ? ['https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': k }]
    : [`${CHAT_BASE[provider]}/models`, { authorization: `Bearer ${k}` }];
  try {
    const res = await f(req[0], { headers: req[1] });
    if (res.ok) return null;
    // Gemini answers a bad key with 400 API_KEY_INVALID.
    if (res.status === 400 || res.status === 401 || res.status === 403) return `${name} rejected that key. Make sure you copied the whole key.`;
    return describe(name, res.status);
  } catch {
    return `Couldn't reach ${name}. Check your connection and try again.`;
  }
}
