/**
 * meadowSeason — what color open grass takes through the year in each region (pure, no Three.js; terrain shader and ground-cover input).
 *
 * The global surface patch (seasonShader SURFACE) only recolors a GREEN-dominant surface, and had no fall term at all: the open meadow stood June green
 * under red October woods, and the khaki regions (Plains, Hill Country, Rust Belt) never passed its green test, so no season reached them. The
 * regional terrain therefore mixes its own meadow toward two tones, whatever its summer hue:
 *   flush  the green-up: from three weeks before the region's green-up day, fading into its summer color over the following three months;
 *   straw  the cure: rises with the turning leaves (never all the way: an October hayfield is olive-gold, still green in the hollows) and goes on to
 *          the dormant winter sward.
 */
import type { RegionKind } from '../terrain/regionalLandscape';
import type { SeasonClimate, SeasonParams } from './seasonState';

export type MeadowRgb = readonly [number, number, number];
export interface MeadowTones {
  /** Spring green (linear) and how much of the sward takes it at the height of the flush. */
  flush: MeadowRgb; flushK: number;
  /** Share of the spring green a naturally khaki sward keeps through the summer, so its July is a clear step from its cured October (default 0). */
  summerK?: number;
  /** Cured grass (linear), its share at peak fall color, and its share in the dormant winter. */
  straw: MeadowRgb; fallK: number; dormK: number;
}

const BASE: MeadowTones = { flush: [0.11, 0.165, 0.045], flushK: 0.45, straw: [0.205, 0.158, 0.056], fallK: 0.62, dormK: 0.8 };

/** Tones per region: tallgrass goes russet, the cool wet west side stays green through the fall rains, the desert barely moves. */
export function meadowTones(kind: RegionKind): MeadowTones {
  switch (kind) {
    case 'drumlin': return { ...BASE, fallK: 0.7 };
    case 'upper_midwest': return { ...BASE, flushK: 0.55, fallK: 0.72 };
    case 'rust_belt': return { ...BASE, flushK: 0.6, summerK: 0.3, straw: [0.2, 0.15, 0.058], fallK: 0.62 };
    case 'ozarks': return { ...BASE, fallK: 0.7 };
    case 'appalachia': return { ...BASE, flushK: 0.5, straw: [0.195, 0.15, 0.056], fallK: 0.66 };
    case 'north_woods': return { ...BASE, flushK: 0.45, straw: [0.2, 0.148, 0.06], fallK: 0.72 };
    case 'plains': case 'city': return { ...BASE, flush: [0.125, 0.165, 0.048], flushK: 0.62, summerK: 0.42, straw: [0.235, 0.148, 0.054], fallK: 0.66, dormK: 0.7 };   // (bluestem cures russet)
    case 'mountain': return { ...BASE, flushK: 0.3, straw: [0.24, 0.178, 0.072], fallK: 0.4, dormK: 0.6 };
    case 'hill_country': return { ...BASE, flush: [0.13, 0.17, 0.052], flushK: 0.62, straw: [0.25, 0.195, 0.095], fallK: 0.35, dormK: 0.75 };
    case 'sound': return { ...BASE, flushK: 0.35, fallK: 0.16, dormK: 0.5 };
    case 'desert': return { ...BASE, flush: [0.2, 0.2, 0.08], flushK: 0.22, straw: [0.33, 0.235, 0.12], fallK: 0.15, dormK: 0.2 };
    default: return { ...BASE, fallK: 0.4 };
  }
}

const ss = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The spring flush on a day of the year (0..1): full at the climate's green-up day, faded into the summer sward about ninety days on. */
export function springFlush(c: Pick<SeasonClimate, 'greenUp'>, doy: number): number {
  return ss(c.greenUp - 20, c.greenUp + 2, doy) * (1 - ss(c.greenUp + 40, c.greenUp + 95, doy));
}

/** Shares of the two tones for a day's (eased) season: a cured, dried or snowed-on sward does not flush, and nothing is both. */
export function meadowShares(t: MeadowTones, p: Pick<SeasonParams, 'fall' | 'dormant' | 'dry' | 'snow'>, c: Pick<SeasonClimate, 'greenUp'>, doy: number): { flush: number; straw: number } {
  const f = springFlush(c, doy) * (1 - Math.min(1, p.dormant)) * (1 - Math.min(1, p.snow));
  const live = (1 - Math.min(1, p.fall)) * (1 - Math.min(1, p.dormant)) * (1 - Math.min(1, p.snow)) * (1 - 0.6 * Math.min(1, p.dry));
  return { flush: Math.max(f * t.flushK, live * (t.summerK ?? 0)), straw: Math.max(p.fall * t.fallK, p.dormant * t.dormK) * (1 - f) };
}
