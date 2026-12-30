/**
 * What damage a building should LOOK like (GDS §8.1 damage states). Pure and look-only: it reads what the sim already records and writes nothing.
 *
 * Sources, all existing state (no save field is added):
 *   - the physical-shock record (`GameState.disaster.fx.physical.damage[id]`: level 1 to 3, hazard fire / flood / quake / wind / blast ..., game time)
 *   - the repair jobs on the structure (`Structure.fixes`: an open `roof` or `glass` fix, with its progress)
 *   - a retaining wall that let go (`Structure.slumpedAt`), a wreck (`Structure.lost`)
 *   - the raid's own breaks on a house (open raid damage plus a "poor" glass job: the crew got in)
 * The raid's soot and bullet pocks stay with `game/props/RaidDamageRenderer.ts`; this adds the other half (roof, doors, windows, water, slides) and the
 * repair stages, and is drawn by `game/props/structureDamage.ts`.
 *
 * Repair stages: while a job is open the damage shows (tarp, boards); while it is being worked the tarp shrinks and fresh pale patch boards grow;
 * once done the fresh patch stays (fading to weathered) for `PATCH_DAYS`, and a flood's waterline stain stays for `STAIN_DAYS`.
 */
import { isLegacyKind } from './legacyDefs';
import type { GameState, Structure } from './state';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { openDamage } from './raidDamage';

export const PATCH_DAYS = 150;
export const STAIN_DAYS = 400;
export const EMBER_DAYS = 6;

export type DoorLook = 'ok' | 'breached' | 'boarded';

export interface DamageLook {
  /** 0..1 soot up the walls (a fire reached it). */
  soot: number;
  /** The roof burned through: a charred hole with the rafters showing. */
  burnedRoof: boolean;
  /** 0..1 share of the damaged roof still under a blue tarp. */
  tarp: number;
  /** 0..1 share of the windows boarded up. */
  boarded: number;
  door: DoorLook;
  /** 0..1 fresh patch boards on the roof (a repair done or under way) and on the walls. */
  patchRoof: number;
  patchWall: number;
  /** Height of the flood waterline on the walls, world units above the floor (0 = none). */
  waterline: number;
  /** A landslide or fallen retaining wall: earth and stones piled against the back wall. */
  debris: boolean;
  /** Cracks in the walls (a quake). */
  cracks: boolean;
  /** 0..1 glowing embers in the burned roof (a fresh fire). */
  embers: number;
  /** The wreck of a building that was destroyed and not yet rebuilt. */
  wreck: 'none' | 'burned' | 'rubble';
}

export const NO_LOOK: DamageLook = { soot: 0, burnedRoof: false, tarp: 0, boarded: 0, door: 'ok', patchRoof: 0, patchWall: 0, waterline: 0, debris: false, cracks: false, embers: 0, wreck: 'none' };

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const WATER_H: Record<number, number> = { 1: 0.07, 2: 0.17, 3: 0.3 };

/** True when a look draws anything at all. */
export const isDamaged = (l: DamageLook): boolean =>
  l.soot > 0 || l.burnedRoof || l.tarp > 0 || l.boarded > 0 || l.door !== 'ok' || l.patchRoof > 0 || l.patchWall > 0 || l.waterline > 0 || l.debris || l.cracks || l.embers > 0 || l.wreck !== 'none';

/** A stable string for a look (a redraw key). */
export const lookKey = (l: DamageLook): string =>
  [Math.round(l.soot * 10), l.burnedRoof ? 1 : 0, Math.round(l.tarp * 10), Math.round(l.boarded * 10), l.door, Math.round(l.patchRoof * 10), Math.round(l.patchWall * 10), Math.round(l.waterline * 100), l.debris ? 1 : 0, l.cracks ? 1 : 0, Math.round(l.embers * 5), l.wreck].join(',');

type Rec = { level: number; hazard: string; t: number; dried?: boolean };

/** The physical-shock record of a structure, read without creating any state. */
function recOf(s: GameState, id: string): Rec | undefined {
  const p = (s.disaster.fx as Record<string, unknown> | undefined)?.physical as { damage?: Record<string, Rec> } | undefined;
  return p?.damage?.[id];
}

const progress = (f: { done: number; hours: number }): number => (f.hours > 0 ? clamp01(f.done / f.hours) : 1);

/** The look of one structure now. */
export function lookOf(s: GameState, st: Structure, rawOpen = openDamage(s)): DamageLook {
  const rec = recOf(s, st.id), now = s.clock.t;
  const fin = isFinished(st);
  const look: DamageLook = { ...NO_LOOK };
  const age = rec ? Math.max(0, now - Math.max(rec.t, st.finishedAt ?? rec.t)) : 0;
  const fire = rec?.hazard === 'fire' || rec?.hazard === 'blast';
  if (!fin && st.roofLost && isLegacyKind(st.kind)) return look;   // (its walls stand: the burned shell is drawn on the building itself, game/buildkit/legacyRuin.ts)
  if (st.lost && !fin) { look.wreck = fire ? 'burned' : 'rubble'; if (fire) look.embers = clamp01(1 - Math.max(0, now - (rec?.t ?? now)) / EMBER_DAYS); return look; }
  if (!fin) return look;

  const roofFix = (st.fixes ?? []).find(f => f.part === 'roof');
  const glassFix = (st.fixes ?? []).find(f => f.part === 'glass');
  const roofOpen = !!roofFix && roofFix.done < roofFix.hours, glassOpen = !!glassFix && glassFix.done < glassFix.hours;

  if (rec && fire) {
    look.soot = rec.level >= 3 ? 1 : rec.level === 2 ? 0.8 : 0.5;
    look.embers = clamp01(1 - Math.max(0, now - rec.t) / EMBER_DAYS) * (roofOpen ? 1 : 0.4);
    look.burnedRoof = roofOpen;
    if (roofFix && !roofOpen) look.patchRoof = clamp01(1 - age / PATCH_DAYS);
  } else if (roofFix && rec) {
    if (roofOpen) { const p = progress(roofFix); look.tarp = (roofFix.cond === 'poor' ? 1 : 0.62) * (1 - p * 0.85); look.patchRoof = p; }
    else look.patchRoof = clamp01(1 - age / PATCH_DAYS);
  }
  // a roof fix open on a fire-damaged roof: the burned patch shrinks as the patch boards go up
  if (rec && fire && roofOpen && roofFix) { const p = progress(roofFix); look.patchRoof = p; if (p > 0.5) look.burnedRoof = look.burnedRoof && p < 0.95; }

  if (glassFix && glassOpen) look.boarded = (glassFix.cond === 'poor' ? 0.75 : 0.34) * (1 - progress(glassFix) * 0.6);
  else if (glassFix && rec) look.patchWall = Math.max(look.patchWall, clamp01(1 - age / PATCH_DAYS));

  // a crew that got in: the door was forced (raid damage still open on the place and the windows broken badly)
  if ((isHome(st.kind) || st.kind === 'barn') && glassFix && glassFix.cond === 'poor' && glassOpen && rawOpen.some(d => d.kind === 'breach' || d.kind === 'gate' || d.kind === 'collapse' || d.kind === 'burn' || d.kind === 'pocks' || d.kind === 'scorch')) {
    look.door = progress(glassFix) > 0 ? 'boarded' : 'breached';
  }

  if (rec) {
    if (rec.hazard === 'flood' && age < STAIN_DAYS) look.waterline = WATER_H[rec.level] ?? 0.07;
    if (rec.hazard === 'quake') look.cracks = true;
    if (rec.level >= 2 && !fire && age < PATCH_DAYS) look.patchWall = Math.max(look.patchWall, clamp01(1 - age / PATCH_DAYS));
  }
  if (st.slumpedAt !== undefined) look.debris = true;
  return look;
}

/** Every structure that has something to show, by id. */
export function damageLooks(s: GameState): Map<string, DamageLook> {
  const out = new Map<string, DamageLook>();
  const open = openDamage(s);
  for (const st of s.structures) {
    if (st.unplaced) continue;
    const l = lookOf(s, st, open);
    if (isDamaged(l)) out.set(st.id, l);
  }
  return out;
}
