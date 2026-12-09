import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { DILEMMAS, answerDilemma, dilemmaDay, dilemmaOf, dilemmaView, CARD_DAYS, PER_YEAR, GAP_DAYS, type DilemmaId } from './dilemmas';
import { stancesOf, react } from './dilemmaReact';
import { feltCardPending } from './felt/state';
import { courses } from './medical';

/** A game after the hit, with a raid on record, stock on the shelf and every household home. */
function world(seed = 5, diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState {
  const g = newGame(seed, 105, 2027, { difficulty: diff });
  g.disaster.kind = 'grid_down'; g.disaster.hitAt = 10; g.clock.t = 200; g.disaster.phase = 'month' as never;
  g.stock.canned = 40; g.stock.staples = 4; g.stock.firewood = 6; g.stock.antibiotics = 1; g.money = 5000;
  g.gate.raidsHeld = 1; g.mind = undefined;
  for (const n of g.neighbors) { n.status = 'home'; n.members = Math.max(n.members, 4); n.disposition = 20; }
  return g;
}
const force = (g: GameState, id: DilemmaId): boolean => {
  const def = DILEMMAS.find(d => d.id === id)!;
  for (let i = 0; i < 400; i++) { g.clock.t += 1; const ctx = def.ripe(g, () => 0.3 + (i % 7) / 10); if (ctx) { g.disaster.fx = { ...(g.disaster.fx ?? {}), dilemma: { card: { id, ctx, since: g.clock.t }, last: dayIndex(g.clock.t), seen: {}, years: {}, taken: [], later: [] } }; return true; } }
  return false;
};

describe('hard moral dilemmas', () => {
  it('every card can be built, shown and answered with each option once', () => {
    for (const def of DILEMMAS) for (const o of def.options) {
      const g = world(7);
      if (def.id === 'winter_gate') g.clock.t = 365 * 2 + 355 - 0;
      if (def.id === 'census') g.stock.canned = 20;
      if (def.id === 'orphan') { g.stock.canned = 6; g.stock.staples = 0; }
      if (def.id === 'guard_thief') { g.guards = { staff: [{ id: 'g1', name: 'Hal', hiredAt: 0, shift: 6, local: true, holds: 3, alone: false, person: g.people[0] }], days: 0, paid: 0, collapseDays: 0, lastQuit: null } as never; }
      if (!force(g, def.id)) { expect(def.id, 'ripe in a prepared world').toBe('never'); continue; }
      const v = dilemmaView(g)!;
      expect(v.options.length).toBeGreaterThanOrEqual(3);
      const before = JSON.stringify(g.stock);
      const why = answerDilemma(g, o.id);
      if (why) continue;   // an option the family cannot afford is refused, and the card stays
      expect(dilemmaOf(g)!.card).toBeUndefined();
      expect(answerDilemma(g, o.id)).toBe('nothing to answer');   // never twice
      expect(dilemmaOf(g)!.taken.length).toBe(1);
      void before;
    }
  });

  it('the clock holds while a card is up and an unanswered card takes its idle answer', () => {
    const g = world(); force(g, 'raider_trade');
    expect(feltCardPending(g)).toBe(true);
    g.clock.t += CARD_DAYS + 0.1;
    dilemmaDay(g);
    expect(dilemmaOf(g)!.card).toBeUndefined();
    expect(feltCardPending(g)).toBe(false);
    expect(dilemmaOf(g)!.taken[0][1]).toBe('refuse');
  });

  it('is seeded and deterministic', () => {
    const run = () => { const g = world(11); const seen: string[] = []; for (let i = 0; i < 700; i++) { g.clock.t += 1; dilemmaDay(g); const c = dilemmaOf(g)?.card; if (c) { seen.push(`${Math.floor(g.clock.t)}:${c.id}:${JSON.stringify(c.ctx)}`); answerDilemma(g, DILEMMAS.find(d => d.id === c.id)!.options.find(o => o.idle)?.id ?? DILEMMAS.find(d => d.id === c.id)!.options[0].id); } } return seen.join('|'); };
    expect(run()).toBe(run());
  });

  it('is rare: at most two a year, sixty days apart, and no repeat of a card soon', () => {
    const g = world(3); const days: Array<[number, string]> = [];
    for (let i = 0; i < 900; i++) { g.clock.t += 1; dilemmaDay(g); const c = dilemmaOf(g)?.card; if (c) { days.push([Math.floor(g.clock.t), c.id]); answerDilemma(g, DILEMMAS.find(d => d.id === c.id)!.options[0].id); if (days.length > 1) {/* answered */} } }
    expect(days.length).toBeGreaterThan(1);
    for (let i = 1; i < days.length; i++) expect(days[i][0] - days[i - 1][0]).toBeGreaterThanOrEqual(GAP_DAYS);
    const byYear: Record<number, number> = {};
    for (const [d] of days) byYear[Math.floor((d + g.clock.startDoy) / 365)] = (byYear[Math.floor((d + g.clock.startDoy) / 365)] ?? 0) + 1;
    for (const n of Object.values(byYear)) expect(n).toBeLessThanOrEqual(PER_YEAR + 1);   // (calendar years straddle the clock's day count)
    const ids = days.map(d => d[1]);
    for (let i = 0; i < days.length; i++) for (let j = i + 1; j < days.length; j++) if (ids[i] === ids[j]) expect(days[j][0] - days[i][0]).toBeGreaterThanOrEqual(300);
  });

  it('never fires during a raid or with another card up', () => {
    for (const hold of ['pending', 'incoming', 'aftermath'] as const) {
      const g = world(); (g.gate as never as Record<string, unknown>)[hold] = hold === 'aftermath' ? { day: 1, wounded: 1, dead: 0 } : hold === 'incoming' ? { e: {}, at: 9999 } : {};
      for (let i = 0; i < 400; i++) { g.clock.t += 1; dilemmaDay(g); }
      expect(dilemmaOf(g)?.card).toBeUndefined();
    }
    const g = world(); g.mind = { psyche: {}, day: 0, rift: null, lastFight: 0 } as never;
    for (let i = 0; i < 400; i++) { g.clock.t = 200 + i; (g.mind as { lastFight: number }).lastFight = dayIndex(g.clock.t); dilemmaDay(g); }
    expect(dilemmaOf(g)?.card).toBeUndefined();
  });

  it('Cozy and Hardcore never touch the state', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = world(5, d), snap = JSON.stringify(g.disaster.fx ?? null);
      for (let i = 0; i < 800; i++) { g.clock.t += 1; dilemmaDay(g); }
      expect(JSON.stringify(g.disaster.fx ?? null)).toBe(snap);
      expect(g.disaster.fx?.dilemma).toBeUndefined();
    }
  });

  it('the medicine card consumes the course when given and applies its price once', () => {
    const g = world(); g.stock.meds = 0; g.stock.antibiotics = 1; expect(courses(g)).toBe(1);
    expect(force(g, 'medicine')).toBe(true);
    const nid = dilemmaOf(g)!.card!.ctx.nid as string, d0 = g.neighbors.find(n => n.id === nid)!.disposition;
    expect(answerDilemma(g, 'give')).toBeNull();
    expect(courses(g)).toBe(0);
    expect(g.neighbors.find(n => n.id === nid)!.disposition).toBe(d0 + 14);
    expect(g.ledger!.houses[nid].credit).toBeGreaterThan(150);
    // and it cannot be given twice
    expect(answerDilemma(g, 'give')).toBe('nothing to answer');
  });

  it('keeping the course costs standing and humanity', () => {
    // pin the stock: the Standard first-aid kit (medicine depth) now starts with meds, which would add a second course
    const g = world(); g.stock.meds = 0; g.stock.antibiotics = 1; force(g, 'medicine'); const h0 = g.gate.humanity, nid = dilemmaOf(g)!.card!.ctx.nid as string, d0 = g.neighbors.find(n => n.id === nid)!.disposition;
    answerDilemma(g, 'keep');
    expect(g.gate.humanity).toBeLessThan(h0);
    expect(g.neighbors.find(n => n.id === nid)!.disposition).toBeLessThan(d0);
    expect(courses(g)).toBe(1);
  });

  it('a spared raider can come back (later consequences resolve on their day)', () => {
    let back = 0, warned = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = world(seed); force(g, 'wounded_raider'); answerDilemma(g, 'treat');
      const L = dilemmaOf(g)!.later; if (!L.length) continue;
      g.clock.t = Math.max(...L.map(l => l.day)) + 1; dilemmaDay(g);
      if (g.gate.comeBack) back++; if (g.gate.forewarned) warned++;
      expect(dilemmaOf(g)!.later.length).toBe(0);
    }
    expect(back).toBeGreaterThan(3); expect(warned).toBeGreaterThan(3);
  });

  it('the family reacts by what they are, deterministically', () => {
    const run = () => { const g = world(9); const lines = react(g, 'hard', { costly: false, death: true, tag: 'x' }); return JSON.stringify([lines, g.mind?.psyche]); };
    expect(run()).toBe(run());
    const g = world(9), kinds = g.people.filter(p => !p.kid).map(p => stancesOf(g, p));
    expect(kinds.length).toBeGreaterThan(0);
  });

  it('a hard choice weighs on a devout adult and eases a hardened one', () => {
    let devout = 0, eased = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const g = world(seed);
      const before = Object.fromEntries(g.people.map(p => [p.id, 0]));
      for (const p of g.people.filter(x => !x.kid)) { const st = stancesOf(g, p); if (st.includes('devout') && !st.includes('hardened')) { devout++; } }
      react(g, 'hard', { tag: 't' });
      for (const p of g.people.filter(x => !x.kid)) { const st = stancesOf(g, p), ps = g.mind?.psyche[p.id]; if (st.includes('devout') && !st.includes('hardened')) expect(ps!.stress).toBeGreaterThan(10 - 1); if (st.includes('hardened') && !st.includes('devout') && !st.includes('tender')) { eased++; expect(ps!.stress).toBeLessThanOrEqual(10); } }
      void before;
    }
    expect(devout).toBeGreaterThan(5); expect(eased).toBeGreaterThan(0);
  });

  it('the odds a card shows are the odds it rolls', () => {
    let died = 0, n = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const g = world(seed); g.clock.t = 365 * 2 + 355; if (!force(g, 'winter_gate')) continue;
      const shown = dilemmaView(g)!.options.find(o => o.id === 'sack')!.odds!;
      expect(shown).toContain('about 7 in ten');
      answerDilemma(g, 'sack'); n++;
      if (dilemmaOf(g)!.later.some(l => l.kind === 'found_dead')) died++;
    }
    expect(n).toBeGreaterThan(100);
    expect(died / n).toBeGreaterThan(0.2); expect(died / n).toBeLessThan(0.4);
  });
});
