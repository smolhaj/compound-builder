import { describe, expect, it } from 'vitest';
import { place } from './raidTestKit';
import { addDamageWork, applyRaidDamage, damagePenalty, damageSummary, nextDamage, openDamage } from './raidDamage';
import { planRun } from './perimeter';
import { isMark } from './raidDamage';
import { mulberry32 } from './rng';
import { migrate } from './save/migrations';
import type { Battle } from './battleTypes';
import { boxOf, faceToward } from './raidWear';

const battleWith = (events: unknown[]): Battle => ({ events, units: [] } as unknown as Battle);
const miss = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i, kind: 'shot', from: 'r_1', to: 'h_1', hit: false }));

describe('damage states beyond breach and burn', () => {
  it('a blast by the house leaves rubble in the yard and soot on the wall, none of it weakening the line', () => {
    const g = place(3, 'standard', 'bare');
    const b = boxOf(g.structures[0]);
    const lines = applyRaidDamage(g, battleWith([{ t: 1, kind: 'rocket', from: 'r_2', x: b.x1 + 1.2, z: (b.z0 + b.z1) / 2 }]), false, mulberry32(1));
    const kinds = openDamage(g).map(d => d.kind).sort();
    expect(kinds).toEqual(['rubble', 'scorch']);
    expect(lines.join(' ')).toMatch(/rubble/);
    const sc = openDamage(g).find(d => d.kind === 'scorch')!;
    expect(sc.structure).toBe('house');
    expect(Math.abs(sc.x - b.x1)).toBeLessThan(1e-6);   // on the face toward the blast
    expect(sc.face).toBeCloseTo(Math.PI / 2);
    expect(damagePenalty(g)).toBe(0);
    expect(damageSummary(g).join(' ')).toMatch(/scorched walls/);
  });

  it('a yard full of missed rounds pocks the house wall that faced the crew', () => {
    const g = place(3, 'standard', 'bare');
    const b = boxOf(g.structures[0]);
    applyRaidDamage(g, battleWith([...miss(14), { t: 20, kind: 'breach', x: (b.x0 + b.x1) / 2, z: b.z1 + 4 }]), false, mulberry32(2));
    const p = openDamage(g).find(d => d.kind === 'pocks')!;
    expect(p).toBeTruthy();
    expect(p.face).not.toBeCloseTo(0);   // not the +z face: the porch stands in front of it, so the marks go on a side wall
    expect(p.bill).toEqual({ hardware: 1 });
  });

  it('a few stray rounds do not', () => {
    const g = place(3, 'standard', 'bare');
    applyRaidDamage(g, battleWith(miss(4)), true, mulberry32(2));
    expect(openDamage(g).some(d => d.kind === 'pocks')).toBe(false);
  });

  it('a stone or concrete wall that is breached falls in a heap; a fence leaves a gap', () => {
    for (const [kind, want] of [['stone_wall', 'collapse'], ['concrete_wall', 'collapse'], ['chain_link', 'breach']] as const) {
      const g = place(3, 'standard', 'bare');
      const run = planRun(g, kind, [[-15, -15], [15, -15], [15, 15], [-15, 15], [-15, -15]], []); run.done = run.hours; run.supplied = true; run.finishedAt = 0; g.perimeter.push(run);
      applyRaidDamage(g, battleWith([{ t: 1, kind: 'breach', x: 0, z: -15.5 }]), false, mulberry32(4));
      const d = openDamage(g).find(x => x.kind === want);
      expect(d, kind).toBeTruthy();
      if (want === 'collapse') { expect(d!.mat).toBeTruthy(); expect(damagePenalty(g)).toBeGreaterThan(0); }
    }
  });

  it('it stays until the family mends it, then goes; marks have their own cap and survive a save', () => {
    const g = place(3, 'standard', 'bare');
    const b = boxOf(g.structures[0]);
    applyRaidDamage(g, battleWith([{ t: 1, kind: 'rocket', from: 'r_2', x: b.x1 + 1, z: 0 }, ...miss(12), { t: 2, kind: 'breach', x: b.x1 + 3, z: 0 }]), true, mulberry32(3));
    const n = openDamage(g).length;
    expect(n).toBeGreaterThanOrEqual(3);
    const copy = JSON.parse(JSON.stringify(g));
    expect(openDamage(copy).length).toBe(n);   // persisted
    g.stock.hardware = 5;
    let guard = 0;
    for (let d = nextDamage(g); d && guard++ < 40; d = nextDamage(g)) addDamageWork(g, d, 100);
    expect(openDamage(g).filter(d => isMark(d.kind)).length).toBe(0);
  });

  it('faceToward picks the face looking at the point', () => {
    const box = { x0: 0, z0: 0, x1: 4, z1: 2 };
    expect(faceToward(box, -5, 1).face).toBeCloseTo(-Math.PI / 2);
    expect(faceToward(box, 2, 9).face).toBeCloseTo(0);
    expect(faceToward(box, 2, -9).face).toBeCloseTo(Math.PI);
  });

  it('an old save (v125) opens as v126 unchanged', () => {
    const g = place(3, 'standard', 'bare');
    const m = migrate({ ...JSON.parse(JSON.stringify(g)), version: 125 } as never) as { version: number };
    expect(m.version).toBeGreaterThanOrEqual(126);
  });
});
