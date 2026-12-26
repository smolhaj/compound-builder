/**
 * What the ground does (docs/DECISIONS.md, "Terrain has mechanics"): small,
 * documented effects of the lot's relief on systems that already exist. Each
 * number is here, in one place, so the balance is one read:
 *
 *  - Solar: a panel on a south-facing slope gets more sun, on a north face
 *    less: 1 ± 0.8 × slope, capped ±25 % (a 10 % slope is ±8 %).
 *  - Floods: a flood or a wash takes what stands in the creek's bottom (a
 *    house in the floodplain too), and spares a cellar, garden or well set
 *    6 m or more above the water line.
 *  - Mud: in the spring thaw (days 60–150) and while a storm is on, building
 *    on a floodplain or wet flat goes 15 % slower.
 *  - Gravity feed: a reservoir 7 m or more above the houses pushes water down
 *    by its own weight: the well pump runs 60 % less (it only tops up the
 *    reservoir).
 *  - Raids: a crew comes by the cheapest way in. The road side is easy (its
 *    cost counts ×0.75); a lane that is more than 15 % cheaper than the road's
 *    pulls the crew round to it; a lane over a cliff or a ford costs what it
 *    costs. Hold the choke on that lane and it does not matter.
 *  - The ground's share of the defense (`terrainDefense`): hard lanes, a held
 *    choke and towers on real high ground. It is one input to the shared
 *    defensive-strength figure, never a second scaling system.
 * Pure.
 */
import { domeRouteProblem } from './dome/crossing';
import { bridgeOff, bridgeProblem } from './waterWorks';
import { calendarOf, type GameState, type Structure } from './state';
import { BORE, bestLane, boreProblem, floodplainAt, hasHillside, hasRockFace, localSun, riseAboveCreek, slopeTunnelProblem, spanProblem, type BoreStats, type Choke, type Lane } from './terrain';
import { boreOf, campOf, groundOf, lanesOf, sitesOf, terrainOf } from './terrainState';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { highShare, isTower } from './towers';
import { PERIMETER, runFinished, runBill, SALVAGE, type PerimeterKind, type Pt } from './perimeter';
import { log } from './economy';
import { offLotProblem } from './land';
import { RAISED_KINDS } from './outposts';
import { isDock, lakeIce, waterBearing, waterLaneCost } from './waterfront';
import { DRAIN, cutSlopeAt, nearDrain, undrained, drainLineFor } from './drainage';
import { wallHoldsAt } from './retaining';
import { doorTierOf, holdLine, holdSeconds, DOOR } from './doorBreach';
import { sallyPorts } from './rings';
import { towerPosts } from './towers';
import { approachesOf, roadBearing, roadDoor, wayIn } from './roadSide';
import { DROPPED_SCORE, RFX, bridgeDown, roadBridgeOf, roadChokeLines, roadChokes, roadEase } from './roadFx';
import { lengthText } from './units';

export const FX = {
  /** Solar: sun gain per unit of slope, and the cap. */
  SUN_K: 0.8, SUN_CAP: 0.25,
  /** Flood: how far above the creek's water (units, 1 = 6 m) a low structure is spared. */
  SAFE_RISE: 1.0,
  /** Mud: slower work, and the days it is mud season. */
  MUD_SLOW: 0.85, MUD_FROM: 60, MUD_TO: 150,
  /** Gravity feed: head over the houses (m) and how much it cuts the pump's draw. */
  GRAVITY_M: 7, GRAVITY_CUT: 0.6,
  /** Raids: the road lane's cost counts this much (it is the easy way), and how much cheaper a lane must be to draw the crew off it. */
  ROAD_EASE: 0.75, LANE_MARGIN: 0.85,
  /** The ground's share of the defense (0-1) counts as up to this many defense points in the shared strength (sim/adaptive.ts `terrain`; the scale runs 40 = nothing to 100 = full). */
  DEFENSE_POINTS: 15,
} as const;

/** Sun on a structure's ground relative to level: 0.75–1.25, 1 on the level (or with no ground known). */
export function sunFactor(s: GameState, st: Pick<Structure, 'x' | 'z'>): number {
  const g = groundOf(s);
  if (!g) return 1;
  const f = localSun(g, st.x, st.z);
  return Math.max(1 - FX.SUN_CAP, Math.min(1 + FX.SUN_CAP, 1 + (f - 1)));
}

const LOW_KINDS = ['root_cellar', 'garden', 'field', 'outhouse', 'well_hand'];

/** Which structures a flood can take: the creek's bottom, never the high ground. `lowKinds` are the kinds that are always at risk in the bottom. */
export function floodCandidates(s: GameState, fin: readonly Structure[], lowKinds: readonly string[] = LOW_KINDS): Structure[] {
  const g = groundOf(s);
  if (!g || !g.creek || !s.site.creek) return fin.filter(st => lowKinds.includes(st.kind));   // no creek through the place (a desert wash): the old rule
  return fin.filter(st => {
    const rise = riseAboveCreek(g, st.x, st.z);
    if (lowKinds.includes(st.kind)) return rise !== null && rise < FX.SAFE_RISE;   // beyond 84 m of the creek, or up on the bench, the water does not reach it
    return !st.kind.startsWith('bunker_') && !RAISED_KINDS.includes(st.kind) && floodplainAt(g, st.x, st.z);          // a house in the floodplain floods too (a stilted one stands above it)
  });
}

/** Is the ground at a structure mud right now (spring thaw or a storm, on the floodplain)? */
export function muddy(s: GameState, st: Pick<Structure, 'x' | 'z'>, storm = false): boolean {
  const { doy } = calendarOf(s.clock);
  if (!storm && (doy < FX.MUD_FROM || doy > FX.MUD_TO)) return false;
  if (cutSlopeAt(s, st.x, st.z) && !wallHoldsAt(s, st.x, st.z)) return true;   // the runoff of the cut it is built into (sim/drainage.ts), unless a finished retaining wall holds it (sim/retaining.ts)
  if (!s.site.creek) return false;   // the creek is on a neighbor's land: no floodplain here
  const g = groundOf(s);
  return !!g && floodplainAt(g, st.x, st.z);
}
/** How fast work goes on the ground at a structure: 1, or the mud slowdown, which a finished drainage channel near the site mostly takes away. */
export function mudFactor(s: GameState, st: Pick<Structure, 'x' | 'z'>, storm = false): number {
  if (!muddy(s, st, storm)) return 1;
  return nearDrain(s, st.x, st.z) ? 1 - (1 - FX.MUD_SLOW) * (1 - DRAIN.MUD_CUT) : FX.MUD_SLOW;
}

/** Head (m) of the best finished reservoir over the houses, 0 if none. */
export function gravityHeadM(s: GameState): number {
  const g = groundOf(s);
  if (!g) return 0;
  const fin = s.structures.filter(isFinished);
  const res = fin.filter(st => st.kind === 'reservoir');
  if (!res.length) return 0;
  const homes = fin.filter(st => isHome(st.kind));
  const base = homes.length ? homes.reduce((a, st) => a + g.h(st.x, st.z), 0) / homes.length : g.h(...campOf(s));
  return Math.max(0, ...res.map(r => (g.h(r.x, r.z) - base) * 6));
}
/** Multiplier on the well pump's draw: 1, or 0.4 with a reservoir at gravity head. */
export const pumpDrawFactor = (s: GameState): number => (gravityHeadM(s) >= FX.GRAVITY_M ? 1 - FX.GRAVITY_CUT : 1);

/** The road side as the lanes are read: the bearing of the gate from the camp (sim/roadSide.ts) and how easy the road is. */
const roadLane = (s: GameState): { ang: number; bonus: number } => ({ ang: roadBearing(s, campOf(s)), bonus: roadEase(s, FX.ROAD_EASE) });   // (a long, winding road with a ford is not the easy way in)

/** The way a raid comes from (radians in the frame, 0 = +x, the road side), or null to take the road. */
export function raidAngle(s: GameState, rnd: () => number): { ang: number; lane: Lane; via?: string } | null {
  const lanes = lanesOf(s);
  if (lanes.length < 4) return null;
  const rd = roadLane(s), ease = rd.bonus, off = (l: Lane) => Math.abs(Math.atan2(Math.sin(l.ang - rd.ang), Math.cos(l.ang - rd.ang)));
  const road = lanes.reduce((a, l) => (off(l) < off(a) ? l : a), lanes[0]);
  const best = bestLane(lanes, rd);
  // a lake lot: crews with boats (or walking the ice) cross the water when the landing is easier than the land lanes (sim/waterfront.ts)
  const wl = waterLaneOf(s);
  if (wl && rnd() < wl.crews) {
    const landCost = best && !(best === road && !best.via) ? best.cost : road.cost * ease;
    if (wl.cost < landCost * FX.LANE_MARGIN) return { ang: wl.ang + (rnd() - 0.5) * 0.3, lane: { ...(best ?? road), ang: wl.ang, cost: wl.cost, dist: wl.dist, hardness: wl.cost / Math.max(1, wl.dist), choke: null, fords: true, cliff: wl.landing === 'cliff', path: [], via: undefined } };
  }
  // the road side is a lane over a standing tunnel-bridge: they come to its door whatever the margins
  if (!best || (best === road && !best.via)) return null;
  if (!best.via && best.cost > road.cost * ease * FX.LANE_MARGIN) return null;
  // by a tunnel-bridge they gather at its outer door, so they come from the door's direction
  const c = campOf(s), toDoor = best.via && best.choke ? Math.atan2(best.choke.at[1] - c[1], best.choke.at[0] - c[0]) : null;
  return { ang: (toDoor ?? best.ang) + (rnd() - 0.5) * (toDoor !== null ? 0.12 : 0.5), lane: best, ...(best.via ? { via: best.via } : {}) };
}

/** The line a crew walks in by, for the Lanes overlay: the lane that draws it off the road, else the drive from the county road. */
export function crewWay(s: GameState): readonly Pt[] {
  const l = raidAngle(s, () => 0.999)?.lane;   // (a crew without boats)
  if (l && l.path.length > 1) return l.path;
  const a = approachesOf(s).reduce((x, y) => (y.weight > x.weight ? y : x));   // (with two gates: the one more crews take)
  return a.path.slice(Math.max(0, a.path.findIndex(p => Math.hypot(p[0] - a.gate[0], p[1] - a.gate[1]) < 14)));
}

/** The crossing a crew with boats (or on the ice) would make from the lake side, or null (no lake, thin ice, no open shore near the camp). `crews`: the share of crews that have the means. */
export function waterLaneOf(s: GameState): { ang: number; cost: number; dist: number; landing: 'dock' | 'shore' | 'cliff'; crews: number; ice: string } | null {
  const c = campOf(s), wb = waterBearing(s, c);
  if (!wb) return null;
  const ice = lakeIce(s);
  if (ice === 'skim') return null;
  const lx = c[0] + Math.cos(wb.ang) * wb.dist, lz = c[1] + Math.sin(wb.ang) * wb.dist;
  const dock = s.structures.some(st => isFinished(st) && isDock(st.kind) && Math.hypot(st.x - lx, st.z - lz) <= 8);
  const guarded = s.structures.some(st => isFinished(st) && isTower(st.kind) && Math.hypot(st.x - lx, st.z - lz) <= 6)
    || s.perimeter.some(r => runFinished(r) && r.kind !== 'water_pipe' && r.kind !== 'power_cable' && r.pts.some(p => Math.hypot(p[0] - lx, p[1] - lz) <= 4));
  const landing = dock ? 'dock' : s.site.lot?.kind === 'bluff' ? 'cliff' : 'shore';
  if (ice === 'ice') return { ang: wb.ang, cost: wb.dist * 1.2 + (guarded ? 2 : 0), dist: wb.dist, landing: 'shore', crews: 0.9, ice };
  return { ang: wb.ang, cost: waterLaneCost(wb.dist, landing, guarded), dist: wb.dist, landing, crews: 0.5, ice };
}

/** Is the choke of the easiest lane held (a finished tower or wall within 4 units of it)? */
export function chokeHeld(s: GameState, choke: Choke): boolean {
  const near = (x: number, z: number) => Math.hypot(x - choke.at[0], z - choke.at[1]) <= 4;
  if (s.structures.some(st => isFinished(st) && isTower(st.kind) && near(st.x, st.z))) return true;
  return s.perimeter.some(r => runFinished(r) && r.pts.some(p => near(p[0], p[1])) && r.kind !== 'water_pipe' && r.kind !== 'power_cable');
}

/** The Defense tab's line when the easiest way in is one of your tunnels (the doors: how long a crew is held, when they lock, whether it can be dropped). */
export function wayInLine(kind: PerimeterKind | undefined, overwatch = 0, sallyPorts = 0): string {
  const bore = !!kind && !!PERIMETER[kind].bore;
  const name = bore ? 'rock tunnel' : kind ? PERIMETER[kind].name.split(' (')[0].toLowerCase() : 'tunnel-bridge';
  return `The easiest way in is your ${name}: a crew comes to its outer door. ${holdLine(doorTierOf(kind, bore), overwatch, sallyPorts)} The doors lock by themselves at night and when the alarm goes; by day, unwarned, they stand open and hold a crew only ${DOOR_OPEN_DELAY} s. ${bore ? 'A bore cannot be dropped: hold the door.' : 'Drop it and they must ford and climb the gorge.'}`;
}

export interface TerrainDefense { score: number; lines: string[]; lane: Lane | null; held: boolean; highShare: number }

/** The ground's share of the defense, 0–1, with plain-language lines. 0 where nothing is known. */
export function terrainDefense(s: GameState): TerrainDefense {
  const lanes = lanesOf(s);
  const best = lanes.length ? bestLane(lanes, roadLane(s)) : null;
  const lines: string[] = [];
  const wl = waterLaneOf(s);
  if (wl) lines.push(wl.ice === 'ice' ? 'The lake is frozen hard: a crew can walk across it, and the shore is the front. Watch it until the thaw.'
    : wl.landing === 'dock' ? 'Your dock is a landing: crews with boats can tie up and walk up the planks. A tower or a wall at the head of the dock holds it.'
    : wl.landing === 'cliff' ? 'The bluff is a cliff to a crew in boats: the lake side is a hard way in unless you give them a dock.' : 'Crews with boats can land on the shore on the lake side. A tower or a wall there turns them off.');
  const towers = s.structures.filter(st => isFinished(st) && isTower(st.kind));
  const hs = towers.length ? towers.reduce((a, st) => a + highShare(st), 0) / towers.length : 0;
  // the road side: single file at a bridge, a bore, a ford or a chain of hairpins (sim/roadFx.ts); held when a tower or a wall stands on it
  const chokes = roadChokes(s), roadHeld = chokes.some(c => chokeHeld(s, { at: c.at, width: c.width, hardness: 1 }));
  // a bridge brought down on purpose stops every truck at the creek: worth a held choke (and it costs you the same: your own deliveries stop there too)
  const down = bridgeDown(s) && roadBridgeOf(s) !== null;
  const roadScore = Math.max(Math.min(1, 0.5 * chokes.length) * (roadHeld ? 1 : 0.6), down ? DROPPED_SCORE : 0);
  if (chokes.length) { lines.push(...roadChokeLines(s).slice(0, 2)); lines.push(roadHeld ? 'You hold the choke on the road.' : 'A tower or a wall at the choke on the road would matter.'); }
  if (down) lines.push('The bridge on the way in is down: a crew\'s trucks stop at the creek and they ford it on foot. Your own deliveries stop there too.');
  if (!best) return { score: Math.min(1, RFX.DEFENSE_SHARE * roadScore), lines, lane: null, held: false, highShare: hs };
  const hard = Math.max(0, Math.min(1, (best.hardness - 1) / 0.6));
  const held = !!best.choke && chokeHeld(s, best.choke);
  if (hard > 0.15) lines.push(`The easiest way in is ${best.hardness.toFixed(1)}× slower than open ground${best.fords ? ' (it fords the creek)' : ''}${best.cliff ? ' (it has a cliff to climb)' : ''}.`);
  else lines.push('The ground is open all around: nothing slows a crew.');
  if (best.via) lines.push(wayInLine(s.perimeter.find(r => r.id === best.via)?.kind));
  else if (best.choke) lines.push(held ? `The easiest way in narrows to ${lengthText(best.choke.width * 6)} and you hold it.` : `The easiest way in narrows to ${lengthText(best.choke.width * 6)} at one place: a wall or tower there would matter.`);
  if (towers.length) lines.push(hs > 0.3 ? `Your towers stand on real high ground (${Math.round(hs * 100)}% of the full advantage).` : 'Your towers stand on the level: a hill would add range.');
  return { score: Math.max(0, Math.min(1, 0.5 * hard + 0.3 * hs + 0.2 * (held ? 1 : 0) + RFX.DEFENSE_SHARE * roadScore)), lines, lane: best, held, highShare: hs };
}

/** A card for the Next-step list that reads the ground (the guidance turns it into a Suggestion). Suggest, never impose. */
export interface TerrainCard { id: string; title: string; why: string; urgency: number; mode: 'high' | 'lanes' | 'water'; /** For the gorge card: the span it invites. */ span?: { a: Pt; b: Pt; lengthM: number }; /** For the drainage card: the channel above the worst undrained cut. */ drain?: { a: Pt; b: Pt; count: number }; /** For the rock-face card: the bore it invites, with its numbers in words. */ bore?: { a: Pt; b: Pt; lengthM: number; text: string } }

/**
 * At most one card, and only once the family has a roof and is thinking about
 * defending or watering the place: a ridge that suits a terraced keep, a gorge
 * that is a natural choke point, the narrow way in, a bench for a gravity
 * reservoir. The player confirms by looking (the overlay) and building; the
 * Build menu greys out what the land does not suit with the reason.
 */
export function terrainCards(s: GameState): TerrainCard[] {
  const homes = s.structures.filter(st => isHome(st.kind) && isFinished(st));
  if (!homes.length) return [];
  const thinking = s.perimeter.length > 0 || s.structures.some(st => isTower(st.kind)) || homes.length >= 1 && s.clock.t > 60;
  if (!thinking) return [];
  const sites = sitesOf(s);
  const out: TerrainCard[] = [];
  const keep = sites.find(c => c.kind === 'keep_ridge' && c.score >= 0.5);
  if (keep && !s.structures.some(st => st.kind === 'keep')) out.push({ id: 'land_keep', title: 'This ridge suits a terraced keep', why: keep.reason, urgency: 24, mode: 'high' });
  const gorge = sites.find(c => c.kind === 'gorge');
  if (gorge) out.push({ id: 'land_gorge', title: 'The gorge is a natural choke point', why: gorge.reason, urgency: 26, mode: 'lanes', ...(gorge.span && !s.perimeter.some(r => PERIMETER[r.kind].span) ? { span: gorge.span } : {}) });
  const choke = sites.find(c => c.kind === 'choke');
  if (choke && !gorge) out.push({ id: 'land_choke', title: 'The way in narrows', why: choke.reason, urgency: 23, mode: 'lanes' });
  // a rock face with hill enough over a gentle run: a vehicle tunnel from the foot of the face up to the compound (suggest, never impose)
  const t0 = terrainOf(s);
  if (t0 && hasRockFace(t0, s.site.home) && !s.perimeter.some(r => PERIMETER[r.kind].bore)) {
    const b = boreSite(s);
    if (b) out.push({ id: 'land_bore', title: 'The rock face can take a vehicle tunnel', why: `A bore through the hill: ${boreText(b.stats)}. It joins the court at the foot of the face to the compound above it, behind a steel door at each end, and a crew has to come by the doors or climb the face.`, urgency: 25, mode: 'high', bore: { a: b.a, b: b.b, lengthM: Math.round(b.stats.lenU * 6), text: boreText(b.stats) } });
  }
  const res = sites.find(c => c.kind === 'reservoir');
  if (res && !s.structures.some(st => st.kind === 'reservoir') && s.structures.some(st => st.kind === 'well_drilled' && isFinished(st))) out.push({ id: 'land_reservoir', title: 'A bench above the camp for a reservoir', why: res.reason, urgency: 21, mode: 'water' });
  // a building cut into a slope with nothing to turn the runoff: the thaw and the storms bog it down (sim/drainage.ts)
  const wet = undrained(s).sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0));
  const line = wet.length ? drainLineFor(s, wet[0]) : null;
  if (wet.length && line && !s.perimeter.some(r => r.kind === 'drain_channel' && !runFinished(r))) {
    out.push({ id: 'land_drain', title: `${wet.length} cut slope${wet.length > 1 ? 's' : ''} with no drainage`, why: `The ${wet.length > 1 ? 'buildings' : 'building'} cut into the hill ${wet.length > 1 ? 'shed' : 'sheds'} water onto the pad: in the thaw and in storms the work bogs down. A channel along the contour above it takes most of that away.${wet.length > 1 ? ' One channel at a time, the steepest first.' : ''}`, urgency: wet.some(isFinished) ? 25 : 21, mode: 'water', drain: { a: line[0], b: line[1], count: wet.length } });
  }
  return out.sort((a, b) => b.urgency - a.urgency).slice(0, 1);
}

/** The ground's share of the defense in the shared strength's own unit: defense-equivalent points (0 to `FX.DEFENSE_POINTS`). */
export const terrainPoints = (s: GameState): number => Math.round(terrainDefense(s).score * FX.DEFENSE_POINTS * 10) / 10;

// ── tunnel-bridges and slope tunnels ──

/** Seconds a crew coming by a tunnel-bridge spends at its steel door before it can act (the family sees them on the deck and the towers). */
export const DOOR_DELAY = 8;
/** By day the doors stand open for the traffic: a crew that comes unannounced walks in and is only slowed this long (s). */
export const DOOR_OPEN_DELAY = 2;
/** The watch (detection score, 0 to 100) from which a raid is called before it reaches the outer door, and the doors lock on the alarm. */
export const DOOR_ALARM_DETECTION = 45;

/** The bridge doors lock on their own at night (dusk to dawn) and the moment the alarm goes; by day, with nobody warned, they stand open. */
export const doorsLocked = (night: boolean, detection: number): boolean => night || detection >= DOOR_ALARM_DETECTION;
/** Seconds a crew is held at the outer door: the full lock, or the open-door walk-in. */
export const doorDelay = (night: boolean, detection: number): number => doorsLocked(night, detection) ? DOOR_DELAY : DOOR_OPEN_DELAY;

/** Why a run of this kind can't be laid along `pts` on this ground (null = it can). Only the span kinds have a rule. */
export function routeProblem(s: GameState, kind: PerimeterKind, pts: readonly Pt[]): string | null {
  const dome = domeRouteProblem(s, kind, pts as Pt[]); if (dome) return dome;   // a tunnel crosses a dome only through an airlock (sim/dome/crossing.ts)
  if (kind !== 'escape_tunnel') { const off = offLotProblem(s, pts); if (off) return off; }   // (an escape tunnel may run on under the neighbors' land: its own reach rule)
  const d = PERIMETER[kind];
  if (d.bridge) return bridgeProblem(s, pts);
  if (!d.span && !d.bore && kind !== 'slope_tunnel') return null;
  const g = groundOf(s);
  if (!g || pts.length < 2) return null;
  if (d.span) return spanProblem(g, pts[0], pts[pts.length - 1]);
  if (d.bore) return boreProblem(g, pts[0], pts[pts.length - 1]);
  return slopeTunnelProblem(g, pts);
}

/** Build-menu grey-out: why this kind does not suit the land at all (null = it can go somewhere here). */
export function terrainOff(s: GameState, kind: PerimeterKind): string | null {
  if (kind === 'covered_bridge') return bridgeOff(s);
  if (kind === 'tunnel_bridge') return sitesOf(s).some(c => c.kind === 'gorge') ? null : 'no gorge, ravine or deep creek bed on this land to span: a tunnel-bridge needs real low ground';
  if (kind === 'rock_tunnel') return boreSite(s) ? null : 'no rock face or spur on this land that a vehicle tunnel could be driven through: a bore needs hill over it (6.5 ft over the crown, 20 ft somewhere) and a gentle enough way up (15%)';
  if (kind === 'slope_tunnel') { const t = terrainOf(s); return t && hasHillside(t, s.site.home) ? null : 'no hillside steep enough (20% or more) on this land: a slope tunnel needs a slope to go down'; }
  return null;
}

/** The span a gorge on the lot invites (rim to rim), or null. */
export function gorgeSpan(s: GameState): { a: Pt; b: Pt; lengthM: number; depthM: number } | null {
  const g = sitesOf(s).find(c => c.kind === 'gorge');
  return g?.span ? { a: g.span.a, b: g.span.b, lengthM: g.span.lengthM, depthM: g.span.depthM } : null;
}

/** Drop a standing tunnel-bridge or slope tunnel: it comes down and is a plan again until rebuilt (the salvage half-steel comes back). Null on success, else why not. */
export function dropBridge(s: GameState, id: string): string | null {
  const r = s.perimeter.find(x => x.id === id);
  if (!r) return 'no such tunnel';
  if (!PERIMETER[r.kind].vehicleWay) return 'only a tunnel-bridge or slope tunnel can be dropped';
  if (PERIMETER[r.kind].bore) return 'a rock tunnel cannot be dropped: it is bored through solid rock. Hold its doors (the steel doors lock at night and on the alarm)';
  if (!runFinished(r)) return 'it is not standing';
  for (const [k, q] of Object.entries(runBill(r.kind, r.hours / PERIMETER[r.kind].hours)) as Array<[keyof typeof s.stock, number]>) if (k !== 'blast_door') s.stock[k] += Math.floor(q * SALVAGE * 0.5);
  r.finishedAt = null; r.done = 0; r.supplied = false; r.dropped = true;
  log(s, `The ${PERIMETER[r.kind].name.toLowerCase()} is down. Nothing crosses there until it is rebuilt, and a crew has to ford and climb.`);
  return null;
}

// ── the rock face's vehicle tunnel: where the land offers one ──

export const boreSite = boreOf;

/** Plain words for a bore's numbers: "190 m at 14 %, 12 m of rock over it at the deepest". */
export function boreText(b: BoreStats): string {
  return `${lengthText(b.lenU * 6)} at ${Math.round(b.grade * 100)}%, ${lengthText(b.peakCover * 6)} of rock over the crown at the deepest${b.openA + b.openB > 0.3 ? `, with a cutting of ${lengthText(Math.max(b.openA, b.openB) * 6)} at one end` : ''}`;
}
export const BORE_CROWN_M = BORE.CROWN * 6;

/** The gate card's line when the crew's way in is a locked tunnel door: "The door holds about N s". Null when the way in is not a door. */
export function doorHoldLine(s: GameState): string | null {
  const lanes = lanesOf(s);
  const best = lanes.length ? bestLane(lanes, roadLane(s)) : null;
  const c = campOf(s), road = best?.via ? null : roadDoor(s, wayIn(approachesOf(s)[0], { x: c[0], z: c[1] }, s.perimeter)), via = best?.via ?? road?.id;
  if (!via) return null;
  const run = s.perimeter.find(r => r.id === via);
  const at = road?.at ?? best?.choke?.at;
  const eyes = at ? towerPosts(s).filter(tp => Math.hypot(tp.st.x - at[0], tp.st.z - at[1]) <= 14).length : 0;
  const t = holdSeconds(doorTierOf(run?.kind, !!(run && PERIMETER[run.kind].bore)), eyes, sallyPorts(s));
  const sec = (x: number) => x > DOOR.GIVE_UP ? 'longer than they will stay' : `about ${Math.round(x)} s`;
  return `They come by your tunnel door: it holds a few men with hand tools ${sec(t.hand)}, a crew with a ram ${sec(t.ram)}.`;
}
