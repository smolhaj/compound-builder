import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { HEIRLOOMS, HEIRLOOM_POINTS, epilogueText, heirloomsOf, legacyDay, legacyMark, nextHeirloom } from './legacyDepth';
import { chainsOf } from './tradeChains';
import { seasonalOf } from './seasonalEncounters';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const fam = (): GameState => {
  const g = newGame(7);
  g.people.forEach((p, i) => { p.kin = true; p.kid = false; p.gen = i < 2 ? 1 : 2; });
  return g;
};

describe('legacy depth', () => {
  it('the pool is 14 distinct heirlooms and the last two are always earned', () => {
    expect(HEIRLOOMS.length).toBe(14);
    expect(new Set(HEIRLOOMS.map(h => h.id)).size).toBe(14);
    const g = newGame(3);
    expect(HEIRLOOMS.filter(h => h.earned(g)).map(h => h.id)).toEqual(['ledger', 'table']);
  });
  it('the pick follows what the family did, most specific first, and never repeats', () => {
    const g = fam();
    expect(nextHeirloom(g)!.id).toBe('ledger');
    chainsOf(g).made.weave = 1; seasonalOf(g).seen.barn_raising = 2;
    expect(nextHeirloom(g)!.id).toBe('signed_beam');
    expect(legacyMark(g, 'established')).toMatch(/signed beam/);
    expect(nextHeirloom(g)!.id).toBe('blanket');
    legacyMark(g, 'founded');
    expect(heirloomsOf(g).map(h => h.id)).toEqual(['signed_beam', 'blanket']);
    expect(heirloomsOf(g).map(h => h.why)).toEqual(['established', 'founded']);
  });
  it('each heirloom pays points once and is a chronicle line; the pool runs out cleanly', () => {
    const g = fam(); const p0 = g.lineage.points;
    Object.assign(chainsOf(g).made, { weave: 1, knit: 1, resole: 1, mend: 1, forge: 1, candles: 1, bake: 1 });
    Object.assign(seasonalOf(g).seen, { seed_swap: 1, barn_raising: 1, wandering_smith: 1, bee_swarm: 1, ice_cutters: 1 });
    g.stock.seed_saved = 1;
    for (let i = 0; i < 20; i++) legacyMark(g, 'founded');
    expect(heirloomsOf(g).length).toBe(14);
    expect(g.lineage.points).toBe(p0 + 14 * HEIRLOOM_POINTS);
    expect(legacyMark(g, 'founded')).toBeNull();
  });
  it('a generation gets its epilogue once, when its last member is gone and a later one lives', () => {
    const g = fam();
    expect(legacyDay(g)).toEqual([]);
    const first = g.people.filter(p => p.gen === 1);
    for (const p of first) g.personState.find(x => x.id === p.id)!.needs.died = { day: 10, cause: 'age' } as never;
    const lines = legacyDay(g);
    expect(lines.length).toBe(1);
    expect(g.lineage.epilogues).toEqual([1]);
    expect(g.lineage.chronicle.some(c => /first generation of the .* place is gone/.test(c.text) && c.text.includes(first[0].first))).toBe(true);
    expect(legacyDay(g)).toEqual([]);
    expect(heirloomsOf(g).length).toBe(1);
  });
  it('no epilogue while nobody of a later generation is alive (the last generation is not "passed")', () => {
    const g = fam();
    for (const p of g.people) g.personState.find(x => x.id === p.id)!.needs.died = { day: 10, cause: 'age' } as never;
    expect(legacyDay(g)).toEqual([]);
  });
  it('epilogue words name the people and are deterministic', () => {
    const g = fam();
    const a = epilogueText(g, 1, null), b = epilogueText(g, 1, null);
    expect(a).toBe(b);
    for (const p of g.people.filter(q => q.gen === 1)) expect(a).toContain(p.first);
  });
  it('an old save migrates with nothing to back-fill', () => {
    const m = migrate({ ...newGame(1), version: 124 }) as GameState;
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.lineage.heirlooms ?? []).toEqual([]);
  });
});
