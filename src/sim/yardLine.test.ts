import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStarter } from './starterCompound';
import { siteLot } from './lotListing';
import { claimYardLine, layYard, planYardLine, yardLineFree, yardLineOn, YARD } from './yardLine';
import { PERIMETER, runFinished, planRun } from './perimeter';
import { postureOf } from './encounters';
import { planStructure } from './construction';
import { operational } from './operational';
import type { SiteQuery } from '../game/buildkit/kit';

const query = (g: GameState): SiteQuery => { const h = g.site.home, lot = siteLot(g.site); return { height: lot ? lot.field.h : () => 0, owned: (x, z) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1, water: () => false }; };
const geoOf = (g: GameState) => { const h = g.site.home; return { center: [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2] as [number, number], drive: [[h.x1, (h.z0 + h.z1) / 2], [(h.x0 + h.x1) / 2 + 3, (h.z0 + h.z1) / 2]] as Array<[number, number]> }; };
const game = (diff: 'cozy' | 'standard' | 'hardcore', money = 600_000): GameState => { const g = newGame(7); g.structures = []; g.money = money; g.disaster.difficulty = diff; return g; };
const withHome = (g: GameState) => { const h = g.site.home; const st = planStructure(g, 'timber_cabin', (h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2, 0); st.done = 1e9; st.supplied = true; st.finishedAt = g.clock.t; return st; };

describe('free yard line', () => {
  it('is on for Standard only', () => {
    expect(yardLineOn(game('standard'))).toBe(true);
    expect(yardLineOn(game('cozy'))).toBe(false);
    expect(yardLineOn(game('hardcore'))).toBe(false);
  });

  it('the starter proposal prices the Standard fence at nothing and the others at the usual price', () => {
    for (const d of ['standard', 'cozy', 'hardcore'] as const) {
      const g = game(d), p = planStarter(g, { query: query(g), geo: geoOf(g) });
      expect(p.yard).not.toBeNull();
      if (d === 'standard') { expect(p.yard!.free).toBe(true); expect(p.yard!.usd).toBe(0); expect(p.yard!.hours).toBe(0); expect(p.yard!.kind).toBe(YARD.KIND); expect(p.yard!.later).toBe(false); }
      else { expect(p.yard!.free).toBeUndefined(); expect(p.yard!.usd).toBeGreaterThan(0); }
    }
  });

  it('a thin purse still gets the Standard line (it is a gift, not a purchase), a family with nothing to lay does not', () => {
    const g = game('standard', 40_000), p = planStarter(g, { query: query(g), geo: geoOf(g) });
    expect(p.pieces.some(x => !x.later)).toBe(true);
    expect(p.yard?.later).toBe(false);
    const broke = game('standard', 0), b = planStarter(broke, { query: query(broke), geo: geoOf(broke) });
    expect(b.problem).not.toBeNull();
  });

  it('laying it stands finished and unbilled, once', () => {
    const g = game('standard'), p = planStarter(g, { query: query(g), geo: geoOf(g) }), cash = g.money;
    expect(layYard(g, p.yard!.plan, geoOf(g))).toBeGreaterThan(0);
    expect(g.money).toBe(cash);
    expect(g.perimeter.length).toBeGreaterThan(0);
    for (const r of g.perimeter) { expect(runFinished(r)).toBe(true); expect(r.kind).toBe(YARD.KIND); }
    expect(yardLineFree(g)).toBe(false);
    expect(claimYardLine(g, geoOf(g))).not.toBeNull();
  });

  it('on Cozy and Hardcore a laid yard is an ordinary unfinished run', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = game(d), p = planStarter(g, { query: query(g), geo: geoOf(g) });
      layYard(g, p.yard!.plan, geoOf(g));
      expect(g.perimeter.length).toBeGreaterThan(0);
      expect(g.perimeter.every(r => !runFinished(r))).toBe(true);
      expect(claimYardLine(g)).not.toBeNull();
    }
  });

  it('a hand-built place can claim it too, and a split-rail line does not spend it', () => {
    const g = game('standard'); withHome(g);
    planRun(g, 'split_rail', [[0, 0], [4, 0]], [], 0, true);
    expect(yardLineFree(g)).toBe(true);
    expect(claimYardLine(g)).toBeNull();
    expect(g.perimeter.some(r => r.kind === YARD.KIND && runFinished(r))).toBe(true);
  });

  it('is monotone: the barrier with the line is never below the barrier without it', () => {
    for (const seed of [1, 2, 3, 7, 11]) {
      const a = newGame(seed); a.structures = []; a.disaster.difficulty = 'standard'; withHome(a);
      const b = structuredClone(a);
      const before = postureOf(b);
      expect(claimYardLine(b)).toBeNull();
      const after = postureOf(b);
      expect(after.barrier).toBeGreaterThanOrEqual(before.barrier);
      expect(after.fortress).toBeGreaterThanOrEqual(before.fortress);
      expect(after.barrier).toBeGreaterThan(0);
      expect(after.barrier).toBeLessThan(40);   // real but small: well under the Guarded line
      expect(planYardLine(b).runs.length).toBeGreaterThanOrEqual(0);
      expect(PERIMETER[YARD.KIND].blocks.people).toBeLessThan(PERIMETER.chain_link.blocks.people + 1e-9);
    }
  });

  it('the Defense step offers the gift to a hand-builder with a home staked, on Standard only, and stops once taken', () => {
    const def = (g: GameState) => operational(g).find(i => i.id === 'defense')!;
    const g = game('standard'); expect(def(g).act?.act.type).not.toBe('yardLine');   // (no home staked: nothing to fence)
    withHome(g);
    expect(def(g).act?.act).toEqual({ type: 'yardLine' });
    const c = game('cozy'); withHome(c); expect(def(c).act?.act.type).not.toBe('yardLine');
    expect(claimYardLine(g)).toBeNull();
    expect(def(g).act?.act.type).not.toBe('yardLine');
  });
});
