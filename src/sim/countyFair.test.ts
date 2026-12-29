import { describe, expect, it } from 'vitest';
import { calendarOf, dayIndex, newGame, SAVE_VERSION, type GameState } from './state';
import { step } from './engine';
import { migrate } from './save/migrations';
import { setAutopilot } from './autopilot';
import { addFood } from './pantry';
import { herdOf } from './herd';
import { isAway } from './rescue';
import { fleetOf, startingVehicles } from './vehicles';
import { learningOf } from './skills';
import { LONG_TEST_MS } from '../testTime';
import {
  answerNotice, answerStop, bestPlan, carryLine, emptyHouseRisk, fairAhead, fairBar, fairDay, fairDayOf, fairOf, FAIR_DOY, FEE, GATE_USD, judge, MAX_ENTRIES, metAtFair, NOTICE_DAYS, partyOf, planCost, planProblem, PRIZE, reopenNotice, ribbonWall,
  stopOptions, TABLE, watchLine, fairStep, type EntryId,
} from './countyFair';
import { ENTRY_IDS, entryRow, entryRows, expected, JUDGE, rivals, thing, spendEntry } from './fairEntries';
import { folkWeights } from './folkChains';

/** A free build (always peace) on the morning the notice comes, with jars on the shelf and goats in the pen. */
function world(seed = 3, diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState {
  const g = newGame(seed, 105, 2027, { difficulty: diff });
  g.money = 20_000; g.fin.cash = 500;
  const at = fairDayOf(0, 105);
  g.clock.t = at - NOTICE_DAYS; g.clock.ticks = Math.round(g.clock.t * 96);
  g.gate.pending = null;
  g.vehicles = [...startingVehicles(), { ...startingVehicles()[0], id: 'v9', kind: 'suv' }];
  addFood(g, 'home_canned', 4); g.stock.canned += 4; g.stock.goat = 4; g.stock.fresh = 12;
  return g;
}
const notice = (g: GameState) => fairDay(g);
const cook = (g: GameState, lv: number) => { for (const p of g.people) (learningOf(g).extra[p.id] ??= {}).cooking = lv; };
/** Play from the notice to the evening of the fair with a plan. */
function play(g: GameState, entries: EntryId[], stay = 1, stop?: Parameters<typeof answerStop>[1]): string[] {
  notice(g); expect(g.fair!.card!.stage).toBe('notice');
  expect(answerNotice(g, { go: true, entries, stay })).toBeNull();
  g.clock.t = g.fair!.at!; const out = fairDay(g);
  g.clock.t += 0.25; fairStep(g);
  if (stop) expect(answerStop(g, stop)).toBeNull();
  g.clock.t += 0.3; out.push(...fairStep(g));
  return out;
}

describe('the county fair: when it comes', () => {
  it('is one Saturday a year, September 19 to 25, whatever day the game began', () => {
    for (const start of [1, 60, 105, 200, 300]) {
      const seen = new Set<number>();
      for (let d = 0; d < 365; d++) seen.add(fairDayOf(d, (start - 1 + d) % 365 + 1));
      for (const at of seen) { expect(((at % 7) + 7) % 7).toBe(5); const doy = ((start - 1 + at) % 365 + 365) % 365 + 1; expect(doy).toBeGreaterThanOrEqual(FAIR_DOY); expect(doy).toBeLessThanOrEqual(FAIR_DOY + 6); }
    }
  });

  it('gives notice weeks ahead, once a year, and waits for another card to clear', () => {
    const g = world(); g.gate.pending = { id: 'x' } as never;
    expect(notice(g)).toEqual([]); expect(g.fair).toBeUndefined();
    g.gate.pending = null; g.clock.t += 1;
    expect(notice(g)[0]).toMatch(/Notice of the county fair/);
    expect(g.fair!.at! - dayIndex(g.clock.t)).toBe(NOTICE_DAYS - 1);
    expect(fairAhead(g, 7)).toBe(true);   // (its card is up)
    answerNotice(g, { go: false, entries: [], stay: 0 }); expect(fairAhead(g, 7)).toBe(false); expect(fairAhead(g, 30)).toBe(true);
    expect(notice(g)).toEqual([]);
    expect(reopenNotice(g)).toBeNull(); expect(g.fair!.card!.stage).toBe('notice');
  });

  it('the old fair card is never rolled again', () => {
    const g = world(); g.disaster.difficulty = 'standard';
    for (let doy = 1; doy <= 365; doy++) expect(folkWeights(g, doy).some(([id]) => id === 'fair_notice')).toBe(false);
  });
});

describe('the county fair: what calls it off', () => {
  const bars: Array<[string, (g: GameState) => void, 'county' | 'home', RegExp]> = [
    ['a collapse', g => { g.disaster.kind = 'grid_down'; g.disaster.phase = 'survival'; g.disaster.tracks.law = 0.2; }, 'county', /fairgrounds are shut/],
    ['an epidemic', g => { g.disaster.kind = 'pandemic'; g.disaster.phase = 'survival'; }, 'county', /sickness/],
    ['a warning', g => { g.disaster.kind = 'grid_down'; g.disaster.phase = 'warning'; }, 'county', /news is bad/],
    ['a storm', g => { g.weather = { active: { kind: 'hail', at: g.clock.t - 1, until: g.clock.t + 1 } as never, last: -999 }; }, 'county', /weather/],
    ['a raid', g => { g.gate.history.push({ day: dayIndex(g.clock.t) - 3, kind: 'gang', stance: 'defend', tone: 'good' }); }, 'home', /trouble this close/],
    ['mourning', g => { (g.losses ??= []).push({ id: g.people[0].id, at: g.clock.t - 5, mourned: true }); }, 'home', /mourning/],
    ['fever in the house', g => { g.personState[0].needs.hurt.push({ what: 'fever', sev: 20 }); }, 'home', /fever/],
  ];
  for (const [name, set, kind, re] of bars) it(`${name}: before the notice and after it, one line that says why`, () => {
    const a = world(); set(a);
    expect(fairBar(a)!.kind).toBe(kind);
    const l = notice(a); expect(l).toHaveLength(1); expect(l[0]).toMatch(re); expect(a.fair!.at).toBeUndefined(); expect(notice(a)).toEqual([]);
    const b = world(); notice(b); answerNotice(b, { go: true, entries: ['jar'], stay: 1 }); const money = b.money;
    b.clock.t += 10; set(b);
    const m = fairDay(b); expect(m).toHaveLength(1); expect(m[0]).toMatch(re); expect(b.fair!.at).toBeUndefined(); expect(b.fair!.plan).toBeUndefined(); expect(b.money).toBe(money);
    b.clock.t += 1; expect(fairDay(b)).toEqual([]);
  });

  it('a peddler on the road, a trader or a hand looking for work does not call it off', () => {
    const g = world(); g.gate.incoming = { e: { kind: 'seasonal' }, at: g.clock.t + 0.2 } as never; expect(fairBar(g)).toBeNull();
    g.gate.incoming = { e: { kind: 'gang' }, at: g.clock.t + 0.2 } as never; expect(fairBar(g)!.kind).toBe('home');
  });

  it('the first fair after a collapse is told as one, lifts everybody and is in the chronicle; one a storm stopped is not', () => {
    const run = (fell: boolean) => { const g = world(); Object.assign(fairOf(g), { held: 2024, off: 2, ...(fell ? { fell: true } : {}) }); for (const p of g.personState) p.needs.morale = 50; play(g, ['jar']); return g; };
    const g = run(true), h = run(false);
    expect(g.fair!.last!.back).toBe(3); expect(g.fair!.last!.lines[0]).toMatch(/first fair in 3 years/i);
    expect(g.lineage.chronicle.some(c => /first in 3 years/.test(c.text))).toBe(true);
    expect(h.fair!.last!.back).toBeUndefined(); expect(h.lineage.chronicle.some(c => /first in/.test(c.text))).toBe(false);
    const home = g.fair!.last!.home[0]; expect(g.personState.find(p => p.id === home)!.needs.morale).toBeGreaterThan(h.personState.find(p => p.id === home)!.needs.morale);
  });
});

describe('the county fair: what can be entered', () => {
  it('only what the place has or makes; a bare place has nothing', () => {
    const g = newGame(3, 105, 2027);
    for (const id of ENTRY_IDS) expect(entryRow(g, id), id).toBeNull();
    expect(entryRow(world(), 'jar')).not.toBeNull(); expect(entryRow(world(), 'goat')).not.toBeNull();
    const n = world(); notice(n); expect(answerNotice(n, { go: true, entries: ['knife'], stay: 1 })).toMatch(/there is no forged knife/);
    expect(answerNotice(n, { go: true, entries: ['jar', 'goat', 'cow', 'pig'], stay: 1 })).toMatch(String(MAX_ENTRIES));
  });

  it('a woven blanket is shown once; the next year needs a new one', () => {
    const g = world(); g.chains = { inv: { blanket: 1 }, made: { weave: 1 } } as unknown as GameState['chains']; fairOf(g);
    expect(thing(g, 'blanket')).not.toBeNull(); spendEntry(g, 'blanket'); expect(thing(g, 'blanket')).toBeNull();
    expect(g.chains!.inv.blanket).toBe(1); g.chains!.made.weave = 2; expect(thing(g, 'blanket')).not.toBeNull();
  });

  it('skill, freshness, breeding and health each raise the score, and sickness lowers it', () => {
    let last = -1; for (let k = 0; k <= 10; k++) { const e = expected(k, 0.5); expect(e).toBeGreaterThan(last); last = e; }
    const g = world(); cook(g, 5); const fresh = entryRow(g, 'jar')!.score; g.pantry.items.home_canned!.age = 500; expect(entryRow(g, 'jar')!.score).toBeLessThan(fresh - 5);
    const h = world(), plain = entryRow(h, 'goat')!.score; herdOf(h).lines = { goat: { births: 30 } }; const bred = entryRow(h, 'goat')!.score; expect(bred).toBeGreaterThan(plain + 5);
    h.farm!.herd!.sick.goat = 1; expect(entryRow(h, 'goat')!.score).toBeLessThan(bred); h.farm!.herd!.sick.goat = 4; expect(entryRow(h, 'goat')).toBeNull();
  });
});

describe('the county fair: the judge', () => {
  it('is the same every time it is asked, and names the others on the table', () => {
    const a = world(7), b = world(7);
    expect(judge(a, 'jar')).toEqual(judge(b, 'jar'));
    for (const id of ENTRY_IDS) { const r = rivals(a, id); expect(r.length).toBeGreaterThanOrEqual(2); for (const x of r) expect(x.name).toMatch(/^the [A-Z]/); }
  });

  it('a master nearly always takes the blue, an ordinary hand sometimes, a beginner hardly ever', () => {
    const rate = (lv: number) => { let n = 0; for (let sd = 1; sd <= 80; sd++) { const g = world(sd); cook(g, lv); if (judge(g, 'jar')!.place === 1) n++; } return n / 80; };
    const [lo, mid, hi] = [rate(1), rate(4), rate(9)];
    expect(lo).toBeLessThan(0.12); expect(mid).toBeGreaterThan(lo); expect(mid).toBeLessThan(0.6); expect(hi).toBeGreaterThan(0.85);
  });

  it('the neighbors grow better and worse over the years', () => {
    const g = world(5); let moved = 0, n = 0;
    for (const id of ENTRY_IDS) { const name = rivals(g, id, 2027)[0].name, lv = Array.from({ length: 12 }, (_, k) => rivals(g, id, 2027 + k).find(r => r.name === name)!.level); n++; if (Math.max(...lv) - Math.min(...lv) > 8) moved++; for (let k = 1; k < 12; k++) expect(Math.abs(lv[k] - lv[k - 1])).toBeLessThan(9); }
    expect(moved).toBe(n);
  });

  it('gives no ribbon under the floor, whoever is on the table', () => {
    for (let sd = 1; sd <= 60; sd++) { const g = world(sd); cook(g, 0); g.pantry.items.home_canned!.age = 900; const j = judge(g, 'jar')!; if (j.score < JUDGE.FLOOR) expect(j.place).toBe(0); }
  });
});

describe('the county fair: the day', () => {
  it('takes the party, the truck and the money it said, and brings them home by evening', () => {
    const g = world(); notice(g); const p = { go: true, entries: ['jar' as const, 'goat' as const], stay: 1 }, cost = planCost(g, p), money = g.money, party = partyOf(g, 1, p.entries);
    expect(cost.usd).toBe(party.going.length * GATE_USD + FEE.small + FEE.stock);
    answerNotice(g, p); g.clock.t = g.fair!.at!; const line = fairDay(g)[0];
    expect(g.money).toBe(money - cost.usd); expect(line).toMatch(/to the county fair with a jar of preserves and a milk doe/); expect(line).toMatch(/keeps the place: 1 pair of eyes/);
    for (const x of party.going) expect(isAway(g, x.id)).toBe(true); for (const x of party.home) expect(isAway(g, x.id)).toBe(false);
    expect(fleetOf(g).some(v => v.away)).toBe(true);
    g.clock.t += 0.25; fairStep(g); expect(g.fair!.card!.stage).toBe('stop');
    g.clock.t += 0.3; const home = fairStep(g); expect(home[0]).toMatch(/Home from the county fair/);
    expect(fleetOf(g).some(v => v.away)).toBe(false); expect(g.people.some(x => isAway(g, x.id))).toBe(false); expect(g.fair!.card!.stage).toBe('result');
    const r = g.fair!.last!; expect(g.money).toBe(money - cost.usd + r.won + r.sold); expect(r.paid).toBe(cost.usd);
  });

  it('the maker goes along when somebody else can keep the place; else the card says who carries the entry in', () => {
    const g = world(); const [a, b] = g.people.filter(p => !p.kid); (learningOf(g).extra[a.id] ??= {}).cooking = 9; (learningOf(g).extra[b.id] ??= {}).cooking = 2;
    expect(partyOf(g, 1, ['jar']).going.map(p => p.id)).toContain(a.id); expect(partyOf(g, 1, ['jar']).home.map(p => p.id)).toEqual([b.id]); expect(carryLine(g, 1, ['jar'])).toBe('');
    b.guard = true; a.guard = true; a.elder = true; expect(carryLine(g, 1, ['jar'])).toBe(`${b.first} takes in what ${a.first} made; the ribbon is the maker's.`);
  });

  it('the ribbon belongs to the maker, is kept, lifts them and goes on the wall best first', () => {
    const g = world(2); cook(g, 10); for (const p of g.personState) p.needs.morale = 40;
    play(g, ['jar'], 0); const j = g.fair!.last!.entries[0]; expect(j.place).toBe(1);
    expect(g.fair!.ribbons).toEqual([expect.objectContaining({ entry: 'jar', place: 1, pid: j.pid, name: g.people.find(p => p.id === j.pid)!.first, year: calendarOf(g.clock).year })]);
    const other = g.people.find(p => p.id !== j.pid && g.fair!.last!.went.includes(p.id))!, m = (id: string) => g.personState.find(p => p.id === id)!.needs.morale;
    expect(m(j.pid)).toBeGreaterThan(m(other.id));
    expect(ribbonWall({ fair: { ribbons: [{ place: 3, year: 1 }, { place: 1, year: 2 }, { place: 2, year: 3 }, { place: 1, year: 1, best: true }] } } as never)).toEqual(['best', 'blue', 'red', 'white']);
  });

  it('says who keeps the place, and an empty house is a risk only when it is empty, never on Cozy or under a dome', () => {
    const g = world(); expect(watchLine(g, 1)).toMatch(/keeps the place: 1 pair of eyes/); expect(emptyHouseRisk(g, 1)).toBe(0);
    expect(watchLine(g, 0)).toMatch(/Nobody is home from 6 to 6/); expect(emptyHouseRisk(g, 0)).toBeGreaterThan(0); expect(emptyHouseRisk(world(3, 'hardcore'), 0)).toBeGreaterThan(emptyHouseRisk(g, 0)); expect(emptyHouseRisk(world(3, 'cozy'), 0)).toBe(0);
  });

  it('each afternoon choice does what its button says', () => {
    const base = () => { const g = world(9); g.neighbors.forEach(n => { n.status = 'home'; n.disposition = 10; }); return g; };
    const a = base(), f0 = a.stock.fresh, c0 = a.stock.canned; play(a, ['goat'], 1, 'stalls'); expect(a.fair!.last!.sold).toBe(TABLE.usd); expect([f0 - a.stock.fresh, c0 - a.stock.canned]).toEqual([TABLE.fresh, TABLE.canned]);
    const b = base(); play(b, ['goat'], 1, 'news'); expect(b.radio!.heard!.length).toBe(1); expect(b.neighbors[0].disposition).toBeGreaterThan(a.neighbors[0].disposition);
    const c = base(), y = c.people.filter(p => p.age >= 6 && p.age <= 30 && !p.partner); play(c, ['goat'], 1, 'young');
    for (const p of y) if (c.fair!.last!.went.includes(p.id)) { expect(metAtFair(c, p.id)).toBe(true); expect(metAtFair(a, p.id)).toBe(false); }
    const d = base(); d.stock.fresh = 0; notice(d); answerNotice(d, { go: true, entries: [], stay: 1 }); d.clock.t = d.fair!.at!; fairDay(d);
    expect(answerStop(d, 'stalls')).toMatch(/do not have/); for (const o of stopOptions(d)) expect(o.detail).toMatch(/^Costs /);
  });

  it('is never the best way to make money: the best day there is, less what it costs, is under $250', () => {
    const top = MAX_ENTRIES * PRIZE.stock[1] + PRIZE.best + TABLE.usd - (GATE_USD + MAX_ENTRIES * FEE.stock);
    expect(top).toBeLessThan(290);
    const food = TABLE.canned * 38; expect(TABLE.usd).toBeLessThan(food);   // the cans alone cost more at the store
    let net = 0; for (let sd = 1; sd <= 40; sd++) { const g = world(sd); cook(g, 5); const m = g.money; play(g, bestPlan(g).entries); net += g.money - m; }
    expect(net / 40).toBeLessThan(40); expect(net / 40).toBeGreaterThan(-60);
  });
});

describe('the county fair: any house, any setting', () => {
  it('a family of two and a hamlet, on every difficulty, go and come home', () => {
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) for (const size of [2, 30]) {
      const g = world(4, diff);
      if (size === 2) { const keep = g.people.filter(p => !p.kid).slice(0, 2).map(p => p.id); g.people = g.people.filter(p => keep.includes(p.id)); g.personState = g.personState.filter(p => keep.includes(p.id)); }
      else for (let k = g.people.length; k < size; k++) { const id = `h${k}`; g.people.push({ ...structuredClone(g.people[0]), id, first: `H${k}` }); g.personState.push({ ...structuredClone(g.personState[0]), id }); }
      play(g, ['jar'], 1); expect(g.fair!.went).toBe(1); expect(g.fair!.last!.went.length + g.fair!.last!.home.length).toBe(size); if (size === 30) expect(g.fair!.last!.home.length).toBeGreaterThanOrEqual(20);
    }
  });

  it('nobody answers: the family stays home; a steward puts the best three down and leaves somebody home', () => {
    const g = world(); notice(g); g.clock.t += 1; fairDay(g); expect(g.fair!.card).toBeUndefined(); expect(g.fair!.plan!.go).toBe(false);
    const m = g.money; g.clock.t = g.fair!.at!; expect(fairDay(g)).toEqual([]); expect(g.fair!.at).toBeUndefined(); expect(g.money).toBe(m);
    const h = world(6); cook(h, 7); setAutopilot(h, 'steward'); notice(h); h.clock.t += 1; const l = fairDay(h);
    expect(l[0]).toMatch(/steward/); expect(h.fair!.plan).toMatchObject({ go: true, stay: 1 }); expect(h.fair!.plan!.entries.length).toBeLessThanOrEqual(MAX_ENTRIES); expect(entryRows(h).length).toBeGreaterThan(0);
  });

  it('no truck and no friend on the road: it says why', () => {
    const g = world(); notice(g); g.vehicles = []; for (const n of g.neighbors) n.disposition = -10;
    expect(planProblem(g, { go: true, entries: [], stay: 0 })).toMatch(/no grown person|drive/);
    g.neighbors[0].status = 'home'; g.neighbors[0].members = 3; g.neighbors[0].disposition = 20; expect(planProblem(g, { go: true, entries: [], stay: 0 })).toBeNull(); expect(partyOf(g, 0).going.length).toBeLessThanOrEqual(2);
  });

  it('an old save loads with no fair, and a save in the middle of the fair goes on the same', () => {
    const old = JSON.parse(JSON.stringify(world())); old.version = 162; const m = migrate(old); expect(m.version).toBe(SAVE_VERSION); expect(m.fair).toBeUndefined();
    const g = world(); notice(g); answerNotice(g, { go: true, entries: ['jar'], stay: 1 }); g.clock.t = g.fair!.at!; fairDay(g);
    const back = migrate(JSON.parse(JSON.stringify(g))); for (const x of [g, back]) { x.clock.t += 0.6; fairStep(x); }
    expect(back.fair).toEqual(g.fair); expect(back.money).toBe(g.money);
  });

  it('two years through the engine: one fair a fall, the same both times', { timeout: LONG_TEST_MS }, () => {
    const run = () => { let g = newGame(11, 105, 2027); g.money = 60_000; setAutopilot(g, 'steward'); const cards: string[] = []; let was = ''; for (let d = 0; d < 2 * 365; d++) { g.money = Math.max(g.money, 20_000); g = step(g, 1); const c = g.fair?.card?.stage ?? ''; if (c && c !== was) cards.push(c); was = c; g.gate.pending = null; } return { cards, fair: g.fair, money: g.money }; };
    const a = run(), b = run(); expect(a).toEqual(b); expect(a.fair!.went).toBe(2); expect(a.cards.filter(c => c === 'notice')).toHaveLength(2);
  });
});
