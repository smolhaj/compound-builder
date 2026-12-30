/**
 * ruinedWorld — the dead world OUTSIDE the domes: a view-layer look (no sim state, no save) that pushes the collapse's sky, ground and trees to a
 * planetary-disaster extreme while the domes' interiors stay green (the shared dome mask, season/domeMask.ts, keeps every outside effect off inside).
 *
 *   fallout   grey ash sky, a dim sun, dead grey-black trees, an orange glow on the horizon
 *   scorched  burnt black earth, charred stumps, smoke columns, a red sky
 *   iceage    frozen white land, a blizzard, snow-bound dead trees, a pale blue sky
 *   dust      a Mars-like ochre wasteland, a small pale sun, dust in the air
 *
 * It follows the real disaster where there is one (`ruinOf`: a nuclear hit, a reactor meltdown, a wildfire, runaway heat, an ice age, a drought, with the
 * look's own envelope as the strength) and QA can force one at full strength (`__cb.qa.ruin = 'fallout'`). Pure: tested by ruinedWorld.test.ts.
 */
import type { CollapseLook } from '../../sim/collapseLook';
import type { DisasterKind } from '../../sim/disaster';

export type RuinKind = 'fallout' | 'scorched' | 'iceage' | 'dust';
export const RUIN_KINDS: readonly RuinKind[] = ['fallout', 'scorched', 'iceage', 'dust'];
type RGB = [number, number, number];

export interface RuinSpec {
  /** Dead foliage and dead ground colour (linear 0..1). */
  tree: RGB; ground: RGB;
  /** How much of the mountains' snow cap goes (0..1). */
  snowKill: number;
  /** The ground-season bend (season/seasonState ClimateOverlay): dead = brown, bare crowns. */
  overlay: { scorch: number; snow: number; freeze: number; dead: number };
  /** The sky at full strength: fields of CollapseLook, taken as targets. */
  sky: Partial<CollapseLook>;
}

export const RUINS: Record<RuinKind, RuinSpec> = {
  fallout: {
    tree: [0.075, 0.059, 0.045], ground: [0.13, 0.125, 0.115], snowKill: 1, overlay: { scorch: 0.2, snow: 0, freeze: 0, dead: 1 },
    sky: { cloud: 1, fog: 0.38, haze: 0.8, ash: 0.55, ashColor: [0.5, 0.49, 0.47], ashCover: 0.7, dim: 0.5, skyTint: [0.42, 0.40, 0.36], skyAmt: 0.92, cast: [1.03, 1.0, 0.96], sat: 0.6, contrast: -0.04,
      fireGlow: 0.95, smoke: 0.55, townGlow: 0, nightGlow: [0.07, 0.032, 0.012], nightLift: 0.7, sunLower: 0.25 },
  },
  scorched: {
    tree: [0.032, 0.026, 0.022], ground: [0.058, 0.047, 0.040], snowKill: 1, overlay: { scorch: 1, snow: 0, freeze: 0, dead: 1 },
    sky: { cloud: 0.55, fog: 0.22, haze: 0.75, ash: 0.35, ashColor: [0.30, 0.22, 0.18], ashCover: 0.5, dim: 0.5, skyTint: [0.78, 0.20, 0.07], skyAmt: 0.9, cast: [1.04, 0.96, 0.9], sat: 0.95, contrast: 0.02,
      fireGlow: 1, smoke: 1, townGlow: 0, nightGlow: [0.09, 0.025, 0.006], nightLift: 1, sunScale: 1.15 },
  },
  iceage: {
    tree: [0.62, 0.68, 0.74], ground: [0.74, 0.79, 0.86], snowKill: 0, overlay: { scorch: 0, snow: 1, freeze: 1, dead: 1 },
    sky: { cloud: 0.95, fog: 0.42, haze: 0.7, ash: 0.75, ashColor: [0.92, 0.95, 1.0], ashCover: 0, dim: 0.68, skyTint: [0.58, 0.68, 0.82], skyAmt: 0.75, cast: [0.97, 1.0, 1.04], sat: 0.6, contrast: 0.02,
      fireGlow: 0, smoke: 0, townGlow: 0, nightGlow: [0.012, 0.03, 0.06], nightLift: 0.35, aurora: 0.8, sunScale: 0.85, snowCover: 1, freeze: 1 },
  },
  dust: {
    tree: [0.20, 0.12, 0.07], ground: [0.42, 0.22, 0.10], snowKill: 1, overlay: { scorch: 1, snow: 0, freeze: 0, dead: 1 },
    sky: { cloud: 0.25, fog: 0.4, haze: 0.9, ash: 0.6, ashColor: [0.66, 0.40, 0.22], ashCover: 0.3, dim: 0.8, skyTint: [0.82, 0.48, 0.24], skyAmt: 0.85, cast: [1.06, 0.98, 0.88], sat: 0.85, contrast: 0.05,
      fireGlow: 0.1, smoke: 0, townGlow: 0, nightGlow: [0.05, 0.02, 0.01], nightLift: 0.6, sunScale: 0.7, scorch: 1 },
  },
};

export interface Ruin { kind: RuinKind; amt: number }
const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: readonly number[], b: readonly number[], t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const OF_DISASTER: Partial<Record<DisasterKind, RuinKind>> = { nuclear: 'fallout', reactor_meltdown: 'fallout', wildfire: 'scorched', runaway_heat: 'scorched', ice_age: 'iceage', drought: 'dust' };

/** The ruin the disaster now running makes of the world (strength = the collapse look's envelope, only from the impact on), or what QA forces at full strength. */
export function ruinOf(kind: DisasterKind | null | undefined, look: Pick<CollapseLook, 'k' | 'stage'>, force?: RuinKind | null): Ruin | null {
  if (force && RUINS[force]) return { kind: force, amt: 1 };
  const r = kind ? OF_DISASTER[kind] : undefined;
  if (!r || look.stage === 'none' || look.stage === 'warning') return null;
  const amt = clamp01(look.k);
  return amt > 0.01 ? { kind: r, amt } : null;
}

/** The look with the ruin's sky pulled in by `amt` (a new object; the input is untouched). */
export function applyRuinSky(look: CollapseLook, ruin: Ruin | null): CollapseLook {
  if (!ruin || ruin.amt <= 0) return look;
  const t = ruin.amt, sky = RUINS[ruin.kind].sky, out: CollapseLook = { ...look, stage: look.stage === 'none' ? 'survival' : look.stage, k: Math.max(look.k, t) };
  const o = out as unknown as Record<string, unknown>, l = look as unknown as Record<string, unknown>;
  for (const [key, v] of Object.entries(sky)) {
    const cur = l[key];
    if (typeof v === 'number' && typeof cur === 'number') o[key] = key === 'dim' ? mix(cur, Math.min(cur, v), t) : mix(cur, v, t);
    else if (Array.isArray(v) && Array.isArray(cur)) o[key] = mix3(cur as number[], v as number[], t);
  }
  out.skyNight = false;
  return out;
}

/** A wildfire's own black: the land its line has been over is burned to the full from the first day of the warning, whatever the sky has come to (`fireMask` keeps it behind the line). */
export function scorchBehind(ruin: Ruin | null, front: { level: number }): Ruin | null {
  return front.level > 0.02 ? { kind: 'scorched', amt: 1 } : ruin;
}

/** Shader uniforms for the dead foliage and ground (rgb + amount) and the snow kill. */
export function ruinUniforms(ruin: Ruin | null): { tree: [number, number, number, number]; ground: [number, number, number, number]; snowKill: number } {
  if (!ruin) return { tree: [0, 0, 0, 0], ground: [0, 0, 0, 0], snowKill: 0 };
  const s = RUINS[ruin.kind], a = clamp01(ruin.amt);
  return { tree: [...s.tree, a], ground: [...s.ground, a * 0.95], snowKill: s.snowKill * a };
}

/** The ground-season bend for the ruin, taken with the larger of it and the collapse look's own. */
export function ruinOverlay(ruin: Ruin | null): { scorch: number; snow: number; freeze: number; dead: number } {
  if (!ruin) return { scorch: 0, snow: 0, freeze: 0, dead: 0 };
  const o = RUINS[ruin.kind].overlay, a = clamp01(ruin.amt);
  return { scorch: o.scorch * a, snow: o.snow * a, freeze: o.freeze * a, dead: o.dead * a };
}
