import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from '../audit/harness';
import { listings } from '../../sim/site';
import { adoptDog } from '../../sim/pets';
import { adoptCat } from '../../sim/catCare';
import { LONG_TEST_MS } from '../../testTime';

/** The bed the world gives the pets, and the pet renderers' agents (private parts, read only). */
interface Peek { _petBeds(g: unknown, h: { x: number; z: number } | null): { dog?: { x: number; y: number; z: number }; cat?: { x: number; y: number; z: number } }; dogs: { positions(): Array<{ x: number; z: number }>; drawn(): ReadonlyArray<{ y: number }> }; cats: { positions(): Array<{ x: number; z: number }>; drawn(): ReadonlyArray<{ y: number }> } }

describe('the pets in a built house', () => {
  for (const kind of ['log_house', 'lodge']) it(`${kind}: the dog walks in to its bed at night and out again by day`, { timeout: LONG_TEST_MS }, () => {
    const a = buildAuditWorld(listings(3, 'plains')[0], 3, 'bare'), g = a.g, w = a.world as unknown as Peek, c = a.world.camp;
    for (let n = 0; n < 6; n++) {
      g.structures = [{ id: `h${kind}${n}`, kind, x: Math.round(c.x) + 6, z: Math.round(c.z), rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never];
      a.world.syncStructures(g.structures); a.world.syncProgress(g.structures); a.world.syncServices(g);
      if (((a.world as unknown as { _built: Map<string, { group: { userData: { petSlots?: Array<{ who: string }> } } }> })._built.get(`h${kind}${n}`)?.group.userData.petSlots ?? []).some(s => s.who === 'dog')) break;
    }
    adoptDog(g, { breed: 'collie', ageYears: 3 }); adoptCat(g, { home: 'house' });
    const run = (n: number, h: number) => { for (let i = 0; i < n; i++) a.world.updatePeople(0.1, g, h, 1); };
    run(100, 12);
    run(600, 23);
    const s = g.structures[0], bed = w._petBeds(g, { x: s.x, z: s.z });
    expect(bed.dog).toBeDefined();
    const p = w.dogs.positions()[0];
    expect(Math.hypot(p.x - bed.dog!.x, p.z - bed.dog!.z), `dog at ${p.x.toFixed(2)},${p.z.toFixed(2)} bed ${bed.dog!.x.toFixed(2)},${bed.dog!.z.toFixed(2)} house ${s.x},${s.z}`).toBeLessThan(0.1);
    expect(w.dogs.drawn()[0].y).toBeCloseTo(bed.dog!.y, 6);
    if (bed.cat) { const q = w.cats.positions()[0]; expect(Math.hypot(q.x - bed.cat.x, q.z - bed.cat.z)).toBeLessThan(0.1); expect(w.cats.drawn()[0].y).toBeCloseTo(bed.cat.y, 6); }
    run(200, 12);
    expect(w.dogs.drawn()[0].y).not.toBeCloseTo(bed.dog!.y, 4);
  });
});
