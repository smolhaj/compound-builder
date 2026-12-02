import { describe, expect, it } from 'vitest';
import { addFoodKcal } from './pantry';
import { newGame, type GameState } from './state';
import { answerAsk, buildAsk, establishedPlace, lapseAsk, safeAnswer, scaled, SCALE_MAX, stakeScale, TIER2_KINDS, weeklyDay, weeklyOf } from './weekAsk';

const game = (seed = 5, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState => {
  const g = newGame(seed, 105, 2027, { difficulty });
  g.structures.push({ id: 'a', kind: 'garden', x: 0, z: 0, rot: 0, stage: 99, done: 1, supplied: true, finishedAt: 0 } as GameState['structures'][number]);
  return g;
};
const advanceDays = (g: GameState, n: number): void => { for (let i = 0; i < n; i++) { g.clock.t += 1; weeklyDay(g); } };
const rich = (g: GameState, usd: number): GameState => { g.money = usd; return g; };

describe('stakes scale with the place', () => {
  it('is 1 at the starting purse, grows with cash, is bounded, and Cozy rises more gently', () => {
    expect(stakeScale(game())).toBe(1);
    const a = stakeScale(rich(game(), 120000)), b = stakeScale(rich(game(), 10_000_000));
    expect(a).toBeGreaterThan(2); expect(b).toBe(SCALE_MAX); expect(SCALE_MAX).toBeLessThanOrEqual(4);
    expect(stakeScale(rich(game(1, 'cozy'), 120000))).toBeLessThan(a / 1.3);
    expect(scaled(rich(game(), 120000), 140)).toBeGreaterThan(400);
  });
  it('prices on the card follow the scale and answering charges the scaled price', () => {
    const g = rich(game(), 200000); weeklyOf(g).ask = buildAsk(g, 'repair', 3);
    const fix = scaled(g, 140); expect(fix).toBeGreaterThan(140);
    expect(weeklyOf(g).ask!.options[0].detail).toContain(`$${fix}`);
    answerAsk(g, 'fix'); expect(g.money).toBe(200000 - fix);
  });
  it('second-tier asks appear only for established places', () => {
    const poor = game(), wealthy = game(); wealthy.money = 400000;
    wealthy.structures.push(...Array.from({ length: 30 }, (_, i) => ({ id: `h${i}`, kind: 'farmhouse', x: i, z: 0, rot: 0, stage: 99, done: 1, supplied: true, finishedAt: 0 } as GameState['structures'][number])));
    const seen = new Set<string>(), seenPoor = new Set<string>();
    for (let i = 0; i < 280; i++) { advanceDays(wealthy, 1); advanceDays(poor, 1); const a = weeklyOf(wealthy).ask?.kind, b = weeklyOf(poor).ask?.kind; if (a) seen.add(a); if (b) seenPoor.add(b); }
    expect(establishedPlace(poor)).toBe(false);
    for (const k of TIER2_KINDS) expect(seenPoor.has(k)).toBe(false);
    expect([...seen].some(k => (TIER2_KINDS as readonly string[]).includes(k))).toBe(true);
  });
});

describe('a lapsed ask costs something', () => {
  const stocked = (d: 'cozy' | 'standard') => rich(game(2, d), 100000);
  it('a lapsed repair counts as owed; three break something on Standard, never on Cozy', () => {
    const s = stocked('standard'), c = stocked('cozy');
    for (const g of [s, c]) for (let i = 0; i < 3; i++) { weeklyOf(g).ask = buildAsk(g, 'repair', i); lapseAsk(g, weeklyOf(g).ask!); }
    expect(s.money).toBeLessThan(100000); expect(c.money).toBe(100000); expect(weeklyOf(c).owed).toBe(1);
  });
  it('a lapsed ration ask spoils stock on Standard, not on Cozy', () => {
    const s = stocked('standard'), c = stocked('cozy');
    addFoodKcal(s, 'rice_bag', 1000000); addFoodKcal(c, 'rice_bag', 1000000);
    const before = [s.stock.staples, c.stock.staples];
    lapseAsk(s, buildAsk(s, 'ration', 1)); lapseAsk(c, buildAsk(c, 'ration', 1));
    expect(s.stock.staples).toBeLessThan(before[0]); expect(c.stock.staples).toBe(before[1]);
  });
  it('a lapsed neighbor ask costs goodwill, less on Cozy', () => {
    const run = (d: 'cozy' | 'standard') => { const g = stocked(d); const a = buildAsk(g, 'dispute', 1); expect(a.who).toBeTruthy(); lapseAsk(g, a); return g.ledger?.houses[a.who!]?.credit ?? 0; };
    const s = run('standard'), c = run('cozy');
    expect(s).toBeLessThan(0); expect(c).toBeLessThanOrEqual(0); expect(c).toBeGreaterThan(s);
  });
  it('the steward default is affordable and never a lapse', () => {
    const g = stocked('standard'); weeklyOf(g).ask = buildAsk(g, 'repair', 1);
    expect(safeAnswer(g, 1e9)).toBe('fix'); expect(safeAnswer(g, 0)).toBe('wait');
  });
});
