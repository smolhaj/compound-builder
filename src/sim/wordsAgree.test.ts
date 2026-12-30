import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { firstHour } from './firstHour';
import { defenseLine, operational } from './operational';
import { compoundBoard, heldText } from './compoundBoard';
import { planRun } from './perimeter';
import { toastText } from './feedbackDiff';
import { foldChronicle } from './chronicleFold';
import { runway } from './runway';
import { hasFarmPond } from './farmPond';
import { KCAL, needOf, peopleHere, wholeFoodDays } from './needs';
import { familyTies } from './kin';
import { labelOf, lookVsStrength } from './reputation';
import { whatToDo } from './whatToDo';
import { hasBarn, ownBarn } from './barnWords';
import { answerCard, cardsFor, pendingCard } from './felt/cards';
import { FELT_KINDS, feltSpec } from './felt/registry';
import { ensureFelt } from './felt/state';
import { foodPlan } from './farmPlan';
import { kitchenOf } from './kitchen';
import { buildFolk, folkOpts, FOLK_IDS } from './folkChains';
import { planStructure } from './construction';
import { passerRumor, roadOf, RETOLD_DAYS } from './roadPassers';
import { landGives } from './landReadout';
import { clockLabel } from './siege';
import { clock } from '../ui/hud/dateText';
import { materialCount } from './words';
import { MATERIALS } from './materials';
import type { Person } from './family';

/** One fact, one wording: what two places of the HUD say about the same thing (words175). */
describe('the HUD does not contradict itself', () => {
  it('a pantry of 1.5 days is "1 day" on the goal, the checklist and the board', () => {
    const g = newGame(11); g.structures = [];
    for (const k of ['fresh', 'frozen', 'canned', 'staples'] as const) g.stock[k] = 0;
    g.stock.canned = 1.5 * g.people.reduce((a, p) => a + needOf(p), 0) / KCAL.canned;
    expect(wholeFoodDays(g)).toBe(1);
    expect(firstHour(g).goals.find(x => x.id === 'food')!.line).toMatch(/^1 day of food on hand/);
    expect(operational(g).find(o => o.id === 'food')!.line).toMatch(/1 day of food on hand/);
    expect(compoundBoard(g).vitals.find(v => v.id === 'food')!.value).toMatch(/^1 day of food on hand/);
  });
  it('the raid report and the HUD clock show the same minute', () => {
    for (const h of [12 + 6.7 / 60, 0, 23.999, 2.25, 12 + 7 / 60]) {
      expect(clock(h)).toBe(clockLabel(h));
    }
  });
  it('the look from the road is named as a look, and set beside the strength when the two part', () => {
    expect(labelOf(0.7)).toBe('Looks like a fortress');
    const t = lookVsStrength(0.7, { label: 'Vulnerable', score: 34, walls: [{ id: 'line', ok: false }] });
    expect(t).toMatch(/In a fight: vulnerable, 34 of 100/);
    expect(t).toMatch(/does not stop a crew, and the line is open/);
    expect(lookVsStrength(0.7, { label: 'Hardened', score: 70 })).not.toMatch(/does not stop/);
  });
  it('a person page says who they are married to and whose child they are', () => {
    const p = (id: string, first: string, o: Partial<Person> = {}) => ({ id, first, last: 'Reyes', ...o }) as Person;
    const all = [p('a', 'Dana', { partner: 'b' }), p('b', 'Luis', { partner: 'a' }), p('c', 'Rowan', { parents: ['a', 'b'] })];
    expect(familyTies(all[0], all)).toBe('married to Luis · parent of Rowan');
    expect(familyTies(all[2], all)).toBe('child of Dana and Luis');
    expect(familyTies(p('d', 'Sam'), all)).toBe('');
  });
  it('the Plains page gives no elk season, the Mountain West page does', () => {
    const season = (region: 'plains' | 'mountain_west') => { const g = newGame(3); g.site.region = region; g.clock.startDoy = 120; return landGives(g).game.find(r => r.label === 'Season now')!.value; };
    expect(season('plains')).not.toMatch(/elk/);
    expect(season('mountain_west')).toMatch(/elk Sep to Oct/);
  });
  it('bulk goods carry their unit and things take a plural', () => {
    const c = (id: keyof typeof MATERIALS, n: number) => materialCount(id, n, MATERIALS[id].name);
    expect(c('lumber', 200)).toBe('200 bundles of lumber');
    expect(c('concrete', 1)).toBe('1 cubic yard of concrete');
    expect(c('tank', 2)).toBe('2 water tanks');
    expect(c('tank', 1)).toBe('1 water tank');
  });
});

describe('the barn is offered only where one stands', () => {
  const cards = (g: GameState) => FOLK_IDS.filter(id => !id.startsWith('barnfire')).flatMap(id => (['good', 'bad'] as const).flatMap(mood => {
    const e = buildFolk(g, id, 10, { mood }, () => 0.3), o = folkOpts(g, e.seasonal!);
    return [e.title, ...e.dossier, ...o.flatMap(x => [x.name, x.title, x.text])].filter(t => /\bbarn\b/.test(t) && !/barn three nights after/.test(t));
  }));
  it('no folk card names the family\'s barn on a place with none; with one they do', () => {
    const g = newGame(11); g.structures = [];
    expect(hasBarn(g)).toBe(false);
    expect(cards(g)).toEqual([]);
    expect(ownBarn(g, 'A supper and a night in the barn')).toBe('A supper and a night under your roof');
    const st = planStructure(g, 'barn', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
    expect(cards(g).length).toBeGreaterThan(3);
    expect(ownBarn(g, 'A supper and a night in the barn')).toBe('A supper and a night in the barn');
  });
});

describe('a well with nothing to run it is said once on the opening card', () => {
  const start = (): GameState => {
    const g = newGame(11); g.structures = []; g.perimeter = []; g.utilities.grid = false; g.utilities.lit = [];
    for (const [k, x] of [['farmhouse', 0], ['well_drilled', 6]] as const) { const st = planStructure(g, k, x, 0, 0); st.stage = 99; st.finishedAt = 0; }
    g.utilities.fittings = (['wire', 'plumb'] as const).map(kind => ({ building: g.structures[0].id, kind, done: 1, hours: 1, supplied: true, finishedAt: 0 }));
    return g;
  };
  it('no row for the well under a goal that says the pump has no power; else a row that says so itself', () => {
    const g = start(), rows = whatToDo(g).rows, says = rows.filter(r => /pump has no power/i.test(`${r.title} ${r.sub ?? ''}`));
    expect(rows.some(r => /^Well drilled/.test(r.title))).toBe(false);
    expect(says).toHaveLength(1);
    expect(says[0].kind).toBe('goal');
    expect(says[0].act?.act).toMatchObject({ type: 'stake', kind: 'solar_array' });   // (the row's button is not lost with it)
  });
  it('a new player on a place that came with a house keeps "Lay out a starter compound": its plan has the power in it', () => {
    const g = start(); for (const st of g.structures) st.pre = true;
    const rows = whatToDo(g).rows, goal = rows.find(r => r.kind === 'goal')!;
    expect(goal.sub).toMatch(/pump has no power/i); expect(goal.act?.act.type).toBe('starter');
    expect(rows.some(r => /^(Well drilled|The well pump)/.test(r.title))).toBe(false);
  });
});

describe('the disaster cards and the food plan say what is there (words175)', () => {
  it('no decision card names a barn on a place with none; with one they do', () => {
    const g = newGame(11); g.structures = [];
    const words = (): string[] => FELT_KINDS.flatMap(k => {
      g.disaster.kind = k;
      return cardsFor(k, feltSpec(k)).flatMap(c => {
        ensureFelt(g).cards.pending = { id: c.id, since: 0 };
        const p = pendingCard(g)!;
        const own = [p.title(g), p.text(g), ...p.options.flatMap(o => [o.label, o.hint(g), o.odds?.(g).good ?? '', o.odds?.(g).bad ?? ''])];
        return own.filter(t => /\bbarn\b|hay loft|[Ww]arm hay|the hay\b/.test(t)).map(t => `${c.id}: ${t}`);
      });
    });
    expect(words().filter(t => !/A barn full of boys/.test(t))).toEqual([]);
    const st = planStructure(g, 'barn', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
    expect(words().length).toBeGreaterThan(12);
  });
  it('the answer is told in the same words as the card', () => {
    const g = newGame(11); g.structures = []; g.disaster.kind = 'mass_exodus'; g.stock.firewood = 9;
    ensureFelt(g).cards.pending = { id: 'mass_exodus:host', since: 0 };
    const r = answerCard(g, 'mass_exodus:host', 'barn');
    expect('lines' in r && r.lines[0]).toBe('You put them up in the yard.');
  });
  it('the food plan does not say there is nothing to preserve with while the screens dry the harvest', () => {
    const g = newGame(11), h = planStructure(g, 'farmhouse', 0, 0, 0); h.stage = 99; h.finishedAt = 0;
    const f = planStructure(g, 'garden', 6, 0, 0); f.stage = 99; f.finishedAt = 0;
    g.stock.lids = 0; g.stock.crocks = 0; g.stock.dehydrator = 0;
    const line = () => foodPlan(g).find(a => /harvest (by|in)/.test(a.text))?.text ?? '';
    expect(line()).toMatch(/^Only the sun to put the harvest by: about 2 baskets on a dry summer day/);
    kitchenOf(g).off = ['drying'];
    expect(line()).toMatch(/^Nothing to preserve the harvest in/);
  });
});

describe('year 3 of a played game (words178)', () => {
  it('the dead and those who moved away need no bed', () => {
    const g = newGame(11); g.structures = [];
    const st = planStructure(g, 'cottage', 0, 0, 0); st.stage = 99; st.finishedAt = 0;
    const n = g.people.length; expect(peopleHere(g)).toBe(n);
    g.personState[n - 1].needs.died = 5; g.personState[n - 2].needs.left = 6 as never;
    expect(peopleHere(g)).toBe(n - 2);
    expect(operational(g).find(o => o.id === 'shelter')!.line).toMatch(new RegExp(`for ${n - 2}$`));
  });
  it('a woodpile of nothing is never read as months of heat', () => {
    const g = newGame(11, 120); g.stock.firewood = 0;
    expect(runway(g).find(r => r.id === 'heat')!.value).toMatch(/^no wood|day/);
    expect(runway(g).find(r => r.id === 'heat')!.value).not.toMatch(/^[1-9]\d+ days/);
  });
  it('nobody is told to park by a pond that is not there', () => {
    const g = newGame(11); g.structures = [];
    if (!hasFarmPond(g)) expect(ownBarn(g, 'Let them park by the pond')).toBe('Let them park on the back corner');
    const p = planStructure(g, 'pond', 0, 0, 0); p.stage = 99; p.finishedAt = 0;
    expect(ownBarn(g, 'Let them park by the pond')).toBe('Let them park by the pond');
  });
});

describe('a story is told once', () => {
  it('no voice repeats what another said in the last weeks', () => {
    const g = newGame(11); g.disaster.news = [];
    const last = new Map<string, number>(); let n = 0;
    for (let d = 0; d < 200; d++) {
      g.clock.t += 1;
      roadOf(g).recent = [{ day: dayIndex(g.clock.t), cls: 'traders', heads: 2, seen: true, id: 'a' } as never];
      const src = ['The radio says', 'The neighbors say', 'A trucker says'][d % 3], x = passerRumor(g, src, 0);
      if (!x) continue;
      const said = x.text.slice(src.length); n++;
      if (last.has(said)) expect(g.clock.t - last.get(said)!).toBeGreaterThanOrEqual(RETOLD_DAYS);
      last.set(said, g.clock.t); g.disaster.news.push({ t: g.clock.t, text: x.text, tone: 1 });
    }
    expect(n).toBeGreaterThan(8);
    expect(last.size).toBeGreaterThan(2);
  });
});

describe('what a new game showed (words175, two months by hand)', () => {
  it('a fence under way is not "no fence yet"', () => {
    const rep = { label: 'Exposed', score: 12, detection: 30, walls: [], fight: [] } as unknown as Parameters<typeof defenseLine>[1];
    const g = newGame(11); g.perimeter = [];
    expect(defenseLine(g, rep, false)).toMatch(/no fence yet$/);
    planRun(g, 'split_rail', [[0, 0], [30, 0]], []);
    expect(defenseLine(g, rep, false)).toMatch(/the fence is going up$/);
  });
  it('goods the family is carrying in are a wait, not a stuck project', () => {
    expect(heldText(1, 'Waiting for 9 pallets of fieldstone (at the road: the family is carrying it in by hand)')).toMatch(/^1 project is waiting for 9 pallets/);
    expect(heldText(1, 'Waiting for 2 water tanks')).toMatch(/^1 project is stuck/);
  });
  it('two things staked out at once are named once', () => {
    const e = (title: string) => ({ kind: 'build' as const, title, cost: 100, note: '', flash: [] });
    expect(toastText({ id: 1, at: 0, cashLeft: 50, flash: [], events: [e('Staked out the cottage'), e('Laid out 1 run of fence')] })).toBe('Staked out the cottage and laid out 1 run of fence for $200. Cash left: $50.');
  });
  it('a pupil who teaches gets a line of her own in the chronicle', () => {
    const w = (a: string, b: string) => ({ t: 1, year: 2027, kind: 'bond' as const, text: `${a} has taken ${b} under their wing, showing them the trade.` });
    expect(foldChronicle([w('Dana', 'Wren'), w('Dana', 'Nora'), w('Wren', 'Nora')]).map(x => x.text)).toEqual(['Dana has taken Wren and Nora under their wing, showing them the trade.', w('Wren', 'Nora').text]);
  });
});
