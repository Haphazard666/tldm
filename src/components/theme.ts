// Haphazard brand tokens for TL;DM. Phosphor is the brand colour only; status uses the
// colour-blind-safe set (blue ✓, yellow !, vermillion ✕), always with its symbol.
export type Palette = {
  bg: string; card: string; field: string; fg: string; muted: string; line: string; lineStrong: string;
  brand: string; brandDim: string; void: string; ok: string; warn: string; bad: string; dark: boolean;
};
export const DARK: Palette = {
  bg: '#0A0C12', card: '#12151C', field: '#050807', fg: '#E6EAEE', muted: '#8B949E', line: 'rgba(127,127,127,0.18)', lineStrong: 'rgba(127,127,127,0.38)',
  brand: '#3DFF6E', brandDim: '#1E8F3E', void: '#050807', ok: '#3D8FD6', warn: '#E6B800', bad: '#D55E00', dark: true,
};
export const LIGHT: Palette = {
  bg: '#F3F5F7', card: '#FFFFFF', field: '#FFFFFF', fg: '#1F2328', muted: '#59636E', line: 'rgba(31,35,40,0.12)', lineStrong: 'rgba(31,35,40,0.28)',
  brand: '#3DFF6E', brandDim: '#1A7F37', void: '#050807', ok: '#1F6FB2', warn: '#8A6D00', bad: '#B34700', dark: false,
};
export const MONO = 'monospace';
export const STATUS = {
  sent: { sym: '✓', label: 'Sent with summary', tone: 'ok' },
  sent_plain: { sym: '✓', label: 'Sent as-is', tone: 'ok' },
  sent_fallback: { sym: '!', label: 'Sent without summary', tone: 'warn' },
  failed: { sym: '✕', label: 'Not sent', tone: 'bad' },
} as const;
