/**
 * The free yard line (docs/DECISIONS.md 2026-12-06 "Yard line"): on Standard the first fence round the house yard is a gift. The seller left the
 * posts and the wire; the family only has to hang the gate. It is nothing new: the same woven-wire run the "Lay out a starter compound" proposal and
 * the "Wall my property" planner already draw, laid finished and unbilled, once, while the place has no fence that stops a person. It is a real
 * run: it counts in the posture's barrier, the battle's climb time and the wildlife fence like any other, and the family upgrades it up the same
 * chain (woven wire, chain link, wrought iron ...), which replaces it. Never worse than no line (a run only ever adds to the barrier). Standard only:
 * Cozy has its own aids and Hardcore has none. Pure (tested).
 */
import { PERIMETER, type PerimeterKind } from './perimeter';
import { closeRingRect } from './closeRing';
import { layPropertyWall, planPropertyWall, regionFromRects, type PropertyGeometry, type WallPlan } from './propertyWall';
import { log } from './economy';
import type { GameState } from './state';

/** The gift: which fence, and whether it is on. */
export const YARD = { ON: true, KIND: 'woven_wire' as PerimeterKind } as const;

/** Standard only. */
export const yardLineOn = (s: Pick<GameState, 'disaster'>): boolean => YARD.ON && (s.disaster.difficulty ?? 'standard') === 'standard';

/** The place has no fence that stops a person yet (a split-rail line that stops no one does not count), so the first one is the gift. */
export const noFenceYet = (s: GameState): boolean => s.perimeter.every(r => PERIMETER[r.kind].blocks.people <= 0.1 || r.pts.length < 2);

/** Is the next yard line free? */
export const yardLineFree = (s: GameState): boolean => yardLineOn(s) && noFenceYet(s);

/** Lay a wall plan; when the gift is on and unspent every run of it stands finished and unbilled. Returns the runs laid. */
export function layYard(s: GameState, plan: WallPlan, geo: PropertyGeometry = {}): number {
  const free = yardLineFree(s), n0 = s.perimeter.length;
  const n = layPropertyWall(s, plan, geo);
  if (free) for (const r of s.perimeter.slice(n0)) giveRun(s, r);
  if (free && n) log(s, 'The seller left the posts and the wire: the yard fence stands.');
  return n;
}

function giveRun(s: GameState, r: GameState['perimeter'][number]): void {
  r.done = r.hours; r.supplied = true; r.finishedAt = s.clock.t; delete r.permitAt;
}

/** The plan the gift draws when nobody lays the starter compound: a closed ring round the homes (the close-ring rectangle), the road gate cut in. */
export function planYardLine(s: GameState, geo: PropertyGeometry = {}): WallPlan {
  return planPropertyWall(s, YARD.KIND, { ...geo, creekZ: undefined }, { region: regionFromRects([closeRingRect(s)]), garage: false, gate: true });
}

/** Claim the gift by hand (the Defense step, or a bot): null on success, else why not. */
export function claimYardLine(s: GameState, geo: PropertyGeometry = {}): string | null {
  if (!yardLineFree(s)) return 'the yard has a fence already';
  return layYard(s, planYardLine(s, geo), geo) > 0 ? null : 'no room for a line here';
}
