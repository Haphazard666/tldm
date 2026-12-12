// Every share joins a queue that is worked one item at a time, so sharing again while an
// email is still being made never gets dropped. The queue is saved on the phone, so items
// left over if Android kills the app are sent the next time TL;DM opens.
// While anything is queued a foreground service keeps the app alive ("Sending…").
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { moveToBack, notify, startSending, stopSending } from '../../modules/tldm-background';
import { useApp } from './AppState';
import { usePageReader } from './PageReader';
import { runShare, type Result, type Share } from '../lib/pipeline';
import { summarize } from '../lib/ai';
import { sendMail } from '../lib/gmail';
import { readFileBase64 } from '../lib/files';
import { DEMO, wait } from '../lib/demo';
import { shareLabel } from '../lib/label';

export type QueuedShare = { id: string; at: number; share: Share };
type Flash = { id: string; title: string; count: number };
type QueueState = { queue: QueuedShare[]; working: QueuedShare | null; last: Result | null; background: boolean; flash: Flash | null; flashDone: () => void };
const Ctx = createContext<QueueState>({ queue: [], working: null, last: null, background: false, flash: null, flashDone: () => {} });
export const useShareQueue = () => useContext(Ctx);

const STORE = 'queue';
const isEmpty = (s: Share) => !s.text && !s.url && !s.files?.length;


export function toShare(si: { text?: string | null; webUrl?: string | null; meta?: { title?: string } | null; files?: { path: string; mimeType: string; fileName: string; size?: number | null }[] | null }): Share {
  return { text: si.text, url: si.webUrl, title: si.meta?.title, files: si.files };
}

const sendingText = (n: number) => (n > 1 ? `Sending ${n} items to your inbox…` : 'Sending to your inbox…');

export function ShareQueueProvider({ children }: { children: ReactNode }) {
  const { ready, settings, keys, pushRecent } = useApp();
  const readPage = usePageReader();
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const [queue, setQueue] = useState<QueuedShare[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [working, setWorking] = useState<QueuedShare | null>(null);
  const [last, setLast] = useState<Result | null>(null);
  const [background, setBackground] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const flashDone = useCallback(() => { setFlash(null); moveToBack(); }, []);
  const busy = useRef(false);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // The worker reads the newest settings and keys, not the ones from when it started.
  const latest = useRef({ settings, keys });
  latest.current = { settings, keys };

  const save = useCallback((q: QueuedShare[]) => {
    AsyncStorage.setItem(STORE, JSON.stringify(q)).catch(() => null);
    return q;
  }, []);

  // Pick up anything left over from last time.
  useEffect(() => {
    AsyncStorage.getItem(STORE)
      .then((raw) => { if (raw) setQueue((q) => [...JSON.parse(raw), ...q]); })
      .catch(() => null)
      .finally(() => setLoaded(true));
  }, []);

  // A new share: take it, queue it, play the short send animation, then hand the phone back.
  useEffect(() => {
    if (!hasShareIntent) return;
    const share = toShare(shareIntent);
    resetShareIntent();
    if (isEmpty(share)) return;
    const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), share };
    setQueue((q) => save([...q, item]));
    const inService = startSending(sendingText(queueRef.current.length + 1));
    setBackground(inService);
    // Show the quick send animation, then get out of the way (flashDone moves the app back).
    if (inService) setFlash({ id: item.id, title: shareLabel(share), count: queueRef.current.length + 1 });
    else router.navigate('/share'); // no background service (not Android): show progress
  }, [hasShareIntent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Work the queue one item at a time.
  useEffect(() => {
    if (!ready || !loaded || busy.current || queue.length === 0) return;
    const item = queue[0];
    busy.current = true;
    setWorking(item);
    const inService = startSending(sendingText(queue.length));
    setBackground(inService);
    (async () => {
      const started = Date.now();
      const { settings: prefs, keys: k } = latest.current;
      let r: Result;
      try {
        if (DEMO) {
          // Demo build (store recordings): no account or key on the emulator, so fake a send.
          await wait(7000);
          r = { status: 'sent', kind: 'link', title: item.share.title || 'The quiet economics of night trains in Europe', url: item.share.url ?? undefined, timings: { page: 1400, ai: 2600, mail: 700 } };
        } else {
          r = await runShare(item.share, { prefs, keys: k, readPage, readFileBase64, summarize, sendMail });
        }
      } catch (e) {
        r = { status: 'failed', kind: 'unknown', title: item.share.title || item.share.url || 'Shared item', note: (e as Error).message };
      }
      r.timings = { ...r.timings, total: Date.now() - started };
      setLast(r);
      await pushRecent({ ...r, id: item.id, at: Date.now(), share: item.share });
      if (r.status === 'failed') notify('✕ TL;DM: not sent', `${r.title}. ${r.note ?? ''}`.trim());
      else if (r.status === 'sent_fallback') notify('! TL;DM: sent without summary', `${r.title}. ${r.note ?? ''}`.trim());
      else if (latest.current.settings.notifySent) notify(r.status === 'sent' ? '✓ TL;DM: sent' : '✓ TL;DM: sent as is', r.title, 'sent');
      const rest = queueRef.current.filter((x) => x.id !== item.id);
      if (rest.length === 0) stopSending();
      setQueue((q) => save(q.filter((x) => x.id !== item.id)));
      setWorking(null);
      busy.current = false;
    })();
  }, [ready, loaded, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Ctx.Provider value={{ queue, working, last, background, flash, flashDone }}>{children}</Ctx.Provider>;
}
