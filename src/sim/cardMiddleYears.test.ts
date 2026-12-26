/** The What-to-do card in years 2 to 20 (playthru 111): beds, infections, and rows that sat for years. */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { todoKey, whatToDo } from './whatToDo';
import { bedRow, DEAD_HOME_DAYS } from './bedRow';
import { infectionRow } from './infectionRow';
import { CARD_AGE_DAYS, CARD_KEY, CARD_NOTE_EVERY, HUD_MARK, noteCard, noteShown, reportDue, rotateAged } from './cardAge';
import { activeTier, freshCurrent, GOAL_AGE_DAYS, GOAL_KEY, noteGoalAges } from './goalAge';
import { firstHour, GOAL_IDS } from './firstHour';
import { medicalDay, medicalOf, setPolicy } from './medical';
import { placeOrder } from './economy';
import { planStructure } from './construction';
import { BLUEPRINTS, homeBeds } from './blueprints';
import { noteStalls } from './stalls';
import { livingReserve, staplesToDays } from './spendGuard';
import { kitUsd } from './homeAdvice';
import { peaceGoals } from './peaceProjects';
import { suggestions } from './guidance';
import { boardCache, compoundBoard } from './compoundBoard';
import { needsHookup } from './hookups';
import { orderFit } from './utilities';
import { coursesOf, setDrills } from './courses';
import { takeRestDay } from './mind';
import { step } from './engine';
import { issuesShownBy } from './issueIds';

const finish = (g: GameState, kind: string, x: number, z: number) => { const st = planStructure(g, kind, x, z, 0); st.stage = BLUEPRINTS[kind].stages.length; st.finishedAt = g.clock.t; delete (st as { permit?: string }).permit; return st; };
const home = (g: GameState) => { const h = g.site.home; return [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2] as const; };
/** Year five, peace, a small house, and more people than beds. */
function crowded(money = 180_000): GameState {
  const g = newGame(4); g.clock.t = 5 * 365; g.money = money; g.structures = [];
  g.stock.staples = 2000; g.stock.meds = 3; g.personState.forEach(p => { p.needs.hurt = []; });
  const [x, z] = home(g); finish(g, 'guest_house', x, z);
  expect(homeBeds(g)).toBeLessThan(g.people.length);
  return g;
}

describe('people with no bed', () => {
  it('get an affordable home to stake on the card, whatever the first-hour goals remember', () => {
    // the HUD keeps a first-hour goal that was met once as done, so the roof goal does not come back when the family outgrows its beds
    const g = crowded(), goalMem = { seen: [...GOAL_IDS], done: [...GOAL_IDS] }, w = whatToDo(g, { goalMem }), r = w.rows.find(x => x.id === 'next:beds');
    expect(w.rows[0].id).toBe('next:beds');
    expect(r?.title).toMatch(/no bed/);
    expect(r!.act!.act.type).toBe('stake');
    const kind = (r!.act!.act as { kind: string }).kind;
    expect(g.money - kitUsd(g, kind)).toBeGreaterThanOrEqual(livingReserve(g.money));
  });
  it('get bags or tents when no home is in reach, and nothing once a home is on its way', () => {
    const poor = crowded(20_000), r = bedRow(poor);
    if (r) expect(r.act.act.type).toBe('order');
    const g = crowded(), [x, z] = home(g); const st = planStructure(g, 'cottage', x + 8, z, 0);
    expect(bedRow(g)).toBeNull();
    (g.stalls ??= {})[`s:${st.id}`] = { since: g.clock.t - DEAD_HOME_DAYS };
    expect(bedRow(g)).toBeNull();   // (stuck for want of an order: that row has its own button)
    // a log house on a lot with no pines is not on its way
    st.kind = 'log_house'; st.stage = BLUEPRINTS.log_house.stages.findIndex(q => (q.materials.logs ?? 0) > 0); g.stock.logs = 0;
    expect(bedRow(g)?.act.act.type).toBe('stake');
  });
  it('on open ground the log-house row leads with the way out, not with trees that are not there', () => {
    const g = newGame(4); g.site = { ...g.site, timber: 0.1 }; g.structures = []; g.stock.logs = 0; g.clock.t = 40;
    const [x, z] = home(g), st = planStructure(g, 'log_house', x, z, 0); delete (st as { permit?: string }).permit;
    const bp = BLUEPRINTS.log_house; st.stage = bp.stages.findIndex(q => (q.materials.logs ?? 0) > 0); st.supplied = false;
    noteStalls(g); g.clock.t += 10; noteStalls(g);
    const row = suggestions(g, 20).find(q => q.id === 'logs');
    expect(row?.acts?.[0].label).toBe('Stake a modular home instead');
  });
});

describe('an infection', () => {
  function infected(sev = 30): GameState {
    const g = newGame(4); g.clock.t = 700; g.money = 300_000; g.stock.antibiotics = 0; g.stock.meds = 0.2;
    g.personState.forEach(p => { p.needs.hurt = []; }); g.people.forEach(p => { p.skills.medic = 2; });
    const i = g.people.findIndex(p => !p.kid && !p.elder && p.age < 60);
    g.personState[i].needs.hurt = [{ what: 'cut (infected)', sev, med: { kind: 'infection', day: 699, care: 'infected: needs antibiotics' } }];
    return g;
  }
  it('with a scrap of a kit on the shelf the row orders antibiotics, not another kit', () => {
    const g = infected(), r = whatToDo(g).rows.find(x => x.id === 'alarm:hurt')!;
    expect(r.act!.act).toMatchObject({ type: 'order', lines: [{ material: 'antibiotics' }] });
    expect(r.sub).toMatch(/do not cure/);
  });
  it('pressing the row each time it is offered cures it', () => {
    const g = infected(), i = g.personState.findIndex(p => p.needs.hurt.length); let days = 0;
    for (; days < 40 && g.personState[i].needs.hurt.length; days++) {
      const a = infectionRow(g)?.act?.act;
      if (a?.type === 'order') { expect(placeOrder(g, a.lines)).not.toBeNull(); for (const o of g.orders) if (o.status === 'ordered') { o.status = 'delivered'; for (const l of o.lines) (g.stock as unknown as Record<string, number>)[l.material] += l.qty; } }
      if (a?.type === 'medPolicy') setPolicy(g, a.policy);
      g.clock.t += 1; medicalDay(g);
    }
    expect(g.personState[i].needs.hurt).toHaveLength(0);
    expect(days).toBeLessThanOrEqual(12);
  });
  it('a course held back for serious cases says so and is one tap away; a running course is not a red alarm', () => {
    const g = infected(); g.stock.antibiotics = 2; g.clock.t += 1; medicalDay(g);
    expect(infectionRow(g)?.act?.act).toEqual({ type: 'medPolicy', policy: 'all' });
    setPolicy(g, 'all'); g.clock.t += 1; medicalDay(g);
    expect(infectionRow(g)).toMatchObject({ tone: 'warn' }); expect(infectionRow(g)?.act).toBeUndefined();
  });
});

describe('years on, a goal with idle cash carries a step', () => {
  it('firewood, a second year of food and the medicine shelf can be ordered from the row', () => {
    const g = newGame(4); g.clock.t = 1500; g.money = 500_000; g.structures = []; g.stock.staples = staplesToDays(g, 200, 0)!.lines[0].qty; g.stock.meds = 3; g.personState.forEach(p => { p.needs.hurt = []; });
    const goalMem = { seen: [...GOAL_IDS], done: [...GOAL_IDS] }, got = new Map<string, string>();
    for (let k = 0; k < 40; k++) {
      const first = firstHour(g, undefined, goalMem), c = whatToDo(g, { goalMem }).rows.find(r => r.kind === 'goal');
      if (c?.act) got.set(c.id, c.act.act.type);
      noteGoalAges(g, first); g.clock.t += GOAL_AGE_DAYS / 2;
    }
    expect(got.get('goal:pp_fuel')).toBe('order');
    expect(got.get('goal:pp_food')).toBe('order');
  });
});

describe('rows that sit', () => {
  it('a save with no goal memory (another browser) still gets the later tiers once a year is out', () => {
    const g = newGame(4); g.clock.t = 900;
    const none = { ...firstHour(g), goals: [], current: null, complete: false, done: 0, total: 0 };
    expect(activeTier(g, none, false, false).heading).toBeTruthy();
  });
  it('the card is worked out again when medicine or its policy changes while the clock stands', () => {
    const g = newGame(4), k = todoKey(g); g.stock.antibiotics = (g.stock.antibiotics ?? 0) + 1; const k2 = todoKey(g);
    expect(k2).not.toBe(k); setPolicy(g, 'all'); expect(todoKey(g)).not.toBe(k2);
  });
  it('a project whose building is already going up does not offer a second one', () => {
    const g = newGame(4), [x, z] = home(g), farm = () => peaceGoals(g).goals.find(q => q.id === 'pp_farm')!;
    expect(farm().act?.label).toBe('Stake a field');
    planStructure(g, 'field', x + 6, z, 0);
    expect(farm()).toMatchObject({ status: 'underway' }); expect(farm().act).toBeUndefined();
  });
  it('make room after two months, take turns when all are old, and are forgotten once gone', () => {
    const g = newGame(4); g.clock.t = 1000;
    const rows = ['a', 'b', 'c', 'd'].map(id => ({ id: `next:${id}`, kind: 'next', tone: 'info' })), ids = rows.map(r => r.id);
    noteCard(g, rows.slice(0, 2), ids); noteStalls(g);
    expect(g.stalls![`${CARD_KEY}next:a`]).toBeTruthy();
    g.clock.t += CARD_AGE_DAYS; noteCard(g, rows.slice(0, 2), ids);
    expect(rotateAged(g, rows).slice(0, 2).map(r => r.id)).toEqual(['next:c', 'next:d']);
    noteCard(g, rows.slice(2), ids);
    const firsts = new Set<string>();
    for (let k = 0; k < 8; k++) { g.clock.t += CARD_AGE_DAYS; noteCard(g, rows, ids); firsts.add(rotateAged(g, rows)[0].id); }
    expect(firsts.size).toBe(4);
    g.clock.t += 31; noteCard(g, [], ['next:a']);
    expect(Object.keys(g.stalls!).filter(k => k.startsWith(CARD_KEY))).toEqual([`${CARD_KEY}next:a`]);
  });
  it('only the rows the player was shown age, whatever the sim would have put on the card (homework 163)', () => {
    // (goals folded away: other rows show; the Projects drawer open: the hook-up line is there, not on the card)
    for (const ctx of [{ goalsClosed: 'dismissed' as const }, { hide: issuesShownBy('projects') }]) {
      let g = crowded(); g.clock.t = 4 * CARD_NOTE_EVERY; const [x, z] = home(g), shown = new Set<string>(); g.utilities.grid = true;
      finish(g, 'cottage', x + 9, z); finish(g, 'cottage', x - 9, z); finish(g, 'workshop', x, z + 9);
      const w = whatToDo(g, ctx);
      expect(reportDue(g)).toBe(true);
      for (const r of w.rows) if (r.kind === 'next' && r.tone !== 'bad' && r.id !== 'next:beds') shown.add(r.id);
      noteShown(g, w.rows, w.offered ?? []); expect(reportDue(g)).toBe(false);
      g.clock.t += CARD_NOTE_EVERY - 0.25; g = step(g, 0.5);   // (over the day the sim's own reading falls on)
      const aged = Object.keys(g.stalls!).filter(k => k.startsWith(CARD_KEY) && k !== HUD_MARK).map(k => k.slice(CARD_KEY.length));
      console.log('T', Date.now(), [...shown], aged, w.offered);
      expect(shown.size + (w.offered ?? []).length).toBeGreaterThan(0);
      expect(aged.filter(id => !shown.has(id)), 'never shown').toEqual([]);
      expect([...shown].filter(id => !aged.includes(id)), 'shown and not counted').toEqual([]);
    }
  });
  it('a first-hour goal stops holding the card after a year; the later tiers open and every goal gets a turn', () => {
    const g = newGame(4); g.clock.t = 800;
    const first = firstHour(g); expect(first.complete).toBe(false);
    const leads = new Set<string>();
    for (let d = 0; d < 20 * GOAL_AGE_DAYS; d += 5) { noteGoalAges(g, first); g.clock.t += 5; const c = freshCurrent(g, activeTier(g, first, false, false)); if (c) leads.add(c.id); }
    expect(leads.size).toBeGreaterThan(3);
    expect(Object.keys(g.stalls!).some(k => k === `${GOAL_KEY}${first.current!.id}`)).toBe(true);
  });
  it('the card never has more than three rows in calm, and the middle years fill the empty places with things to press', () => {
    const g = crowded(400_000); finish(g, 'cottage', home(g)[0] + 9, home(g)[1]); finish(g, 'cottage', home(g)[0] - 9, home(g)[1]);
    for (let q = 0; q < 24; q++) { const w = whatToDo(g); expect(w.rows.length).toBeLessThanOrEqual(w.crisis ? 4 : 3); noteGoalAges(g, firstHour(g)); noteCard(g, w.rows, w.offered ?? []); g.clock.t += 30; }
    const w = whatToDo(g); expect(w.rows.filter(r => r.act && !r.act.off).length).toBeGreaterThanOrEqual(2);
  });
});

describe('the card and the board follow a click while the clock stands (review 161)', () => {
  /** A finished workshop with power at the wall and no wiring: "Click Wire it". */
  function unwired(): GameState {
    const g = crowded(300_000), [x, z] = home(g); g.utilities.grid = true;
    finish(g, 'cottage', x + 9, z); finish(g, 'cottage', x - 9, z); finish(g, 'workshop', x, z + 9);
    for (const n of needsHookup(g)) if (/next midnight/.test(n.todo)) orderFit(g, n.id, n.kind as 'wire' | 'plumb');   // (what the family does by itself is under way)
    return g;
  }
  const ready = (g: GameState) => needsHookup(g).filter(n => /^Click /.test(n.todo));
  it('"Wire it" is gone from the card as soon as it is pressed', () => {
    const g = unwired(), board = boardCache(), k = todoKey(g); expect(ready(g).length).toBeGreaterThan(0);
    expect(board(g).decisions.find(d => d.id === 'hookups')?.text).toMatch(/Click (Wire|Plumb) it/);
    for (const n of ready(g)) orderFit(g, n.id, n.kind as 'wire' | 'plumb');
    expect(todoKey(g)).not.toBe(k);
    expect(board(g).decisions.find(d => d.id === 'hookups')?.text ?? '').not.toMatch(/Click (Wire|Plumb) it/);
  });
  it('marked trees, a course, drills, a quarantine and a day of rest are seen too', () => {
    const g = unwired(), changes: Array<[string, () => void]> = [
      ['trees', () => { g.forestry.jobs.push({ id: 'j1' } as never); }],
      ['course', () => { coursesOf(g).enrolled.push({ id: 'c1', course: 'first_aid', pid: g.people[0].id, mode: 'books', done: 0, start: 0 } as never); }],
      ['drills', () => { setDrills(g, 2); }],
      ['quarantine', () => { medicalOf(g).epidemic = { quarantine: false } as never; }],
      ['quarantine on', () => { medicalOf(g).epidemic!.quarantine = true; }],
      ['rest', () => { takeRestDay(g); }],
    ];
    for (const [what, go] of changes) { const k = todoKey(g); go(); expect(todoKey(g), what).not.toBe(k); }
  });
  it('two games on the same day are never one card or one board', () => {
    const a = newGame(3), b = structuredClone(a); b.seed = a.seed + 1; b.stock.staples = 0; b.stock.canned = 0; b.site.gwDepth = 90;
    expect(todoKey(b)).not.toBe(todoKey(a));
    const board = boardCache(), first = board(a); expect(board(b)).not.toBe(first); expect(board(b)).toEqual(compoundBoard(b));
  });
});
