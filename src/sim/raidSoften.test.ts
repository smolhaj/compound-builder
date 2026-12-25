import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planRun } from './perimeter';
import type { Encounter } from './encounters';
import { stageRaid } from './raidCutscene';

/** Play 138: a Cozy fight's timeline shows defenders going down, but the outcome only wounds them; the card must not say "killed" next to "Killed: no one". */
function cozy(seed: number, wall: boolean, difficulty: 'cozy' | 'standard' = 'cozy'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty });
  g.clock.t = Math.floor(g.disaster.hitAt + 20) + 0.25;
  g.structures.push({ id: 'house', kind: 'farmhouse', x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
  if (wall) { const r = planRun(g, 'container_wall', [[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]], [{ at: 15, w: 2 }]); r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
  g.gate.pending = { id: 'e1', kind: 'gang', day: seed, title: 'x', dossier: [], size: 10, armed: true, strength: 110, wants: {}, stances: ['defend'], temper: 'hard' } as Encounter;
  return g;
}

describe('raid report words follow what happened to the people', () => {
  it('Cozy: no "killed" in the card text or the breakdown when nobody died', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40 && seen < 3; seed++) {
      const st = stageRaid(cozy(seed, seed % 2 === 0), 'defend'), f = st.report.facts;
      if (!f || f.loss.people.killed === 0) continue;
      seen++;
      expect(st.report.killed).toEqual([]);
      expect(st.report.text).not.toMatch(/\d+ killed/);
      expect(st.report.breakdown?.familyKilled ?? 0).toBe(0);
      expect(st.report.breakdown?.lines.map(l => l.text).join(' ') ?? '').not.toMatch(/in the family (died|were killed)/);
    }
    expect(seen).toBeGreaterThan(0);
  }, 120_000);
  it('Standard: some die and a mercy spares the rest: the card counts both, never only the wounded', () => {
    let seen = 0;
    for (let seed = 1; seed <= 60 && seen < 3; seed++) {
      const st = stageRaid(cozy(seed, false, 'standard'), 'defend'), f = st.report.facts, k = st.report.killed.length;
      if (!f || k === 0 || f.loss.people.killed <= k) continue;
      seen++;
      if (/badly wounded/.test(st.report.text)) expect(st.report.text).toMatch(new RegExp(`\\b${k} killed, \\d+ badly wounded`));
      expect(st.report.breakdown?.lines.map(l => l.text).join(' ') ?? '').not.toMatch(/^\d+ people in the family went down badly/m);
    }
    expect(seen).toBeGreaterThan(0);
  }, 120_000);
});
