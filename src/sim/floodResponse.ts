/**
 * The flood answer (docs/depth/disasters.md, part 2). On Standard the warning days of a dam flood offer real preparation, each priced and each
 * changing a number the player can read on the gauge: a sandbag line (takes feet off the water over a floor, little against a torrent), the
 * stock and the herd moved to the bench (the cellar keeps its food, the animals do not drown), and where the family sleeps (the chance of being
 * swept). Cozy and Hardcore are unchanged. Pure; reads the saved warning-card records (no new state).
 */
import type { GameState } from './state';
import { fireDepthOn } from './fireResponse';
import type { FloodVariant } from './floodMath';
import { flowOf } from './floodMath';
import { floodLevel, type DamageLevel } from './structureDamage';

export type Sandbag = 'none' | 'house' | 'ring';
export type FloodMove = 'none' | 'stock' | 'herd';
export type FloodFamily = 'stay' | 'siren' | 'bench';

export const floodDepthOn = fireDepthOn;

const done = (s: Pick<GameState, 'disaster'>, id: string): string | undefined =>
  (s.disaster.fx?.physical as { cards?: Record<string, { done?: string }> } | undefined)?.cards?.[id]?.done;

export function sandbagOf(s: Pick<GameState, 'disaster'>): Sandbag { const d = done(s, 'f_line'); return d === 'house' || d === 'ring' ? d : 'none'; }
export function moveOf(s: Pick<GameState, 'disaster'>): FloodMove { const d = done(s, 'f_prep'); return d === 'herd' ? 'herd' : d === 'move' ? 'stock' : 'none'; }
export function familyOf(s: Pick<GameState, 'disaster'>): FloodFamily { const d = done(s, 'f_family'); return d === 'bench' || d === 'siren' ? d : 'stay'; }

/** Prices of the warning-days steps (dollars and hours). */
export const FLOOD_PREP = { move: 150, herd: 300, herdHours: 5, houseBags: 90, houseHours: 8, ringBags: 250, ringHours: 20, bench: 60 } as const;

/** Feet a sandbag line takes off the water over a floor: two feet of a still rise, less in moving water, little in a torrent. */
export function sandCut(s: Pick<GameState, 'disaster'>, home: boolean, variant: FloodVariant, depthFt: number, mode: Sandbag = sandbagOf(s)): number {
  if (!floodDepthOn(s) || mode === 'none' || (mode === 'house' && !home) || depthFt <= 0) return 0;
  const flow = flowOf(variant, depthFt);
  return 2 * (flow === 'still' ? 1 : flow === 'moving' ? 0.7 : 0.2);
}

/** The damage level a structure would take at this depth with this sandbag line (what the gauge and the hit both use). */
export function levelAt(s: Pick<GameState, 'disaster'>, variant: FloodVariant, depthFt: number, o: { home: boolean; anchored?: boolean; cellar?: boolean; mode?: Sandbag }): DamageLevel {
  const d = depthFt - sandCut(s, o.home, variant, depthFt, o.mode);
  return floodLevel(d, flowOf(variant, d), { anchored: o.anchored, cellar: o.cellar }) as DamageLevel;
}

/** The share of the herd lost to the water when the low ground floods (Standard): none when it was driven to the bench. */
export function herdLossShare(s: Pick<GameState, 'disaster'>, variant: FloodVariant): number {
  if (!floodDepthOn(s) || moveOf(s) === 'herd') return 0;
  return variant === 'levee_flood' ? 0.1 : 0.3;
}

/** The factor on the chance of being swept: where the family sleeps. */
export function sweptMult(s: Pick<GameState, 'disaster'>, prepared: boolean): number {
  if (!floodDepthOn(s)) return prepared ? 0.4 : 1;
  return (familyOf(s) === 'bench' ? 0.1 : familyOf(s) === 'siren' ? 0.4 : 1) * (prepared ? 0.8 : 1);
}

/** Drown a share of every kind of animal on the place (whole heads, rounded down); returns heads lost. */
export function loseHead(s: GameState, share: number): number {
  let n = 0;
  for (const a of ['goat', 'cow', 'pig', 'steer', 'rabbit', 'sheep'] as const) {
    const have = Math.floor(s.stock[a] ?? 0), gone = Math.floor(have * share);
    if (gone > 0) { (s.stock as unknown as Record<string, number>)[a] = have - gone; n += gone; }
  }
  return n;
}
