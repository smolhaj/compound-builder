import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { exposureParts, exposure, raidPressure } from './opsec';
import { stageAttentionOf, STAGE_PULL } from './stageAttention';
import { compoundBoard } from './compoundBoard';
import type { Stage } from './stage';
import type { Difficulty } from './difficulty';

const STAGES = Object.keys(STAGE_PULL) as Stage[];
const game = (d: Difficulty) => newGame(7, 105, 2027, { difficulty: d });

describe('stage feeds visibility and threat', () => {
  it('a homestead is the old game at every difficulty', () => {
    for (const d of ['cozy', 'standard', 'hardcore'] as Difficulty[]) {
      const a = stageAttentionOf('homestead', game(d));
      expect(a).toMatchObject({ visibility: 0, attention: 1, crew: 1 });
    }
  });
  it('each stage up is no smaller, in visibility, attention and crew', () => {
    for (const d of ['cozy', 'standard', 'hardcore'] as Difficulty[]) {
      const s = game(d);
      for (let i = 1; i < STAGES.length; i++) {
        const a = stageAttentionOf(STAGES[i - 1], s), b = stageAttentionOf(STAGES[i], s);
        expect(b.visibility).toBeGreaterThanOrEqual(a.visibility);
        expect(b.attention).toBeGreaterThan(a.attention);
        expect(b.crew).toBeGreaterThanOrEqual(a.crew);
      }
    }
  });
  it('at every stage Cozy <= Standard < Hardcore', () => {
    const [c, s, h] = (['cozy', 'standard', 'hardcore'] as Difficulty[]).map(game);
    for (const st of STAGES.slice(1)) {
      for (const k of ['visibility', 'attention', 'crew'] as const) {
        expect(stageAttentionOf(st, c)[k]).toBeLessThanOrEqual(stageAttentionOf(st, s)[k]);
        expect(stageAttentionOf(st, s)[k]).toBeLessThanOrEqual(stageAttentionOf(st, h)[k]);
        if (k !== 'crew' || st !== 'compound') expect(stageAttentionOf(st, s)[k]).toBeLessThan(stageAttentionOf(st, h)[k]);
      }
    }
  });
  it('a bigger household is more exposed and draws more raids than a lone family, at the same everything else', () => {
    const small = game('standard'), big = game('standard');
    expect(exposureParts(small).stage).toBe(0);
    const base = small.personState[0];
    for (let i = 0; i < 16; i++) { big.people.push({ ...big.people[0] }); big.personState.push(structuredClone(base)); }
    expect(exposureParts(big).stage).toBeGreaterThan(0);
    expect(exposure(big)).toBeGreaterThanOrEqual(exposure(small));
    expect(raidPressure(big)).toBeGreaterThan(raidPressure(small));
  });
  it('the Compound board says what the size adds, and says nothing on a homestead', () => {
    const s = game('standard');
    expect(compoundBoard(s).size).toBeUndefined();
    const base = s.personState[0];
    for (let i = 0; i < 16; i++) { s.people.push({ ...s.people[0] }); s.personState.push(structuredClone(base)); }
    const b = compoundBoard(s);
    expect(b.size?.stage).toBe('Hamlet');
    expect(b.size?.text).toMatch(/raids ×1\.07/);
  });
});
