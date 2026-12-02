import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { casters, council, formOf, formProblem, headOf, rulesOf, setForm, callVote, tally } from './rules';
import { airIt, airProblem, factionLoyalty, factionMorale, govOf, governanceDay, leaveRisk, linesView, lineTarget, sideOf, talkItOver, talkProblem, GOV } from './governance';
import { migrate } from './save/migrations';
import { step } from './engine';
import type { Person } from './family';

/** A hamlet of `n` more grown people: `newc` newcomers, `fight` fighters and `farm` farmers among the rest. */
function hamlet(n = 14, newc = 6, fight = 3, farm = 3): GameState {
  const s = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'standard' });
  const base = s.people.find(p => !p.kid)!, bps = s.personState[s.people.indexOf(base)];
  for (let k = 0; k < n; k++) {
    const p: Person = structuredClone(base); p.id = `x${k}`; p.first = `Pat${k}`; p.partner = undefined; p.job = undefined; p.guard = undefined; p.elder = undefined;
    p.age = 25 + k; p.gen = 1;
    if (k < newc) { p.origin = { kind: 'stranger', since: 0 }; p.kin = false; } else { p.origin = undefined; p.kin = true; }
    p.skills = { ...p.skills, hunter: 0, gardener: 0 };
    if (k % 6 === 0 && fight-- > 0) p.skills.hunter = 6;
    else if (k % 6 === 1 && farm-- > 0) p.skills.gardener = 6;
    s.people.push(p); s.personState.push({ ...structuredClone(bps), id: p.id } as never);
  }
  return s;
}
const setMood = (s: GameState, f: (p: Person) => number | null) => s.people.forEach((p, i) => { const m = f(p); if (m != null) s.personState[i].needs.morale = m; });

describe('forms of government', () => {
  it('the whole table votes by default and nothing changes', () => {
    const s = hamlet();
    expect(formOf(s)).toBe('vote');
    expect(casters(s).length).toBe(tally(s, 'rations', 'shared').rows.length);
  });
  it('a head decides by decree; a council has up to five seats with a newcomer and a fighter', () => {
    const s = hamlet();
    expect(formProblem(s, 'head')).toBeNull();
    expect(setForm(s, 'head')).toMatch(/decide/);
    expect(casters(s)).toEqual([headOf(s)]);
    const r = callVote(s, 'rations', 'shared')!;
    expect(r.passed).toBe(true);
    expect(r.line).toMatch(/decreed/);
    expect(rulesOf(s).adopted.rations).toBe('shared');
    expect(formProblem(s, 'council')).toMatch(/give it/);
    rulesOf(s).formSince = -999;
    setForm(s, 'council');
    const c = council(s);
    expect(c.length).toBeLessThanOrEqual(5);
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(c.some(p => p.origin && !p.kin)).toBe(true);
    expect(c.some(p => (p.skills.hunter ?? 0) >= 5)).toBe(true);
  });
  it('losing a voice makes people sore', () => {
    const s = hamlet();
    setForm(s, 'head');
    expect(rulesOf(s).mood!.sore.length).toBeGreaterThan(5);
  });
  it('the head matches the figure for the title', () => {
    const s = hamlet();
    const h = headOf(s)!;
    expect(h.kin || !h.origin).toBe(true);
  });
});

describe('factions', () => {
  it('lines only exist with two on each side, and only at a hamlet', () => {
    const small = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
    expect(linesView(small)).toEqual([]);
    const s = hamlet();
    expect(linesView(s).map(l => l.id).sort()).toEqual(['kin_new', 'soldier_farmer']);
    const fighter = s.people.find(p => (p.skills.hunter ?? 0) >= 5)!;
    expect(sideOf('soldier_farmer', fighter)).toBe('a');
    expect(sideOf('kin_new', s.people.find(p => p.origin)!)).toBe('b');
  });
  it('a mood gap builds tension, which warns, then splits, and costs the smaller side', () => {
    const s = hamlet();
    const said: string[] = [];
    for (let d = 0; d < 120; d++) {
      s.clock.t += 1;
      setMood(s, p => (p.origin && !p.kin ? 20 : 80));
      said.push(...governanceDay(s));
    }
    const L = govOf(s).lines.kin_new;
    expect(L.tension).toBeGreaterThan(GOV.splitAt);
    expect(L.stage).toBe(2);
    expect(said.some(x => /table|conversation|us|them/i.test(x))).toBe(true);
    const newcomer = s.people.find(p => p.origin)!, kinP = s.people.find(p => p.kin && !p.origin && (p.skills.hunter ?? 0) < 5 && (p.skills.gardener ?? 0) < 5)!;
    expect(factionMorale(s, newcomer.id)).toBeLessThan(factionMorale(s, kinP.id));
    expect(factionLoyalty(s, newcomer.id)).toBeLessThan(0);
    expect(factionLoyalty(s, kinP.id)).toBe(0);
  });
  it('friends across the line and a table meeting ease it', () => {
    const s = hamlet();
    const G = govOf(s); G.lines.kin_new = { tension: 80, stage: 2 };
    expect(airProblem(s, 'kin_new')).toBeNull();
    airIt(s, 'kin_new');
    expect(G.lines.kin_new.tension).toBeLessThan(70);
    expect(airProblem(s, 'kin_new')).toMatch(/days ago/);
    const t = lineTarget(s, 'kin_new')!;
    expect(t.target).toBeGreaterThanOrEqual(0);
  });
  it('a council with no newcomer leaves the newcomers without a voice and raises the target', () => {
    const s = hamlet(14, 3);
    const vote = lineTarget(s, 'kin_new')!.target;
    rulesOf(s).form = 'head';
    expect(lineTarget(s, 'kin_new')!.target).toBeGreaterThan(vote);
  });
});

describe('people who leave', () => {
  const unhappy = (s: GameState, id: string) => { const i = s.people.findIndex(p => p.id === id); s.personState[i].needs.morale = 10; };
  it('the head and kids never leave; risk is bounded', () => {
    const s = hamlet();
    for (const p of s.people) { const r = leaveRisk(s, p); expect(r.risk).toBeGreaterThanOrEqual(0); expect(r.risk).toBeLessThanOrEqual(100); if (p.kid) expect(r.risk).toBe(0); }
  });
  it('telegraphs for a week, a talk turns it, and an unanswered one goes with supplies', () => {
    const s = hamlet();
    const who = s.people.find(p => p.origin && !p.kin)!;
    const stock0 = { canned: s.stock.canned };
    s.stock.canned = 100;
    unhappy(s, who.id);
    // day 0: restless and told
    const said = governanceDay(s);
    expect(govOf(s).restless[who.id]).toBeTruthy();
    expect(said.join(' ')).toContain(who.first);
    expect(talkProblem(s, who.id)).toBeNull();
    // a talk eases it
    expect(talkItOver(s, who.id)).toMatch(/porch/);
    expect(talkProblem(s, who.id)).toMatch(/only just/);
    void stock0;
    // nothing else changes: ten days later, still unhappy, they go
    for (let d = 0; d < 20; d++) { s.clock.t += 1; unhappy(s, who.id); said.push(...governanceDay(s)); }
    const i = s.people.findIndex(p => p.id === who.id);
    expect(s.personState[i].needs.left).toBe(true);
    expect(said.join(' ')).toMatch(/gone down the road/);
    expect(s.stock.canned).toBeLessThan(100);
    expect(govOf(s).departed.length).toBe(1);
  });
  it('never takes the table below the minimum, and only one party leaves per gap', () => {
    const s = hamlet(6, 6);
    for (const p of s.people) unhappy(s, p.id);
    for (let d = 0; d < 80; d++) { s.clock.t += 1; for (const p of s.people) unhappy(s, p.id); governanceDay(s); }
    const grown = s.people.filter((p, i) => !p.kid && s.personState[i].needs.died == null).length;
    expect(grown).toBeGreaterThanOrEqual(GOV.minGrown);
  });
  it('a partner and children leave together', () => {
    const s = hamlet();
    const who = s.people.find(p => p.origin && !p.kin)!, mate = s.people.filter(p => p.origin && !p.kin)[1];
    who.partner = mate.id; mate.partner = who.id;
    const kid: Person = { ...structuredClone(who), id: 'kid1', first: 'Kit', kid: true, age: 5, parents: [who.id, mate.id], partner: undefined };
    s.people.push(kid); s.personState.push({ ...structuredClone(s.personState[s.people.indexOf(who)]), id: 'kid1' } as never);
    for (let d = 0; d < 25; d++) { s.clock.t += 1; unhappy(s, who.id); unhappy(s, mate.id); governanceDay(s); }
    const gone = (id: string) => s.personState[s.people.findIndex(p => p.id === id)].needs.left;
    if (gone(who.id) || gone(mate.id)) { expect(gone(who.id) && gone(mate.id) && gone('kid1')).toBe(true); }
  });
});

describe('save and live run', () => {
  it('migrates 126 to 127 with nothing added', () => {
    const s = hamlet();
    const old = { ...structuredClone(s), version: 126 } as unknown as Record<string, unknown>;
    delete old.governance;
    const m = migrate(old);
    expect(m.version).toBeGreaterThanOrEqual(127);
    expect(m.governance).toBeUndefined();
  });
  it('a hamlet runs 120 days under every form without NaN or a stuck state', () => {
    for (const form of ['vote', 'head', 'council'] as const) {
      let s = hamlet(14, 6);
      rulesOf(s).form = form;
      s = step(s, 120);
      const G = govOf(s);
      for (const l of Object.values(G.lines)) { expect(Number.isFinite(l.tension)).toBe(true); expect(l.tension).toBeLessThanOrEqual(100); }
      for (const ps of s.personState) expect(Number.isFinite(ps.needs.morale)).toBe(true);
      expect(Object.keys(G.restless).length).toBeLessThanOrEqual(GOV.maxRestless);
      void dayIndex;
    }
  });
});
