// Settings, keys and the Recent list. Keys live in the Android Keystore (expo-secure-store);
// everything else in AsyncStorage on the phone. Nothing leaves the phone except to the
// AI provider the user picked and their own Gmail.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Keys, Prefs, Result } from './pipeline';
import type { Provider } from './ai';

export type AppTheme = 'auto' | 'dark' | 'light';
export type Settings = Prefs & { appTheme: AppTheme };

export const DEFAULTS: Settings = {
  recipients: [],
  subjectPrefix: 'TL;DM: ',
  provider: 'claude',
  model: '',
  style: 'tldr_bullets',
  length: 'short',
  language: 'auto',
  emailTheme: 'dark',
  appTheme: 'auto',
};

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem('settings');
  return { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
}
export const saveSettings = (s: Settings) => AsyncStorage.setItem('settings', JSON.stringify(s));

const keyName = (p: Provider) => `key_${p}`;
export async function loadKeys(): Promise<Keys> {
  const [claude, gemini] = await Promise.all([SecureStore.getItemAsync(keyName('claude')), SecureStore.getItemAsync(keyName('gemini'))]);
  return { ...(claude ? { claude } : {}), ...(gemini ? { gemini } : {}) };
}
export async function saveKey(p: Provider, value: string) {
  const v = value.trim();
  if (v) await SecureStore.setItemAsync(keyName(p), v);
  else await SecureStore.deleteItemAsync(keyName(p));
}

export type RecentItem = Result & { id: string; at: number; share: unknown };
const MAX_RECENT = 50;
export async function loadRecent(): Promise<RecentItem[]> {
  const raw = await AsyncStorage.getItem('recent');
  return raw ? JSON.parse(raw) : [];
}
export async function addRecent(item: RecentItem) {
  const list = [item, ...(await loadRecent()).filter((r) => r.id !== item.id)].slice(0, MAX_RECENT);
  await AsyncStorage.setItem('recent', JSON.stringify(list));
  return list;
}
