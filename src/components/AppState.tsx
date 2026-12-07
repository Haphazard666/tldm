// One place for settings, keys, Gmail account and the Recent list, shared by every screen.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { DEFAULTS, loadKeys, loadRecent, loadSettings, saveKey, saveSettings, addRecent, clearRecent, type RecentItem, type Settings } from '../lib/store';
import { configureGoogle, currentAccount } from '../lib/gmail';
import type { Keys } from '../lib/pipeline';
import type { Provider } from '../lib/ai';
import { DARK, LIGHT, type Palette } from './theme';

type State = {
  ready: boolean;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  keys: Keys;
  setKey: (p: Provider, v: string) => Promise<void>;
  account: string | null;
  setAccount: (a: string | null) => void;
  recent: RecentItem[];
  pushRecent: (r: RecentItem) => Promise<void>;
  clearAllRecent: () => Promise<void>;
  colors: Palette;
};
const Ctx = createContext<State | null>(null);
export const useApp = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('AppStateProvider missing');
  return s;
};

export function AppStateProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [keys, setKeys] = useState<Keys>({});
  const [account, setAccount] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentItem[]>([]);

  useEffect(() => {
    configureGoogle();
    (async () => {
      const [s, k, r] = await Promise.all([loadSettings(), loadKeys(), loadRecent()]);
      setSettings(s);
      setKeys(k);
      setRecent(r);
      setReady(true);
      setAccount(await currentAccount().catch(() => null));
    })();
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);
  const setKey = useCallback(async (p: Provider, v: string) => {
    await saveKey(p, v);
    setKeys(await loadKeys());
  }, []);
  const pushRecent = useCallback(async (r: RecentItem) => setRecent(await addRecent(r)), []);
  const clearAllRecent = useCallback(async () => { await clearRecent(); setRecent([]); }, []);

  const dark = settings.appTheme === 'dark' || (settings.appTheme === 'auto' && scheme !== 'light');
  return (
    <Ctx.Provider value={{ ready, settings, update, keys, setKey, account, setAccount, recent, pushRecent, clearAllRecent, colors: dark ? DARK : LIGHT }}>
      {children}
    </Ctx.Provider>
  );
}
