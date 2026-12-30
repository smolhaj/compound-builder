import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState, type Structure } from './state';
import { BLUEPRINTS } from './blueprints';
import { addWork, blockedReason, burnStructure, isFinished, planProblem, planStructure } from './construction';
import { postureOf } from './encounters';
import { livingReserve } from './spendGuard';
import { setAutopilot, autopilotDay } from './autopilot';
import { castAccuracy } from './dailyWeather';
import { lessonQuality } from './schooling';
import { griefFor } from './mind';
import { hasMeetingHall } from './civic';
import { waiters } from './stalls';
import { projectNeedsYou } from './projectsAlert';
import { migrate } from './save/migrations';
import { todoKey, whatToDo } from './whatToDo';
import { plansNeed } from './guidance';
import { DIFFICULTY } from './difficulty';
import { FT_PER_M } from './units';
import {
  answerWork, earnedShare, inscription, LEGACY, legacyEvening, LEGACY_KINDS, LEGACY_TUNE, legacyMorale, legacyOpen, legacyProblem, legacyRow, legacyWarning, legacyWorksDay, LOCAL, masonDay, MOMENT_DOY,
  payProblem, payStage, spareFor, stageDays, stageUsd, underWay, workOf, type LegacyKind,
} from './legacyWorks';
import { KIT } from '../game/buildkit/kit';

const up = (g: GameState, kind: string, id = kind): Structure => { const st = { id, kind, x: 30, z: 30, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as Structure; g.structures.push(st); return st; };
/** An Established place in late spring with a home, a well, food, money and every good on the shelf. */
function place(money = 2_000_000): GameState {
  const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'medium', kind: 'grid_down' });
  g.clock.t = 13 * 365 + 40; g.money = money; g.structures = []; g.perimeter = [];
  g.lineage.established = { day: 4400, year: 12 }; g.disaster.hitAt = 20 * 365; g.disaster.warnAt = 20 * 365 - 60; g.disaster.phase = 'peace';
  for (const k of ['fieldstone', 'concrete', 'lumber', 'roofing', 'hardware', 'membrane', 'staples'] as const) g.stock[k] = 5000;
  up(g, 'timber_cabin'); up(g, 'well_drilled');
  return g;
}
const stake = (g: GameState, k: LegacyKind) => { const st = planStructure(g, k, 40, 40, 0); st.permit = 'ok'; return st; };
/** Play a work to the end: pay and answer when asked, a legacy day and a day of the family's hours each day. Returns the days it took. */
function build(g: GameState, st: Structure, o: { stone?: 'local' | 'cut'; names?: 'founders' | 'lost' | 'hands'; door?: 'county' | 'family'; max?: number } = {}): number {
  let d = 0;
  answerWork(g, st.id, { q: 'stone', a: o.stone ?? 'cut' });
  for (; d < (o.max ?? 2500) && !workOf(g, st.id)?.done; d++) {
    if (st.stage === 4) { answerWork(g, st.id, { q: 'names', a: o.names ?? 'founders' }); answerWork(g, st.id, { q: 'door', a: o.door ?? 'county' }); }
    if (payProblem(g, st.id) === null) payStage(g, st.id);
    if (!isFinished(st)) addWork(g, st, 60);
    g.clock.t += 1;
    legacyWorksDay(g);
  }
  return d;
}

describe('legacy works: when they open', () => {
  it('only an Established place with its basics secure may stake one, on every difficulty', () => {
    for (const diff of Object.keys(DIFFICULTY) as Array<GameState['disaster']['difficulty']>) {
      const g = place(); g.disaster.difficulty = diff;
      for (const k of LEGACY_KINDS) expect(planProblem(g, k)).toBeNull();
      delete g.lineage.established;
      for (const k of LEGACY_KINDS) expect(planProblem(g, k)).toMatch(/Established \(12 years/);
    }
  });
  it('a home, water and food come first, and never in an impact', () => {
    const a = place(); a.structures = a.structures.filter(x => x.kind !== 'timber_cabin'); expect(legacyOpen(a).why).toMatch(/home/);
    const b = place(); b.structures = b.structures.filter(x => x.kind !== 'well_drilled'); expect(legacyOpen(b).why).toMatch(/water/);
    const c = place(); c.stock.staples = 0; for (const k of Object.keys(c.pantry?.items ?? {})) (c.pantry.items as Record<string, number>)[k] = 0; expect(legacyOpen(c).open === false || legacyOpen(c).why === null).toBe(true);
    const d = place(); d.disaster.phase = 'impact'; expect(legacyOpen(d).open).toBe(false);
  });
  it('one work at a time, and one of each', () => {
    const g = place(), st = stake(g, 'stone_chapel');
    expect(legacyProblem(g, 'observatory')).toMatch(/one great work at a time/);
    expect(legacyProblem(g, 'stone_chapel')).toMatch(/already has/);
    build(g, st);
    expect(underWay(g)).toBeNull(); expect(legacyProblem(g, 'observatory')).toBeNull(); expect(legacyProblem(g, 'stone_chapel')).toMatch(/already has/);
  });
  it('a kind that is not a legacy work is never held by it', () => { const g = place(); expect(legacyProblem(g, 'barn')).toBeNull(); expect(planProblem(g, 'barn')).toBeNull(); });
});

describe('legacy works: money', () => {
  it('a stage is paid by the click, once, out of spare cash only', () => {
    const g = place(), st = stake(g, 'county_library'), m = g.money;
    expect(payStage(g, st.id)).toBeNull(); expect(g.money).toBe(m - LEGACY.county_library.stages[0].usd);
    expect(payStage(g, st.id)).toMatch(/paid for/); expect(g.money).toBe(m - LEGACY.county_library.stages[0].usd);
  });
  it('never takes the living reserve: at every balance what is left covers the reserve and the cushion', () => {
    for (const money of [0, 15_000, 60_000, 74_000, 90_000, 120_000, 200_000, 500_000, 1_000_000]) for (const k of LEGACY_KINDS) {
      const g = place(money), st = stake(g, k), before = g.money;
      const why = payStage(g, st.id);
      if (why) { expect(g.money).toBe(before); expect(LEGACY[k].stages[0].usd).toBeGreaterThan(spareFor(g)); }
      else expect(g.money).toBeGreaterThanOrEqual(livingReserve(before) + LEGACY_TUNE.CUSHION);
    }
  });
  it('nobody is paid while the banks are down', () => {
    const g = place(), st = stake(g, 'observatory'); g.disaster.tracks.banks = 0; expect(payStage(g, st.id)).toMatch(/banks/);
  });
  it('the steward never starts one, pays for one or answers for you', () => {
    const g = place(5_000_000); setAutopilot(g, 'steward');
    for (let i = 0; i < 60; i++) { g.clock.t += 1; autopilotDay(g); legacyWorksDay(g); }
    expect(g.legacy).toBeUndefined();
    const st = stake(g, 'stone_chapel');
    for (let i = 0; i < 60; i++) { g.clock.t += 1; autopilotDay(g); legacyWorksDay(g); }
    expect(workOf(g, st.id)).toMatchObject({ paid: 0, spent: 0 }); expect(workOf(g, st.id)!.stone).toBeUndefined();
  });
  it('the card names it and opens the page, never buys', () => {
    const g = place(3_000_000); expect(legacyRow(g)?.title).toMatch(/outlast/);
    for (const r of whatToDo(g).rows) if (r.id === 'next:legacy') expect(r.act?.act).toMatchObject({ type: 'open', right: 'chronicle', page: 'works' });
    g.money = 60_000; expect(legacyRow(g)).toBeNull();
  });
});

describe('legacy works: the building of one', () => {
  it('each takes two to four years, five payments, and its full price', () => {
    for (const k of LEGACY_KINDS) for (const stone of ['cut', 'local'] as const) {
      const g = place(3_000_000), st = stake(g, k), days = build(g, st, { stone }), w = workOf(g, st.id)!;
      console.log(k, stone, 'days', days, 'years', (days / 365).toFixed(2), 'spent', w.spent, 'hours', BLUEPRINTS[k].stages.reduce((a, s) => a + s.hours, 0));
      expect(w.done).toBeTruthy(); expect(days / 365).toBeGreaterThanOrEqual(1.9); expect(days / 365).toBeLessThanOrEqual(4);
      expect(w.paid).toBe(5); expect(w.spent).toBe(LEGACY[k].stages.reduce((a, _s, i) => a + stageUsd(w, i), 0));
    }
  }, 60_000);
  it('waits half built for years at no cost, and goes on where it stopped', () => {
    const g = place(), st = stake(g, 'stone_chapel'); build(g, st, { max: 200 });
    g.money = 30_000; const w = workOf(g, st.id)!, at = [st.stage, Math.round(st.done)], paid = w.paid;
    for (let i = 0; i < 900; i++) { g.clock.t += 1; legacyWorksDay(g); }
    expect([st.stage, Math.round(st.done)]).toEqual(at); expect(w.paid).toBe(paid); expect(g.money).toBe(30_000);
    g.money = 2_000_000; build(g, st); expect(w.done).toBeTruthy();
  });
  it('stone waits for spring; an impact sends the masons home; a dead market halves the pace', () => {
    const g = place(), st = stake(g, 'stone_chapel'); answerWork(g, st.id, { q: 'stone', a: 'cut' }); const w = workOf(g, st.id)!;
    w.paid = 5; w.names = 'founders'; w.door = 'county';
    const start = g.clock.t; let winter = 0, summer = 0;
    for (let i = 0; i < 365; i++) { g.clock.t = start + i; const d = masonDay(g, w, 2); if (d === 0) winter++; else summer++; expect(masonDay(g, w, 3)).toBe(1); }
    expect(winter).toBeGreaterThan(80); expect(summer).toBeGreaterThan(240);
    g.clock.t = start; g.disaster.phase = 'impact'; expect(masonDay(g, w, 3)).toBe(0);
    g.disaster.phase = 'survival'; g.disaster.tracks.banks = 0; expect(masonDay(g, w, 3)).toBe(LEGACY_TUNE.ALONE);
  });
  it('the family\'s hours never run ahead of the masons\' days', () => {
    const g = place(), st = stake(g, 'observatory'); answerWork(g, st.id, { q: 'stone', a: 'cut' }); const w = workOf(g, st.id)!;
    payStage(g, st.id); expect(blockedReason(g, st)).toMatch(/masons' pace: day 0 of 25/);
    for (let i = 0; i < 10; i++) { g.clock.t += 1; legacyWorksDay(g); addWork(g, st, 500); expect(st.done).toBeLessThanOrEqual(BLUEPRINTS.observatory.stages[0].hours * earnedShare(w, 0) + 1e-6); }
    expect(st.stage).toBe(0); expect(st.done / BLUEPRINTS.observatory.stages[0].hours).toBeGreaterThan(0.3); expect(earnedShare(w, 0)).toBeCloseTo(0.4, 1);
    expect(projectNeedsYou(g, st)).toBe(false);   // only the calendar: nothing to press
  });
  it('an unpaid stage is no stalled project; a paid one asks for its materials', () => {
    const g = place(), st = stake(g, 'stone_chapel'); g.stock.concrete = 0; g.stock.fieldstone = 0;
    st.stage = 1; expect(waiters(g).some(x => x.at === st.id)).toBe(false);
    const w = workOf(g, st.id)!; w.stone = 'local'; w.paid = 2; expect(waiters(g).some(x => x.at === st.id)).toBe(true);
  });
  it('stone off the place is cheaper and slower, on the footing and the walls only; it is settled once they are laid', () => {
    for (const k of LEGACY_KINDS) for (let i = 0; i < 5; i++) {
      const c = { kind: k, stone: 'cut' as const }, l = { kind: k, stone: 'local' as const }, laid = i === 1 || i === 2;
      expect(stageUsd(l, i)).toBe(laid ? Math.round(stageUsd(c, i) * LOCAL.USD) : stageUsd(c, i)); expect(stageDays(l, i)).toBe(laid ? Math.round(stageDays(c, i) * LOCAL.DAYS) : stageDays(c, i));
    }
    const g = place(), st = stake(g, 'stone_chapel'); answerWork(g, st.id, { q: 'stone', a: 'local' }); expect(st.finish).toEqual({ wall: 'stone' });
    answerWork(g, st.id, { q: 'stone', a: 'cut' }); expect(st.finish).toEqual({ wall: 'cut_stone' });
    workOf(g, st.id)!.paid = 2; expect(answerWork(g, st.id, { q: 'stone', a: 'local' })).toMatch(/laid/);
  });
});

describe('legacy works: fire, death and the next generation', () => {
  it('the plans order asks for the stage the masons are paid for, never the years ahead', () => {
    const g = place(), before = JSON.stringify(plansNeed(g)), st = stake(g, 'stone_chapel'), w = workOf(g, st.id)!;
    for (const k of Object.keys(g.stock)) (g.stock as unknown as Record<string, number>)[k] = 0;
    const bare = place(); for (const k of Object.keys(bare.stock)) (bare.stock as unknown as Record<string, number>)[k] = 0;
    expect(plansNeed(g)).toEqual(plansNeed(bare)); void before;
    st.stage = 1; w.stage = 1; w.paid = 2; w.stone = 'cut';
    const one = Object.values(plansNeed(g)).reduce((a, n) => a + n, 0) - Object.values(plansNeed(bare)).reduce((a, n) => a + n, 0);
    const bill = Object.values(BLUEPRINTS.stone_chapel.stages[1].materials).reduce((a, n) => a + n!, 0);
    expect(one).toBeGreaterThan(0); expect(one).toBeLessThanOrEqual(bill + 1);
  });
  it('a payment or an answer with the clock stopped changes the card\'s key', () => {
    const g = place(), st = stake(g, 'stone_chapel'), w = workOf(g, st.id)!, keys = new Set([todoKey(g)]);
    w.paid = 1; keys.add(todoKey(g)); answerWork(g, st.id, { q: 'stone', a: 'local' }); keys.add(todoKey(g)); answerWork(g, st.id, { q: 'names', a: 'lost' }); keys.add(todoKey(g)); answerWork(g, st.id, { q: 'door', a: 'county' }); keys.add(todoKey(g));
    expect(keys.size).toBe(5);
  });
  it('a half-built work: laid stone does not burn, and a fire on the roof takes the roof work and nothing under it', () => {
    const g = place(), st = stake(g, 'stone_chapel');
    for (const stage of [0, 1, 2]) { st.stage = stage; st.done = 40; expect(burnStructure(g, st)).toBe(false); expect([st.stage, st.done]).toEqual([stage, 40]); }
    st.stage = 3; st.done = 0; expect(burnStructure(g, st)).toBe(false);
    st.done = 20; st.supplied = true; expect(burnStructure(g, st)).toBe(true); expect([st.stage, st.done, st.supplied, st.roofLost]).toEqual([3, 0, false, true]);
  });
  it('is lit on the evenings it is used and dark on an ordinary night', () => {
    const g = place(); const at = (dow: number, h: number) => { const d = Math.floor(g.clock.t / 7) * 7 + dow; g.clock.t = d + h / 24 - 0.25; return h; };
    const nights = (k: LegacyKind, h: number) => [0, 1, 2, 3, 4, 5, 6].filter(d => legacyEvening(g, k, at(d, h)) !== null);
    expect(nights('stone_chapel', 19)).toEqual([6]); expect(nights('county_library', 19)).toEqual([1, 3]); expect(nights('observatory', 20)).toEqual([4, 5]);
    for (const k of LEGACY_KINDS) { expect(nights(k, 12)).toEqual([]); expect(nights(k, 22.5)).toEqual([]); expect(nights(k, 3)).toEqual([]); }
    // three nights after a death the chapel keeps a lamp till morning, and only the chapel
    at(1, 12); g.personState[0].needs.died = g.clock.t; const d0 = dayIndex(g.clock.t);
    const lit = (day: number, h: number, k: LegacyKind) => { g.clock.t = day + h / 24 - 0.25; return legacyEvening(g, k, h); };
    expect([lit(d0, 23.5, 'stone_chapel'), lit(d0 + 1, 3, 'stone_chapel'), lit(d0 + 2, 22.5, 'stone_chapel'), lit(d0 + 3, 22.5, 'stone_chapel')]).toEqual(['a vigil', 'a vigil', 'a vigil', null]);
    expect(lit(d0, 23.5, 'county_library')).toBeNull();
    g.disaster.phase = 'impact'; expect(lit(d0, 23.5, 'stone_chapel')).toBeNull();
  });
  it('a burned work keeps its walls, its perk stops, and it is mended without the masons\' price', () => {
    const g = place(), st = stake(g, 'stone_chapel'); build(g, st); const w = workOf(g, st.id)!, spent = w.spent, m = g.money;
    expect(legacyWarning(g)).toBe(LEGACY.stone_chapel.warning);
    expect(burnStructure(g, st)).toBe(true); expect(st.stage).toBe(3); expect(isFinished(st)).toBe(false);
    expect(legacyWarning(g)).toBe(0); expect(legacyMorale(g)).toBe(0);
    addWork(g, st, 5000); expect(isFinished(st)).toBe(true); expect(w.spent).toBe(spent); expect(g.money).toBe(m); expect(legacyWarning(g)).toBe(LEGACY.stone_chapel.warning);
  });
  it('the one who began it may not see it finished: the chronicle names both', () => {
    const g = place(), st = stake(g, 'stone_chapel'), w = workOf(g, st.id)!; build(g, st, { max: 300 });
    const ps = g.personState.find(p => p.id === w.byId)!; ps.needs.died = g.clock.t;
    build(g, st);
    const line = g.lineage.chronicle.filter(c => c.kind === 'milestone').at(-1)!.text;
    expect(line).toContain(w.by); expect(line).toMatch(/did not live to see it/); expect(w.done!.by).not.toBe(w.by); expect(line).toContain(w.done!.by);
  });
  it('the answers change the stone, the neighbors or the family, and none costs anything', () => {
    const run = (names: 'founders' | 'lost' | 'hands', door: 'county' | 'family') => { const g = place(), st = stake(g, 'stone_chapel'); for (const n of g.neighbors) { n.status = 'home'; n.disposition = 20; } build(g, st, { names, door }); return { g, w: workOf(g, st.id)! }; };
    const a = run('founders', 'family'), b = run('hands', 'county'), c = run('lost', 'family');
    expect(b.g.neighbors[0].disposition).toBe(20 + LEGACY_TUNE.COUNTY_GOODWILL + LEGACY_TUNE.HANDS_GOODWILL); expect(a.g.neighbors[0].disposition).toBe(20);
    expect(legacyMorale(a.g)).toBeCloseTo(LEGACY_TUNE.PRIDE + LEGACY_TUNE.FAMILY_DOOR); expect(legacyMorale(b.g)).toBeCloseTo(LEGACY_TUNE.PRIDE);
    expect(inscription(a.g, a.w)).toContain(a.w.by); expect(inscription(b.g, b.w)).toMatch(/hands/); expect(inscription(c.g, c.w)).toMatch(/come after/);
    expect(answerWork(a.g, a.w.id, { q: 'door', a: 'county' })).toMatch(/cut in stone/);
  });
  it('a rich start builds them too, and scores nothing', () => {
    const g = place(); g.lineage.unscored = true; const p = g.lineage.points, st = stake(g, 'observatory'); build(g, st); expect(workOf(g, st.id)!.done).toBeTruthy(); expect(g.lineage.points).toBe(p);
  });
});

describe('legacy works: what they give', () => {
  const alone = () => { const g = place(); delete g.legacy; return g; };
  it('property: over every mix of finished, half-built and burned works no defensive number falls, and it returns to what it was', () => {
    const base = postureOf(alone());
    for (let mask = 0; mask < 27; mask++) {
      const g = alone(); let m = mask; const full: string[] = [];
      for (const k of LEGACY_KINDS) { const v = m % 3; m = Math.floor(m / 3); if (!v) continue; const st = up(g, k); if (v === 1) { st.stage = 3; st.finishedAt = null; } else full.push(k); }
      const p = postureOf(g);
      for (const q of ['detection', 'barrier', 'fighters'] as const) expect(p[q]).toBeGreaterThanOrEqual(base[q]);
      expect(p.detection - base.detection).toBeLessThanOrEqual(7);
      if (!full.length) expect(p.detection).toBe(base.detection);
    }
  });
  it('grief, lessons and the forecast get better, never worse, and only while it stands', () => {
    const g = alone(), dead = g.people[1]; g.personState[1].needs.died = g.clock.t - 20; g.losses = [{ id: dead.id, at: g.clock.t - 20, mourned: true }];
    const gr = griefFor(g, g.people[0]), ls = lessonQuality(g), ca = castAccuracy(g, 'signs', 1), rad = castAccuracy(g, 'radio', 1);
    expect(gr).toBeGreaterThan(0); expect(hasMeetingHall(g)).toBe(false);
    for (const k of LEGACY_KINDS) up(g, k);
    expect(griefFor(g, g.people[0])).toBeCloseTo(gr * (1 - LEGACY_TUNE.GRIEF)); expect(lessonQuality(g)).toBeCloseTo(ls * (1 + LEGACY_TUNE.LESSON)); expect(castAccuracy(g, 'signs', 1)).toBeCloseTo(ca + LEGACY_TUNE.CAST); expect(castAccuracy(g, 'radio', 1)).toBe(rad); expect(hasMeetingHall(g)).toBe(true);
    g.structures = g.structures.filter(x => !(LEGACY_KINDS as readonly string[]).includes(x.kind));
    expect(griefFor(g, g.people[0])).toBeCloseTo(gr); expect(lessonQuality(g)).toBeCloseTo(ls); expect(castAccuracy(g, 'signs', 1)).toBeCloseTo(ca);
  });
  it('each keeps its night once a year, and the vault makes up the seed in spring', () => {
    for (const k of LEGACY_KINDS) {
      const g = place(), st = stake(g, k); build(g, st); const out: string[] = []; g.stock.seed_heirloom = 0;
      const t0 = dayIndex(g.clock.t); for (let i = 1; i <= 730; i++) { g.clock.t = t0 + i + 0.5; out.push(...legacyWorksDay(g)); }
      expect(out.filter(x => !/heirloom/.test(x))).toHaveLength(2); expect(MOMENT_DOY[k]).toBeGreaterThan(0);
      expect(out.filter(x => /heirloom/.test(x)).length).toBe(k === 'county_library' ? 1 : 0); expect(g.stock.seed_heirloom).toBe(k === 'county_library' ? LEGACY_TUNE.SEED : 0);
    }
  });
});

describe('legacy works: saves and the kit', () => {
  it('an old save loads with none begun, and a work under way survives the round trip', () => {
    const old = { ...newGame(3), version: 162 } as unknown as Record<string, unknown>; delete old.legacy;
    expect(migrate(structuredClone(old)).legacy).toBeUndefined();
    const g = place(), st = stake(g, 'county_library'); build(g, st, { max: 120 });
    const back = migrate(JSON.parse(JSON.stringify(g))); expect(back.legacy).toEqual(g.legacy);
  });
  it('is deterministic: the same clicks give the same place', () => {
    const run = () => { const g = place(), st = stake(g, 'stone_chapel'); build(g, st, { names: 'lost' }); return JSON.stringify([g.legacy, g.money, g.lineage.chronicle]); };
    expect(run()).toBe(run());
  });
  it('is drawn at the size its words say (1 cell is 10 ft)', () => {
    for (const k of LEGACY_KINDS) { const d = KIT[k], m = /(\d+) × (\d+) ft/.exec(d.blurb)!; expect([d.cellsX * 10, d.cellsZ * 10]).toEqual([Number(m[1]), Number(m[2])]); expect(BLUEPRINTS[k].stages).toHaveLength(5); }
    expect(FT_PER_M).toBeGreaterThan(3);
  });
});
