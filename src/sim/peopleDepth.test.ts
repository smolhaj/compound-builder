import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { lineageDay } from './lineage';
import { BIRTH_GAP, bestForMap, birthOdds, inFirstWeeks, moodAlert, moodLine, partnerOdds, planRows, skillGaps, trialRead } from './peopleDepth';
import { watchNow } from './daily';
import { migrate } from './save/migrations';

const live = (g: GameState, days: number) => { const t0 = Math.floor(g.clock.t); for (let d = 1; d <= days; d++) { g.clock.t = t0 + d; lineageDay(g); } };

describe('best for and gaps', () => {
  it('names a level-3 best hand and flags a missing skill with a fix', () => {
    const g = newGame(7);
    for (const p of g.people) for (const k of ['medic', 'mechanic'] as const) p.skills[k] = 0;
    g.people[0].skills.gardener = 6;
    expect(bestForMap(g)[g.people[0].id]?.some(x => x.startsWith('the garden'))).toBe(true);
    const gaps = skillGaps(g);
    expect(gaps.map(x => x.skill)).toEqual(expect.arrayContaining(['medic', 'mechanic']));
    expect(gaps.find(x => x.skill === 'mechanic')!.text).toMatch(/pump/);
    g.people[1].skills.medic = 3;
    expect(skillGaps(g).some(x => x.skill === 'medic')).toBe(false);
  });
  it('the first-weeks window closes', () => {
    const g = newGame(7);
    expect(inFirstWeeks(g)).toBe(true);
    g.clock.t = 100;
    expect(inFirstWeeks(g)).toBe(false);
  });
});

describe('a trial read', () => {
  it('speaks of hours and food only, and holds its verdict for a week', () => {
    const g = newGame(7); g.clock.t = 10;
    const p = g.people.filter(x => !x.kid).slice(0, 2);
    const base = { from: 4, people: p, hungry: 0, fed: 12000 };
    expect(trialRead(g, { ...base, worked: 20 }).verdict).toBeNull();
    g.clock.t = 14;
    expect(trialRead(g, { ...base, worked: 2 * 2 * 10 }).verdict).toMatch(/very little/);
    expect(trialRead(g, { ...base, worked: 2 * 6 * 10 }).verdict).toMatch(/fair/);
    expect(trialRead(g, { ...base, worked: 2 * 6 * 10 }).perAdult).toBeCloseTo(6);
  });
});

describe('courtship and children', () => {
  it('an adult child courts (a line first), then a couple; the card shows the odds', () => {
    let seenLine = 0, couples = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const g = newGame(seed);
      for (const p of g.people) if (p.kid) { p.age = 19; p.kid = false; }
      g.disaster.tracks.law = 1;
      live(g, 365 * 6);
      seenLine += g.lineage.chronicle.filter(e => e.kind === 'partner' && /walking out|evenings/.test(e.text)).length;
      couples += g.people.filter(p => !p.kid && p.partner && !p.elder).length;
    }
    expect(seenLine).toBeGreaterThan(0);
    expect(couples).toBeGreaterThan(12);
  });
  it('odds are modest and "not now" holds courtships and births off', () => {
    expect(partnerOdds(true, false)).toBeLessThan(0.25);
    expect(birthOdds(true, 0)).toBeLessThan(0.15);
    expect(BIRTH_GAP).toBeGreaterThanOrEqual(365);
    const g = newGame(2);
    g.lineage.planning = 'wait';
    for (const p of g.people) if (p.kid) { p.age = 25; p.kid = false; }
    live(g, 365 * 5);
    expect(g.lineage.courting ?? []).toHaveLength(0);
    expect(g.lineage.chronicle.some(e => /expecting|walking out/.test(e.text))).toBe(false);
    expect(planRows(g).length).toBeGreaterThan(0);
  });
});

describe('a middling mood', () => {
  it('slows the watch a little between 35 and 55 and not at all above', () => {
    expect(moodAlert(70)).toBe(1);
    expect(moodAlert(55)).toBe(1);
    expect(moodAlert(45)).toBeCloseTo(0.95);
    expect(moodAlert(35)).toBeCloseTo(0.9);
    expect(moodAlert(10)).toBeCloseTo(0.9);
    const g = newGame(4);
    g.personState[0].task = 'watch';
    g.personState[0].fatigue = 0;
    g.personState[0].needs.morale = 70;
    const hi = watchNow(g)[0].alert;
    g.personState[0].needs.morale = 40;
    expect(watchNow(g)[0].alert).toBeLessThan(hi);
  });
  it('reads in one line', () => {
    const g = newGame(4);
    g.personState.forEach(ps => (ps.needs.morale = 80));
    expect(moodLine(g).tone).toBe('good');
    g.personState.forEach(ps => (ps.needs.morale = 45));
    expect(moodLine(g).tone).toBe('warn');
  });
});

describe('save v119', () => {
  it('a v118 save loads with no courtship under way and planning open', () => {
    const g = newGame(3);
    const raw = JSON.parse(JSON.stringify(g)); raw.version = 118; delete raw.lineage.courting; delete raw.lineage.planning;
    const m = migrate(raw);
    expect(m.version).toBeGreaterThanOrEqual(119);
    expect(m.lineage.planning).toBeUndefined();
  });
});
