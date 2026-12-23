import { describe, expect, it } from 'vitest';
import { planDeckRoute } from './deckRoute';
import { deckLayout, nearestNode, type DeckLayout } from '../perimeter/walkwayLayout';
import type { Pt } from '../../sim/perimeter';
import type { Wp } from '../paths/linkRoute';
import { stepToward, type Mover } from '../paths/deckWalk';

const sq: Pt[] = [[0, 0], [24, 0], [24, 24], [0, 24], [0, 0]];
const lay = (gates: Array<{ at: number; w: number }> = []): DeckLayout => deckLayout({ pts: sq.map(p => [p[0], p[1]] as Pt), gates: gates as never }, 'concrete_wall')!;
const top = () => 0.32;
const straight = () => [] as Wp[];
const inside = (x: number, z: number) => x > -0.11 && x < 24.11 && z > -0.11 && z < 24.11;       // (the deck of a concrete wall is on its top: within half the deck's width of the wall line)
const onGround = (p: { x: number; z: number; y: number | null }) => p.y === null ? p.x > 0.05 && p.x < 23.95 && p.z > 0.05 && p.z < 23.95 : true;

/** Walk the legs with the walkers' own stepper; return every position and height. */
function walk(legs: readonly Wp[], from: Mover) {
  const m = { ...from }, out: Array<{ x: number; z: number; y: number | null }> = [];
  for (const leg of legs) { for (let g = 0; g < 400; g++) { const st = stepToward(m, leg, 0.05, () => 0); out.push({ x: m.x, z: m.z, y: m.y }); if (st.arrived) break; } }
  return out;
}

describe('a guard on the wall watch climbs to the deck', () => {
  it('from the ground: to a stair foot, up the stair to the deck height, then along the deck to the post', () => {
    const l = lay(), goal = l.goalNodes[Math.floor(l.goalNodes.length / 2)], gn = l.nodes[goal];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: 12, z: 12, onDeck: false }, goal: { x: gn.x, z: gn.z, node: goal }, groundVia: straight })!;
    expect(r.endsOnDeck).toBe(true);
    const last = r.legs.at(-1)!;
    expect(last[0]).toBeCloseTo(gn.x, 6); expect(last[1]).toBeCloseTo(gn.z, 6); expect(last[2]).toBeGreaterThan(0.3);
    // the stair legs are in the route, the foot is a ground leg and the top is at deck height
    expect(r.stairLegs.length).toBe(2);
    expect(r.stairLegs[0][2]).toBeUndefined();
    expect(r.stairLegs[1][2]).toBeGreaterThan(0.3);
    // every deck leg is at deck height; everything before the stair top is on the ground
    const iTop = r.legs.indexOf(r.stairLegs[1]);
    expect(r.legs.slice(0, iTop).every(w => w[2] === undefined)).toBe(true);
    expect(r.legs.slice(iTop).every(w => (w[2] ?? 0) > 0.3)).toBe(true);
    // the whole walk stays inside the compound: nobody walks through the wall
    const pts = walk(r.legs, { x: 12, z: 12, y: null });
    expect(pts.every(p => inside(p.x, p.z) && onGround(p))).toBe(true);
    // and it never drops once it is up
    const ys = pts.map(p => p.y ?? 0);
    const up = ys.findIndex(y => y > 0.3);
    expect(up).toBeGreaterThan(0);
    expect(ys.slice(up).every(y => y > 0.3)).toBe(true);
    // it rises gradually along the stair (no pop): consecutive heights differ by no more than the step covered times a stair grade
    for (let i = 1; i < ys.length; i++) expect(Math.abs(ys[i] - ys[i - 1])).toBeLessThan(0.05 * 1.6);
  });

  it('picks the stair that gets there soonest', () => {
    const l = lay(), near = l.stairs[0], foot = near.foot;
    const goal = near.node, gn = l.nodes[goal];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: foot[0] + 0.5, z: foot[1] + 0.5, onDeck: false }, goal: { x: gn.x, z: gn.z, node: goal }, groundVia: straight })!;
    expect(r.stairLegs[0]).toEqual([foot[0], foot[1]]);
  });

  it('on the deck, a new post is walked along the deck with no stair', () => {
    const l = lay(), a = l.goalNodes[3], b = l.goalNodes[20], na = l.nodes[a], nb = l.nodes[b];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: na.x, z: na.z, onDeck: true }, goal: { x: nb.x, z: nb.z, node: b, lat: 0.03 }, groundVia: straight })!;
    expect(r.stairLegs.length).toBe(0);
    expect(r.legs.every(w => (w[2] ?? 0) > 0.3)).toBe(true);
    // offset to its side by 0.03, still inside the deck width (0.2)
    const last = r.legs.at(-1)!;
    expect(Math.hypot(last[0] - nb.x, last[1] - nb.z)).toBeCloseTo(0.03, 6);
  });

  it('comes down the same way: along the deck to a stair, down it to the foot, then on the ground to the goal', () => {
    const l = lay(), s = l.stairs[1], n = l.nodes[s.node];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: n.x, z: n.z, onDeck: true }, goal: { x: 12, z: 12, node: null }, groundVia: straight })!;
    expect(r.endsOnDeck).toBe(false);
    expect(r.stairLegs[0][2]).toBeGreaterThan(0.3);        // the stair top, at deck height
    expect(r.stairLegs[1][2]).toBeUndefined();             // then the foot, on the ground
    expect(r.legs.at(-1)).toBe(r.stairLegs[1]);
    const pts = walk(r.legs, { x: n.x, z: n.z, y: 0.32 });
    expect(pts.every(p => inside(p.x, p.z) && onGround(p))).toBe(true);
    expect(pts.at(-1)!.y).toBeNull();                      // back on the ground on arrival
  });

  it('a post on another piece of deck goes down one stair, round on the ground, up another', () => {
    const l = lay([{ at: 6, w: 2 }, { at: 30, w: 2 }]);       // two gaps: a piece of deck between
    const mid = nearestNode(l, 12, 0.1), other = nearestNode(l, 24, 12);
    const nm = l.nodes[mid], no = l.nodes[other];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: nm.x, z: nm.z, onDeck: true }, goal: { x: no.x, z: no.z, node: other }, groundVia: straight });
    expect(r).not.toBeNull();
    expect(r!.stairLegs.length).toBe(4);
    expect(r!.endsOnDeck).toBe(true);
  });

  it('no stair, no climb: a deck nobody can reach gives no route', () => {
    const l = lay();
    const bare: DeckLayout = { ...l, stairs: [] };
    expect(planDeckRoute({ layout: bare, deckTop: top, from: { x: 12, z: 12, onDeck: false }, goal: { x: 0, z: 0, node: 0 }, groundVia: straight })).toBeNull();
  });

  it('a ground route to the foot is kept (around the obstacles the paths know)', () => {
    const l = lay(), goal = l.goalNodes[10], gn = l.nodes[goal];
    const via = (fx: number, fz: number): Wp[] => [[fx + 1, fz + 1]];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: 12, z: 12, onDeck: false }, goal: { x: gn.x, z: gn.z, node: goal }, groundVia: via })!;
    expect(r.legs[0]).toEqual([13, 13]);
  });
});

/** The walkers' own leg rules (FamilyRenderer): step toward the first leg, drop it on arrival when more follow or it is a deck leg. */
function follow(legs: readonly Wp[], from: Mover, stair: readonly Wp[]) {
  const m: Mover = { ...from }, via = [...legs], trace: Array<{ x: number; z: number; y: number | null }> = [];
  for (let g = 0; g < 4000 && via.length; g++) {
    if (!via.length) break;
    let leg = via[0];
    if (m.y === null && leg[2] !== undefined && stair.includes(leg)) m.y = 0;
    while (via.length && via[0][3] === undefined && via[0][2] === undefined && Math.hypot(via[0][0] - m.x, via[0][1] - m.z) < 0.1 && !stair.includes(via[0])) via.shift();
    if (!via.length) break;
    leg = via[0];
    const st = stepToward(m, leg, 0.05, () => 0);
    trace.push({ x: m.x, z: m.z, y: m.y });
    if (st.arrived && (leg[3] !== undefined || leg[2] !== undefined || via.length > 1 || stair.includes(leg))) via.shift();
    else if (st.arrived) break;
  }
  return trace;
}

describe('walking the route with the walkers\' own rules', () => {
  it('coming down: the height falls along the stair only and the ground legs after it are walked on the ground', () => {
    const l = lay(), s = l.stairs[1], n = l.nodes[s.node];
    const via = (fx: number, fz: number): Wp[] => [[fx + 1, fz + 3], [fx + 2, fz + 6]];
    const r = planDeckRoute({ layout: l, deckTop: top, from: { x: n.x, z: n.z, onDeck: true }, goal: { x: 12, z: 12, node: null }, groundVia: via })!;
    const tr = follow(r.legs, { x: n.x, z: n.z, y: 0.32 }, r.stairLegs);
    const iFoot = tr.findIndex(p => p.y === null);
    expect(iFoot).toBeGreaterThan(0);
    expect(tr.slice(iFoot).every(p => p.y === null)).toBe(true);
    // it is on the ground exactly where the stair's foot is
    expect(Math.hypot(tr[iFoot].x - s.foot[0], tr[iFoot].z - s.foot[1])).toBeLessThan(0.06);
  });
});
