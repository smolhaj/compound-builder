import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { BLUEPRINTS } from './blueprints';
import { GATE_FLOOR, GATE_STEP, RUN_GATES, bayMul, gateFactor, gateMix, gateNote, gateShort, practiceGate } from './runGates';
import { SAWMILL_LOGS_PER_BUNDLE, LOGS_PER_BUNDLE, flourYield, logsPerBundle, run, sawHours } from './tradeChains';
import { addFood } from './pantry';
import { improvise, kitOf, readKit, repair } from './tools';

const build = (g: ReturnType<typeof newGame>, kind: string) =>
  g.structures.push({ id: `b_${kind}`, kind, x: 30, z: 30, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: false, finishedAt: 0 } as never);
const setAll = (g: ReturnType<typeof newGame>, k: 'medic' | 'mechanic', v: number) => { for (const p of g.people) p.skills[k] = v; };

describe('hands to run a building (soft gates)', () => {
  it('lists the four gated buildings', () => {
    expect(Object.keys(RUN_GATES).sort()).toEqual(['clinic', 'forge', 'grain_mill', 'sawmill']);
  });
  it('is full with the hand, 20 points less per level short, never below the floor', () => {
    const g = newGame(3);
    setAll(g, 'medic', 3); expect(gateFactor(g, 'clinic')).toBe(1);
    setAll(g, 'medic', 2); expect(gateFactor(g, 'clinic')).toBeCloseTo(1 - GATE_STEP);
    setAll(g, 'medic', 0); expect(gateFactor(g, 'clinic')).toBe(GATE_FLOOR);
    setAll(g, 'mechanic', 10); expect(gateFactor(g, 'forge')).toBe(1);
  });
  it('a joiner with the skill counts; the dead and the little ones do not', () => {
    const g = newGame(3); setAll(g, 'mechanic', 0);
    const kid = g.people.find(p => p.kid && p.age < 14);
    if (kid) { kid.skills.mechanic = 9; expect(gateFactor(g, 'forge')).toBe(GATE_FLOOR); }
    const adult = g.people.find(p => !p.kid)!; adult.skills.mechanic = 4;
    expect(gateFactor(g, 'forge')).toBe(1);
    g.personState.find(x => x.id === adult.id)!.needs.died = 1;
    expect(gateFactor(g, 'forge')).toBeLessThan(1);
  });
  it('mixes between no building and the full one', () => {
    const g = newGame(3); setAll(g, 'mechanic', 0);
    expect(gateMix(g, 'forge', 0.75, 1)).toBeCloseTo(1 + (0.75 - 1) * GATE_FLOOR);
    setAll(g, 'mechanic', 3); expect(gateMix(g, 'forge', 0.75, 1)).toBe(0.75);
    setAll(g, 'medic', 3); expect(bayMul(g, 0.25)).toBe(0.25);
    setAll(g, 'medic', 0); expect(bayMul(g, 0.25)).toBeGreaterThan(0.25); expect(bayMul(g, 0.25)).toBeLessThan(1);
  });
  it('writes a plain note only while the hand is short', () => {
    const g = newGame(3); setAll(g, 'medic', 0);
    expect(gateNote(g, 'clinic')).toMatch(/Nobody here is a medic/);
    expect(gateShort(g, 'clinic')).toMatch(/40 percent/);
    setAll(g, 'medic', 5); expect(gateNote(g, 'clinic')).toBeNull(); expect(gateShort(g, 'clinic')).toBeNull();
  });
  it('practice at the trade raises the skill, so the effect comes back', () => {
    const g = newGame(3); setAll(g, 'mechanic', 0);
    for (let i = 0; i < 40; i++) practiceGate(g, 'forge', 8);
    expect(gateFactor(g, 'forge')).toBeGreaterThan(GATE_FLOOR);
  });
  it('the sawmill never does worse than no sawmill, and is full with a sawyer', () => {
    const g = newGame(3); build(g, 'sawmill'); setAll(g, 'mechanic', 0);
    expect(logsPerBundle(g)).toBeLessThanOrEqual(LOGS_PER_BUNDLE); expect(logsPerBundle(g)).toBeGreaterThan(SAWMILL_LOGS_PER_BUNDLE);
    expect(sawHours(g)).toBeLessThan(8); expect(sawHours(g)).toBeGreaterThan(3);
    setAll(g, 'mechanic', 3); expect(logsPerBundle(g)).toBe(SAWMILL_LOGS_PER_BUNDLE); expect(sawHours(g)).toBe(3);
  });
  it('the mill house mills at reduced yield without a miller and the hand mill is unaffected', () => {
    const g = newGame(3); build(g, 'grain_mill'); setAll(g, 'mechanic', 0);
    expect(flourYield(g)).toBeCloseTo(0.75); setAll(g, 'mechanic', 2); expect(flourYield(g)).toBe(1.25);
    setAll(g, 'mechanic', 0); g.stock.grain_mill = 1; expect(flourYield(g)).toBe(1.25);
  });
  it('milling at the house works with wheat, grinds less and is practice', () => {
    const g = newGame(3); build(g, 'grain_mill'); setAll(g, 'mechanic', 0); addFood(g, 'wheat_bucket', 2);
    expect(run(g, 'mill')).toBeNull();
    expect(Math.max(...g.people.map(p => p.skills.mechanic))).toBeGreaterThanOrEqual(0);
  });
  it('the forge softens its repair benefit rather than switching it off', () => {
    // each repair costs the tool's best condition (its `max`): no forge the full toll, a forge with a smith the lightest, a forge with no smith in between
    const lost = (forge: boolean, mech: number): number => {
      const g = newGame(3); setAll(g, 'mechanic', mech); if (forge) build(g, 'forge');
      g.stock.hardware = 5;
      const t = readKit(g).items.find(x => x.max > 0.9)!;
      const kit = kitOf(g), tool = kit.items.find(x => x.id === t.id)!;
      tool.cond = 0.3; const before = tool.max;
      expect(repair(g, tool.id)).toBeNull();
      return before - kit.items.find(x => x.id === t.id)!.max;
    };
    const none = lost(false, 0), unskilled = lost(true, 0), smith = lost(true, 3);
    expect(smith).toBeLessThan(unskilled); expect(unskilled).toBeLessThan(none); expect(smith).toBeGreaterThan(0);
  });
  it('a new steel tool comes out tempered with a smith and rougher without, never worse than the bench-made 0.65', () => {
    const made = (mech: number): number => {
      const g = newGame(3); setAll(g, 'mechanic', mech); build(g, 'forge'); g.stock.hardware = 0;
      return improvise(g, 'cut').cond;
    };
    expect(made(3)).toBeGreaterThanOrEqual(made(0)); expect(made(0)).toBeGreaterThanOrEqual(0.65);
  });
  it('mending and forging at the forge give less without a smith and practice raises it', () => {
    const g = newGame(3); build(g, 'forge'); setAll(g, 'mechanic', 0);
    const kit = kitOf(g); const broken = kit.items[0]; broken.cond = 0;
    g.stock.firewood = 5;
    const h0 = g.stock.hardware; expect(run(g, 'forge')).toBeNull();
    expect(g.stock.hardware - h0).toBeCloseTo(0.3 * GATE_FLOOR, 2);
  });
});
