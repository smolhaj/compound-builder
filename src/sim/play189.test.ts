/** Faults found by playing the merged game on a New England farmhouse start for two months (play 189): each one a sentence or a button the player saw. */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { emptyStock } from './materials';
import { firstHour, repairsNote, starterNote, STARTER_NOTE } from './firstHour';
import { operational } from './operational';
import { daysOfFood } from './needs';
import { choreFor, choreGround } from './generations';
import { ASK_KINDS, buildAsk, TIER2_KINDS, weeklyOf } from './weekAsk';
import { seasonalDay, seasonalOf, seasonalShort } from './seasonalEncounters';
import { diffLines, snapNow } from './felt/feed';
import { sharedCards } from './felt/cardLibrary';
import { kitItems } from './joinerHome';
import { injuries } from './hurtCount';
import { arrivalOutlook, housingShortfall } from './housing';
import { holdWords, resolve } from './encounters';
import { calOf, castFor, castWords } from './dailyWeather';

const place = (): GameState => {
  const g = newGame(11); g.structures = []; g.perimeter = []; g.hardenJobs = []; g.utilities.fittings = []; g.stock = emptyStock(); g.orders = []; g.money = 70_000;
  g.site = { ...g.site, gwDepth: 5, improvements: { ...g.site.improvements, drive: true, power: true } };
  for (const kind of ['farmhouse', 'well_hand', 'solar_array']) { const st = planStructure(g, kind, 0, 0, 0)!; st.stage = 99; st.finishedAt = 0; st.pre = true; st.supplied = true; }
  return g;
};
const pipe = (g: GameState) => g.perimeter.push({ id: 'pp', kind: 'water_pipe', pts: [[0, 0], [2, 0]], gates: [], done: 1, hours: 1, supplied: true, finishedAt: 0 } as never);

describe('play 189', () => {
  it('a garden the family cannot get to offers the crew on the goal itself, not only in a row nobody sees', () => {
    const g = place(); g.stock.staples = 8;
    const barn = planStructure(g, 'root_cellar', 5, 5, 0)!; barn.supplied = true; barn.permit = 'ok';
    const bed = planStructure(g, 'garden', 10, 10, 0)!; bed.supplied = true;
    g.stock = { ...g.stock, lumber: 400, wire: 90, compost: 90, hardware: 90, concrete: 90, fieldstone: 90, membrane: 40, excavator: 4, seed: 40, roofing: 90, cable: 40, pipe: 40 };
    expect(daysOfFood(g)).toBeGreaterThan(14); expect(daysOfFood(g)).toBeLessThan(90);
    const row = operational(g).find(o => o.id === 'food')!, goal = firstHour(g).goals.find(x => x.id === 'food')!;
    expect(row.act?.act.type).toBe('crew');
    expect(goal.act?.act).toEqual(row.act!.act);
  });
  it('the pipe and cable of a bought house are no fence with gaps', () => {
    const g = place(); pipe(g);
    expect(operational(g).find(o => o.id === 'defense')!.line).toContain('no fence yet');
  });
  it('the starter note promises a roof only where there is none', () => {
    const g = place(); expect(starterNote(g)).not.toMatch(/roof/); expect(starterNote(g)).toMatch(/what this place still lacks, with the cost first/);
    g.structures = []; expect(starterNote(g)).toBe(STARTER_NOTE);
  });
  it('children look after what is there', () => {
    const g = place(), ages = [6, 9, 14];
    for (const age of ages) expect(choreFor({ age }, choreGround(g)).text).not.toMatch(/hens|animals|pens/);
    const coop = planStructure(g, 'chicken_coop', 5, 5, 0)!; coop.stage = 99; coop.finishedAt = 0; g.stock.goat = 2;
    expect(choreFor({ age: 6 }, choreGround(g)).text).toContain('hens');
    expect(choreFor({ age: 14 }, choreGround(g)).text).toContain('pens');
  });
  it('a weekly ask names no gate, orchard or cow the place has not got', () => {
    const g = place(), w = weeklyOf(g); pipe(g);
    for (const kind of [...ASK_KINDS, ...TIER2_KINDS]) for (let n = 0; n < 6; n++) { w.answered = n; expect(buildAsk(g, kind, 3).title).not.toMatch(/latch|orchard|Stock on/); }
  });
  it('no outlook says frost in high summer or hot in January', () => {
    const g = place(); let cold = 0;
    for (let d = 0; d < 1100; d++) { const c = castFor(g, d, 3), t = castWords(g, c), { doy } = calOf(g, c.day);
      if (doy > 190 && doy < 210) expect(t.frost).toBe(false);
      if (doy < 31) { expect(t.text).not.toMatch(/hot/); if (t.frost) cold++; }
    }
    expect(cold).toBeGreaterThan(20);
  });
  it('a peddler\'s price is on the button, and so is what the shelf lacks for it', () => {
    const g = place(); g.clock.t = 100; g.gate.seasonal = undefined;
    seasonalOf(g).chains.push({ id: 'peddler_returns', due: 100, mood: 'good', deal: { brings: { staples: 1 }, wants: { fresh: 8 } } } as never);
    const e = seasonalDay(g, 100)!;
    expect(e.seasonal!.opts[0][1]).toContain('Costs 4 baskets of fresh food, half what it did');
    const before = JSON.stringify(g);
    expect(seasonalShort(g, e, 'opt_a')).toBe('Takes 4 baskets of fresh food. You have no fresh food.');
    expect(seasonalShort(g, e, 'turn_away')).toBeNull();
    expect(JSON.stringify(g)).toBe(before);
    g.stock.fresh = 4; expect(seasonalShort(g, e, 'opt_a')).toBeNull();
  });
  it('two goats are goats', () => { expect(kitItems({ goat: 2, sheep: 2, rabbit: 1 }, undefined, []).map(x => x[0])).toContain('2 goats and 2 sheep and 1 rabbit'); });
  it('an empty battery bank is not a power cut, and a full woodpile does not look small', () => {
    const g = place(), snap = snapNow(g), lines = diffLines(g, { ...snap, supply: { power: 'good' } }, { ...snap, supply: { power: 'bad' } }, {});
    for (const l of lines) expect(l.text).not.toBe('Power has run out.');
    const card = sharedCards('oil_shock').find(c => c.title(g) === 'Heat and light for the cold months')!;
    g.stock.firewood = 0; expect(card.text(g)).toMatch(/looks smaller/);
    g.stock.firewood = 400; expect(card.text(g)).toMatch(/see the next cold months through/);
  });
  it('an order that carries the old house\'s repairs says so', () => {
    const g = place(); expect(repairsNote(g)).toBeNull();
    g.structures[0].fixes = [{ part: 'roof', cond: 'fair', done: 0, hours: 30, supplied: false }, { part: 'wiring', cond: 'fair', done: 0, hours: 24, supplied: false }];
    expect(repairsNote(g)).toBe('It includes repairs to what already stands: roof and wiring.');
    g.stock.staples = 8; planStructure(g, 'garden', 10, 10, 0);
    const act = firstHour(g).goals.find(x => x.id === 'food')!.act!;
    expect(act.act.type).toBe('order'); expect(act.note).toMatch(/repairs/);
  });
  it('a crew that will likely turn round is said apart from the fight', () => {
    const inTen = (p: number) => `${Math.round(p * 10)} in 10`;
    expect(holdWords({ win: 0.72, turnBack: 0.6 }, inTen)).toBe('they turn back 6 in 10; if they come on, you hold 3 in 10');
    expect(holdWords({ win: 0.7, turnBack: 0 }, inTen)).toBe('you hold 7 in 10');
  });
  it('a trade at the gate counts goods in words', () => {
    const g = place(); g.stock.firewood = 9;
    g.gate.pending = { id: 'e1', kind: 'trader', day: 0, title: 'A trader', dossier: [], size: 1, armed: false, strength: 0, wants: { firewood: 3 }, brings: { meds: 2 }, stances: ['trade', 'turn_away'] } as never;
    const o = resolve(g, 'trade');
    expect(o.lines[0]).toBe('Gave: 3 face cords of firewood'); expect(o.lines[1]).not.toBe('Got: 2 meds');
  });
  it('a raid report counts wounds, not the flu that was in the house', () => {
    const flu = { what: 'flu', sev: 40, med: { kind: 'flu' } }, shot = { what: 'shot in the leg', sev: 40, med: { kind: 'wound' } }, bruise = { what: 'a bruised shoulder', sev: 10 };
    expect(injuries({ hurt: [flu] })).toBe(0); expect(injuries({ hurt: [flu, shot, bruise] })).toBe(2);
  });
  it('newcomers who take a bed from the family say so on the line the card shows', () => {
    const g = place(), elder = { ...structuredClone(g.people[0]), id: 'n1', age: 78, elder: true };
    for (let i = 0; i < 14; i++) { const p = structuredClone(g.people[0]), ps = structuredClone(g.personState[0]); p.id = ps.id = `x${i}`; g.people.push(p); g.personState.push(ps); }
    const o = arrivalOutlook(g, [elder]); expect(o.displaced).toBeGreaterThan(0);
    expect(o.lines[1]).toContain(`${o.displaced} of yours would give up a better place`);
    expect(operational(g).find(x => x.id === 'shelter')!.line).toMatch(new RegExp(`^${housingShortfall(g).noBed} without a bed`));
  });
});
