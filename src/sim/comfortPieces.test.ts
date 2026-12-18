import { describe, expect, it } from 'vitest';
import { newGame, type GameState, type Structure } from './state';
import { BLUEPRINTS, totalBill } from './blueprints';
import { KIT, footprint } from '../game/buildkit/kit';
import { billCost } from './materials';
import { COMFORT_TOTAL_MAX, comfortPoints } from './comfort';
import { ATTACH, COMFORT_PIECE, COMFORT_PIECES, DIMINISH, FIRE_GLOW, PIECES_MAX, WALK, comfortProblem, firePitGlow, kindPoints, piecePoints, piecesCounted } from './comfortPieces';
import { lightLines } from './blackout';
import { reading } from './mind';

let n = 0;
const put = (s: GameState, kind: string, x: number, z: number, done = true, rot = 0): Structure => {
  const st = { id: `c${n++}`, kind, x, z, rot, stage: done ? BLUEPRINTS[kind].stages.length : 1, done: 0, supplied: true, finishedAt: done ? 0 : null } as Structure;
  s.structures.push(st);
  return st;
};
/** A lot with one finished house at the origin and nothing else. */
const lot = (): GameState => {
  const g = newGame(11, 100);
  g.structures.length = 0;
  put(g, 'timber_cabin', 0, 0);
  return g;
};

describe('the comfort pieces are kit pieces with a plan, a cost and a description', () => {
  for (const k of COMFORT_PIECES) {
    it(`${k}: blurb, five stages, a modest bill`, () => {
      expect(KIT[k].category).toBe('comfort');
      expect(KIT[k].blurb.length).toBeGreaterThan(60);
      expect(BLUEPRINTS[k].stages).toHaveLength(5);
      const hours = BLUEPRINTS[k].stages.reduce((a, x) => a + x.hours, 0);
      expect(hours).toBeGreaterThan(5);
      expect(hours).toBeLessThan(120);                       // an afternoon to a couple of weeks, never a house
      const cost = billCost(totalBill(BLUEPRINTS[k]));
      expect(cost).toBeGreaterThan(500);
      expect(cost).toBeLessThan(billCost(totalBill(BLUEPRINTS.workshop)) / 4);
    });
  }
});

describe('what counts', () => {
  it('nothing without a finished house', () => {
    const g = newGame(11, 100); g.structures.length = 0;
    put(g, 'fire_pit', 0, 0);
    expect(piecePoints(g, false)).toBe(0);
    expect(comfortProblem(g, 'fire_pit', 0, 0, 0)).toMatch(/house/);
  });
  it('an unfinished piece gives nothing', () => {
    const g = lot(); put(g, 'fire_pit', 3, 0, false);
    expect(piecePoints(g, false)).toBe(0);
  });
  it('a finished fire pit near the house lifts a grown-up and a child the same', () => {
    const g = lot(); put(g, 'fire_pit', 3, 0);
    expect(piecePoints(g, false)).toBe(COMFORT_PIECE.fire_pit.adult);
    expect(piecePoints(g, true)).toBe(COMFORT_PIECE.fire_pit.kid);
  });
  it('too far from the house is a walk too long', () => {
    const g = lot(); put(g, 'fire_pit', WALK + 1, 0);
    expect(piecePoints(g, false)).toBe(0);
    expect(comfortProblem(g, 'fire_pit', WALK + 1, 0, 0)).toMatch(/too far/);
    expect(comfortProblem(g, 'fire_pit', WALK - 1, 0, 0)).toBeNull();
  });
  it('the play area is for the children first', () => {
    const g = lot(); put(g, 'play_area', 3, 3);
    expect(piecePoints(g, true)).toBeGreaterThan(piecePoints(g, false) * 2);
    expect(piecePoints(g, false)).toBeGreaterThan(0);
  });
  it('a porch counts only against a house', () => {
    const g = lot();
    const d = KIT.timber_cabin, hw = d.cellsX * 0.25;
    put(g, 'porch', 0, 0.2 + hw + 3, true);                  // standing in the yard, not on the house
    expect(piecePoints(g, false)).toBe(0);
    expect(comfortProblem(g, 'porch', 0, hw + 6, 0)).toMatch(/against/);
    // against the front wall (the house door side is +z: the footprint's clear edge)
    const f = footprint(d, 0, 0, 0, false), p = KIT.porch;
    const z = f.z1 + p.cellsZ * 0.25 + ATTACH * 0.5;
    expect(comfortProblem(g, 'porch', 0, z, 0)).toBeNull();
    put(g, 'porch', 0, z);
    expect(piecePoints(g, false)).toBe(COMFORT_PIECE.porch.adult);
  });
});

describe('no stacking exploit', () => {
  it('the second of a kind adds a quarter, the rest nothing', () => {
    expect(kindPoints(1, 1)).toBe(1);
    expect(kindPoints(2, 1)).toBe(1 + DIMINISH[1]);
    expect(kindPoints(9, 1)).toBe(kindPoints(2, 1));
    expect(DIMINISH[DIMINISH.length - 1]).toBe(0);
  });
  it('twenty fire pits are worth 1.25 of one', () => {
    const g = lot(); put(g, 'fire_pit', 3, 0);
    const one = piecePoints(g, false);
    for (let i = 0; i < 20; i++) put(g, 'fire_pit', 2 + (i % 5) * 0.5, -2 - Math.floor(i / 5));
    expect(piecePoints(g, false)).toBeCloseTo(one * 1.25, 9);
  });
  it('all the pieces together never pass the cap, and the total comfort never passes its own', () => {
    const g = lot();
    for (const k of ['fire_pit', 'play_area', 'porch'] as const) for (let i = 0; i < 6; i++) put(g, k, 2 + i * 0.3, 2);
    expect(piecePoints(g, true)).toBeLessThanOrEqual(PIECES_MAX);
    for (const k of ['garden', 'orchard', 'greenhouse', 'pond']) put(g, k, -3, -3);
    expect(comfortPoints(g, true)).toBeLessThanOrEqual(COMFORT_TOTAL_MAX);
  });
  it('is deterministic and independent of the order they were built in', () => {
    const a = lot(), b = lot();
    const list: Array<[string, number, number]> = [['fire_pit', 3, 0], ['play_area', 3, 3], ['fire_pit', 4, 1], ['play_area', -3, 3]];
    for (const [k, x, z] of list) put(a, k, x, z);
    for (const [k, x, z] of [...list].reverse()) put(b, k, x, z);
    expect(piecesCounted(a)).toEqual(piecesCounted(b));
    expect(piecePoints(a, true)).toBe(piecePoints(b, true));
  });
});

describe('it reaches the mood', () => {
  it('a person is easier in a place with a fire pit than in one without', () => {
    const a = lot(), b = lot(); put(b, 'fire_pit', 3, 0);
    const pa = a.people.find(x => !x.kid)!, pb = b.people.find(x => x.id === pa.id)!;
    const ra = reading(a, pa), rb = reading(b, pb);
    const place = (r: ReturnType<typeof reading>) => r.helps.find(h => h[0] === 'a place worth living in')?.[1] ?? 0;
    expect(place(rb)).toBeGreaterThan(place(ra));
    expect(rb.target).toBeLessThanOrEqual(ra.target);
  });
});

describe('a lit fire is a give-away after the collapse', () => {
  const down = (g: GameState): GameState => {
    g.disaster.tracks = { ...g.disaster.tracks, grid: 0 };
    g.clock.t = Math.floor(g.disaster.hitAt) + 30 + 21 / 24;
    return g;
  };
  const fire = (g: GameState) => lightLines(g, 0).find(l => l.id === 'fire')!.points;
  it('adds a little, more for a second, and stops at the cap', () => {
    const g = down(lot()); const base = fire(g);
    put(g, 'fire_pit', 3, 0);
    expect(fire(g)).toBeCloseTo(base + FIRE_GLOW.first, 9);
    put(g, 'fire_pit', 4, 0);
    expect(fire(g)).toBeCloseTo(base + FIRE_GLOW.first + FIRE_GLOW.next, 9);
    for (let i = 0; i < 10; i++) put(g, 'fire_pit', 3 + i * 0.1, 1);
    expect(fire(g)).toBeCloseTo(base + FIRE_GLOW.max, 9);
    expect(firePitGlow(g)).toBe(FIRE_GLOW.max);
  });
  it('lights out puts it out, and an unfinished pit shows nothing', () => {
    const g = down(lot()); put(g, 'fire_pit', 3, 0, false);
    expect(firePitGlow(g)).toBe(0);
    put(g, 'fire_pit', 4, 0);
    g.opsec = { quietDeliveries: false, blackout: true, auto: 'off' };
    expect(fire(g)).toBe(0);
  });
  it('before the hit it costs nothing', () => {
    const g = lot(); put(g, 'fire_pit', 3, 0);
    expect(fire(g)).toBe(0);
  });
});
