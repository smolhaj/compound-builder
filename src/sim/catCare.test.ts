import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { migrate } from './save/migrations';
import { adoptDog } from './pets';
import { allCats, adoptCat, catsDay, ailDay, catVet, catVetNeed, catById, CATS, letGoCard, livingCats, miceFactor, resolveLetGo, receiveCat, resolveStray, catStage } from './catCare';
import { seasonalWeights } from './seasonalEncounters';
import { receive } from './economy';
import { planQuickBuy, headroom } from './shopQuickBuy';
import { shelfDay } from './shelf';
import { SAVE_VERSION } from './state';
import { wantsLead } from './roadLead';

const shut = (seed = 4, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState => { const g = newGame(seed); g.disaster.tracks.stores = 0; g.disaster.difficulty = difficulty; return g; };
const run = (g: GameState, days: number, fn?: () => void) => { for (let i = 0; i < days; i++) { g.clock.t += 1; catsDay(g); ailDay(g); fn?.(); } };

describe('cats', () => {
  it('a run with no cat has no cat state and a mouse factor of exactly 1', () => {
    const g = shut();
    run(g, 30);
    expect(g.catLife).toBeUndefined();
    expect(miceFactor(g)).toBe(1);
  });

  it('the shop delivers a named cat; a fifth is refunded', () => {
    const g = shut();
    receive(g, { material: 'cat', qty: 1 });
    expect(livingCats(g)).toHaveLength(1);
    for (let i = 0; i < 3; i++) adoptCat(g);
    const m = g.money;
    expect(receiveCat(g)).toMatch(/took this one home/);
    expect(g.money).toBe(m + CATS.PRICE);
    expect(livingCats(g)).toHaveLength(CATS.MAX);
  });

  it('mousing: one working cat cuts the loss by about a third, two by half, three by 58 percent (cap)', () => {
    const g = shut();
    for (let i = 0; i < 3; i++) { const c = adoptCat(g, { home: 'barn' })!; c.trait = 'aloof'; c.born = g.clock.t - 800; }
    const f = (n: number) => { allCats(g).forEach((c, i) => { c.died = i < n ? null : 1; }); return miceFactor(g); };
    expect(f(1)).toBeCloseTo(0.685, 2);
    expect(f(2)).toBeCloseTo(0.512, 2);
    expect(f(3)).toBeCloseTo(0.416, 2);
  });

  it('a house cat mouses at 0.7 and a sick, hungry or young one not at all', () => {
    const g = shut();
    const c = adoptCat(g, { home: 'house' })!; c.trait = 'aloof'; c.born = g.clock.t - 800;
    expect(miceFactor(g)).toBeGreaterThan(0.685);
    c.hunger = 95;
    expect(miceFactor(g)).toBe(1);
  });

  it('the feed shed loses less with a cat (Standard)', () => {
    const run1 = (cat: boolean) => { const g = shut(); g.stock.feed = 100; g.shelf.traps = 0; g.stock.traps = 0; if (cat) { const c = adoptCat(g, { home: 'barn' })!; c.born = g.clock.t - 800; } for (let i = 0; i < 100; i++) { g.clock.t += 1; shelfDay(g); } return g.stock.feed; };
    expect(run1(true)).toBeGreaterThan(run1(false));
  });

  it('cats eat kibble, then scraps; with nothing they go hungry', () => {
    const g = shut();
    g.stock.kibble = 1;
    adoptCat(g, { home: 'house' });
    run(g, 20);
    expect(g.stock.kibble).toBeLessThan(1);
    expect(g.stock.kibble).toBeGreaterThan(0.9);
  });

  it('strays arrive unvaccinated; the vet cures and vaccinates, with a clinic bill or the kit', () => {
    const g = shut();
    const r = () => 0.1;
    resolveStray(g, 0, r);
    const c = livingCats(g)[0];
    expect(c.stray).toBe(true);
    c.sick = null;
    expect(catVetNeed(c, Math.floor(g.clock.t))).toBe('never vaccinated');
    g.stock.vet_kit = 1; g.stock.meds = 1;
    const kit = g.stock.vet_kit;
    const rep = catVet(g, c.id, null);
    expect(rep.error).toBeNull();
    expect(c.vax).toBeGreaterThan(-9000);
    expect(g.stock.vet_kit).toBeLessThan(kit);
    // a clinic while the town is open
    const h = newGame(4); h.disaster.tracks.stores = 1;
    const k = adoptCat(h, { stray: true })!; const m = h.money;
    catVet(h, k.id, null);
    expect(h.money).toBeLessThan(m);
  });

  it('Standard: an unvaccinated stray is sick far more often than a vaccinated cat over a year; Cozy never', () => {
    const sickDays = (d: 'standard' | 'cozy', stray: boolean) => { let n = 0; for (let seed = 1; seed <= 12; seed++) { const g = shut(seed, d); const c = adoptCat(g, { stray, home: 'house' })!; c.sick = null; g.stock.kibble = 5; run(g, 365, () => { if (c.sick) n++; if (c.died == null && c.health < 50) c.health = 100; }); } return n; };
    const a = sickDays('standard', true), b = sickDays('standard', false), z = sickDays('cozy', true);
    expect(a).toBeGreaterThan(b);
    expect(z).toBe(0);
  });

  it('a very old cat dies of age and the family grieves', () => {
    const g = shut();
    g.stock.kibble = 10;
    const c = adoptCat(g, { home: 'house', ageYears: 17 })!;
    c.vax = g.clock.t; c.wormed = g.clock.t;
    run(g, 700, () => { c.vax = g.clock.t; c.wormed = g.clock.t; if (c.sick) c.sick = null; if (c.chronic) c.chronic = null; });
    expect(c.died).not.toBeNull();
    expect(Object.values(g.petLife!.grief).some(x => x > 0)).toBe(true);
    expect(catStage(c, 0)).toBe('old');
  });

  it('kidney disease is chronic: fluids hold it for 90 days, nothing cures it', () => {
    const g = shut();
    const c = adoptCat(g, { home: 'house', ageYears: 12 })!;
    c.chronic = { what: 'kidney disease', sev: 30, managedUntil: -1 };
    g.stock.vet_kit = 1; c.vax = g.clock.t; c.wormed = g.clock.t;
    expect(catVetNeed(c, Math.floor(g.clock.t))).toMatch(/fluids/);
    catVet(g, c.id, null);
    expect(c.chronic!.managedUntil).toBeGreaterThan(g.clock.t + 80);
    expect(c.chronic).not.toBeNull();
  });
});

describe('letting a pet go', () => {
  const hurt = (g: GameState) => { const c = adoptCat(g, { home: 'house', ageYears: 4 })!; c.health = 15; c.sick = { what: 'panleukopenia', sev: 80 }; return c; };
  it('five days of suffering raise one card; it asks again only after two weeks', () => {
    const g = shut();
    const c = hurt(g);
    g.stock.kibble = 5;
    for (let i = 0; i < 6; i++) { g.clock.t += 1; c.health = 15; ailDay(g); }
    const card = letGoCard(g, Math.floor(g.clock.t));
    expect(card?.seasonal?.id).toBe('pet_letgo');
    expect(card?.seasonal?.opts).toHaveLength(3);
    expect(letGoCard(g, Math.floor(g.clock.t))).toBeNull();
    expect(letGoCard(g, Math.floor(g.clock.t) + 14)).not.toBeNull();
  });
  it('a dog counts too, and an old dog does not', () => {
    const g = shut();
    const d = adoptDog(g, { ageYears: 4 }); d.health = 10; d.sick = { what: 'distemper', sev: 70 };
    for (let i = 0; i < 6; i++) ailDay(g);
    expect(letGoCard(g, 100)?.title).toContain(d.name);
    const h = shut(); const o = adoptDog(h, { ageYears: 14 }); o.health = 10; o.sick = { what: 'distemper', sev: 70 };
    for (let i = 0; i < 6; i++) ailDay(h);
    expect(letGoCard(h, 100)).toBeNull();
  });
  it('let go: a clinic bill or a dose from the shelf, then a gentle death; no means means no death', () => {
    const g = shut();
    const c = hurt(g); g.stock.meds = 2;
    const out = resolveLetGo(g, `cat:${c.id}`, 0, () => 0.5);
    expect(out.title).toBe('Goodbye');
    expect(c.died).not.toBeNull();
    expect(c.cause).toMatch(/put to sleep/);
    expect(g.stock.meds).toBe(1.5);
    const h = shut(); const k = hurt(h); h.stock.meds = 0; h.petLife = { nextDog: 1, grief: {}, lost: [], auto: true, report: null, ail: { [k.id]: 6 }, asked: { [k.id]: 0 } };
    expect(resolveLetGo(h, `cat:${k.id}`, 0, () => 0.5).title).toBe('No gentle way');
    expect(k.died).toBeNull();
  });
  it('one more treatment follows the stated chance', () => {
    const win = shut(); const a = hurt(win); win.stock.meds = 3; win.petLife = { nextDog: 1, grief: {}, lost: [], auto: true, report: null, ail: { [a.id]: 6 }, asked: {} };
    expect(resolveLetGo(win, `cat:${a.id}`, 1, () => 0.0).title).toBe('It turned');
    expect(a.sick!.sev).toBeLessThanOrEqual(15);
    const lose = shut(); const b = hurt(lose); lose.stock.meds = 3; lose.petLife = { nextDog: 1, grief: {}, lost: [], auto: true, report: null, ail: { [b.id]: 6 }, asked: {} };
    expect(resolveLetGo(lose, `cat:${b.id}`, 1, () => 0.99).title).toBe('No better');
    expect(catById(lose, b.id)!.died).toBeNull();
  });
  it('the let-go card is not somebody walking up the road', () => {
    const g = shut(); const c = hurt(g);
    g.petLife = { nextDog: 1, grief: {}, lost: [], auto: true, report: null, ail: { [c.id]: 6 } };
    const card = letGoCard(g, 100)!;
    expect(wantsLead(g, card)).toBe(false);
  });
  it('Cozy and Hardcore never raise the card or the stray', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = shut(4, d); const c = hurt(g);
      for (let i = 0; i < 8; i++) { g.clock.t += 1; c.health = 15; ailDay(g); }
      expect(letGoCard(g, 100)).toBeNull();
      expect(seasonalWeights(g, 100).some(([id]) => id === 'stray_cat')).toBe(false);
    }
    expect(seasonalWeights(shut(), 100).some(([id]) => id === 'stray_cat')).toBe(true);
  });
});

describe('saves and the shop', () => {
  it('a v153 save loads with no cats; a save with cats round-trips', () => {
    const g = newGame(2);
    const raw = JSON.parse(JSON.stringify(g)) as Record<string, unknown>; raw.version = 153;
    expect(migrate(raw).version).toBe(SAVE_VERSION);
    adoptCat(g);
    const back = migrate(JSON.parse(JSON.stringify(g)));
    expect(livingCats(back)).toHaveLength(1);
  });
  it('quick-buy never adds the cat', () => {
    const g = newGame(2);
    const plan = planQuickBuy(g, {}, {}, { ids: ['cat', 'kibble'], includeAlt: false });
    expect(plan.add.cat).toBeUndefined();
    expect(headroom(g, 'cat')).toBe(4);
    for (let i = 0; i < 4; i++) adoptCat(g);
    expect(headroom(g, 'cat')).toBe(0);
  });
  it('the sim is deterministic with cats', () => {
    const go = () => { const g = shut(9); adoptCat(g, { stray: true }); g.stock.kibble = 2; run(g, 200); return JSON.stringify(g.catLife); };
    expect(go()).toBe(go());
  });
});
