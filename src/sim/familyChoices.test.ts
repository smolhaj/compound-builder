import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, SAVE_VERSION, type GameState } from './state';
import { gateDay, resolve } from './encounters';
import { lineageDay, makeSuitor } from './lineage';
import { step } from './engine';
import { exportJson, importJson, migrate } from './save/migrations';
import { quietCardDue, noteQuietCard, QUIET } from './quietCards';
import { CALLING, masterDrag } from './calling';
import { COURT, devotion, leaveOdds, partOdds, supperOdds, warnOdds, type Courting } from './courtship';
import { answerApprentice, answerCourtship, apprenticeCard, awayForSeason, callingLine, childToAsk, courtLine, courtshipCard, courtshipToAsk, expectedLevel, familyCard, familyCardStale, familyDay, LAPSE_AFTER, picksFor, seasonOpen, STEWARD_AFTER, wishOf } from './familyChoices';
import { levelFor } from './skills';
import { setAutopilot } from './autopilot';
import { mindWork, psyOf } from './mind';
import { isWiped } from './wipe';
import type { Difficulty } from './disaster';

/** A settled household on day `day` of a quiet year, with a grown child of 22 and one of 14. */
function home(seed = 3, day = 200, difficulty: Difficulty = 'standard'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'surprise', difficulty });
  g.clock.t = day; g.clock.ticks = day * 96; g.disaster.hitAt = 3000; g.disaster.warnAt = 2990; g.disaster.day = day - 1;
  const [a, b] = g.people, kid = g.people.find(p => p.kid)!;
  kid.age = 14; kid.calling = undefined;
  g.people.push({ ...structuredClone(kid), id: 'p90', first: 'Rowan', age: 22, kid: false, parents: [a.id, b.id], partner: undefined, body: 'm' });
  g.personState.push({ ...structuredClone(g.personState[0]), id: 'p90', employed: false });
  for (const p of g.people) p.bday = 1;
  a.skills.builder = 7; b.skills.medic = 6; g.money = 50_000; g.stock.canned = 60;
  return g;
}
const rowan = (g: GameState) => g.people.find(p => p.id === 'p90')!;
const kidOf = (g: GameState) => g.people.find(p => p.kid)!;
const court = (g: GameState, o: Partial<Courting> = {}): Courting => { const d = dayIndex(g.clock.t), c: Courting = { a: 'p90', since: d - 10, until: d + 40, ...o }; g.lineage.courting = [c]; return c; };
const days = (g: GameState, n: number, f: (g: GameState) => void) => { for (let i = 0; i < n; i++) { g.clock.t += 1; g.clock.ticks += 96; f(g); } };
const strain = (g: GameState) => (g.kin?.strain ?? []).map(x => x.why).join('; ');

describe('one clock for the quiet-year cards', () => {
  it('is due in a quiet peace, and not again for two months after a card', () => {
    const g = home();
    expect(quietCardDue(g, 200)).toBe(true);
    noteQuietCard(g, 200, 'courtship');
    expect(quietCardDue(g, 200 + QUIET.GAP - 1)).toBe(false);
    expect(quietCardDue(g, 200 + QUIET.GAP)).toBe(true);
  });
  it('never in a warning, a disaster or a siege, with someone at the gate, or in mourning', () => {
    for (const phase of ['warning', 'impact', 'survival', 'over'] as const) { const g = home(); g.disaster.phase = phase; expect(quietCardDue(g, 200), phase).toBe(false); }
    const card = home(); card.gate.card = { title: 'x', text: '', tone: 'good', lines: [] }; expect(quietCardDue(card, 200)).toBe(false);
    const raid = home(); raid.gate.history.push({ day: 190, kind: 'break_in', stance: 'shout', tone: 'bad' }); expect(quietCardDue(raid, 200)).toBe(false); expect(quietCardDue(raid, 190 + QUIET.RAID)).toBe(true);
    const call = home(); call.gate.history.push({ day: 198, kind: 'seasonal', stance: 'opt_a', tone: 'good' }); expect(quietCardDue(call, 200)).toBe(false); expect(quietCardDue(call, 202)).toBe(true);
    const sad = home(); sad.personState[1].needs.died = 180; expect(quietCardDue(sad, 200)).toBe(false); sad.clock.t = 180 + QUIET.MOURN; expect(quietCardDue(sad, 180 + QUIET.MOURN)).toBe(true);
    const early = home(3, 10); expect(quietCardDue(early, 10)).toBe(false);
  });
});

describe('a say in courtship', () => {
  it('asks once, at the gate, about two grown people, and states the cost and the chance on every answer', () => {
    const g = home(); court(g); g.gate.seasonal = { next: 1e9, chains: [], seen: {} };
    const e = gateDay(g)!;
    expect(e.seasonal!.id).toBe('courtship');
    expect(e.seasonal!.opts).toHaveLength(4);
    for (const [, line] of e.seasonal!.opts) expect(line).toMatch(/^Costs /);
    for (const [, line] of e.seasonal!.opts.slice(0, 3)) expect(line).toMatch(/in 10/);
    expect(g.lineage.courting![0].with!.age).toBeGreaterThanOrEqual(18);
    resolve(g, 'turn_away');
    expect(g.lineage.courting![0].said).toBe('let');
    g.gate.card = null; g.gate.quiet = undefined;
    expect(courtshipToAsk(g, 205)).toBeNull();
  });
  it('is never about anyone under 18, nor about a founder with no parent at home', () => {
    const g = home(); court(g); rowan(g).age = 17;
    expect(courtshipToAsk(g, 200)).toBeNull();
    const h = home(); court(h, { b: kidOf(h).id });
    expect(courtshipToAsk(h, 200)).toBeNull();
    const f = home(); f.lineage.courting = [{ a: f.people[0].id, since: 190, until: 240 }];
    expect(courtshipToAsk(f, 200)).toBeNull();
    for (let seed = 1; seed < 40; seed++) { const k = home(seed); expect(makeSuitor(k, { ...rowan(k), age: 18 }, seed).age).toBeGreaterThanOrEqual(18); }
  });
  it('left alone, it goes exactly as it does with no card', () => {
    const run = (ask: boolean) => { const g = home(5); const c = court(g); if (ask) { courtshipCard(g, c, 200); delete c.with; answerCourtship(g, 'p90', 3); } days(g, 45, lineageDay); return g.people.map(p => `${p.id}${p.first}${p.partner ?? ''}${Object.values(p.skills).join()}`).join('|') + g.money + g.stock.canned; };
    // (the card names the person first; nothing else may differ)
    expect(run(true)).toBe(run(false));
  });
  it('the person on the card is the one who marries in', () => {
    const g = home(); const c = court(g); courtshipCard(g, c, 200); const m = { ...c.with! };
    answerCourtship(g, 'p90', 3); days(g, 45, lineageDay);
    const mate = g.people.find(p => p.id === rowan(g).partner)!;
    expect([mate.first, mate.last, mate.age, mate.skills]).toEqual([m.first, m.last, m.age, m.skills]);
  });
  it('supper costs groceries, and a good one halves the wait and brings a chest; an awkward one changes nothing', () => {
    let good = 0, bad = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const g = home(seed), c = court(g); courtshipCard(g, c, 200); const usd = g.money;
      const o = answerCourtship(g, 'p90', 0);
      expect(g.money).toBe(usd - COURT.SUPPER_USD);
      if (o.tone === 'good') { good++; expect(c.until).toBe(220); const can = g.stock.canned, hw = g.stock.hardware; days(g, 21, lineageDay); expect(rowan(g).partner).toBeTruthy(); expect(g.stock.canned - can).toBe(COURT.CHEST.canned); expect(g.stock.hardware - hw).toBe(COURT.CHEST.hardware); expect(g.gate.card!.title).toMatch(/are married/); }
      else { bad++; expect(c.until).toBe(240); }
    }
    expect(good).toBeGreaterThan(bad); expect(bad).toBeGreaterThan(0);
  });
  it('time runs longer, and ends in a parting or a sure match with something put by', () => {
    let part = 0, wed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = home(seed), c = court(g); courtshipCard(g, c, 200); answerCourtship(g, 'p90', 1);
      expect(c.until).toBe(200 + 40 * COURT.LONGER);
      const usd = g.money; days(g, 71, lineageDay);
      if (rowan(g).partner) { wed++; expect(g.money - usd).toBeCloseTo(COURT.SAVED_USD, 6); expect(strain(g)).toMatch(/sure of each other/); } else { part++; expect(strain(g)).toMatch(/parted/); }
    }
    expect(wed).toBeGreaterThan(part); expect(part).toBeGreaterThan(0);
  });
  it('a warning can end it, fail and cost the bond, or send them to town, where they may ask to come home', () => {
    let ended = 0, wed = 0, left = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = home(seed), c = court(g); courtshipCard(g, c, 200);
      const o = answerCourtship(g, 'p90', 2);
      if (!g.lineage.courting!.length) { ended++; expect(o.title).toBe('It ends there'); expect(g.lineage.courtRest!.p90).toBe(565); expect(strain(g)).toMatch(/talked out/); continue; }
      const n = g.people.length, dead = g.lineage.chronicle.filter(x => x.kind === 'death').length;
      days(g, 41, lineageDay);
      if (g.personState.find(p => p.id === 'p90')!.needs.left) {
        left++; expect(g.people).toHaveLength(n); expect(g.kin!.away.map(p => p.rel!.role).sort()).toEqual(expect.arrayContaining([expect.stringMatching(/^(son|daughter)$/)]));
        expect(g.kin!.away).toHaveLength(2); expect(g.lineage.chronicle.filter(x => x.kind === 'death')).toHaveLength(dead);
      } else {
        wed++; const mate = g.people.find(p => p.id === rowan(g).partner)!;
        const B = g.bonds!.pairs, k = Object.keys(B).filter(x => x.includes(mate.id));
        expect(k.length).toBeGreaterThan(0); expect(k.every(x => B[x].tag === 'rival')).toBe(true);
      }
    }
    expect(ended).toBeGreaterThan(5); expect(wed).toBeGreaterThan(5); expect(left).toBeGreaterThan(0);
  });
  it('a match the family ended is a mild low for a couple of months, not a spiral', { timeout: 120_000 }, () => {
    // the same game twice through the real engine: warned off, and never having met anyone
    const run = (warned: boolean) => {
      let s: GameState | null = null;
      for (let seed = 1; seed < 60 && !s; seed++) { const g = home(seed); const c = court(g); courtshipCard(g, c, 200); answerCourtship(g, 'p90', 2); if (!g.lineage.courting!.length) { if (!warned) { g.kin!.strain = []; } s = g; } }
      let g = s!; g.lineage.planning = 'wait'; const at: Array<{ m: number; low: number; stress: number }> = []; let broke = 0;
      for (let d = 0; d < 240; d++) { g = step(g, 1); if (g.gate.pending) resolve(g, 'turn_away'); g.gate.card = null; g.stock.canned = 200; for (const ps of g.personState) if (ps.needs.died == null) { ps.needs.health = 100; ps.needs.hunger = 0; ps.needs.dry = 0; ps.needs.hurt = []; } const n = g.personState.find(p => p.id === 'p90')!.needs, y = g.mind?.psyche.p90; at.push({ m: n.morale, low: y?.low ?? 0, stress: y?.stress ?? 0 }); if (y?.broke) broke++; }
      return { at, broke };
    };
    const a = run(true), b = run(false), gap = (k: 'm' | 'low' | 'stress') => a.at.map((x, i) => x[k] - b.at[i][k]);
    const m = gap('m'), low = gap('low'), st = gap('stress');
    if ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PRINT) console.log([7, 14, 30, 60, 90, 120, 180, 239].map(i => `d${i} morale ${a.at[i].m.toFixed(1)} (${m[i].toFixed(1)}) low ${a.at[i].low.toFixed(1)} (${low[i].toFixed(1)}) stress ${a.at[i].stress.toFixed(1)} (${st[i].toFixed(1)})`).join('\n'));
    expect(Math.min(...m)).toBeLessThan(-2); expect(Math.min(...m)).toBeGreaterThan(-9);
    expect(Math.min(...m.slice(150))).toBeGreaterThan(-2); expect(Math.max(...low)).toBeLessThan(8); expect(a.broke).toBeLessThanOrEqual(b.broke);
  });
  it('their own wish counts: the more they suit, the less a warning or a wait does', () => {
    const g = home(), a = rowan(g), xs = Array.from({ length: 60 }, (_, i) => ({ id: `x${i}`, first: `N${i}` })).sort((p, q) => devotion(g, a, p) - devotion(g, a, q));
    const lo = xs[0], hi = xs[59];
    expect(warnOdds(g, a, lo)).toBeGreaterThan(warnOdds(g, a, hi)); expect(partOdds(g, a, lo)).toBeGreaterThan(partOdds(g, a, hi)); expect(leaveOdds(g, a, hi)).toBeGreaterThan(leaveOdds(g, a, lo));
    for (const x of xs) for (const v of [warnOdds(g, a, x), partOdds(g, a, x), leaveOdds(g, a, x), supperOdds(g, a, x)]) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
  });
});

describe('an apprentice year', () => {
  const kid14 = (d: Difficulty = 'standard', seed = 3) => { const g = home(seed, 200, d); g.lineage.courting = []; return g; };
  it('a child of 14 is asked once, with the cost and the level on every answer, on every difficulty', () => {
    for (const d of ['cozy', 'standard', 'hardcore'] as const) {
      const g = kid14(d); g.gate.seasonal = { next: 1e9, chains: [], seen: {} };
      const e = gateDay(g)!;
      expect(e.seasonal!.id, d).toBe('apprentice');
      const picks = e.seasonal!.picks!;
      expect(picks.some(p => p.how === 'home')).toBe(true); expect(picks.some(p => p.how === 'away')).toBe(true);
      expect(e.seasonal!.opts).toHaveLength(picks.length + 1); expect(e.stances).toHaveLength(picks.length + 1);
      for (const [, l] of e.seasonal!.opts) expect(l).toMatch(/Costs /);
      resolve(g, 'turn_away');
      expect(kidOf(g).calling).toMatchObject({ how: 'none' }); expect(childToAsk(g)).toBeNull();
    }
  });
  it('a household with no known trade makes no offer', () => { const g = kid14(); for (const n of g.neighbors) { n.disposition = 50; (n as { skill?: string }).skill = undefined; } expect(picksFor(g, kidOf(g)).some(p => p.how === 'neighbor')).toBe(false); expect(apprenticeCard(g, kidOf(g), 200)).not.toBeNull(); });
  it('asks nobody younger than 14', () => { const g = kid14(); kidOf(g).age = 13; expect(childToAsk(g)).toBeNull(); });
  it('a year with a grown hand: a level or more, a slower teacher, and the bumps before 18 go to that trade', () => {
    const g = kid14(), k = kidOf(g), pick = picksFor(g, k).find(p => p.how === 'home')!, from = Math.floor(levelFor(g, k, pick.skill)), hope = expectedLevel(g, k, pick);
    answerApprentice(g, k.id, pick);
    expect(masterDrag(g, pick.who)).toBe(CALLING.DRAG); expect(masterDrag(g, 'p90')).toBe(1);
    psyOf(g, pick.who); expect(mindWork(g, pick.who)).toBeCloseTo(CALLING.DRAG, 5);
    days(g, 366, x => { familyDay(x); });
    expect(k.calling!.done).toBe('full'); const to = Math.floor(levelFor(g, k, pick.skill));
    expect(to).toBeGreaterThan(from); expect(Math.abs(to - hope)).toBeLessThanOrEqual(1);
    expect(masterDrag(g, pick.who)).toBe(1); expect(callingLine(g, k)).toMatch(/^Learned /);
  });
  it('a neighbor year uses the favor ledger, and stops while there is trouble', () => {
    const g = kid14(), k = kidOf(g); g.neighbors[0].disposition = 60; g.neighbors[0].skill = 'mechanic'; k.skills.mechanic = 0;
    const pick = { how: 'neighbor' as const, skill: 'mechanic' as const, who: g.neighbors[0].id };
    answerApprentice(g, k.id, pick);
    expect(g.ledger!.houses[pick.who].credit).toBe(-CALLING.FAVOR);
    days(g, 100, x => { familyDay(x); }); expect(k.calling!.days).toBe(100);
    g.disaster.phase = 'survival'; days(g, 50, x => { familyDay(x); }); expect(k.calling!.days).toBe(100);
    expect(g.personState.find(p => p.id === k.id)!.needs.died).toBeNull(); expect(callingLine(g, k)).toMatch(/no lessons/);
  });
  const sent = (seed = 3) => { const g = kid14('standard', seed), k = kidOf(g), pick = picksFor(g, k).find(p => p.how === 'away')!; const from = Math.floor(levelFor(g, k, pick.skill)), usd = g.money; answerApprentice(g, k.id, pick); return { g, k, pick, from, usd }; };
  it('a season away: off the roll and out of reach, then home with more skill, well', () => {
    const { g, k, pick, from, usd } = sent(), n = g.personState.find(p => p.id === k.id)!.needs;
    expect(g.money).toBe(usd - CALLING.BOARD_USD); expect(n.left).toBe(true); expect(awayForSeason(g)).toEqual([k]);
    expect(pick.skill).toBe(wishOf(g, k));
    days(g, 89, x => { familyDay(x); lineageDay(x); }); expect(n.left).toBe(true);
    days(g, 1, x => { familyDay(x); });
    expect(n.died).toBeNull(); expect(n.left).toBeUndefined(); expect(n.awayUntil).toBeUndefined(); expect(n.health).toBeGreaterThanOrEqual(90);
    expect(Math.floor(levelFor(g, k, pick.skill))).toBeGreaterThanOrEqual(from + 1);
    expect(g.lineage.chronicle.filter(c => c.kind === 'death')).toHaveLength(0); expect(g.gate.card!.title).toMatch(/learned a trade/);
    expect(g.lineage.mourned).not.toContain(k.id);
  });
  it('a birthday away counts once, on whichever day it falls, the day home included', () => {
    for (const at of [30, 90, 120]) {
      const { g, k } = sent(); k.bday = (105 + 200 + at - 1) % 365 + 1; const age = k.age;
      days(g, 125, x => { familyDay(x); x.gate.card = null; lineageDay(x); });
      expect(k.age, String(at)).toBe(age + 1); expect(k.kid).toBe(true);
    }
  });
  it('the day the world turns, by a warning or with none, the child is home, through the real engine', () => {
    for (const quick of [false, true]) {
      const { g, k } = sent(); g.disaster.kind = 'grid_down'; g.disaster.warnAt = quick ? 205.5 : 205; g.disaster.hitAt = quick ? 205.5 : 212;
      g.disaster.phase = 'peace';
      let s = g; for (let i = 0; i < 7 && s.disaster.phase === 'peace'; i++) s = step(s, 1);
      expect(s.disaster.phase).not.toBe('peace');
      expect(s.personState.find(p => p.id === k.id)!.needs.left, String(quick)).toBeFalsy();
      expect(s.personState.find(p => p.id === k.id)!.needs.died).toBeNull();
    }
  });
  it('no season away outside a working peace', () => {
    const g = kid14(); expect(seasonOpen(g)).toBe(true);
    g.disaster.phase = 'warning'; expect(seasonOpen(g)).toBe(false); expect(picksFor(g, kidOf(g)).some(p => p.how === 'away')).toBe(false);
    const h = kid14(); h.disaster.tracks.law = 0.2; expect(picksFor(h, kidOf(h)).some(p => p.how === 'away')).toBe(false);
  });
  it('with everyone at home dead the run is not over while a child is due home', () => {
    const { g, k } = sent(); for (const ps of g.personState) if (ps.id !== k.id) ps.needs.died = 200;
    expect(isWiped(g)).toBe(false);
    days(g, 1, x => { familyDay(x); }); expect(g.personState.find(p => p.id === k.id)!.needs.died).toBeNull();
  });
});

describe('saves, the steward and determinism', () => {
  it('an old save loads and plays on; a new one keeps every field', () => {
    const g = home(); const raw = JSON.parse(JSON.stringify(g)); raw.version = 162; delete raw.lineage.courting;
    const m = migrate(raw); expect(m.version).toBe(SAVE_VERSION); expect(step(m, 2).clock.t).toBeGreaterThan(m.clock.t);
    const c = court(g); courtshipCard(g, c, 200); answerCourtship(g, 'p90', 1); answerApprentice(g, kidOf(g).id, picksFor(g, kidOf(g)).find(p => p.how === 'away')!); noteQuietCard(g, 200, 'x');
    const b = importJson(exportJson(g)); expect(b.lineage.courting).toEqual(g.lineage.courting); expect(kidOf(b).calling).toEqual(kidOf(g).calling); expect(b.gate.quiet).toEqual(g.gate.quiet); expect(awayForSeason(b)).toHaveLength(1);
    expect(courtLine(b, rowan(b))).toMatch(/give it time/);
  });
  it('an unanswered card is answered by the steward after three days, or left alone after a week', () => {
    const g = home(); court(g); const e = familyCard(g, 200)!; g.gate.pending = e;
    expect(familyCardStale(g, e, 200 + STEWARD_AFTER)).toBeNull(); expect(familyCardStale(g, e, 200 + LAPSE_AFTER)).toBe('turn_away');
    setAutopilot(g, 'steward'); expect(familyCardStale(g, e, 200 + STEWARD_AFTER)).toBe('opt_a'); expect(familyCardStale(g, e, 201)).toBeNull();
    g.clock.t = 203; gateDay(g); expect(g.lineage.courting![0].said).toBe('supper');
    const a = apprenticeCard(g, kidOf(g), 200)!; expect(familyCardStale(g, a, 204)).toBe('opt_a');
  });
  it('the same game and the same answers give the same years', () => {
    const run = () => { const g = home(7); court(g); g.gate.pending = familyCard(g, 200); resolve(g, 'opt_b'); g.gate.card = null; answerApprentice(g, kidOf(g).id, picksFor(g, kidOf(g))[0]); return JSON.stringify(step(g, 30)); };
    expect(run()).toBe(run());
  });
});
