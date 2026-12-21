import { describe, expect, it } from 'vitest';
import { newGame } from '../sim/state';
import { DUTY, canDo, setFocus } from '../sim/daily';
import { NO_PREFS, PINNABLE, parsePrefs, quickOptions, remember, topThree } from './quickTask';

const adult = (g: ReturnType<typeof newGame>) => g.people.find(p => !p.kid)!;
const kid = (g: ReturnType<typeof newGame>) => g.people.find(p => p.kid && p.age >= 6);

describe('quick task options', () => {
  it('lists only work this person can be pinned to, never classes, drills or the road post', () => {
    const g = newGame(11);
    for (const p of g.people) {
      const o = quickOptions(g, p.id);
      expect(o.length).toBeGreaterThan(0);
      for (const x of o) { expect(canDo(p, x.duty)).toBe(true); expect(DUTY[x.duty].work).toBe(true); expect(['study', 'drill', 'post']).not.toContain(x.duty); }
    }
    expect(PINNABLE).not.toContain('sleep');
  });

  it('a kid is offered fewer tasks than an adult', () => {
    const g = newGame(11), k = kid(g);
    if (!k) return;
    k.age = 8;
    expect(quickOptions(g, k.id).length).toBeLessThan(quickOptions(g, adult(g).id).length);
  });

  it('says what the task needs, and what it would take them off once they are pinned elsewhere', () => {
    const g = newGame(11), a = adult(g);
    expect(setFocus(g, a.id, 'wood')).toBeNull();
    const o = quickOptions(g, a.id);
    expect(o.find(x => x.duty === 'wood')!.current).toBe(true);
    expect(o.find(x => x.duty === 'wood')!.takesOff).toBeNull();
    const rep = o.find(x => x.duty === 'repairs')!;
    expect(rep.takesOff).toBe('Wood (pinned)');
    expect(rep.needs.length).toBeGreaterThan(3);
  });

  it('counts the others already on a task', () => {
    const g = newGame(11), [a, b] = g.people.filter(p => !p.kid);
    setFocus(g, a.id, 'kitchen');
    expect(quickOptions(g, b.id).find(x => x.duty === 'kitchen')!.others).toBe(1);
    expect(quickOptions(g, a.id).find(x => x.duty === 'kitchen')!.others).toBe(0);
  });

  it('nobody dead or gone gets a menu', () => {
    const g = newGame(11), a = adult(g);
    g.personState.find(s => s.id === a.id)!.needs.died = 1;
    expect(quickOptions(g, a.id)).toEqual([]);
  });
});

describe('what it takes them off', () => {
  it('names the planner pick in work hours and nothing when they are asleep', () => {
    const g = newGame(11), a = adult(g);
    g.clock.t = Math.floor(g.clock.t) + 0.42;
    const day = quickOptions(g, a.id).filter(x => x.takesOff);
    expect(day.length).toBeGreaterThan(0);
    for (const x of day) expect(x.takesOff).toContain("(the planner's pick)");
    g.clock.t = Math.floor(g.clock.t) + 0.8;   // 01:12 (the clock starts at 06:00)
    expect(quickOptions(g, a.id).every(x => x.takesOff === null)).toBe(true);
  });
});

describe('remembered choices', () => {
  it('puts the last choice first, then the three most used, and tags them', () => {
    const g = newGame(11), a = adult(g);
    let pr = NO_PREFS;
    for (const d of ['garden', 'garden', 'garden', 'wood', 'wood', 'water', 'kitchen', 'repairs'] as const) pr = remember(pr, a.id, d);
    const o = quickOptions(g, a.id, pr);
    expect(o[0].duty).toBe('repairs'); expect(o[0].tag).toBe('last');
    expect(topThree(g, a.id, pr).slice(0, 3)).toEqual(['garden', 'wood', expect.any(String)]);
    expect(o.slice(1, 4).map(x => x.duty)).toEqual(expect.arrayContaining(['garden', 'wood']));
    expect(o.filter(x => x.tag === 'top').length).toBe(3);
  });

  it('is per person: another person starts with their own order', () => {
    const g = newGame(11), [a, b] = g.people.filter(p => !p.kid);
    const pr = remember(remember(NO_PREFS, a.id, 'wood'), a.id, 'wood');
    expect(topThree(g, a.id, pr)[0]).toBe('wood');
    expect(quickOptions(g, b.id, pr).find(x => x.tag === 'last')).toBeUndefined();
  });

  it('remember does not change the old preferences', () => {
    const a = remember(NO_PREFS, 'p1', 'garden');
    expect(NO_PREFS.counts).toEqual({});
    expect(a.last.p1).toBe('garden');
    expect(a.counts.p1.garden).toBe(1);
  });

  it('round-trips through the saved text and shrugs off junk', () => {
    const a = remember(remember(NO_PREFS, 'p1', 'garden'), 'p2', 'wood');
    expect(parsePrefs(JSON.stringify(a))).toEqual(a);
    expect(parsePrefs('not json')).toEqual(NO_PREFS);
    expect(parsePrefs(null)).toEqual(NO_PREFS);
    expect(parsePrefs(JSON.stringify({ counts: { p1: { sleep: 4, garden: 'x' } }, last: { p1: 'post' } }))).toEqual({ counts: { p1: {} }, last: {} });
  });
});
