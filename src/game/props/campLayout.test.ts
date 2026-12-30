/** The camp's own pieces keep clear of each other, and the tent stands to the side of the way from the yard to the house, not in front of it. */
import { describe, expect, it } from 'vitest';
import { listings, ANY_WISH } from '../../sim/site';
import { makeScene } from '../../sim/sceneAudit';
import { isHome } from '../../sim/blueprints';
import { LONG_TEST_MS } from '../../testTime';
import { improvementSpots } from '../buildkit/improvementSpots';
import { footprint, KIT } from '../buildkit/kit';
import type { RegionId } from '../../sim/regions';
import { CAMP } from './campGeometry';
import { YARD, YARD_BOXES } from './yardGeometry';

const T = CAMP.tent, hw = T.w / 2 + 0.03, hd = T.d / 2 + 0.03;   // (the roof's overhang)
const tent = { x0: T.x - hw, x1: T.x + hw, z0: T.z - hd, z1: T.z + hd };
const table = { x0: CAMP.table.x - 0.15, x1: CAMP.table.x + 0.15, z0: CAMP.table.z - 0.145, z1: CAMP.table.z + 0.145 };
const barrel = { x0: CAMP.barrel.x - 0.05, x1: CAMP.barrel.x + 0.05, z0: CAMP.barrel.z - 0.05, z1: CAMP.barrel.z + 0.05 };
const line = { x0: YARD.line.x0, x1: YARD.line.x1, z0: YARD.line.z - 0.04, z1: YARD.line.z + 0.04 };
type R = typeof tent;
const meet = (a: R, b: R) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Share of the house's front the tent covers, seen from an eye 130 ft off the house, past the camp. */
function hidden(region: RegionId, i: number, seed: number): number | null {
  const l = listings(seed, region, ANY_WISH, 6, 5_000_000)[i];
  if (!l) return null;
  const sc = makeScene(l, seed, region), lost = sc.g.structures.filter(x => x.unplaced), h = lost.find(x => isHome(x.kind));
  if (!h) return null;
  const p = improvementSpots(lost, sc.query, sc.camp, [])[h.id];
  if (!p) return null;
  const f = footprint(KIT[h.kind], p.x, p.z, p.rot), c = sc.camp, a0 = Math.atan2(c.x - p.x, c.z - p.z), ex = p.x + Math.sin(a0) * 6.5, ez = p.z + Math.cos(a0) * 6.5;
  const ang = (x: number, z: number) => { const d = Math.atan2(x - ex, z - ez) - Math.atan2(p.x - ex, p.z - ez); return Math.atan2(Math.sin(d), Math.cos(d)); };
  const span = (q: number[][]) => { const v = q.map(([x, z]) => ang(x, z)); return [Math.min(...v), Math.max(...v)]; };
  const cs = Math.cos(c.rot), sn = Math.sin(c.rot), corners = (r: R) => [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]];
  const H = span(corners(f)), t = span(corners(tent).map(([x, z]) => [c.x + x * cs + z * sn, c.z - x * sn + z * cs]));
  return Math.max(0, Math.min(H[1], t[1]) - Math.max(H[0], t[0])) / (H[1] - H[0]);
}

describe('the camp', () => {
  it('the tent stays inside the ring no building is staked in (1.1 u round the camp)', () => {
    for (const x of [tent.x0, tent.x1]) for (const z of [tent.z0, tent.z1]) expect(Math.hypot(x, z)).toBeLessThan(1.115);
  });
  it('no piece stands in another', () => {
    const yard = YARD_BOXES.map(b => b as R), poles = YARD.poles.map(p => ({ x0: p.x - 0.01, x1: p.x + 0.01, z0: p.z - 0.01, z1: p.z + 0.01 }));
    for (const [n, piece, others] of [['tent', tent, [table, barrel, line, ...yard, ...poles]], ['table', table, [barrel, line, ...yard, ...poles]], ['barrel', barrel, [line, ...yard, ...poles]], ['line', line, [...yard, ...poles]]] as Array<[string, R, R[]]>)
      others.forEach((o, i) => expect(meet(piece, o), `${n} and #${i} ${JSON.stringify(o)}`).toBe(false));
  });
  it('the tent hides little of the house that came with the land', { timeout: LONG_TEST_MS }, () => {
    const v: number[] = [];
    for (const region of ['mountain_west', 'appalachia', 'rust_belt', 'plains', 'pnw'] as RegionId[]) for (const i of [0, 1, 2]) { const h = hidden(region, i, 2); if (h !== null) v.push(h); }
    expect(v.length).toBeGreaterThan(5);
    expect(v.reduce((a, b) => a + b, 0) / v.length).toBeLessThan(0.45);   // (over 61 places: 0.33, and 0.52 when the tent stood in the middle of the yard)
  });
});
