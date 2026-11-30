import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC } from './site';
import { TRAITS, backing, hasTrait, rivalFriction, temperFit, temperGrief, temperReading, traitsFor, TEMPER } from './temperament';
import { bondsOf, bondsDay, pairKey } from './bonds';
import { griefFor, mindFit, mindWork, psyOf, reading, fightNerves } from './mind';
import { lossesOf } from './grief';
import { traitsOf } from './defenderTraits';
import { dailyOf, setFocus } from './daily';
import { birthdayDigest, birthdayLineAge, isMilestoneAge } from './birthdays';

const game = (seed = 3): GameState => { const g = newGame(seed, 105, 2027, { site: CLASSIC }); g.disaster.tracks.law = 1; return g; };

describe('traits', () => {
  it('are two distinct, stable, non-clashing traits per person', () => {
    const g = game(); const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const p = { id: `p${i}`, first: `N${i}` }, a = traitsFor(p), b = traitsFor(p);
      expect(a.map(t => t.id)).toEqual(b.map(t => t.id));
      expect(a[0].id).not.toBe(a[1].id);
      expect(!(hasTrait(p, 'night_owl') && hasTrait(p, 'early_bird'))).toBe(true);
      expect(!(hasTrait(p, 'cheerful') && hasTrait(p, 'worrier'))).toBe(true);
      a.forEach(t => seen.add(t.id));
    }
    expect(seen.size).toBe(Object.keys(TRAITS).length);
    expect(g.people.length).toBeGreaterThan(0);
  });
  it('each has one concrete modifier', () => {
    const find = (id: string) => { for (let i = 0; i < 500; i++) { const p = { id: `q${i}`, first: `M${i}` }; if (hasTrait(p, id as never)) return p; } throw new Error(id); };
    expect(temperFit(find('night_owl'), 'watch')).toBe(TEMPER.nightOwl);
    expect(temperFit(find('early_bird'), 'watch')).toBe(TEMPER.earlyBird);
    expect(temperFit(find('night_owl'), 'garden')).toBe(1);
    expect(temperGrief(find('tender') as never)).toBe(TEMPER.tenderGrief);
    expect(temperReading(find('cheerful') as never, true).helps[0][1]).toBe(TEMPER.cheerful);
    expect(temperReading(find('worrier') as never, false).weighs).toHaveLength(0);
    expect(temperReading(find('worrier') as never, true).weighs[0][1]).toBe(TEMPER.worrier);
  });
  it('shows up in the roster fit and the daily reading', () => {
    const g = game(); g.mind = undefined;
    const owl = g.people.find(p => hasTrait(p, 'night_owl'));
    if (owl) expect(mindFit(g, owl.id, 'watch')).toBeCloseTo(TEMPER.nightOwl);
    const ch = g.people.find(p => hasTrait(p, 'cheerful'));
    if (ch) { psyOf(g, ch.id); expect(reading(g, ch).helps.map(h => h[0])).toContain('a cheerful nature'); }
  });
});

describe('rivals, lost friends, friends in a fight', () => {
  const two = (g: GameState) => g.people.filter(p => !p.kid).slice(0, 2);
  it('a rival on the same duty costs work; apart, nothing', () => {
    const g = game(); const [a, b] = two(g);
    bondsOf(g).pairs[pairKey(a.id, b.id)] = { warm: 0, strife: 50, mentor: 0, since: 0, tag: 'rival' };
    const plan = dailyOf(g).plan;
    plan.hours[a.id] = Array(24).fill('sleep'); plan.hours[b.id] = Array(24).fill('sleep');
    expect(rivalFriction(g, a.id)).toBe(1);
    for (let h = 8; h < 12; h++) { plan.hours[a.id][h] = 'garden'; plan.hours[b.id][h] = 'garden'; }
    expect(rivalFriction(g, a.id)).toBe(TEMPER.rivalWork);
    psyOf(g, a.id);
    const base = mindWork(g, a.id);
    delete bondsOf(g).pairs[pairKey(a.id, b.id)];
    expect(mindWork(g, a.id)).toBeGreaterThan(base);
  });
  it('a friend or mentor who dies is grieved like close kin', () => {
    const g = game(); const adults = g.people.filter(p => !p.kid); const [a, b] = [adults[0], adults[adults.length - 1]];
    expect(a.id).not.toBe(b.id);
    for (const q of g.people) { q.partner = undefined; q.parents = undefined; q.kin = false; }
    bondsOf(g).pairs[pairKey(a.id, b.id)] = { warm: 80, strife: 0, mentor: 0, since: 0, tag: 'friend' };
    const before = griefFor(g, a);
    g.personState.find(x => x.id === b.id)!.needs.died = g.clock.t;
    bondsDay(g);
    expect(lossesOf(g).find(l => l.id === b.id)?.close).toContain(a.id);
    const after = griefFor(g, a);
    expect(after).toBeGreaterThan(before);
    // a stranger-level loss (no bond) would be 0.3 closeness; the friend counts at least 0.8
    expect(after).toBeGreaterThanOrEqual(9 * 0.8 * (hasTrait(a, 'tender') ? TEMPER.tenderGrief : 1) - 0.01);
  });
  it('a friend at home, and whoever carried them, steady them in a fight', () => {
    const g = game(); const [a, b] = two(g);
    psyOf(g, a.id).trauma = 30;
    const f0 = fightNerves(g, a).freeze;
    const key = pairKey(a.id, b.id);
    bondsOf(g).pairs[key] = { warm: 80, strife: 0, mentor: 0, since: 0, tag: 'friend' };
    expect(backing(g, a.id).friend).toBe(b.id);
    expect(fightNerves(g, a).freeze).toBeCloseTo(f0 * TEMPER.friendFreeze);
    bondsOf(g).pairs[key].carriedBy = b.id;
    expect(backing(g, a.id).carrier).toBe(b.id);
    const none = traitsOf(g, a, () => undefined);
    const withUnit = traitsOf(g, a, id => (id === b.id ? 'u1' : undefined));
    expect(withUnit.history).toContain('carried_by_friend');
    expect(none.history).not.toContain('carried_by_friend');
  });
});

describe('pinned duty is honored by the roster', () => {
  it('setFocus pins and the plan assigns that duty first', () => {
    const g = game(); const p = g.people.find(x => !x.kid)!;
    expect(setFocus(g, p.id, 'cleaning')).toBeNull();
    expect(dailyOf(g).plan.focus?.[p.id]).toBe('cleaning');
    expect(setFocus(g, p.id, null)).toBeNull();
    expect(dailyOf(g).plan.focus?.[p.id]).toBeUndefined();
  });
});

describe('birthdays', () => {
  it('only milestone ages get a line, 18 belongs to coming of age', () => {
    expect([1, 6, 12, 18, 40, 65].every(isMilestoneAge)).toBe(true);
    expect(isMilestoneAge(9)).toBe(false);
    expect(birthdayLineAge(18)).toBe(false);
    expect(birthdayLineAge(40)).toBe(true);
  });
  it('the yearly digest folds the rest into one line', () => {
    const g = game();
    g.people.forEach((p, i) => { p.kin = true; p.age = 20 + i; p.kid = false; });
    const line = birthdayDigest(g.people)!;
    expect(line.startsWith("This year's birthdays:")).toBe(true);
    expect(birthdayDigest(g.people.map(p => ({ ...p, age: 40 })))).toBeNull();
  });
});

describe('birthday party words', () => {
  it('an ordinary birthday call is silent in the log, a milestone one is not', async () => {
    const { callGathering } = await import('./gatherings');
    const g = game(); const p = g.people[0]; p.kin = true;
    p.age = 9; let n = g.log.length;
    callGathering(g, 'birthday', p.id, true);
    expect(g.log.length).toBe(n);
    dailyOf(g).social.active = null; dailyOf(g).social.last = {};
    p.age = 12; n = g.log.length;
    callGathering(g, 'birthday', p.id, false);
    expect(g.log.length).toBe(n + 1);
  });
});
