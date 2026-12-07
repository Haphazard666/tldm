// Demo build for store screenshots and screen recordings (EXPO_PUBLIC_DEMO=1, shots.yml only).
// No Google account or AI key exists on the CI emulator, so the setup wizard fakes Gmail, the
// clipboard, the key check and the test send, and fills Recent with realistic entries.
import type { RecentItem } from './store';

export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
export const DEMO_ACCOUNT = 'alex.reader@gmail.com';
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function demoRecent(now = Date.now()): RecentItem[] {
  const min = 60_000;
  const items: [string, RecentItem['status'], string, number, string?, RecentItem['timings']?][] = [
    ['Why your read-later list never gets read', 'sent', 'text', 1, undefined, { ai: 2100, mail: 640, total: 2900 }],
    ['The quiet economics of night trains in Europe', 'sent', 'link', 38, undefined, { page: 1400, ai: 2600, mail: 700, total: 4800 }],
    ['How a 1970s typeface ended up on every road sign', 'sent', 'youtube', 95, undefined, { ai: 6200, mail: 650, total: 7000 }],
    ['Annual report 2026 (PDF)', 'sent', 'pdf', 180, undefined, { ai: 5400, mail: 1200, total: 6900 }],
    ['Photo from the gallery', 'sent_plain', 'file', 260],
    ['A paywalled interview', 'sent_fallback', 'link', 1440, "Not summarized: the page didn't have enough text to summarize.", { page: 2300, mail: 600, total: 3000 }],
  ];
  return items.map(([title, status, kind, ago, note, timings], i) => ({ id: `demo${i}`, at: now - ago * min, share: null, title, status, kind, note, timings }));
}
