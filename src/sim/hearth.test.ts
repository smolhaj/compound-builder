import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { freshNeeds } from './needs';
import type { Person } from './family';
import { mindOf, psyOf } from './mind';
import { bondsOf, pairKey } from './bonds';
import { HEARTH, hearthDay, hearthOf, knowledgeRows, soleHandSkills } from './hearth';
import { habitFor, habitLearn, HABIT_TUNE } from './habits';
import { learnRate } from './skills';
import { lossesOf } from './grief';
import { migrate } from './save/migrations';

const game = (seed = 3): GameState => { const g = newGame(seed, 105, 2027, { site: CLASSIC }); g.disaster.tracks.law = 1; mindOf(g); return g; };
const add = (g: GameState, id: string, p: Partial<Person> = {}): Person => {
  const base = g.people[0];
  const q: Person = { ...structuredClone(base), id, first: id, kid: false, age: 35, job: undefined, ...p, skills: { ...structuredClone(base.skills), ...(p.skills ?? {}) } };
  delete q.partner; delete q.parents; delete q.conditions; delete q.kin; delete q.rel;
  g.people.push(q); g.personState.push({ id: q.id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0 });
  return q;
};
const next = (g: GameState) => { g.clock.t += 1; return hearthDay(g); };

describe('habits', () => {
  it('are fixed by the id, about one in five people have none, and kids under eight have none', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `p${i}`);
    const hs = ids.map(id => habitFor({ id, first: id, age: 30, kid: false }));
    expect(hs.map(h => h?.id)).toEqual(ids.map(id => habitFor({ id, first: id, age: 30, kid: false })?.id));
    const none = hs.filter(h => !h).length;
    expect(none).toBeGreaterThan(20); expect(none).toBeLessThan(70);
    expect(new Set(hs.filter(Boolean).map(h => h!.id)).size).toBe(4);
    expect(habitFor({ id: 'p1', first: 'p1', age: 5, kid: true })).toBeNull();
  });
  it('a tinkerer learns mechanics faster; a bookworm only with books', () => {
    const id = Array.from({ length: 400 }, (_, i) => `t${i}`);
    const tink = id.find(i => habitFor({ id: i, first: i, age: 30, kid: false })?.id === 'tinkerer')!;
    const book = id.find(i => habitFor({ id: i, first: i, age: 30, kid: false })?.id === 'bookworm')!;
    const P = (i: string) => ({ id: i, first: i, age: 30, kid: false });
    expect(habitLearn(P(tink), 'mechanic', false)).toBe(HABIT_TUNE.tinker);
    expect(habitLearn(P(tink), 'gardener', false)).toBe(1);
    expect(habitLearn(P(book), 'gardener', false)).toBe(1);
    expect(habitLearn(P(book), 'gardener', true)).toBe(HABIT_TUNE.book);
    const g = game(); expect(learnRate(g, g.people[0], 'builder')).toBeGreaterThan(0);
  });
});

describe('who knows what', () => {
  it('names a single hand, warns when that hand is laid up, once per quarter, and leans the mentor duty toward it', () => {
    const g = game();
    const a = add(g, 'ada', { skills: { ...g.people[0].skills, medic: 6 } });
    for (const p of g.people) if (p !== a) p.skills.medic = 0;
    expect(soleHandSkills(g, a.id)).toContain('medic');
    expect(knowledgeRows(g).find(r => r.skill === 'medic')?.fragile).toBe(false);
    g.personState.find(x => x.id === a.id)!.needs.hurt.push({ what: 'a fall', sev: 30 });
    expect(knowledgeRows(g).find(r => r.skill === 'medic')?.fragile).toBe(true);
    const lines = next(g);
    expect(lines.some(l => l.includes('Only ada') && l.includes('doctoring'))).toBe(true);
    expect(next(g).some(l => l.includes('Only ada'))).toBe(false);
    g.clock.t += HEARTH.warnEvery;
    expect(next(g).some(l => l.includes('Only ada'))).toBe(true);
  });
  it('two hands is not a single point of failure', () => {
    const g = game();
    const a = add(g, 'ada', { skills: { ...g.people[0].skills, medic: 6 } }); const b = add(g, 'bo', { skills: { ...g.people[0].skills, medic: 4 } });
    for (const p of g.people) if (p !== a && p !== b) p.skills.medic = 0;
    expect(soleHandSkills(g, a.id)).not.toContain('medic');
  });
});

describe('sitting up', () => {
  it('a close, steady adult sits up with the shaken: their trauma eases more, the sitter tires, never more than three nights running', () => {
    const g = game();
    const kid = add(g, 'kit', { kid: true, age: 9 }); const mum = add(g, 'mum'); kid.parents = [mum.id];
    for (const p of g.people) if (p !== kid && p !== mum) g.personState.find(x => x.id === p.id)!.needs.died = 1;
    psyOf(g, kid.id).trauma = 40; psyOf(g, mum.id).stress = 10;
    const t0 = psyOf(g, kid.id).trauma;
    const l1 = next(g);
    expect(psyOf(g, kid.id).trauma).toBeCloseTo(t0 - HEARTH.sitTraumaOff);
    expect(g.personState.find(x => x.id === mum.id)!.fatigue).toBe(HEARTH.sitFatigue);
    expect(l1.some(l => l.includes('mum sat up with kit'))).toBe(true);
    next(g); next(g);
    const t3 = psyOf(g, kid.id).trauma;
    next(g);   // the fourth night: she rests
    expect(psyOf(g, kid.id).trauma).toBe(t3);
    next(g);   // and the fifth she can sit again
    expect(psyOf(g, kid.id).trauma).toBeLessThan(t3);
  });
  it('nobody sits up when the only helper is strained, tired or at odds', () => {
    const g = game();
    const pt = add(g, 'pat'), h = add(g, 'hal');
    for (const p of g.people) if (p !== pt && p !== h) g.personState.find(x => x.id === p.id)!.needs.died = 1;
    psyOf(g, pt.id).trauma = 60; psyOf(g, h.id).stress = 80;
    const t0 = psyOf(g, pt.id).trauma;
    next(g);
    expect(psyOf(g, pt.id).trauma).toBe(t0);
  });
});

describe('anniversaries', () => {
  it('a year after a death the close ones have a quiet day; an unmourned death says so', () => {
    const g = game();
    const mum = add(g, 'mum'), kid = add(g, 'kit', { kid: true, age: 10 }); kid.parents = [mum.id];
    g.personState.find(x => x.id === mum.id)!.needs.died = 5;
    lossesOf(g).push({ id: mum.id, at: 5, mourned: false });
    g.clock.t = 5.2; next(g);   // first sight of the loss starts the count
    g.clock.t = 5 + 365 + 0.2;
    const before = psyOf(g, kid.id).stress;
    const out = next(g);
    expect(out.some(l => l.includes('A year since mum died') && l.includes('Nobody ever held a gathering'))).toBe(true);
    expect(psyOf(g, kid.id).stress).toBe(before + HEARTH.annivStress);
    expect(g.lineage.chronicle.some(c => c.text.includes('A year without mum'))).toBe(true);
    expect(next(g).some(l => l.includes('since mum'))).toBe(false);
  });
});

describe('table talk', () => {
  const setup = (talkerLevel: number) => {
    const g = game();
    const a = add(g, 'ann'), b = add(g, 'ben'), c = add(g, 'cy', { skills: { ...g.people[0].skills, negotiator: talkerLevel } });
    for (const p of g.people) if (![a, b, c].includes(p)) g.personState.find(x => x.id === p.id)!.needs.died = 1;
    c.skills.negotiator = talkerLevel;
    const M = mindOf(g); M.rift = { a: a.id, b: b.id, day: dayIndex0(g), until: dayIndex0(g) + 6, over: 'the rationing' };
    const B = bondsOf(g); B.pairs[pairKey(a.id, b.id)] = { warm: 5, strife: 60, mentor: 0, since: 0 };
    g.clock.t += 2;
    return { g, a, b, c };
  };
  const dayIndex0 = (g: GameState) => Math.floor(g.clock.t);
  it('a good talker ends the quarrel early at a cost in rest and gains practice', () => {
    const { g, a, b } = setup(6);
    const out = hearthDay(g);
    expect(out.some(l => l.includes('cy sat ann and ben down'))).toBe(true);
    expect(bondsOf(g).pairs[pairKey(a.id, b.id)].strife).toBeLessThanOrEqual(30);
    expect(mindOf(g).rift!.until).toBe(Math.floor(g.clock.t));
    expect(g.personState.find(x => x.id === a.id)!.fatigue).toBe(HEARTH.talkFatigue);
  });
  it('with nobody who can, the log says why, once a month, and nothing is punished', () => {
    const { g, a, b } = setup(0);
    const out = hearthDay(g);
    expect(out.some(l => l.includes('nobody at the table is good at the hard talks'))).toBe(true);
    expect(bondsOf(g).pairs[pairKey(a.id, b.id)].strife).toBe(60);
    expect(next(g).some(l => l.includes('hard talks'))).toBe(false);
  });
});

describe('save', () => {
  it('v137 saves migrate with no hearth and play on', () => {
    const g = game(); g.version = 137; delete g.hearth;
    const m = migrate(structuredClone(g) as never);
    expect(m.hearth).toBeUndefined();
    expect(hearthDay(m)).toEqual([]);
    expect(hearthOf(m).day).toBeGreaterThanOrEqual(-1);
  });
});

describe('difficulty', () => {
  const scenario = (diff?: 'cozy' | 'standard' | 'hardcore') => {
    const g = game(); if (diff) g.disaster.difficulty = diff;
    const kid = add(g, 'kit', { kid: true, age: 9 }), mum = add(g, 'mum'); kid.parents = [mum.id];
    for (const p of g.people) if (p !== kid && p !== mum) g.personState.find(x => x.id === p.id)!.needs.died = 1;
    psyOf(g, kid.id).trauma = 50;
    return g;
  };
  it.each(['cozy', 'hardcore'] as const)('%s is untouched: hearthDay writes nothing and no sole-hand lean', d => {
    const g = scenario(d), base = structuredClone(scenario(d));
    for (let i = 0; i < 20; i++) expect(next(g)).toEqual([]);
    expect(g.hearth).toBeUndefined();
    expect(g.mind).toEqual(base.mind); expect(g.personState).toEqual(base.personState); expect(g.bonds).toEqual(base.bonds);
    expect(soleHandSkills(g, g.people[0].id)).toEqual([]);
  });
  it('standard does act, and an undefined difficulty counts as standard', () => {
    const g = scenario(); delete (g.disaster as { difficulty?: string }).difficulty;
    const before = psyOf(g, 'kit').trauma;
    next(g);
    expect(psyOf(g, 'kit').trauma).toBeLessThan(before);
  });
  it('habits do not change learning outside standard', () => {
    const c = scenario('cozy'), st = scenario('standard');
    const ids = Array.from({ length: 400 }, (_, i) => `t${i}`);
    const tink = ids.find(i => habitFor({ id: i, first: i, age: 30, kid: false })?.id === 'tinkerer')!;
    for (const g of [c, st]) { const q = add(g, tink); q.first = tink; }
    const a = learnRate(c, c.people.find(p => p.id === tink)!, 'mechanic'), b = learnRate(st, st.people.find(p => p.id === tink)!, 'mechanic');
    expect(b / a).toBeCloseTo(HABIT_TUNE.tinker);
  });
  it('fatigue never passes 100', () => {
    const g = scenario(); g.personState.find(x => x.id === 'mum')!.fatigue = 62;
    next(g); expect(g.personState.find(x => x.id === 'mum')!.fatigue!).toBeLessThanOrEqual(100);
  });
});
