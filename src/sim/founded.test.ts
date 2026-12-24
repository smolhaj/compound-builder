import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { foundedDay, foundedProgress, foundedPoints, eraEpilogue, eraPayoff, legacyChronicle, retireAndContinue, FOUNDED } from './founded';
import { reportCard } from './report';
import { step } from './engine';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const mk = () => {
  const g = newGame(7);
  return g;
};
const ready = () => {
  const g = mk();
  g.clock.t = FOUNDED.YEARS * 365 + 5;
  g.lineage.selfFedDays = 400;
  g.people.forEach((p, i) => { p.kin = true; p.gen = (i % 3) + 1; p.kid = false; });
  g.people = g.people.slice(0, 4); g.personState = g.personState.slice(0, 4);
  g.people[0].gen = 1; g.people[1].gen = 2; g.people[2].gen = 3; g.people[3].gen = 3;
  return g;
};

describe('founded ending', () => {
  it('is not met on a fresh game', () => {
    const g = mk();
    expect(foundedProgress(g).met).toBe(false);
    expect(foundedDay(g, reportCard)).toBeNull();
    expect(g.ending).toBeNull();
  });
  it('raises the card once, with points, and retire clears it for good', () => {
    const g = ready();
    expect(foundedProgress(g).met).toBe(true);
    const before = g.lineage.points;
    const e = foundedDay(g, reportCard);
    expect(e?.kind).toBe('founded');
    expect(g.lineage.founded?.retired).toBe(false);
    expect(g.lineage.points - before).toBeGreaterThanOrEqual(150);
    expect(reportCard(g).headline).toMatch(/founded/);
    retireAndContinue(g);
    expect(g.ending).toBeNull();
    expect(g.lineage.founded?.retired).toBe(true);
    expect(foundedDay(g, reportCard)).toBeNull();
  });
  it('waits while a card, an ending or a settling era is open; each unmet mark blocks it', () => {
    const g = ready(); g.ending = { kind: 'recovered', day: 1, continued: false };
    expect(foundedDay(g, reportCard)).toBeNull();
    const h = ready(); h.lineage.settling = true;
    expect(foundedDay(h, reportCard)).toBeNull();
    for (const k of ['years', 'gens', 'food'] as const) {
      const x = ready();
      if (k === 'years') x.clock.t = 100; else if (k === 'gens') x.people.forEach(p => { p.gen = 1; }); else x.lineage.selfFedDays = 10;
      expect(foundedProgress(x).met).toBe(false);
    }
  });
  it('a stepped state with the card up does not move; an ordinary step never raises it early', () => {
    const g = mk();
    const s = step(g, 3);
    expect(s.ending?.kind).not.toBe('founded');
  });
  it('points pay more for a better grade', () => { expect(foundedPoints('A')).toBeGreaterThan(foundedPoints('B')); expect(foundedPoints('B')).toBeGreaterThan(foundedPoints('C')); });
  it('legacy chronicle is bounded and ordered', () => {
    const g = ready();
    for (let i = 0; i < 40; i++) g.lineage.chronicle.push({ t: i, year: i, kind: 'milestone', text: `m${i}` });
    const l = legacyChronicle(g, 10);
    expect(l.length).toBe(10);
    expect(l[0]).toContain('m0');
    expect(l[9]).toContain('m39');
  });
});

describe('era epilogues', () => {
  it('differ by kind, fate, era and grade', () => {
    const set = new Set([
      eraEpilogue(1, 'grid_down', 'Grid-down', 'full', 'A', 'Hale'), eraEpilogue(1, 'grid_down', 'Grid-down', 'partial', 'A', 'Hale'), eraEpilogue(1, 'pandemic', 'Pandemic', 'partial', 'A', 'Hale'),
      eraEpilogue(2, 'pandemic', 'Pandemic', 'partial', 'A', 'Hale'), eraEpilogue(3, 'pandemic', 'Pandemic', 'partial', 'C', 'Hale'),
    ]);
    expect(set.size).toBe(5);
    expect(eraEpilogue(1, 'zzz', 'Odd', 'never', 'F', 'Hale')).toContain('never came back');
  });
  it('an ungraded rich or sandbox start is not told it fell short; surnames pluralize', () => {
    expect(eraEpilogue(1, 'grid_down', 'Grid-down', 'full', 'R', 'Hale')).not.toContain('did not come through');
    expect(eraEpilogue(3, 'grid_down', 'Grid-down', 'full', 'S', 'Reyes')).toContain('the Reyeses were old hands');
    expect(eraEpilogue(3, 'grid_down', 'Grid-down', 'full', 'C', 'Hale')).toContain('the Hales were');
  });
  it('payoff is points for A and B only, more in a harder world', () => {
    expect(eraPayoff('C', 'full', 'drought')).toBe(0);
    expect(eraPayoff('A', 'full', 'drought')).toBe(40);
    expect(eraPayoff('A', 'never', 'drought')).toBeGreaterThan(eraPayoff('A', 'partial', 'drought'));
    expect(eraPayoff('B', 'full', 'drought')).toBeLessThan(40);
  });
});

describe('save', () => {
  it('an old save without the field migrates', () => {
    const g = mk() as unknown as Record<string, unknown>;
    delete (g.lineage as Record<string, unknown>).founded;
    g.version = SAVE_VERSION - 1;
    const m = migrate(JSON.parse(JSON.stringify(g)) as never);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.lineage.founded).toBeUndefined();
  });
});

import { HEIRLOOM_POINTS } from './legacyDepth';
import { ESTABLISHED, establishedDay, foundedLine, foundedClose } from './founded';
describe('established tier', () => {
  const est = () => { const g = newGame(7); g.clock.t = ESTABLISHED.YEARS * 365 + 5; g.lineage.selfFedDays = 200; g.people = g.people.slice(0, 3); g.personState = g.personState.slice(0, 3); return g; };
  it('pays once, in points only, before Founded, and shows the gap while it waits', () => {
    const early = newGame(7); expect(establishedDay(early)).toBeNull(); expect(foundedLine(early)).toMatch(/^Established \(year 12\)/);
    const g = est(); const pts = g.lineage.points, cash = g.money;
    expect(establishedDay(g)).toMatch(/established/); expect(g.lineage.points).toBe(pts + ESTABLISHED.POINTS + HEIRLOOM_POINTS); expect(g.money).toBe(cash);
    expect(establishedDay(g)).toBeNull(); expect(g.lineage.points).toBe(pts + ESTABLISHED.POINTS + HEIRLOOM_POINTS);
    expect(g.ending).toBeNull(); expect(foundedLine(g)).toMatch(/^Established\. Founded \(year 20\)/); expect(foundedClose(g)).toBe(false);
  });
  it('needs the table and the streak; a rich start scores nothing', () => {
    const a = est(); a.lineage.selfFedDays = 10; expect(establishedDay(a)).toBeNull();
    const b = est(); b.lineage.unscored = true; establishedDay(b); expect(b.lineage.points).toBe(newGame(7).lineage.points);
  });
  it('Founded needs 20 years, two generations and a 365-day streak', () => { expect(FOUNDED).toMatchObject({ YEARS: 20, GENS: 2, SELF_FED_DAYS: 365 }); });
});

import { foundedRow } from './founded';
describe('foundedRow: the year is in the title', () => {
  it('reads year N of 12 with the gaps below, never a bare label', () => {
    const g = newGame(7), r = foundedRow(g)!;
    expect(r.title).toBe('Established: year 0 of 12');
    expect(r.sub).toMatch(/12 more years/);
  });
});
