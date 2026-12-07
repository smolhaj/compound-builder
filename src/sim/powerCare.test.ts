import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { careNote, careOf, generatorDay, GEN, repairGenerator, seizeChance, serviceGenerator } from './powerCare';
import { energyLedger } from './energyLedger';
import { repair, repairPlan, skillToll, REPAIR_TOLL, wearTools, kitOf, addTool } from './tools';
import { repairPump } from './utilities';

function game(diff: 'cozy' | 'standard' | 'hardcore' = 'standard', hand = 0): GameState {
  const g = newGame(7, 105, 2027);
  g.disaster.difficulty = diff;
  g.structures.push({ id: 'gen', kind: 'generator_shed', x: 20, z: 20, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 } as never);
  for (const p of g.people) { p.skills.mechanic = hand; p.skills.builder = 1; }
  g.stock.hardware = 3;
  return g;
}

describe('generator care', () => {
  it('warns once at the service interval, before any risk', () => {
    const g = game(); const n0 = g.log.length;
    generatorDay(g, GEN.SERVICE_AT + 1, 0.99);
    expect(g.log.length).toBeGreaterThan(n0);
    expect(g.log[g.log.length - 1].text).toMatch(/running rough/);
    expect(seizeChance(g)).toBe(0);
    const n1 = g.log.length; generatorDay(g, 1, 0.99);
    expect(g.log.length).toBe(n1);
  });
  it('seizes only well past the limit, and a skilled hand lowers the odds', () => {
    const a = game('standard', 0), b = game('standard', 9);
    for (const g of [a, b]) careOf(g).hours = GEN.FAIL_AT + 90;
    expect(seizeChance(a)).toBeGreaterThan(0);
    expect(seizeChance(b)).toBeLessThan(seizeChance(a));
    generatorDay(a, 5, 0);
    expect(a.utilities.broken).toContain('gen');
  });
  it('service resets the count and costs a tenth of a kit; repair fixes a seizure', () => {
    const g = game(); careOf(g).hours = 100;
    expect(serviceGenerator(g)).toBeNull();
    expect(careOf(g).hours).toBe(0);
    expect(g.stock.hardware).toBeCloseTo(2.9);
    g.utilities.broken.push('gen');
    g.people.forEach(p => { p.skills.mechanic = 5; });
    expect(repairPump(g, 'gen')).toBe(true);
    expect(g.utilities.broken).not.toContain('gen');
  });
  it('a skilled hand services it unasked; a novice only gets the warning', () => {
    const g = game('standard', 9); generatorDay(g, GEN.SERVICE_AT + 5, 0.5);
    expect(careOf(g).hours).toBe(0);
    const n = game('standard', 0); generatorDay(n, GEN.SERVICE_AT + 5, 0.5);
    expect(careOf(n).hours).toBeGreaterThan(GEN.SERVICE_AT);
  });
  it('a novice can botch a repair and the parts are spent', () => {
    let botched = 0;
    for (let seed = 1; seed < 40; seed++) {
      const g = game('standard', 0); g.seed = seed; g.utilities.broken.push('gen');
      if (!repairGenerator(g, 'gen')) { botched++; expect(g.stock.hardware).toBeCloseTo(2.5); expect(g.utilities.broken).toContain('gen'); }
    }
    expect(botched).toBeGreaterThan(0); expect(botched).toBeLessThan(39);
  });
  it('Cozy and Hardcore are untouched: no wear, warning or seizure', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = game(d); const n = g.log.length;
      generatorDay(g, 500, 0);
      expect(g.utilities.gen).toBeUndefined();
      expect(g.log.length).toBe(n);
      expect(g.utilities.broken).toEqual([]);
    }
  });
  it('the readout names the state', () => {
    const g = game(); careOf(g).hours = 90;
    expect(careNote(g)).toMatch(/overdue/);
    g.utilities.broken.push('gen');
    expect(careNote(g)).toMatch(/seized/);
  });
});

describe('energy ledger', () => {
  it('reports a winter gap when panels are small and the load large', () => {
    const g = game();
    g.structures.push({ id: 's', kind: 'solar_array', x: 22, z: 20, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 } as never);
    g.utilities.report.drawKwh = 40;
    const l = energyLedger(g);
    expect(l.summerKwh).toBeGreaterThan(l.winterKwh);
    expect(l.winterGapKwh).toBeGreaterThan(0);
    expect(l.verdict).toMatch(/short/);
    g.utilities.report.drawKwh = 0.1;
    expect(energyLedger(g).verdict).toBeNull();
  });
});

describe('tool repair by skill', () => {
  it('a better mechanic leaves a stronger tool; Cozy is as before', () => {
    const lo = game('standard', 3), hi = game('standard', 9), cz = game('cozy', 9);
    expect(skillToll(lo)).toBe(REPAIR_TOLL);
    expect(skillToll(hi)).toBeLessThan(REPAIR_TOLL);
    expect(skillToll(cz)).toBe(REPAIR_TOLL);
  });
  it('a loose-handle warning comes before the tool breaks', () => {
    const g = game('standard', 3); kitOf(g).items.length = 0;
    const t = addTool(g, 'hammer', 0.2501, 1);
    t.cond = 0.2501;
    let warned = false;
    for (let i = 0; i < 200 && t.cond > 0; i++) { wearTools(g, { kind: 'build', stage: 'frame' }, 4); if (g.log.some(l => /getting loose/.test(l.text))) { warned = true; break; } }
    expect(warned).toBe(true);
    expect(t.cond).toBeGreaterThan(0);
  });
  it('a novice can botch a tool mend (parts spent, tool unchanged)', () => {
    let botched = 0;
    for (let seed = 1; seed < 40; seed++) {
      const g = game('standard', 0); g.seed = seed; kitOf(g).items.length = 0;
      const t = addTool(g, 'hammer', 0, 1);
      if (!repairPlan(g, t.id).ok) continue;
      const r = repair(g, t.id);
      if (r) { botched++; expect(t.cond).toBe(0); }
    }
    expect(botched).toBeGreaterThan(0);
  });
});
