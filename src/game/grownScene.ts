/**
 * The "grown homestead" perf and QA scene: a year-15-like place (about 60 finished structures of the mix the long-game playthrough built, a
 * woven-wire fence around the yard, 22 people, fields and gardens), laid with the real placement tool so it is what a player's place becomes.
 * Open it with
 *
 *   /?clean&seed=7&region=appalachia&lot=bench&relief=4&acres=80&lotseed=8&elev=400&grown=1            (add `&lowrender&looktier=medium` for the perf census)
 * `grown=N` (N > 1) lays N structures instead of 60, `&stuck=K` leaves the last K of them mid-build (calls-vs-size QA, docs/perf/grown_homestead.md).
 *
 * `&legacy` adds the three legacy works, finished (`perfBudget.mjs --scenes grown_legacy --print`).
 * It is deterministic (a fixed spiral, no random). The result lands in `window.__grown`. scripts/perfBudget.json "grown" reads it; nothing in
 * here is a game rule. The mountain showcase (game/showcase.ts) is untouched.
 */
import type { GameState } from '../sim/state';
import type { HomesteadWorld } from './HomesteadWorld';
import type { PlacementTool } from './PlacementTool';
import type { PerimeterTool } from './PerimeterTool';
import type { useGameStore } from '../store/gameStore';
import type { PerimeterKind } from '../sim/perimeter';
import { LEGACY_ORDER } from './buildkit/kit';

export interface GrownCtx { world: HomesteadWorld; tool: PlacementTool; fence: PerimeterTool; game: typeof useGameStore }
export interface GrownReport { structures: number; people: number; kinds: Record<string, number>; failed: number; fence: number }

/** The mix, in the order the spiral lays it (houses first and near the camp; fields and sheds further out). About 60 structures. */
export const GROWN_MIX: readonly string[] = [
  'log_house', 'garden', 'barn', 'greenhouse', 'workshop', 'root_cellar', 'chicken_coop', 'field', 'stone_house', 'schoolroom', 'grain_mill', 'trade_post',
  'orchard', 'sheep_barn', 'wood_oven', 'apiary', 'cottage', 'metal_garage', 'outhouse', 'polytunnel', 'sawmill', 'guest_house', 'meeting_hall', 'clinic',
  'modular_home', 'garden', 'field', 'chicken_coop', 'root_cellar', 'greenhouse',
];

export function buildGrownHomestead(ctx: GrownCtx, want = 60, stuck = 0, legacy = false): GrownReport {
  const G = ctx.game, w = ctx.world, c = w.camp;
  G.setState((s: { game: GameState }) => {
    const g: GameState = structuredClone(s.game);
    g.money += 5_000_000;
    for (const k of Object.keys(g.stock) as Array<keyof GameState['stock']>) g.stock[k] = Math.max(g.stock[k], 400);
    g.clock.speed = 0; g.clock.t = 15 * 365 + 120.4; g.clock.ticks = Math.round(g.clock.t / (0.25 / 24));
    return { game: g };
  });
  let failed = 0;
  w.bulk(() => {
    for (let i = 0; i < want * 4 && G.getState().game.structures.length < want; i++) {
      const k = GROWN_MIX[i % GROWN_MIX.length], ang = i * 2.399963, rad = 5 + 3.8 * Math.sqrt(i);
      const x = c.x + Math.cos(ang) * rad, z = c.z + Math.sin(ang) * rad;
      let sp: [number, number] | null = null;
      try { sp = ctx.tool.findSpot(k, x, z, i % 4, 9) as [number, number] | null; } catch { sp = null; }
      if (!sp) { failed++; continue; }
      const before = G.getState().game.structures.length;
      ctx.tool.setKind(k); ctx.tool.hoverAt(sp[0], sp[1], i % 4); ctx.tool.placeHere(); ctx.tool.setKind(null);
      if (G.getState().game.structures.length <= before) failed++;
    }
  });
  // a woven-wire fence around the yard (the fence tool, as a player draws it)
  const before = G.getState().game.perimeter.length, R = 30;
  try {
    ctx.fence.setKind('woven_wire' as PerimeterKind);
    for (const [dx, dz] of [[-R, -R], [R, -R], [R, R], [-R, R], [-R, -R]]) ctx.fence.addPoint(c.x + dx, c.z + dz);
    ctx.fence.finish(); ctx.fence.setKind(null);
  } catch { /* a refused fence is reported as 0 runs */ }
  // finished buildings, 22 people (the family cloned with fresh ids: the figure kit draws each)
  G.setState((s: { game: GameState }) => {
    const g: GameState = structuredClone(s.game);
    for (const r of g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
    // `stuck`: the last few stay mid-build (a stalled project: stage 1 of the plan, a third of the hours done), the rest are finished
    g.structures.forEach((st, i) => {
      if (i >= g.structures.length - stuck) { st.stage = 1; st.done = 3; st.supplied = true; st.permit = 'ok'; return; }
      st.stage = 99; st.done = 0; st.supplied = true; st.finishedAt = 0; st.permit = 'ok';
    });
    g.utilities.lit = ['x'];
    const base = g.people.slice(), bs = g.personState.slice();
    for (let i = 0; g.people.length < 22 && base.length; i++) {
      const p = structuredClone(base[i % base.length]), ps = structuredClone(bs[i % bs.length]);
      p.id = `pg${i}`; p.first = `G${i}`; p.shirt = (p.shirt + i * 40503) & 0xffffff; ps.id = p.id;
      g.people.push(p); g.personState.push(ps);
    }
    return { game: g };
  });
  // `&legacy`: the three legacy works stand among them, finished ten years ago (what a rich old place draws; the budgeted scene leaves them out)
  if (legacy) w.bulk(() => {
    LEGACY_ORDER.forEach((k, i) => {
      let sp: [number, number] | null = null;
      for (let r = 10; r <= 40 && !sp; r += 6) for (let a = 0; a < 6 && !sp; a++) try { sp = ctx.tool.findSpot(k, c.x + Math.cos(i * 2.1 + a) * r, c.z + Math.sin(i * 2.1 + a) * r, i, 10) as [number, number] | null; } catch { sp = null; }
      if (!sp) { failed++; return; }
      const [x, z] = sp;
      G.setState((s: { game: GameState }) => { const g: GameState = structuredClone(s.game); g.structures.push({ id: `lw${i}`, kind: k, x, z, rot: i, stage: 5, done: 0, supplied: true, finishedAt: 5 * 365, permit: 'ok', finish: { wall: i % 2 ? 'cut_stone' : 'stone' } }); return { game: g }; });
    });
  });
  const g = G.getState().game, kinds: Record<string, number> = {};
  for (const s of g.structures) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
  return { structures: g.structures.length, people: g.people.length, kinds, failed, fence: g.perimeter.length - before };
}
