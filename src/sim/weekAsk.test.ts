import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { answerAsk, answerProblem, buildAsk, choreRows, choreWindow, weeklyDay, weeklyOf, weekAskAlert, REPAIR_BREAK_USD, doChore } from './weekAsk';
import { regionFor } from './climate';
import { calendarOf } from './state';

const game = (seed = 5, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState => {
  const g = newGame(seed, 105, 2027, { difficulty });
  g.structures.push({ id: 'a', kind: 'garden', x: 0, z: 0, rot: 0, stage: 99, done: 1, supplied: true, finishedAt: 0 } as GameState['structures'][number]);
  return g;
};
const goToDoy = (g: GameState, doy: number) => { const c = calendarOf(g.clock); g.clock.t += (doy - c.doy + 365) % 365; };
const advanceDays = (g: GameState, n: number): string[] => { const out: string[] = []; for (let i = 0; i < n; i++) { g.clock.t += 1; out.push(...weeklyDay(g)); } return out; };

describe('weekly asks', () => {
  it('raises one ask a week, lapses it to the free option, and is seeded', () => {
    const a = game(), b = game();
    advanceDays(a, 40); advanceDays(b, 40);
    expect(weeklyOf(a).ask?.kind).toBe(weeklyOf(b).ask?.kind);
    const first = weeklyOf(a).ask; expect(first).toBeTruthy();
    expect(first!.options).toHaveLength(3);
    const money = a.money; advanceDays(a, 8);
    expect(a.money).toBe(money);
    expect(weeklyOf(a).lapsed).toBeGreaterThan(0);
  });
  it('says so in the log when the ask is raised, and marks the Supplies tab until it is answered', () => {
    const g = game();
    expect(weekAskAlert(g)).toBeUndefined();
    const lines = advanceDays(g, 10);
    const ask = weeklyOf(g).ask; expect(ask).toBeTruthy();
    expect(lines.some(l => l.startsWith(`This week: ${ask!.title}`))).toBe(true);
    expect(weekAskAlert(g)?.tone).toBe('warn');
    expect(weekAskAlert(g)?.why).toContain(ask!.title);
    weeklyOf(g).ask = null;
    expect(weekAskAlert(g)).toBeUndefined();
  });
  it('does not repeat a kind straight away', () => {
    const g = game(); const kinds: string[] = [];
    for (let i = 0; i < 30; i++) { advanceDays(g, 7); const k = weeklyOf(g).ask?.kind; if (k) kinds.push(k); }
    for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
  });
  it('a tradeoff costs what it says and refuses when cash is short', () => {
    const g = game(); weeklyOf(g).ask = buildAsk(g, 'repair', 3);
    const m = g.money; expect(answerAsk(g, 'fix')).toContain('fixed'); expect(g.money).toBe(m - 140);
    weeklyOf(g).ask = buildAsk(g, 'repair', 4); g.money = 10;
    expect(answerProblem(g, 'fix')).toMatch(/need \$/);
    expect(answerAsk(g, 'fix')).toBeNull();
  });
  it('putting repairs off three times breaks something on Standard but never on Cozy', () => {
    const s = game(), c = game(1, 'cozy');
    for (const g of [s, c]) for (let i = 0; i < 3; i++) { weeklyOf(g).ask = buildAsk(g, 'repair', i); answerAsk(g, 'wait'); }
    expect(s.money).toBe(game().money - REPAIR_BREAK_USD);
    expect(c.money).toBe(game(1, 'cozy').money);
  });
});

describe('chore calendar', () => {
  it('a missed woodpile deadline costs money on Standard, a fraction on Cozy, and mood only off Cozy', () => {
    const run = (d: 'cozy' | 'standard') => {
      const g = game(3, d); g.stock.firewood = 0; g.money = 20000;
      const r = regionFor(g.site); expect(r.cold).toBeGreaterThan(0.3);
      const win = choreWindow(g, 'woodpile')!; goToDoy(g, win[1] - 1);
      const mor = g.personState[0].needs.morale;
      const lines = advanceDays(g, 1);
      return { spent: 20000 - g.money, lines, mood: g.personState[0].needs.morale - mor, wood: g.stock.firewood };
    };
    const s = run('standard'), c = run('cozy');
    expect(s.spent).toBeGreaterThan(0); expect(c.spent).toBeLessThan(s.spent); expect(c.mood).toBe(0); expect(s.mood).toBeLessThan(0);
    expect(s.wood).toBeGreaterThan(0);
  });
  it('a well-stocked woodpile is met with no cost', () => {
    const g = game(3); g.stock.firewood = 200; g.money = 5000;
    const win = choreWindow(g, 'woodpile')!; goToDoy(g, win[1] - 1);
    const lines = advanceDays(g, 1);
    expect(lines.join()).toContain('Woodpile for winter: done in time'); expect(lines.join()).not.toContain('scramble');
  });
  it('doing the harvest chore pays and credits a basket; missing it costs soil and mood', () => {
    const g = game(3); g.money = 1000;
    const win = choreWindow(g, 'harvest')!; goToDoy(g, win[1] - 10);
    expect(choreRows(g).some(r => r.id === 'harvest' && r.canDo)).toBe(true);
    expect(doChore(g, 'harvest')).toBeNull(); expect(g.money).toBeLessThan(1000);
    const h = game(3); goToDoy(h, win[1] - 1); const m = h.personState[0].needs.morale;
    advanceDays(h, 1); expect(h.personState[0].needs.morale).toBeLessThan(m);
  });
  it('reminds ahead of a deadline, once each', () => {
    const g = game(3); g.stock.firewood = 0;
    const win = choreWindow(g, 'woodpile')!; goToDoy(g, win[1] - 24);
    const lines = advanceDays(g, 22).filter(l => l.startsWith('Woodpile'));
    expect(lines.length).toBeGreaterThanOrEqual(2); expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('free options on a slightly negative balance', () => {
  it('can still be taken (checking can dip a few cents under zero)', () => {
    const g = game();
    advanceDays(g, 40);
    const ask = weeklyOf(g).ask!;
    g.money = -0.5;
    const free = ask.options.find(o => o.id === 'keep' || o.id === 'wait' || o.id === 'stay' || o.id === 'dry' || o.id === 'eat' || o.id === 'family' || o.id === 'defer' || o.id === 'ignore' || o.id === 'talk' || o.id === 'press' || o.id === 'stand' || o.id === 'lean')!;
    expect(free).toBeTruthy();
    expect(answerProblem(g, free.id)).toBeNull();
  });
});
