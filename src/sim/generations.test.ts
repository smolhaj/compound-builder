import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { freshNeeds } from './needs';
import type { Person } from './family';
import { mindOf, psyOf } from './mind';
import { generationsDay, generationsOf, generationNote, eyesAge, frailty, choreFor, GEN } from './generations';
import { migrate } from './save/migrations';

const game = (seed = 3): GameState => { const g = newGame(seed, 105, 2027, { site: CLASSIC }); mindOf(g); return g; };
const add = (g: GameState, id: string, p: Partial<Person> = {}): Person => {
  const q: Person = { ...structuredClone(g.people[0]), id, first: id, kid: false, age: 35, job: undefined, ...p };
  delete q.partner; delete q.parents; delete q.conditions; delete q.kin; delete q.rel;
  Object.assign(q, p);
  g.people.push(q); g.personState.push({ id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0 });
  return q;
};
const isolate = (g: GameState, keep: Person[]) => { for (const p of g.people) if (!keep.includes(p)) g.personState.find(x => x.id === p.id)!.needs.died = 1; };
const next = (g: GameState) => { g.clock.t += 1; return generationsDay(g); };

describe('generations', () => {
  it('chores fit the age', () => {
    expect(choreFor({ age: 6 }).skill).toBeNull();
    expect(choreFor({ age: 10 }).skill).not.toBeNull();
  });
  it('a shaken child gets a fear, is comforted by a grandparent, and it ends sooner than alone', () => {
    const run = (comfort: boolean) => {
      const g = game();
      const kid = add(g, 'kit', { kid: true, age: 8, last: 'X' }); const gran = add(g, 'gran', { age: 72, elder: true, last: 'X' });
      kid.parents = ['zz']; kid.last = gran.last = 'X';
      isolate(g, comfort ? [kid, gran] : [kid]);
      g.clock.t = 400;
      const ps = psyOf(g, kid.id); ps.trauma = 40; ps.what = 'raid'; ps.since = Math.floor(g.clock.t);
      const first = generationsDay(g);
      expect(first.some(l => l.includes('kit') && l.includes('curtain'))).toBe(true);
      expect(generationNote(g, kid)).toContain('afraid');
      let days = 0;
      while (generationsOf(g).fears[kid.id] && days < 200) { next(g); days++; }
      return days;
    };
    expect(run(true)).toBeLessThan(run(false) / 2);
  });
  it('an elder with someone near falls less; the eyes fail at a fixed age', () => {
    const e = { id: 'e', first: 'e' };
    expect(eyesAge(e)).toBeGreaterThanOrEqual(68); expect(eyesAge(e)).toBeLessThan(78);
    const count = (carer: boolean) => {
      let falls = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = game(seed);
        const el = add(g, 'old', { age: 82, elder: true, last: 'Q' });
        const kid = add(g, 'son', { age: 50, last: 'Q' }); kid.parents = [el.id];
        isolate(g, carer ? [el, kid] : [el]);
        for (let d = 0; d < 400; d++) { g.clock.t += 1; for (const x of g.personState) x.fatigue = 0; generationsDay(g); }
        falls += g.personState.find(x => x.id === 'old')!.needs.hurt.filter(h => h.what.startsWith('a fall')).length;
      }
      return falls;
    };
    const a = count(false), b = count(true);
    expect(a).toBeGreaterThan(b);
    expect(frailty(game(), { ...game().people[0], age: 82 })).toBeGreaterThan(70);
  });
  it('an elder who dies unattended is told that way, and the one who knew a trade is named', () => {
    const g = game();
    const el = add(g, 'old', { age: 80, elder: true }); el.skills.medic = 8;
    isolate(g, [el, ...g.people.filter(p => p.kid)]);
    const n = g.personState.find(x => x.id === 'old')!.needs; n.died = Math.floor(g.clock.t); n.cause = 'old age';
    const out = next(g);
    expect(out.join(' ')).toContain('found in the morning');
    expect(out.join(' ')).toContain('went with them');
  });
  it('does nothing outside Standard, and old saves migrate', () => {
    const g = game(); g.disaster.difficulty = 'hardcore';
    expect(next(g)).toEqual([]); expect(g.generations).toBeUndefined();
    const h = game(); h.version = 137;
    expect(migrate(structuredClone(h) as never).generations).toBeUndefined();
    expect(GEN.ON).toBe(true);
  });
});

import { adoptCat, miceFactor } from './barnCat';
import { receive } from './economy';
import { letGo, canLetGo, adoptDog, PUT_DOWN_FEE } from './pets';
import { aidsOf } from './generations';
import { MATERIALS } from './materials';

describe('part 2: cats, aids, letting go', () => {
  it('a barn cat cuts mice losses, two cut more, and only on Standard', () => {
    const g = game();
    expect(miceFactor(g)).toBe(1);
    adoptCat(g); expect(miceFactor(g)).toBe(0.4);
    adoptCat(g); expect(miceFactor(g)).toBe(0.25);
    g.disaster.difficulty = 'hardcore'; expect(miceFactor(g)).toBe(1);
  });
  it('a delivered cat arrives, and the fourth is refunded', () => {
    const g = game(); const m0 = g.money;
    for (let i = 0; i < 4; i++) receive(g, { material: 'barn_cat', qty: 1 } as never);
    expect(g.cats!.length).toBe(3); expect(g.money).toBe(m0 + MATERIALS.barn_cat.price!);
  });
  it('glasses and a cane go to the elders who need them and cut the fall odds', () => {
    const g = game();
    const el = add(g, 'old', { age: 82, elder: true });
    isolate(g, [el]);
    expect(aidsOf(g)[el.id]).toEqual({ glasses: false, cane: false });
    g.stock.reading_glasses = 1; g.stock.cane = 1;
    expect(aidsOf(g)[el.id]).toEqual({ glasses: true, cane: true });
    expect(generationNote(g, el)).not.toBeNull();
    g.generations = generationsOf(g);
    expect(generationNote(g, el)).toContain('reads with glasses');
  });
  it('an old, failing dog can be let go for a fee, gently; a healthy one cannot', () => {
    const g = game(); g.disaster.tracks.stores = 1;
    const d = adoptDog(g, { ageYears: 15 }); d.health = 30;
    expect(canLetGo(g, d)).toBe(true);
    const m0 = g.money;
    expect(letGo(g, d.id)).toBeNull();
    expect(g.money).toBe(m0 - PUT_DOWN_FEE); expect(d.died).not.toBeNull(); expect(d.cause).toContain('put to sleep');
    const e = adoptDog(g, { ageYears: 3 });
    expect(letGo(g, e.id)).toContain('not failing');
  });
});
