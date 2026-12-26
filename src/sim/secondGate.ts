/**
 * A second gate on a corner lot's side road (docs/DECISIONS.md, "Gate 154"; the owner asked for the second road to matter). Without one a
 * corner lot plays like any other. With one:
 *
 *  - it is bought and built like the first drive: the same planner, the same price table, the contractor's days (sim/sideRoad.ts);
 *  - whoever comes takes the gate nearer to where they are going (`gateForTrip`): the delivery truck and visitors;
 *  - half as many people again pass the place (`SIDE_PASSERS`): the side road's traffic can now see in and turn in;
 *  - a raid may come by either road, the weaker or less watched gate more often (sim/sideApproach.ts);
 *  - it can be closed up again for a small bill: the road is ripped, the gate comes out of the walls.
 *
 * It is offered once the first drive is in, in peace and after. While the county still works a contractor does it; after that somebody
 * with a tractor does it for the same money and takes twice as long. Pure (tested).
 */
import { log } from './economy';
import { countyWorks } from './paperwork';
import { KIT, footprint } from '../game/buildkit/kit';
import { cornerSide, entrance2Range, onDrive, sideDriveOf, sidePlanFor, sidePlanOf, type SecondGate, type SidePlan } from './sideRoad';
import { roadPlanFor } from './roadState';
import { crossings, gateTakesDrive } from './roadGate';
import type { Pt } from './perimeter';
import type { GameState } from './state';
import type { Site } from './site';
import { FACINGS, FACING_WORD } from './compass';
import { lengthText } from './units';
import { pluralize } from './words';

/** Passers-by with a second gate, against the normal rate: the front road's own traffic plus this much more on the side road. */
export const SIDE_PASSERS = 0.5;
/** What ripping the second drive out and seeding it costs. */
export const CLOSE_USD = 1_200;
/** How many places along the side line are tried. */
export const SIDE_TRIES = 4;

/** Which side of the compass the second road is on, in words ("north"). */
export function sideWord(site: Partial<Pick<Site, 'layout'>>): string {
  const sd = cornerSide(site);
  return sd ? FACING_WORD[FACINGS[(FACINGS.indexOf(site.layout?.facing ?? 'E') + (sd === 'L' ? 3 : 1)) & 3]] : '';
}

/** Is there a second gate standing (built, not closed up)? */
export const secondGate = (s: Partial<Pick<GameState, 'site'>>): boolean => !!s.site?.entrance2 && s.site.entrance2.due === null;

/** What the second drive has to go round: every building on the place, as it stands today. */
export function surveyRound(s: Pick<GameState, 'structures'>): SecondGate['avoid'] {
  const out: SecondGate['avoid'] = [], r1 = (v: number) => Math.round(v * 10) / 10;
  for (const st of s.structures) {
    const def = KIT[st.kind as keyof typeof KIT];
    if (!def || st.unplaced) continue;
    const f = footprint(def, st.x, st.z, st.rot);
    out.push([r1(f.x0), r1(f.z0), r1(f.x1), r1(f.z1)]);
  }
  return out;
}

export interface SideOption { x: number; usd: number; days: number; problem: string | null; note: string; plan: SidePlan }

/** Why no second gate can be ordered at all now (null: one can). */
export function secondGateProblem(s: GameState): string | null {
  if (!cornerSide(s.site)) return 'only a corner lot has a second road';
  if (!entrance2Range(s.site)) return 'your land stops short of the side road';
  if (s.site.entrance2) return s.site.entrance2.due === null ? 'the second gate is in' : 'the crew is at work on it';
  if (!s.site.improvements.drive) return 'the first drive comes first';
  return null;
}

const crewDays = (s: GameState, days: number): number => (countyWorks(s) ? days : days * 2);

/** A second gate from each of a handful of places on the side line, surveyed round what stands there now. */
export function secondGateOptions(s: GameState): SideOption[] {
  const r = entrance2Range(s.site);
  if (!r) return [];
  const avoid = surveyRound(s), out: SideOption[] = [];
  for (let i = 0; i < SIDE_TRIES; i++) {
    const x = Math.round((r[0] + (r[1] - r[0]) * (0.08 + 0.84 * i / (SIDE_TRIES - 1))) * 10) / 10, plan = sidePlanFor(s.site, s.seed, x, avoid);
    if (!plan) continue;
    const p = plan.plan;
    out.push({ x, usd: p.usd, days: crewDays(s, p.days), problem: plan.problem, plan, note: `${lengthText(p.lengthM)} to where it meets the first drive, steepest ${Math.round(p.maxGradePct)}%${p.structures.some(q => q.kind === 'bridge' || q.kind === 'bridge1') ? ', with a bridge' : ''}` });
  }
  return out;
}
/** The one to suggest: the cheapest that can be built (-1: none can). */
export const suggestedSide = (o: readonly SideOption[]): number => o.reduce((b, q, i) => (q.problem ? b : b < 0 || q.usd < o[b].usd ? i : b), -1);

/** Order the second gate at `x`. Null on success, else why not. */
export function orderSecondGate(s: GameState, x: number): string | null {
  const why = secondGateProblem(s);
  if (why) return why;
  const r = entrance2Range(s.site)!;
  if (!(x >= r[0] && x <= r[1])) return 'that is not on your side line';
  const avoid = surveyRound(s), plan = sidePlanFor(s.site, s.seed, x, avoid)!;
  if (plan.problem) return plan.problem;
  if (s.money < plan.plan.usd) return 'not enough money';
  const days = crewDays(s, plan.plan.days);
  s.money -= plan.plan.usd;
  s.site.entrance2 = { x, avoid, due: s.clock.t + days };
  log(s, `Hired ${countyWorks(s) ? 'a contractor' : 'a man with a tractor and a blade'} to open a second gate on the ${sideWord(s.site)} road: ${lengthText(plan.plan.lengthM)} of drive ($${plan.plan.usd.toLocaleString('en-US')}), about ${pluralize(days, 'day')}.`);
  return null;
}

/** Once a day: the crew finishes. Returns true on the day the gate opens. */
export function secondGateDay(s: GameState): boolean {
  const e = s.site.entrance2;
  if (!e || e.due === null || s.clock.t < e.due) return false;
  e.due = null;
  log(s, `The second gate is open: a drive comes in from the ${sideWord(s.site)} road. More people will pass your line, and there is a second way in to watch.`);
  return true;
}

/** Close the second gate up again: the drive is ripped and seeded and its gates come out of the walls. Null on success, else why not. */
export function closeSecondGate(s: GameState): string | null {
  const e = s.site.entrance2;
  if (!e) return 'there is no second gate';
  if (e.due !== null) return 'the crew is still at work on it';
  if (s.money < CLOSE_USD) return 'not enough money';
  const drive = sideDriveOf(s), first = roadPlanFor(s.site, s.seed).pts.map(q => [q.x, q.z] as Pt);
  s.money -= CLOSE_USD;
  if (drive) for (const run of s.perimeter) {
    const mine = crossings(run.pts, drive), front = crossings(run.pts, first);
    // (a gate the first drive uses too stays, and so does a gatehouse garage)
    if (mine.length) run.gates = run.gates.filter(g => g.garage || front.some(c => gateTakesDrive(g, c.at, c.sin)) || !mine.some(c => gateTakesDrive(g, c.at, c.sin)));
  }
  s.site.entrance2 = null;
  log(s, `The second gate is closed up: the drive to the ${sideWord(s.site)} road is ripped and seeded, and its gates are out of the walls.`);
  return null;
}

export type RoadSide = 'front' | 'side';

/** Which gate a trip to (x, z) takes: the shorter way in off the public road. Without a second gate, the front one. */
export function gateForTrip(s: Pick<GameState, 'site' | 'seed'>, x: number, z: number): RoadSide {
  const side = sidePlanOf(s);
  if (!side) return 'front';
  const first = roadPlanFor(s.site, s.seed), a = onDrive(first.pts, x, z), b = onDrive(side.plan.pts, x, z), L = side.plan.lengthU;
  // (off the front drive the side way comes in at the junction and runs on along it; off the second drive the front way does)
  const front = Math.min(a.d + a.s, b.d + side.joinS + L - b.s), alt = Math.min(a.d + L + Math.abs(a.s - side.joinS), b.d + b.s);
  return alt < front ? 'side' : 'front';
}
