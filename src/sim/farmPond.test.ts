import { describe, expect, it } from 'vitest';
import { newGame, SAVE_VERSION, type GameState } from './state';
import { ANY_WISH, CLASSIC, HOME_RECT, listings, siteFacts, type Site } from './site';
import { farmPond, fireWaterAt, hasFarmPond, pondFish, pondFishChance, pondFishNeeds, pondIce, pondLine, pondRest, POND_MIN, STOCK_WATER_K, stockWater } from './farmPond';
import { buyLicense, wildDay } from './wildfood';
import { choreRates, huntFactor } from './daily';
import { firePower, startFires, tickRaidFires } from './raidFire';
import { fireMult } from './fireResponse';
import { waterfowlHere } from './landGives';
import { landGives } from './landReadout';
import { waterReadout } from './purify';
import { migrate } from './save/migrations';
import { LONG_TEST_MS } from '../testTime';

type Water = 'none' | 'pond' | 'creek' | 'both';
const REGION = 'ozarks' as const;
const place = (w: Water, over: Partial<Site> = {}): Site => ({ ...CLASSIC, id: 'p', region: REGION, home: HOME_RECT[40], creek: w === 'creek' || w === 'both', layout: { facing: 'E', ...(w === 'pond' || w === 'both' ? { pond: 'yes' as const } : {}) }, ...over });
/** A family on ordinary ground, with rods and a bucket each. */
function game(w: Water, seed = 7, doy = 180, kind?: 'drought' | 'nuclear' | 'grid_down', over: Partial<Site> = {}): GameState {
  const g = newGame(seed, doy, 2027, { site: place(w, over), ...(kind ? { mode: 'scenario' as const, peace: 'short' as const, kind } : {}) });
  g.stock.fishing_gear = 1; g.money = 50_000;
  return g;
}
const hit = (g: GameState): GameState => { g.clock.t = g.disaster.hitAt + 1; return g; };
const barn = (g: GameState, x: number, z: number): GameState => { g.structures.push({ id: 'barn1', kind: 'barn', x, z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); return g; };
/** Fish caught over `days` (the freezer is on; big and small game are put out of reach), in baskets. */
function fished(w: Water, seed: number, days: number, shut: boolean, hunt = 0): number {
  const g = game(w, seed, 130, 'grid_down');
  if (shut) { hit(g); g.disaster.tracks.stores = 0; g.disaster.tracks.law = 0; } else buyLicense(g, 'fishing');
  g.people.forEach(p => { p.skills.hunter = 0; });
  g.armory.guns = []; g.stock.snares = 0;
  if (g.daily?.tally) g.daily.tally.yesterday.hunt = hunt;
  const t0 = g.clock.t; let kcal = 0;
  for (let d = 0; d < days; d++) { g.clock.t = t0 + d; if (!shut) g.wild.licenses.fishing = 2027 + Math.floor((130 + d) / 365); kcal += wildDay(g, true); }
  return kcal / 2000;
}

describe('the farm pond', () => {
  it('is the pond the ground really holds, on most places that list one', { timeout: LONG_TEST_MS }, () => {
    expect(hasFarmPond(game('none'))).toBe(false);
    expect(hasFarmPond(game('creek'))).toBe(false);
    let n = 0; for (let seed = 1; seed <= 20; seed++) if (farmPond(game('pond', seed))) n++;
    expect(n).toBeGreaterThan(14);
  });

  it('shows on the listing card, only where there is one', () => {
    expect(siteFacts(place('pond')).find(f => f.label === 'Pond')?.value).toMatch(/stock water, a few fish, water for a fire/);
    // the ground cannot hold the one the layout asks for: the card does not promise it
    expect(siteFacts(place('pond'), false).map(f => f.value).join(' ')).not.toMatch(/farm pond/i);
    for (const l of [1, 2, 3].flatMap(seed => listings(seed, REGION, ANY_WISH, 6, Infinity))) expect(siteFacts(l).some(f => f.label === 'Pond')).toBe(l.layout?.pond === 'yes');
  });

  it('waters the stock as a creek does, but not in a drought, after fallout or under ice', () => {
    const coop = (g: GameState) => { g.stock.goat = 8; return choreRates(g).animals; };
    expect(stockWater(game('none'))).toBeNull();
    expect(stockWater(game('pond'))).toBe('pond');
    expect(stockWater(game('creek'))).toBe('creek');
    expect(coop(game('pond'))).toBeCloseTo(coop(game('none')) * STOCK_WATER_K);
    expect(coop(game('pond'))).toBe(coop(game('creek')));
    expect(stockWater(hit(game('pond', 7, 180, 'drought')))).toBeNull();
    expect(stockWater(hit(game('creek', 7, 180, 'drought')))).toBeNull();
    const hot = game('pond'); hot.wild.hotUntil = hot.clock.t + 50;
    expect(stockWater(hot)).toBeNull();
    const cold = game('pond', 7, 20, undefined, { region: 'upper_midwest' });
    expect(pondIce(cold)).not.toBe('open');
    expect(stockWater(cold)).toBeNull();
  });

  it('fishes thin when it is fished hard, never out, and comes back rested', () => {
    const g = game('pond', 3, 130, 'grid_down'); hit(g); g.disaster.tracks.stores = 0;
    if (g.daily?.tally) g.daily.tally.yesterday.hunt = 8;
    const t0 = g.clock.t;
    for (let d = 0; d < 720; d++) { g.clock.t = t0 + d; wildDay(g, true); }
    const low = pondFish(g);
    expect(low).toBeLessThan(0.75); expect(low).toBeGreaterThanOrEqual(POND_MIN);
    g.stock.fishing_gear = 0; g.disaster.tracks.stores = 1;
    for (let d = 720; d < 1200; d++) { g.clock.t = t0 + d; wildDay(g, true); }
    expect(pondFish(g)).toBeGreaterThan(0.9);
  });

  it('says what fished down means, when it is back, and what is missing before anyone fishes', () => {
    const g = game('pond');
    expect(pondRest(g)).toBe('');
    g.wild.pond = 0.55; expect(pondLine(g)!.fish).toBe('fished down, so fewer catches; plenty again in about 2 months if you rest it');
    g.wild.pond = POND_MIN; expect(pondRest(g)).toMatch(/about 1[123] months/);
    expect(pondFishNeeds(g, false, true, true)).toMatch(/license/);
    expect(pondFishNeeds(g, true, true, true)).toBeNull();
    expect(pondFishNeeds(g, false, false, false)).toBeNull();
    g.stock.fishing_gear = 0; expect(pondFishNeeds(g, true, true, true)).toMatch(/fishing gear/);
  });

  it('does not call the water a clean well where there is no well', () => {
    const g = game('pond'); g.structures = [];
    expect(waterReadout(g).line).toMatch(/^No well yet/);
  });

  it('nobody fishes hot water; drought and skim ice stop or thin it', () => {
    const g = game('pond', 7, 180);
    expect(pondFishChance(g, 1, 0.06)).toBeGreaterThan(0);
    g.wild.hotUntil = g.clock.t + 10;
    expect(pondFishChance(g, 1, 0.06)).toBe(0);
    expect(pondLine(g)!.fish).toMatch(/leave the fish/);
    const d = hit(game('pond', 7, 180, 'drought')); wildDay(d, true);
    expect(pondFish(d)).toBeLessThan(0.3);
  });

  it('gives fish a family cannot live on, and never more than a creek on the place gives', { timeout: LONG_TEST_MS }, () => {
    for (const [shut, days] of [[false, 365], [true, 365 * 5]] as const) {
      let none = 0, pond = 0, creek = 0, both = 0;
      for (let seed = 1; seed <= 30; seed++) { none += fished('none', seed, days, shut, 8); pond += fished('pond', seed, days, shut, 8); creek += fished('creek', seed, days, shut, 8); both += fished('both', seed, days, shut, 8); }
      const yr = 30 * days / 365, line = `${shut ? 'after' : 'peace'} ${days / 365}y, baskets a year: none ${(none / yr).toFixed(1)} pond ${(pond / yr).toFixed(1)} creek ${(creek / yr).toFixed(1)} both ${(both / yr).toFixed(1)}`;
      expect(pond, line).toBeGreaterThan(none);
      expect(pond, line).toBeLessThanOrEqual(creek * 1.02);
      expect(both - creek, line).toBeLessThanOrEqual((pond - none) * 1.15);   // (beside a creek it adds no more than it does alone)
      expect((pond - none) / yr, line).toBeLessThan(0.03 * 4 * 365);   // under 3 percent of what four people eat
    }
  });

  it('puts water on a fire close by, less across the place, and none in a drought', () => {
    const g = game('pond'), p = farmPond(g)!;
    expect(fireWaterAt(g, [p.x + p.r + 5, p.z])).toBe(1);
    expect(fireWaterAt(g, [p.x + p.r + 30, p.z])).toBe(0.5);
    expect(fireWaterAt(g, [p.x + p.r + 90, p.z])).toBe(0);
    expect(fireWaterAt(hit(game('pond', 7, 180, 'drought')), [p.x + p.r + 5, p.z])).toBe(0);
    expect(fireMult(g, true, 'stay', 2, 1)).toBeLessThan(fireMult(g, true, 'stay', 2));
    expect(fireMult(g, true, 'go', 2, 1)).toBe(fireMult(g, true, 'go', 2));
    // about as good as a well by itself, and nothing at all with nobody to carry it
    const dry = game('pond'); dry.structures = [];
    expect(firePower(dry, false, [p.x + p.r + 5, p.z]) - firePower(dry, false)).toBeCloseTo(0.06);
    dry.personState.forEach(ps => { ps.task = 'away'; });
    expect(firePower(dry, false, [p.x + p.r + 5, p.z])).toBe(0);
  });

  it('says what it does on the Land page, and brings the ducks down', () => {
    const l = landGives(game('pond'));
    expect(l.game.find(r => r.label === 'Farm pond')?.value).toMatch(/bass and bluegill/);
    expect(l.water.find(r => r.label === 'Farm pond')?.value).toMatch(/not for drinking/);
    expect(l.water.find(r => r.label === 'Livestock')?.value).toMatch(/drink from the pond/);
    expect(landGives(game('none')).water.some(r => r.label === 'Farm pond' || r.label === 'Livestock')).toBe(false);
    expect(waterfowlHere(game('pond'))).toBe(waterfowlHere(game('creek')));
  });

  it('a v161 save comes up with a full pond', () => {
    const g = game('pond'), raw = { ...JSON.parse(JSON.stringify(g)), version: 161 } as { version: number };
    const up = migrate(raw);
    expect(up.version).toBe(SAVE_VERSION);
    expect(up.wild.pond).toBeUndefined();
    expect(pondFish(up)).toBe(1);
  });
});

/** The owner's rule: a pond on the lot never makes an outcome worse, and is never better than a creek. The same day, the same dice, with and without the pond. */
describe('a pond never makes anything worse (property)', () => {
  const KINDS = [undefined, 'drought', 'nuclear', 'grid_down'] as const;
  it('every rule it touches, over seeds, seasons, disasters and regions', { timeout: LONG_TEST_MS }, () => {
    for (let k = 0; k < 160; k++) {
      const seed = 1 + (k % 40), doy = 1 + (k * 47) % 365, kind = KINDS[k % 4], region = (['ozarks', 'plains', 'upper_midwest', 'hill_country', 'new_england'] as const)[k % 5];
      const of = (w: Water) => { const g = game(w, seed, doy, kind, { region }); if (kind) { hit(g); g.disaster.tracks.stores = k % 3 ? 0 : 1; if (kind === 'nuclear') g.wild.hotUntil = g.clock.t + 60; } g.stock.goat = 6; return barn(g, 12 + (k * 13) % 44, 12 + (k * 29) % 44); };
      const tag = `case ${k} ${region} ${kind ?? 'peace'} doy ${doy}`;
      for (const [without, withPond, creek] of [['none', 'pond', 'creek'], ['creek', 'both', null]] as const) {
        const a = of(without), b = of(withPond), c = creek ? of(creek) : null;
        // stock water: the chore is never heavier, never lighter than with a creek
        expect(choreRates(b).animals, tag).toBeLessThanOrEqual(choreRates(a).animals);
        if (c) expect(choreRates(b).animals, tag).toBeGreaterThanOrEqual(choreRates(c).animals);
        // the rest of the chores do not know the pond
        expect({ ...choreRates(b), animals: 0 }).toEqual({ ...choreRates(a), animals: 0 });
        // fire: more help or the same, at every building and both orders
        const st = a.structures.find(x => x.id === 'barn1')!, at: [number, number] = [st.x, st.z];
        for (const all of [false, true]) expect(firePower(b, all, at), tag).toBeGreaterThanOrEqual(firePower(a, all, at));
        for (const stance of ['go', 'stay', 'crew'] as const) for (const home of [false, true]) for (const n of [0, 1, 2]) expect(fireMult(b, home, stance, n, fireWaterAt(b, at)), tag).toBeLessThanOrEqual(fireMult(a, home, stance, n, fireWaterAt(a, at)));
        for (const g of [a, b]) startFires(g, [{ structure: 'barn1', x: st.x, z: st.z }]);
        tickRaidFires(a); tickRaidFires(b);
        expect(b.raidFires?.[0]?.intensity ?? 0, tag).toBeLessThanOrEqual((a.raidFires?.[0]?.intensity ?? 0) + 1e-9);
        // fish: a day's food is never less, the creek's fish and everyone's dose are untouched
        if (!waterfowlHere(b) || waterfowlHere(a)) {
          expect(wildDay(b, true), tag).toBeGreaterThanOrEqual(wildDay(a, true));
          expect(b.wild.abundance, tag).toEqual(a.wild.abundance);
          expect(b.personState.map(p => p.needs.dose), tag).toEqual(a.personState.map(p => p.needs.dose));
        }
        const base = (g: GameState) => (g.site.creek ? 0.15 : 0.06) * huntFactor(g) * g.wild.abundance.fish;
        expect(base(b) + pondFishChance(b, huntFactor(b), base(b)), tag).toBeLessThanOrEqual(0.15 * huntFactor(b) + 1e-9);
      }
    }
  });
});
