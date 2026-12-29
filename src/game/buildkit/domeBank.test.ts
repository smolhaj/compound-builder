/** The earth banked against a walled dome pad (dome159): the wall stands an even height out of a smooth slope, corners included, and stops short of roads and neighbors. */
import { describe, expect, it } from 'vitest';
import { bankedGround, edgeAt, type Pad } from '../parcel/parcelTerrain';
import { DOME_BANK, bankReach } from './sitePad';

const R = { x0: 0, z0: 0, x1: 20, z1: 20 };
const pad = (reach: readonly number[]): Pad => ({ ...R, y: 10, skirt: 0.14, bank: { drop: DOME_BANK.drop, slope: DOME_BANK.slope, n: DOME_BANK.n, reach } });
const open = (): boolean => false;

describe('the earth against a walled dome pad', () => {
  it('reads the edge round the pad without a jump at a corner', () => {
    expect([edgeAt(R, -1, -1), edgeAt(R, 21, -1), edgeAt(R, 21, 21), edgeAt(R, -1, 21)]).toEqual([0, 1, 2, 3]);
    expect(edgeAt(R, 10, -2)).toBe(0.5); expect(edgeAt(R, 22, 10)).toBe(1.5); expect(edgeAt(R, 10, 22)).toBe(2.5); expect(edgeAt(R, -2, 10)).toBe(3.5);
  });
  it('holds the ground to the same height along the wall and round its corner, on a hill 28 ft below the pad there', () => {
    const p = pad(bankReach(R, [], open)), hill = 8.6;
    const foot = [[10, 20.15], [19.9, 20.15], [20.15, 20.15], [20.15, 19.9], [20.15, 10]].map(([x, z]) => bankedGround(p, x, z, hill));
    for (const y of foot) { expect(10 - y).toBeGreaterThan(DOME_BANK.drop - 0.05); expect(10 - y).toBeLessThan(DOME_BANK.drop + 0.05); }
  });
  it('falls away smoothly to the hill: never steeper than a grass bank, never under the hill, no step', () => {
    const p = pad(bankReach(R, [], open));
    for (const [ux, uz] of [[1, 0], [0.7071, 0.7071]] as const) {
      let was = bankedGround(p, 20 + ux * 0.2, 20 * (ux === 1 ? 0.5 : 1) + uz * 0.2, 8.6);
      for (let d = 0.3; d < 9; d += 0.1) {
        const y = bankedGround(p, 20 + ux * d, 20 * (ux === 1 ? 0.5 : 1) + uz * d, 8.6);
        expect(y).toBeGreaterThanOrEqual(8.6); expect(Math.abs(y - was) / 0.1).toBeLessThan(0.75); was = y;
      }
      expect(was).toBeCloseTo(8.6, 5);
    }
  });
  it('leaves higher ground and the pad itself alone', () => {
    const p = pad(bankReach(R, [], open));
    expect(bankedGround(p, 22, 10, 11)).toBeLessThan(11.01); expect(bankedGround(p, 10, 10, 3)).toBe(3);
  });
  it('stops short of a road on one side and still runs out on the others', () => {
    const road = (r: { x0: number; x1: number }, m: number): boolean => r.x1 > 23 - m;   // a road along x = 23
    const near = [{ x0: 8, z0: 24, x1: 12, z1: 28 }], reach = bankReach(R, near, road), p = pad(reach), n = DOME_BANK.n;
    expect(Math.max(...reach.slice(n, 2 * n))).toBeLessThan(2.5);
    expect(reach[2 * n + n / 2]).toBeLessThan(4);
    expect(reach[3 * n + n / 2]).toBeGreaterThan(DOME_BANK.reach - 0.5);
    for (let z = -4; z < 24; z++) expect(bankedGround(p, 23, z, 8.6)).toBe(8.6);
  });
});
