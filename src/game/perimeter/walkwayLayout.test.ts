import { describe, expect, it } from 'vitest';
import { components, deckLayout, deckNeighbors, deckPath, deckShape, nearestNode, pathLength } from './walkwayLayout';
import { type PerimeterKind, type Pt } from '../../sim/perimeter';
import { DECK_W } from '../../sim/walkway';

const sq: Pt[] = [[0, 0], [24, 0], [24, 24], [0, 24], [0, 0]];
const ring = (gates: Array<{ at: number; w: number; garage?: boolean }> = []) => ({ pts: sq.map(p => [p[0], p[1]] as Pt), gates: gates as never });
const hosts: PerimeterKind[] = ['container_wall', 'steel_wall', 'concrete_wall', 'stone_wall'];

describe('the wall-top deck laid out as walkable nodes', () => {
  for (const host of hosts) {
    it(`${host}: stairs stand inside the ring, the deck is connected all round, every node can be posted`, () => {
      const l = deckLayout(ring(), host)!;
      const sh = deckShape(host);
      expect(l.stairs.length).toBeGreaterThanOrEqual(2);
      for (const st of l.stairs) {
        // a stair's foot and top are inside the 24 x 24 compound (the wall is the boundary), the foot further from the wall than the top
        const inside = (p: readonly number[]) => p[0] > 0 && p[0] < 24 && p[1] > 0 && p[1] < 24;
        expect(inside(st.foot)).toBe(true);
        expect(inside(st.top)).toBe(true);
        const edge = (p: readonly number[]) => Math.min(p[0], 24 - p[0], p[1], 24 - p[1]);
        expect(edge(st.top)).toBeCloseTo(sh.uIn, 3);
        expect(edge(st.foot)).toBeCloseTo(sh.uIn + sh.run1, 3);
        // the deck node it lands on is on the deck centerline
        const n = l.nodes[st.node];
        expect(edge([n.x, n.z])).toBeCloseTo(sh.off, 1);
      }
      const comp = components(l);
      expect(new Set(comp).size).toBe(1);
      expect(l.goalNodes.length).toBe(l.nodes.length);
    });
  }

  it('a gate leaves no deck across it: the walk around the ring goes the other way', () => {
    const l = deckLayout(ring([{ at: 12, w: 2 }]), 'steel_wall')!;
    // the two nodes either side of the gate are not neighbors
    const a = nearestNode(l, 11 - 0.2, 0.17), b = nearestNode(l, 13 + 0.2, 0.17);
    expect(deckNeighbors(l, a)).not.toContain(b);
    const p = deckPath(l, a, b)!;
    expect(p).not.toBeNull();
    // the long way round: most of the ring's 96 units of wall
    expect(pathLength(l, p)).toBeGreaterThan(80);
    // and no step of the walk jumps more than a bay
    for (let i = 1; i < p.length; i++) expect(Math.hypot(l.nodes[p[i]].x - l.nodes[p[i - 1]].x, l.nodes[p[i]].z - l.nodes[p[i - 1]].z)).toBeLessThan(4.1);
  });

  it('two gates split the deck in two pieces; a piece without a stair is never a post', () => {
    // a short stretch between two gates, too short for a stair
    const l = deckLayout(ring([{ at: 3, w: 1.2 }, { at: 5.2, w: 1.2 }]), 'steel_wall')!;
    const comp = components(l);
    expect(new Set(comp).size).toBeGreaterThan(1);
    const stub = nearestNode(l, 4.1, 0.17);
    expect(l.stairs.some(s => comp[s.node] === comp[stub])).toBe(false);
    expect(l.goalNodes).not.toContain(stub);
    expect(l.goalNodes.length).toBeGreaterThan(0);
  });

  it('a stair whose foot would stand in a dome is left out, as drawn', () => {
    const all = deckLayout(ring(), 'container_wall')!;
    const f0 = all.stairs[0].foot, dome = (x: number, z: number) => Math.hypot(x - f0[0], z - f0[1]) < 1.5;
    const some = deckLayout(ring(), 'container_wall', dome)!;
    expect(some.stairs.length).toBeLessThan(all.stairs.length);
    for (const st of some.stairs) expect(dome(st.foot[0], st.foot[1])).toBe(false);
  });

  it('the deck is as wide as the figure needs and the lateral offset used by two guards fits', () => {
    expect(DECK_W / 2).toBeGreaterThan(0.03 + 0.04);
  });

  it('an open (unclosed) wall has no join and the deck ends at its ends', () => {
    const l = deckLayout({ pts: [[0, 0], [20, 0]], gates: [] }, 'concrete_wall')!;
    expect(l.joins.length).toBe(0);
    expect(deckNeighbors(l, 0)).toEqual([1]);
    expect(deckNeighbors(l, l.nodes.length - 1)).toEqual([l.nodes.length - 2]);
  });
});
