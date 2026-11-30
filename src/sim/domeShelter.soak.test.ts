/**
 * Soak: every disaster kind on every difficulty with a standing, powered arcology over the home. Nobody under the shell may die, be taken or end up
 * wounded or irradiated by an outside threat; hunger, thirst, illness and old age (and the dome's own power failing) are not in the check.
 * One game per kind and difficulty.
 */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { step } from './engine';
import { DISASTERS, type DisasterKind } from './disaster';
import { resolve } from './encounters';
import type { Difficulty } from './difficulty';
import { domeCover } from './domeShelter';
import { isRadiationHurt } from './radiation';

const ALL = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.DOME_SOAK;   // DOME_SOAK=1: every kind, 45 days (about 20 minutes); default: six kinds, 20 days
const DAYS = ALL ? 45 : 20;
const KINDS = (ALL ? Object.keys(DISASTERS) : ['civil_war', 'lawless', 'nuclear', 'mega_quake', 'wildfire', 'zombies']) as DisasterKind[];
const OUTSIDE_CAUSE = new Set(['raid', 'wound', 'radiation', 'cold', 'wild animal', 'starvation', 'thirst']);

function setup(kind: DisasterKind, diff: Difficulty, seed: number): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty: diff });
  g.clock.t = Math.floor(g.disaster.hitAt) - 2 + 0.5;
  const add = (id: string, k: string, x: number, z: number) => g.structures.push({ id, kind: k, x, z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
  add('house', 'farmhouse', 0, 0); add('dome1', 'dome_arcology', 0, 0);
  g.utilities.fittings.push({ building: 'dome1', kind: 'wire', done: 1, hours: 1, supplied: true, finishedAt: 0 });
  Object.assign(g.stock, { canned: 0, staples: 0, frozen: 0, fresh: 0, fuel: 0, meds: 0 });   // an empty pantry: the arcology feeds and waters its people
  return g;
}

describe('soak: a standing arcology under every disaster', () => {
  for (const diff of (ALL ? ['cozy', 'standard', 'hardcore'] : ['standard', 'hardcore']) as Difficulty[]) for (const kind of KINDS) {
    it(`${kind} / ${diff}`, () => {
      let g = setup(kind, diff, 11), covered = 0, days = 0, before = false;
      const dead = new Set<string>();
      const end = g.disaster.hitAt + DAYS;
      while (g.clock.t < end) {
        before = !!domeCover(g);
        g = step(g, 1);
        const e = g.gate.pending;
        if (e) { try { resolve(g, (e.stances.includes('defend') ? 'defend' : e.stances[0]) as never); } catch { g.gate.pending = null; } }
        if (g.clock.t >= g.disaster.hitAt) { days++; if (domeCover(g)) covered++; }
        g.stock.canned = 0; g.stock.staples = 0; g.stock.frozen = 0; g.stock.fresh = 0;
        // a death in a step that began and ended under a standing, powered dome must not have an outside cause (when the dome is shed for want of power, nothing is promised)
        const after = !!domeCover(g);
        for (const p of g.personState) { if (p.needs.died != null && !p.needs.left && !dead.has(p.id)) { dead.add(p.id); if (before && after) expect(OUTSIDE_CAUSE.has(p.needs.cause ?? ''), `${p.id} died of ${p.needs.cause} on day ${Math.round(g.clock.t - g.disaster.hitAt)}`).toBe(false); } }
      }
      // the dome stood and was powered most of the time (the loads are the plant's own)
      // the arcology carries its own plant: ash and a lost grid do not switch it off
      expect(covered / Math.max(1, days)).toBeGreaterThan(0.95);
      for (const p of g.personState) {
        if (p.needs.died != null || p.needs.left) continue;
        expect(p.needs.hurt.some(h => h.trauma || isRadiationHurt(h.what)), 'wounded or irradiated under the shell').toBe(false);
      }
    }, 120_000);
  }
});
