// Settings, keys and Recent in chrome.storage.local. Keys stay in this Chrome profile and go
// only to the AI provider the user picked; nothing syncs to Google.
import type { Keys, Prefs, Result } from '../../src/lib/pipeline.ts';
import { PROVIDERS } from '../../src/lib/ai.ts';

export type Settings = Prefs & { setupDone: boolean };
export const DEFAULTS: Settings = {
  recipients: [],
  subjectPrefix: 'TL;DM: ',
  provider: 'gemini',
  model: '',
  style: 'tldr_bullets',
  length: 'short',
  language: 'auto',
  emailTheme: 'dark',
  setupDone: false,
};

export type RecentItem = Result & { id: string; at: number };
export const MAX_RECENT = 50;

export async function loadSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...((settings as Partial<Settings>) ?? {}) };
}
export const saveSettings = (s: Settings) => chrome.storage.local.set({ settings: s });

export async function loadKeys(): Promise<Keys> {
  const { keys } = await chrome.storage.local.get('keys');
  const k = (keys ?? {}) as Keys;
  return Object.fromEntries(PROVIDERS.flatMap((p) => (k[p] ? [[p, k[p]]] : []))) as Keys;
}
export const saveKeys = (k: Keys) => chrome.storage.local.set({ keys: k });

export async function loadRecent(): Promise<RecentItem[]> {
  const { recent } = await chrome.storage.local.get('recent');
  return (recent as RecentItem[]) ?? [];
}
export async function addRecent(item: RecentItem) {
  await chrome.storage.local.set({ recent: [item, ...(await loadRecent())].slice(0, MAX_RECENT) });
}
export const clearRecent = () => chrome.storage.local.remove('recent');
