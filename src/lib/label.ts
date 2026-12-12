import type { Share } from './pipeline';
/** A short label for the envelope in the send animation. */
export function shareLabel(s: Share): string {
  if (s.title) return s.title;
  if (s.files?.length) return s.files[0].fileName || 'File';
  if (s.url) {
    try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch { return s.url; }
  }
  return (s.text ?? '').trim().slice(0, 60) || 'Your share';
}
