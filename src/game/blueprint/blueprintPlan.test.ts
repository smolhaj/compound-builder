import { describe, expect, it } from 'vitest';
import { newGame, type Structure } from '../../sim/state';
import { planRun, type Pt } from '../../sim/perimeter';
import { blueprintPlan, declutter } from './blueprintPlan';

const st = (id: string, kind: string, x: number, z: number): Structure => ({ id, kind, x, z, rot: 0, stage: 9, done: 0, supplied: true, finishedAt: 0 });
const ring = (g: ReturnType<typeof newGame>, kind: 'stone_wall', pts: Pt[], gates: Array<{ at: number; w: number; sally?: boolean }> = []) => { const r = planRun(g, kind, pts, gates); r.done = r.hours; r.supplied = true; r.finishedAt = 0; if (!g.perimeter.includes(r)) g.perimeter.push(r); return r; };

describe('blueprint plan', () => {
  it('names a building, a tower, a ring with its gate and the sally port', () => {
    const g = newGame(3);
    g.structures.push(st('h', 'timber_cabin', 10, 10), st('t', 'watchtower_wood', 14, 14));
    ring(g, 'stone_wall', [[4, 4], [20, 4], [20, 20], [4, 20], [4, 4]], [{ at: 8, w: 0.6 }, { at: 40, w: 0.3, sally: true }]);
    const p = blueprintPlan(g);
    const labels = p.marks.map(m => m.label);
    expect(labels).toContain('Tower 1');
    expect(p.marks.find(m => m.id === 't')?.sub).toMatch(/wooden watchtower/);
    expect(labels.some(l => /ring wall/i.test(l))).toBe(true);
    expect(labels).toContain('Gate');
    expect(labels).toContain('Sally port');
    expect(p.marks.find(m => m.id === 'h')?.sub).toMatch(/sleeps/);
    expect(p.outlines.some(o => o.id === 'h' && o.closed)).toBe(true);
    expect(p.readout.rings).toBe(1);
    expect(p.readout.gates).toBe(2);
    expect(p.readout.towers).toBe(1);
    expect(p.readout.sight.thermal).toBeGreaterThanOrEqual(p.readout.sight.eye);
  });

  it('an unfinished building is marked as being built, and an empty compound still gives a readout', () => {
    const g = newGame(3);
    const s = st('h', 'timber_cabin', 10, 10); s.stage = 0; s.finishedAt = null; s.supplied = false;
    g.structures.push(s);
    expect(blueprintPlan(g).marks[0].sub).toBe('being built');
    const e = blueprintPlan(newGame(4));
    expect(e.marks).toEqual([]);
    expect(e.readout.score).toBeGreaterThanOrEqual(0);
  });
});

describe('blueprint wall tops and doors', () => {
  it('a ring wall says what crowns it, and a doored tunnel says how long its door holds', () => {
    const g = newGame(3);
    const pts: Pt[] = [[4, 4], [20, 4], [20, 20], [4, 20], [4, 4]];
    const r = ring(g, 'stone_wall', pts);
    expect(blueprintPlan(g).marks.find(m => m.id === r.id)?.sub).not.toMatch(/on top/);
    r.razor = true;
    expect(blueprintPlan(g).marks.find(m => m.id === r.id)?.sub).toMatch(/razor coils on top/);
    const deck = planRun(g, 'wall_walk', pts); deck.hostId = r.id; deck.done = deck.hours; deck.supplied = true; deck.finishedAt = 0; g.perimeter.push(deck);
    expect(blueprintPlan(g).marks.find(m => m.id === r.id)?.sub).toMatch(/patrol deck and razor coils on top/);
    expect(blueprintPlan(g).marks.find(m => /^Gate/.test(m.label))).toBeUndefined();   // (no gate on this ring)
    const tb = planRun(g, 'tunnel_bridge', [[30, 4], [30, 16]]); tb.done = tb.hours; tb.supplied = true; tb.finishedAt = 0; g.perimeter.push(tb);
    expect(blueprintPlan(g).marks.find(m => m.id === tb.id)?.sub).toMatch(/steel door: by hand \d+ s, a ram \d+ s/);
  });
});

describe('blueprint gates', () => {
  it('says which ring gate checks visitors under the vetting policy', () => {
    const g = newGame(3);
    const outer: Pt[] = [[2, 2], [30, 2], [30, 30], [2, 30], [2, 2]], inner: Pt[] = [[10, 10], [22, 10], [22, 22], [10, 22], [10, 10]];
    const a = ring(g, 'stone_wall', outer, [{ at: 6, w: 0.6 }]), b = ring(g, 'stone_wall', inner, [{ at: 4, w: 0.6 }]);
    g.structures.push(st('h', 'timber_cabin', 16, 16));
    const sub = (id: string) => blueprintPlan(g).marks.find(m => m.id === `${id}:g0`)?.sub ?? '';
    g.gate.vet = 'none';
    expect(sub(a.id)).not.toMatch(/checked/);
    g.gate.vet = 'both';
    const subs = [sub(a.id), sub(b.id)];
    expect(subs.filter(x => /visitors checked here/.test(x)).length).toBe(2);
    g.gate.vet = 'outer';
    expect(blueprintPlan(g).marks.filter(m => m.cat === 'gate' && /checked/.test(m.sub ?? '')).length).toBe(1);
  });
});

describe('declutter', () => {
  it('keeps the higher priority of two crowded labels and drops one that sits on it', () => {
    const out = declutter([
      { id: 'a', x: 100, y: 100, prio: 1, w: 80, h: 20 },
      { id: 'b', x: 110, y: 104, prio: 9, w: 80, h: 20 },
      { id: 'c', x: 400, y: 300, prio: 1, w: 80, h: 20 },
    ]);
    expect(out).toEqual(['b', 'c']);
  });
  it('caps the number of labels', () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ id: `m${i}`, x: (i % 20) * 100, y: Math.floor(i / 20) * 60, prio: 1, w: 40, h: 20 }));
    expect(declutter(many, 30).length).toBe(30);
  });
});

describe('blueprint fortification words', () => {
  it('a plain wall says how much of a crew it stops, a tower says its type and reach, the drive gate says its kit', () => {
    const g = newGame(3);
    g.structures.push(st('t1', 'watchtower_flood', 14, 14), st('t2', 'watchtower_turret', 30, 14));
    const wall = planRun(g, 'concrete_wall', [[40, 4], [60, 4]]); wall.done = wall.hours; wall.supplied = true; wall.finishedAt = 0; g.perimeter.push(wall);
    const gated = ring(g, 'stone_wall', [[4, 4], [20, 4], [20, 20], [4, 20], [4, 4]], [{ at: 8, w: 0.6 }]);
    g.stock.gate_intercom = 1; g.stock.gate_motor = 1; g.stock.sally_gate = 1; g.stock.gate_house = 1;
    const p = blueprintPlan(g);
    expect(p.marks.find(m => m.id === wall.id)?.sub).toMatch(/stops \d+% of a crew/);
    expect(p.marks.find(m => m.id === 't1')?.sub).toMatch(/floodlights wake on a threat/);
    expect(p.marks.find(m => m.id === 't2')?.sub).toMatch(/automated turret/);
    expect(p.marks.find(m => m.id === 't1')?.sub).toMatch(/sees .* farther/);
    const gate = p.marks.find(m => m.id === `${gated.id}:g0`);
    expect(gate?.sub).toMatch(/double gate, intercom and camera, caged motor, gate house/);
  });
});

describe('blueprint gate garage', () => {
  it('is one label: the building says it is a drive-through gate, no second Gate garage mark', () => {
    const g = newGame(3);
    g.structures.push(st('gg', 'gate_garage', 12, 4));
    ring(g, 'stone_wall', [[4, 4], [20, 4], [20, 20], [4, 20], [4, 4]], [{ at: 8, w: 0.6, garage: true } as never]);
    const p = blueprintPlan(g);
    expect(p.marks.filter(m => m.label === 'Gate garage')).toHaveLength(0);
    expect(p.marks.find(m => m.id === 'gg')?.sub).toMatch(/drive-through gate/);
    expect(p.readout.gates).toBe(1);
  });
});
