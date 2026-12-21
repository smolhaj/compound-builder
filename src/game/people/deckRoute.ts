/**
 * The way a guard on the wall watch gets onto the wall-top deck, along it, and off again (presentation only; game/perimeter/walkwayLayout lays the
 * deck and its stairs out). A route is a list of waypoints in the form the walkers already follow (`Wp`: x, z, and a deck height where the figure is
 * raised): ground legs to a stair's foot, a ramp up the stair's treads to the deck's inner edge, the deck's own bays, and the same back down. Legs on the
 * ground are plain, so a figure coming off the deck eases to the ground along the last stair leg (game/paths/deckWalk `stepToward`). Pure (tested).
 */
import type { Wp } from '../paths/linkRoute';
import { deckPath, nearestNode, pathLength, type DeckLayout, type DeckStair } from '../perimeter/walkwayLayout';

export interface DeckRouteIn {
  layout: DeckLayout;
  /** The deck's walking surface at a point (absolute height). */
  deckTop: (x: number, z: number) => number;
  from: { x: number; z: number; onDeck: boolean };
  /** Where the guard is going: a deck node (with a sideways offset so two guards pass), or a point on the ground (null node). */
  goal: { x: number; z: number; node: number | null; lat?: number };
  /** The ground route between two points (the paths, round buildings and walls); the end point itself is not in it. */
  groundVia: (fx: number, fz: number, tx: number, tz: number) => readonly Wp[];
}
export interface DeckRoute {
  legs: Wp[];
  /** The route ends standing on the deck. */
  endsOnDeck: boolean;
  /** The legs that are on a stair (a goal change waits until they are walked). */
  stairLegs: Wp[];
}

const FEET = 0.004;      // (a figure's feet stand just above the grating)

/** Walk the deck along `path`, shifted sideways by `lat` (toward the compound). */
function deckLegs(l: DeckLayout, path: readonly number[], lat: number, top: DeckRouteIn['deckTop']): Wp[] {
  return path.map(i => { const n = l.nodes[i]; return [n.x + n.nx * lat, n.z + n.nz * lat, top(n.x, n.z) + FEET] as const; });
}

function climb(l: DeckLayout, st: DeckStair, top: DeckRouteIn['deckTop'], stairLegs: Wp[]): Wp[] {
  const n = l.nodes[st.node], y = top(n.x, n.z) + FEET;
  const up: Wp = [st.top[0], st.top[1], y], foot: Wp = [st.foot[0], st.foot[1]];
  stairLegs.push(foot, up);
  return [foot, up];
}
function descend(l: DeckLayout, st: DeckStair, top: DeckRouteIn['deckTop'], stairLegs: Wp[]): Wp[] {
  const n = l.nodes[st.node], y = top(n.x, n.z) + FEET;
  const up: Wp = [st.top[0], st.top[1], y], foot: Wp = [st.foot[0], st.foot[1]];
  stairLegs.push(up, foot);
  return [up, foot];
}

const stairNodeDist = (l: DeckLayout, st: DeckStair, node: number): number | null => { const p = deckPath(l, st.node, node); return p ? pathLength(l, p) : null; };

/** The route, or null when the deck cannot be used (no stair reaches it): the caller keeps the guard on the ground. */
export function planDeckRoute(inp: DeckRouteIn): DeckRoute | null {
  const { layout: l, from, goal } = inp, lat = goal.lat ?? 0, stairLegs: Wp[] = [];
  if (!l.stairs.length) return null;
  const legs: Wp[] = [];
  const groundTo = (x: number, z: number) => { for (const w of inp.groundVia(from.x, from.z, x, z)) legs.push(w); };

  if (goal.node !== null && !from.onDeck) {
    // ground -> the stair that gets there soonest -> along the deck
    let best: { st: DeckStair; cost: number } | null = null;
    for (const st of l.stairs) {
      const dd = stairNodeDist(l, st, goal.node);
      if (dd === null) continue;
      const cost = Math.hypot(st.foot[0] - from.x, st.foot[1] - from.z) + dd;
      if (!best || cost < best.cost) best = { st, cost };
    }
    if (!best) return null;
    groundTo(best.st.foot[0], best.st.foot[1]);
    legs.push(...climb(l, best.st, inp.deckTop, stairLegs));
    legs.push(...deckLegs(l, deckPath(l, best.st.node, goal.node)!, lat, inp.deckTop));
    return { legs, endsOnDeck: true, stairLegs };
  }

  if (!from.onDeck) return null;
  const start = nearestNode(l, from.x, from.z);

  if (goal.node !== null) {
    const direct = deckPath(l, start, goal.node);
    if (direct) return { legs: deckLegs(l, direct, lat, inp.deckTop), endsOnDeck: true, stairLegs };
    // another piece of deck: down one stair, along the ground, up another
    let best: { a: DeckStair; b: DeckStair; cost: number } | null = null;
    for (const a of l.stairs) {
      const da = stairNodeDist(l, a, start);
      if (da === null) continue;
      for (const b of l.stairs) {
        const db = stairNodeDist(l, b, goal.node);
        if (db === null) continue;
        const cost = da + db + Math.hypot(a.foot[0] - b.foot[0], a.foot[1] - b.foot[1]);
        if (!best || cost < best.cost) best = { a, b, cost };
      }
    }
    if (!best) return null;
    legs.push(...deckLegs(l, deckPath(l, start, best.a.node)!, 0, inp.deckTop));
    legs.push(...descend(l, best.a, inp.deckTop, stairLegs));
    for (const w of inp.groundVia(best.a.foot[0], best.a.foot[1], best.b.foot[0], best.b.foot[1])) legs.push(w);
    legs.push(...climb(l, best.b, inp.deckTop, stairLegs));
    legs.push(...deckLegs(l, deckPath(l, best.b.node, goal.node)!, lat, inp.deckTop));
    return { legs, endsOnDeck: true, stairLegs };
  }

  // off the deck to the ground by the stair that is nearest on the way
  let best: { st: DeckStair; cost: number } | null = null;
  for (const st of l.stairs) {
    const dd = stairNodeDist(l, st, start);
    if (dd === null) continue;
    const cost = dd + Math.hypot(st.foot[0] - goal.x, st.foot[1] - goal.z);
    if (!best || cost < best.cost) best = { st, cost };
  }
  if (!best) return null;
  legs.push(...deckLegs(l, deckPath(l, start, best.st.node)!, 0, inp.deckTop));
  legs.push(...descend(l, best.st, inp.deckTop, stairLegs));
  for (const w of inp.groundVia(best.st.foot[0], best.st.foot[1], goal.x, goal.z)) legs.push(w);
  return { legs, endsOnDeck: false, stairLegs };
}
