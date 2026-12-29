import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { emptyStock } from './materials';
import { BLUEPRINTS } from './blueprints';
import { placeOrder } from './economy';
import { hireCrew } from './crews';
import { structureNeedLines } from './structureNeed';
import { dateAfter, homeEta } from './homeEta';
import { FOOD_FOLD_DAYS } from './foodNagKey';
import { foodNagDay, foodNagFolded, isSnoozed, motelWorthOffering, nagHidden, nagOf, pruneSnoozes, snoozable, snoozeNag, SNOOZE_DAYS } from './nagSnooze';
import { suggestions } from './guidance';
import { whatToDo } from './whatToDo';
import { operational, operationalCount } from './operational';
import { firstHour, EMPTY_MEMORY } from './firstHour';
import { midGoals } from './midGoals';
import { peaceGoals } from './peaceProjects';
import { stuckProject, STUCK_DAYS_SHOWN } from './stalls';
import { applyFixBasics, fixBasicsPlan } from './fixBasics';
import { daysOfFood } from './needs';
import { foodDaysAhead } from './foodAhead';
import { checkState } from './soak/invariants';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const fresh = (money = 400_000): GameState => {
  const g = newGame(5); g.structures = []; g.perimeter = []; g.hardenJobs = []; g.utilities.fittings = []; g.stock = emptyStock(); g.orders = []; g.crews = []; g.money = money;
  return g;
};
const withHome = (g: GameState) => { const h = planStructure(g, 'timber_cabin', 0, 0, 0); h.permit = 'review'; h.permitAt = g.clock.t + 13; return h; };
const orderPlans = (g: GameState, id: string) => { const st = g.structures.find(x => x.id === id)!; const lines = structureNeedLines(g, st); expect(placeOrder(g, lines)).not.toBeNull(); };

describe('the home ETA', () => {
  it('says nothing until the home is ordered or going up, then names a date and a day count', () => {
    const g = fresh(); const h = withHome(g);
    expect(homeEta(g)).toBeNull();
    orderPlans(g, h.id);
    const e = homeEta(g)!;
    expect(e).not.toBeNull();
    expect(e.line).toMatch(/^Your house is ready about [A-Z][a-z]{2} \d{1,2} \(\d+ days?\)$/);
    // (more than half a year off and in another year: the year is said, regress160)
    expect(dateAfter(g, 376)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 20\d\d$/); expect(dateAfter(g, 30)).toMatch(/^[A-Z][a-z]{2} \d{1,2}$/);
    expect(e.permitDays).toBeGreaterThanOrEqual(12);
    expect(e.days).toBeGreaterThanOrEqual(e.permitDays);
  });
  it('a hired crew finishes it sooner than the family, and the review days come first', () => {
    const g = fresh(); const h = withHome(g); orderPlans(g, h.id);
    const own = homeEta(g)!;
    for (const st of g.stock ? [0] : []) void st;
    expect(hireCrew(g, h.id)).toBeNull();
    const crew = homeEta(g)!;
    expect(crew.crewed).toBe(true);
    expect(crew.days).toBeLessThan(own.days);
    h.permitAt = g.clock.t;   // review over
    expect(homeEta(g)!.days).toBeLessThan(crew.days);
    // 1,400 labor hours / (4 people x 9 h x 5 days) is about 8 weeks for a crew; the review runs beside the delivery
    expect(crew.days).toBeGreaterThanOrEqual(Math.ceil(crew.hoursLeft / crew.perWeek * 7));
  });
  it('tells no date while the stage lacks goods and nothing is on the road (playthru 92: the same "111 days" for four years)', () => {
    const g = fresh(); const h = withHome(g); orderPlans(g, h.id);
    expect(hireCrew(g, h.id)).toBeNull();
    expect(homeEta(g)).not.toBeNull();
    for (const o of g.orders) o.status = 'delivered';   // the load landed, but the stage's goods are not in the yard
    g.stock = emptyStock(); h.supplied = false; h.stage = 1;   // (stage 0 needs nothing; stage 1 wants 10 fieldstone)
    expect(homeEta(g)).toBeNull();
  });
  it('is gone once the house stands', () => {
    const g = fresh(); const h = withHome(g); orderPlans(g, h.id); h.stage = 99;
    expect(homeEta(g)).toBeNull();
  });
});

describe('nag snooze', () => {
  it('maps the nag rows and refuses to snooze hunger that already hurts', () => {
    expect(nagOf('next:rent_shelter')).toBe('outside');
    expect(nagOf('alarm:pantry')).toBe('food');
    expect(nagOf('alarm:stalled')).toBe('stuck');
    expect(nagOf('rush_permit')).toBe('permit');
    expect(nagOf('roof')).toBeNull();
    expect(snoozable('stock_food', 'alarm')).toBeNull();
    expect(snoozable('stock_food')).toBe('food');
  });
  it('hides a snoozed nag for seven days, then it wakes again', () => {
    const g = fresh(); const h = withHome(g);
    const has = () => suggestions(g, 12).some(x => x.id === 'rush_permit' || x.id === 'rent_shelter');
    g.money = 400_000;
    expect(suggestions(g, 12).some(x => x.id === 'rush_permit')).toBe(false);   // the permit rush waits for the order (UX 115)
    orderPlans(g, h.id);
    g.money = 400_000;
    expect(has()).toBe(true);
    snoozeNag(g, 'permit'); snoozeNag(g, 'outside');
    expect(isSnoozed(g, 'permit')).toBe(true);
    expect(has()).toBe(false);
    g.clock.t += SNOOZE_DAYS + 0.5;
    expect(isSnoozed(g, 'permit')).toBe(false);
    pruneSnoozes(g);
    expect(g.nagSnooze).toBeUndefined();
  });
  it('the people-outside nag hides by itself once the home is ordered; the food nag once staples are on order', () => {
    const g = fresh(); const h = withHome(g);
    expect(nagHidden(g, 'outside')).toBe(true);   // a permit in review is already in flight
    h.permit = 'ok'; h.permitAt = 0;
    expect(nagHidden(g, 'outside')).toBe(false);
    orderPlans(g, h.id);
    g.money = 4_000;   // (with plenty of cash and a long wait the motel is offered again: see the next test)
    expect(nagHidden(g, 'outside')).toBe(true);
    const f = fresh(); f.stock.fresh = 0; f.stock.frozen = 0; f.stock.canned = 0; f.stock.staples = 0;
    expect(nagHidden(f, 'food')).toBe(false);
    f.stock.staples = Math.ceil(30 * 2400 * f.people.length / 80000);
    expect(daysOfFood(f)).toBeGreaterThan(14);
    expect(nagHidden(f, 'food')).toBe(true);
  });
  it('the What-to-do card tags a calm nag with a snooze and leaves it out once snoozed', () => {
    const g = fresh(); g.stock.staples = 0;
    const w = whatToDo(g, { goalsClosed: 'dismissed' });
    const food = w.rows.find(r => r.id === 'alarm:food');
    if (food && food.tone !== 'bad') {
      expect(food.snooze).toBe('food');
      snoozeNag(g, 'food');
      expect(whatToDo(g, { goalsClosed: 'dismissed' }).rows.some(r => r.id === 'alarm:food')).toBe(false);
    }
  });
});

describe('the stuck-order nag', () => {
  it('does not show for a repair on a building that came with the land', () => {
    const g = fresh(); g.stalls = {};
    const old = planStructure(g, 'cottage', 0, 0, 0); old.pre = true; old.stage = 99;
    old.fixes = [{ part: 'roof', cond: 'poor', hours: 160, done: 0, supplied: false }];
    g.stalls[`f:${old.id}:roof`] = { since: g.clock.t - 3000 };
    g.clock.t += 3000;
    expect(stuckProject(g)).toBeNull();
  });
  it('caps the days it states', () => {
    const g = fresh(); g.stalls = {};
    const h = planStructure(g, 'trailer', 0, 0, 0); h.stage = BLUEPRINTS.trailer.stages.findIndex(x => x.id === 'roof'); h.roofLost = true;
    g.stalls[`s:${h.id}`] = { since: -2949 };
    const s = stuckProject(g);
    expect(s).not.toBeNull();
    expect(s!.days).toBeLessThanOrEqual(STUCK_DAYS_SHOWN);
    const text = suggestions(g, 20).find(x => x.id === 'stalled')!.title!;
    expect(text).not.toMatch(/2,?949/);
  });
});

describe('Fix the basics', () => {
  it('prices staples, a motel and the crew together, and does them in one go', () => {
    const g = fresh(); const h = withHome(g); h.permit = 'ok';
    g.stock.fresh = 0; g.stock.frozen = 0; g.stock.canned = 0; g.stock.staples = 0;
    orderPlans(g, h.id);
    const p = fixBasicsPlan(g);
    expect(p.steps.map(x => x.id)).toEqual(['food', 'motel', 'crew']);
    expect(p.total).toBe(p.steps.reduce((a, x) => a + x.usd, 0));
    const before = g.money;
    const r = applyFixBasics(g);
    expect(r.done).toEqual(['food', 'motel', 'crew']);
    expect(g.rental?.kind).toBe('motel');
    expect(g.crews.some(c => c.target === h.id)).toBe(true);
    // the food and the motel leave the account today, to the dollar of the confirm; the crew bills by the hour as it works
    expect(Math.round(before - g.money)).toBe(p.steps.filter(x => x.id !== 'crew').reduce((a, x) => a + x.usd, 0));
    expect(nagHidden(g, 'food')).toBe(true);   // the staples on the truck cover the thin-shelf line
    // done once: nothing left to fix, and pressing again changes nothing
    expect(fixBasicsPlan(g).steps).toEqual([]);
    const money = g.money;
    expect(applyFixBasics(g).done).toEqual([]);
    expect(g.money).toBe(money);
  });
  it('skips what the cash cannot cover and the crew while materials are still to order', () => {
    const g = fresh(3000); const h = withHome(g); h.permit = 'ok';
    expect(fixBasicsPlan(g).steps.some(x => x.id === 'crew')).toBe(false);
    expect(fixBasicsPlan(g).total).toBeLessThanOrEqual(3000);
  });
});

describe('one count for the chips and the summary', () => {
  const states = (): GameState[] => {
    const out: GameState[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const g = newGame(seed); out.push(g);
      const a = newGame(seed); a.structures = []; planStructure(a, 'well_hand', 4, 4, 0).stage = 99; out.push(a);
      const b = newGame(seed); b.structures = []; for (const k of ['timber_cabin', 'well_hand', 'solar_array', 'garden']) planStructure(b, k, 2, 2, 0).stage = 99; out.push(b);
      const c = newGame(seed); c.structures = []; planStructure(c, 'cottage', 0, 0, 0); out.push(c);
    }
    return out;
  };
  it('the Get operational summary is the chips\' own count in every state, and other lists carry their own heading', () => {
    const seen = new Set<string>();
    for (const g of states()) {
      const ops = operational(g), chips = operationalCount(ops);
      for (const closed of [null, 'dismissed'] as const) {
        const w = whatToDo(g, { goalsClosed: closed });
        if (!w.progress) continue;
        seen.add(w.progress.heading);
        if (w.progress.heading === 'Get operational') { expect(w.progress.done).toBe(chips.done); expect(w.progress.total).toBe(chips.total); }
        else expect(w.progress.heading).not.toBe('Get operational');
      }
      // the other goal sets exist and are never labeled as the chips' list
      for (const fh of [midGoals(g), peaceGoals(g)]) expect(fh.heading).not.toBe('Get operational');
      void firstHour(g, undefined, EMPTY_MEMORY);
    }
    expect(seen.has('Get operational')).toBe(true);
  });
});

describe('save v129', () => {
  it('migrates a v128 save and the soak check accepts a normal snooze table', () => {
    const g = newGame(2);
    const old = { ...JSON.parse(JSON.stringify(g)), version: 128 };
    delete old.nagSnooze;
    const m = migrate(old);
    expect(m.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(129);
    snoozeNag(g, 'food');
    expect(checkState(g, { fast: true }).filter(v => v.code === 'snooze_runaway')).toEqual([]);
    g.nagSnooze = { food: g.clock.t + 900 };
    expect(checkState(g, { fast: true }).some(v => v.code === 'snooze_runaway')).toBe(true);
    // survives a JSON round trip (the autosave)
    expect(JSON.parse(JSON.stringify({ ...newGame(2), nagSnooze: { food: 8 } })).nagSnooze).toEqual({ food: 8 });
  });
});

describe('the pantry nag resolves itself, and the motel comes back when the wait is long', () => {
  it('a thin shelf with plenty of cash gets a one-tap, costed order instead of "Open food shelf"', () => {
    const g = fresh(250_000); g.stock.staples = 0; g.stock.fresh = 0; g.stock.frozen = 0; g.stock.canned = 0;
    g.clock.t += 5;
    const row = whatToDo(g, { goalsClosed: 'dismissed' }).rows.find(r => r.id === 'alarm:food');
    expect(row).toBeDefined();
    expect(row!.act?.act.type).toBe('order');
    expect(row!.act?.label).toMatch(/^Stock a month of staples \(\$[\d,k]+\)$/);
    expect(g.money).toBe(250_000);   // nothing was bought: pressing the button is the consent
  });
  it('after the fold days the calm line stops, says so once in the log, and a red food card never folds', () => {
    const g = fresh(250_000); g.stock.staples = 0; g.stock.fresh = 0; g.stock.frozen = 0; g.stock.canned = 0;
    g.clock.t += 5;
    const shows = () => whatToDo(g, { goalsClosed: 'dismissed' }).rows.some(r => r.id === 'alarm:food');
    for (let d = 0; d < FOOD_FOLD_DAYS + 3; d++) { foodNagDay(g); if (d < FOOD_FOLD_DAYS - 1) expect(shows(), `day ${d}`).toBe(true); g.clock.t += 1; }
    foodNagDay(g);
    // (UX 120) an empty shelf (under 3 days) is not folded away: the line stays until it is fixed
    expect(foodNagFolded(g)).toBe(false);
    expect(shows()).toBe(true);
    // a few days put by (thin, not empty): now it folds
    while (foodDaysAhead(g) < 5) g.stock.staples += 0.1;
    foodNagDay(g);
    expect(foodNagFolded(g)).toBe(true);
    expect(shows()).toBe(false);
    expect(g.log.filter(l => /still thin/.test(l.text))).toHaveLength(1);
    // the shelf fills: the memory is dropped, and a later shortage starts a fresh count
    g.stock.staples = 400; g.clock.t += 3; foodNagDay(g); g.clock.t += 3; foodNagDay(g);
    expect(g.stalls?.['nag:food']).toBeUndefined();
  });
  it('people outside with a house in flight: the motel card returns when the wait is long and the cash is plentiful (consent by button), not when poor or near done', () => {
    const g = fresh(400_000); const h = withHome(g); h.permit = 'ok'; h.permitAt = 0; orderPlans(g, h.id);
    const e = homeEta(g)!;
    expect(e.days).toBeGreaterThanOrEqual(10);
    expect(motelWorthOffering(g)).toBe(true);
    expect(nagHidden(g, 'outside')).toBe(false);
    const card = suggestions(g, 12).find(x => x.id === 'rent_shelter');
    expect(card?.acts?.[0].act.type).toBe('rent');
    expect(g.rental).toBeFalsy();   // nothing rented until the player presses it
    g.money = 3_000; expect(motelWorthOffering(g)).toBe(false);
    g.money = 400_000; g.rental = { kind: 'motel' } as never; expect(motelWorthOffering(g)).toBe(false);
  });
});
