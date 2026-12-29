// Pure helpers (no chrome.*), so node:test can check them.
import type { Result, Share } from '../../src/lib/pipeline.ts';

/** Badge per outcome. Colour is never the only signal: each has its own symbol and a tooltip.
 *  Blue = sent, yellow = sent without a summary, vermillion = failed (brand status colours). */
export const BADGE: Record<Result['status'] | 'busy', { text: string; color: string; title: string }> = {
  busy: { text: '…', color: '#8B949E', title: 'TL;DM: sending…' },
  sent: { text: '✓', color: '#3D8FD6', title: 'TL;DM: sent with a summary' },
  sent_plain: { text: '!', color: '#E6B800', title: 'TL;DM: sent without a summary' },
  sent_fallback: { text: '!', color: '#E6B800', title: 'TL;DM: sent, but not summarized' },
  failed: { text: '✕', color: '#D55E00', title: 'TL;DM: not sent' },
};

export function badgeTitle(r: Result): string {
  const b = BADGE[r.status];
  return r.note ? `${b.title}\n${r.note}` : b.title;
}

export const MENU = { page: 'tldm-page', link: 'tldm-link', selection: 'tldm-selection' } as const;

/** What a click turns into for the shared pipeline. */
export function shareFor(
  menuId: string | undefined,
  info: { linkUrl?: string; selectionText?: string; pageUrl?: string },
  tab: { url?: string; title?: string } | undefined,
): Share {
  if (menuId === MENU.link && info.linkUrl) return { url: info.linkUrl };
  if (menuId === MENU.selection && info.selectionText) {
    const from = tab?.title ? ` (from ${tab.title})` : '';
    return { text: info.selectionText, title: `Selection${from}`.slice(0, 120) };
  }
  return { url: tab?.url ?? info.pageUrl ?? '', title: tab?.title ?? '' };
}

/** Pages Chrome never lets an extension read or send. */
export function isSendable(url: string | undefined): boolean {
  return !!url && /^https?:\/\//i.test(url) && !/^https:\/\/chrome\.google\.com\/webstore|^https:\/\/chromewebstore\.google\.com/i.test(url);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** One address per line (commas and semicolons also split). */
export function parseRecipients(raw: string): { valid: string[]; invalid: string[] } {
  const all = [...new Set(raw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))];
  return { valid: all.filter((a) => EMAIL.test(a)), invalid: all.filter((a) => !EMAIL.test(a)) };
}

/** A Recent row: symbol + word + tone, never colour alone. */
export function recentLine(r: Pick<Result, 'status'>): { symbol: string; word: string; tone: 'ok' | 'warn' | 'bad' } {
  if (r.status === 'sent') return { symbol: '✓', word: 'Sent', tone: 'ok' };
  if (r.status === 'failed') return { symbol: '✕', word: 'Not sent', tone: 'bad' };
  return { symbol: '!', word: 'Sent, no summary', tone: 'warn' };
}
