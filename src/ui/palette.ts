/**
 * Color palettes (View -> Colors). The default is the look the game shipped with; "Color-blind safe" swaps every
 * red / amber / green status color for a blue / yellow / orange set that stays apart under red-green and blue-yellow
 * color blindness (the Okabe-Ito family), in the HUD tones (status chips, dots, warnings) and in the terrain overlays
 * that used red / amber / green (Lanes, Fire). Shapes already travel with color (warn is a triangle, bad a cross),
 * so this only widens the color gap. Pure data and helpers; `applyPalette` writes the tone colors the HUD reads.
 */
import { T } from './hud/tokens';
import { TONE } from './hud/style';

export type PaletteId = 'default' | 'colorblind';
export const PALETTE_IDS: readonly PaletteId[] = ['default', 'colorblind'];
export const PALETTE_LABEL: Record<PaletteId, string> = { default: 'Colors: standard', colorblind: 'Colors: color-blind safe' };
export const PALETTE_TIP = 'Colors: the standard look, or a blue / yellow / orange set that color-blind players can tell apart (status chips, warnings, and the Lanes and Fire overlays)';

type RGB = [number, number, number];
export interface Palette {
  /** HUD tone colors (hex). `info` is the neutral dot. */
  tone: { good: string; warn: string; bad: string; info: string };
  /** The Fire overlay's rings (low / moderate / high risk). */
  fire: { low: number; moderate: number; high: number };
  /** The Lanes overlay washes (0..1 RGB): easy going, a scramble, a cliff, the creek ford. */
  lane: { easy: RGB; scramble: RGB; cliff: RGB; creek: RGB };
  /** Words for the legends, so the text matches the colors drawn. */
  words: { easy: string; scramble: string; cliff: string; creek: string; fireLow: string; fireMid: string; fireHigh: string };
}

export const PALETTES: Record<PaletteId, Palette> = {
  default: {
    tone: { good: '#a8d080', warn: '#f0c070', bad: '#ff9070', info: '#8fc0e8' },
    fire: { low: 0x40c060, moderate: 0xf0a020, high: 0xe03020 },
    lane: { easy: [0.25, 0.8, 0.35], scramble: [0.95, 0.75, 0.2], cliff: [0.9, 0.2, 0.15], creek: [0.2, 0.45, 0.95] },
    words: { easy: 'Green', scramble: 'Amber', cliff: 'Red', creek: 'Blue', fireLow: 'green', fireMid: 'amber', fireHigh: 'red' },
  },
  colorblind: {
    tone: { good: '#56b4e9', warn: '#f0e442', bad: '#ff8c42', info: '#c8c8c8' },
    fire: { low: 0x56b4e9, moderate: 0xf0e442, high: 0xd55e00 },
    lane: { easy: [0.34, 0.71, 0.91], scramble: [0.94, 0.89, 0.26], cliff: [0.84, 0.37, 0], creek: [0.8, 0.47, 0.65] },
    words: { easy: 'Light blue', scramble: 'Yellow', cliff: 'Orange', creek: 'Pink-purple', fireLow: 'light blue', fireMid: 'yellow', fireHigh: 'orange' },
  },
};

export const isPaletteId = (v: unknown): v is PaletteId => v === 'default' || v === 'colorblind';
/** The saved choice (cb.palette), else the default; anything unknown reads as the default. */
export function parsePalette(v: string | null | undefined): PaletteId { return isPaletteId(v) ? v : 'default'; }

let active: PaletteId = 'default';
export const activePalette = (): Palette => PALETTES[active];
export const activePaletteId = (): PaletteId => active;

/** Make `id` the live palette: the tone colors the HUD reads (style.ts TONE, tokens T.color) follow it. */
export function applyPalette(id: PaletteId): void {
  active = id;
  const t = PALETTES[id].tone;
  const tone = TONE as Record<string, string>, col = T.color as unknown as Record<string, string>;
  for (const k of ['good', 'warn', 'bad'] as const) tone[k] = t[k];
  for (const k of ['good', 'warn', 'bad', 'info'] as const) col[k] = t[k];
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('cb-a')) {
    for (const k of ['good', 'warn', 'bad', 'info'] as const) document.documentElement.style.setProperty(`--cb-color-${k}`, t[k]);
  }
}

// ---- checking the palette (used by the tests) ----
/** Machado et al. 2009, severity 1.0, applied to linear RGB. */
const SIM: Record<'protan' | 'deutan' | 'tritan', number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const toLin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export function hexRgb(h: string): RGB { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
/** CIE Lab of a (possibly color-blind-simulated) color. */
export function toLab(rgb: RGB, sim?: keyof typeof SIM): RGB {
  let [r, g, b] = rgb.map(toLin);
  if (sim) { const m = SIM[sim]; [r, g, b] = [clamp01(m[0][0] * r + m[0][1] * g + m[0][2] * b), clamp01(m[1][0] * r + m[1][1] * g + m[1][2] * b), clamp01(m[2][0] * r + m[2][1] * g + m[2][2] * b)]; }
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
/** How far apart two colors look to a viewer with the given vision (CIE76 delta E; 20 or more reads as clearly different). */
export function colorGap(a: string, b: string, sim?: keyof typeof SIM): number {
  const x = toLab(hexRgb(a), sim), y = toLab(hexRgb(b), sim);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
export const VISIONS = ['protan', 'deutan', 'tritan'] as const;
