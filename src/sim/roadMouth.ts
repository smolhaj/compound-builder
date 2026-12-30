/**
 * Does the way in meet the county road? (docs/DECISIONS.md, "Roads meet at the mouth".) At the mouth of the drive, and of a corner lot's second
 * drive, the road's surface and the drive's must be at one level, the drive must leave at a grade a truck takes, and no bridge (its deck, its
 * abutments, its rails) may stand over or across it. Pure: the sweep over the regions, the layouts and the lots reads it, and so does a QA script.
 */
import { countyRoad } from '../game/region/countyRoad';
import { onGap } from './countyCrossings';
import { countyDeckY, countyGapsFor, parcelFor, roadPlanFor } from './roadState';
import { ROAD_STYLE } from './roadStyle';
import { sidePlanFor, type SecondGate } from './sideRoad';
import { creekDist } from './creekLine';
import { mouthGrade, roadBedOf, type RoadPlan } from './roadPlan';
import type { ParcelTerrain } from '../game/parcel/parcelTerrain';
import type { Site } from './site';

export interface MouthReport {
  /** Where the drive leaves the road, and the road's z there. */
  x: number; z: number;
  /** The road's surface less the drive's first station (units; 0.05 is a foot). */
  step: number;
  /** How far the nearest deck's end is from the drive's center line along the road (units; negative: the deck is over the mouth). */
  deckOff: number;
  /** The steepest the drive runs in its first `run` units, over a truck's length (rise over run). */
  grade: number;
  /** The steepest half unit of the ground itself under the first `run` units, the road's bench and the drive's cut into it (what a wheel and the terrain audit meet, not the plan's line). */
  ground: number;
  /** The most it may be here: the region's hard limit for a drive (10% on the Plains to 20% in the hills; most leave at its ordinary one, up to 14%), or the drive's own steepest hundred yards where a hillside makes that worse; with a little for a station. */
  gradeMost: number;
}
/** The road and the drive are at one level when they are this near (units: a foot). */
export const MOUTH_STEP = 0.05;
const gradeMost = (p: RoadPlan): number => Math.max(ROAD_STYLE[p.region].gradeHard, p.maxGradePct / 100) + 0.01;

/** The steepest the graded ground is along the first `run` units of a drive, every half unit, clear of the creek's channel (a deck or a slab is built there). */
export function groundGrade(p: ParcelTerrain, plan: RoadPlan, run = 8): number {
  const bed = roadBedOf(plan), at = (x: number, z: number): number => bed.apply(x, z, p.countyGround(x, z, p.naturalH(x, z)).h).h, pts = plan.pts;
  let g = 0;
  for (let i = 1; i < pts.length && pts[i].s <= run; i++) {
    const a = pts[i - 1], b = pts[i];
    if (p.hasStream && creekDist(p.creek, b.x, b.z) < p.creek.halfWidth + 1.6) continue;
    g = Math.max(g, Math.abs(at(b.x, b.z) - at(a.x, a.z)) / Math.max(0.2, b.s - a.s));
  }
  return g;
}
/** The steepest the ground along a drive may be (rise over run: the terrain audit's access grade, `SENSE.DRIVE_GRADE`). */
export const GROUND_MOST = 0.3;

/** The mouth of the first drive of a place. */
export function driveMouth(site: Site, seed: number): MouthReport {
  const p = parcelFor(site, seed), plan = roadPlanFor(site, seed, p), c = countyRoad(p.regionId, p.seed, p.layout), a = plan.pts[0];
  const gaps = countyGapsFor(p, c), g = onGap(gaps, a.z);
  const road = g ? countyDeckY(p, c, g, a.z) : p.countyGround(c.x(a.z), a.z, p.naturalH(c.x(a.z), a.z)).h;
  const deckOff = Math.min(Infinity, ...gaps.map(q => (a.z < q.z0 ? q.z0 - a.z : a.z > q.z1 ? a.z - q.z1 : -Math.min(a.z - q.z0, q.z1 - a.z))));
  return { x: a.x, z: a.z, step: road - a.y, deckOff, grade: mouthGrade(plan.pts), ground: groundGrade(p, plan), gradeMost: gradeMost(plan) };
}

/** The mouth of the second drive with its gate at `x` on the side line (null: no such drive here). */
export function sideMouth(site: Site, seed: number, x: number, avoid: SecondGate['avoid'] = []): (MouthReport & { problem: string | null }) | null {
  const p = parcelFor(site, seed), s = sidePlanFor(site, seed, x, avoid, p), c = countyRoad(p.regionId, p.seed, p.layout);
  if (!s || !c.side) return null;
  const a = s.plan.pts[0], z = c.side.z(a.x);
  return { x: a.x, z: a.z, step: p.countyGround(a.x, z, p.naturalH(a.x, z)).h - a.y, deckOff: Infinity, grade: mouthGrade(s.plan.pts), ground: groundGrade(p, s.plan), gradeMost: gradeMost(s.plan), problem: s.problem };
}
