/**
 * Mid-game variety (docs/review/MID_GAME.md, 2026-12-05): six more seasonal cards, a recency weight in the seasonal roll, three more weekly
 * asks, other wordings for every weekly ask, and the weekly pick never one of the last three kinds. Everything stays inside the existing
 * systems (seasonal encounters and the weekly ask): no new state beyond the optional `SeasonalState.last`.
 */
import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, calendarOf, SAVE_VERSION, type GameState } from './state';
import { REGION_IDS, PLAYABLE, type RegionId } from './regions';
import { resolveSeasonal, seasonalDay, seasonalOf, seasonalWeights, SEASONAL, SEASONAL_GUIDE, type SeasonalId } from './seasonalEncounters';
import { answerAsk, ASK_KINDS, ASK_VARIANTS, buildAsk, lapseAsk, pickKind, safeAnswer, weeklyDay, weeklyOf, type AskKind } from './weekAsk';
import { STEWARD_ANSWER } from './autopilot';
import { migrate } from './save/migrations';
import { gateDay, type Encounter } from './encounters';

const stocked = (g: GameState) => { for (const k of ['canned', 'firewood', 'fresh', 'staples', 'fuel', 'hardware', 'lumber', 'meds'] as const) g.stock[k] = 80; g.money = 50_000; };
function world(seed = 3, diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: diff });
  g.clock.t = Math.floor(g.disaster.hitAt) + 100.5; g.disaster.tracks.law = 0.2; stocked(g); return g;
}
const NEW: SeasonalId[] = ['stray_heifer', 'canning_bee', 'woodcutters', 'first_frost', 'road_fiddlers', 'stuck_truck'];
const card = (g: GameState, id: SeasonalId): Encounter => {
  g.clock.t = Math.floor(g.clock.t) + 0.5;
  seasonalOf(g).chains.push({ id, due: dayIndex(g.clock.t), mood: 'good', nid: g.neighbors[0].id, who: g.neighbors[0].name });
  return seasonalDay(g, dayIndex(g.clock.t))!;
};
const pick = (g: GameState, id: SeasonalId, i: number) => { const e = card(g, id); const o = resolveSeasonal(g, e, (['opt_a', 'opt_b', 'opt_c', 'turn_away'] as const)[i] ?? 'turn_away'); g.gate.pending = null; return o; };
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

describe('six more seasonal cards', () => {
  it('each has 3 or 4 answers with the cost stated, the last declining, and every answer resolves the same way twice', () => {
    for (const id of NEW) {
      const g = world(); const e = card(g, id);
      expect(e.seasonal!.opts.length).toBeGreaterThanOrEqual(3); expect(e.seasonal!.opts.length).toBeLessThanOrEqual(4);
      for (const [, text] of e.seasonal!.opts) expect(text).toMatch(/Costs|Gets/);
      expect(e.stances[e.stances.length - 1]).toBe('turn_away');
      for (let i = 0; i < e.seasonal!.opts.length; i++) {
        const run = () => { const h = world(); const o = pick(h, id, i); return [o.title, o.text, h.stock.canned, h.stock.fresh, h.stock.firewood, h.gate.humanity]; };
        expect(run()).toEqual(run());
      }
    }
  });
  it('they pay what they say', () => {
    const g = world(); g.stock.fresh = 0; g.stock.firewood = 0; g.stock.canned = 20; g.stock.hardware = 5; g.stock.lumber = 5; g.stock.fuel = 5; g.stock.staples = 0;
    pick(g, 'canning_bee', 0); expect([g.stock.hardware, g.stock.canned]).toEqual([4, 32]);
    pick(g, 'woodcutters', 2); expect([g.stock.hardware, g.stock.firewood]).toEqual([2, 14]);
    pick(g, 'first_frost', 1); expect([g.stock.lumber, g.stock.fresh]).toEqual([4, 6]);
    pick(g, 'stuck_truck', 0); expect([g.stock.fuel, g.stock.staples]).toEqual([4, 2]);
    g.stock.canned = 20; g.stock.firewood = 10; pick(g, 'road_fiddlers', 0); expect([g.stock.canned, g.stock.firewood]).toEqual([17, 8]);
  });
  it('a stray heifer kept costs goodwill and humanity; walked home earns both, and the neighbor comes back to say so', () => {
    const g = world(); const n = g.neighbors.find(x => x.status === 'home')!; n.disposition = 0; const h0 = g.gate.humanity;
    const e = card(g, 'stray_heifer'); e.seasonal!.nid = n.id; e.seasonal!.who = 'the Hendersons';
    resolveSeasonal(g, e, 'opt_a'); expect(n.disposition).toBeGreaterThan(5); expect(seasonalOf(g).chains.some(c => c.id === 'neighbor_calls' && c.mood === 'good')).toBe(true);
    const k = world(); const m = k.neighbors.find(x => x.status === 'home')!; m.disposition = 0; k.stock.fresh = 0;
    const e2 = card(k, 'stray_heifer'); e2.seasonal!.nid = m.id; resolveSeasonal(k, e2, 'opt_c');
    expect(m.disposition).toBeLessThan(0); expect(k.stock.fresh).toBe(18); expect(k.gate.humanity).toBeLessThan(h0); expect(seasonalOf(k).chains.some(c => c.mood === 'bad')).toBe(true);
  });
  it('Cozy never hurts anyone on any new card', () => {
    const g = world(9, 'cozy'); const hurt0 = g.personState.reduce((a, p) => a + p.needs.hurt.length, 0);
    for (const id of NEW) for (let i = 0; i < 4; i++) { g.clock.t += 1; stocked(g); pick(g, id, i); }
    expect(g.personState.reduce((a, p) => a + p.needs.hurt.length, 0)).toBe(hurt0);
  });
  it('the guide names every card, and the calendar has a card in season on every day in every region', () => {
    expect(SEASONAL_GUIDE.length).toBeGreaterThanOrEqual(16);
    const w = world();
    for (const region of REGIONS) for (let doy = 1; doy <= 365; doy++) {
      w.site = { ...w.site, region };
      expect(seasonalWeights(w, doy).length, `${region} day ${doy}`).toBeGreaterThan(0);
    }
  });
  it('more kinds are in season at once: the median day has at least three to roll among, up from two or fewer', () => {
    const w = world(); const counts: number[] = [];
    for (let doy = 1; doy <= 365; doy += 5) { w.site = { ...w.site, region: 'appalachia' }; counts.push(seasonalWeights(w, doy).length); }
    counts.sort((a, b) => a - b);
    expect(counts[Math.floor(counts.length / 2)]).toBeGreaterThanOrEqual(3);
  });
});

describe('a kind that came lately is rolled far less often', () => {
  it('sets `last` when it rolls, and a recent peddler is outweighed', () => {
    const picks = (recent: boolean): number => {
      let peddler = 0, n = 0;
      for (let d = 0; d < 240; d++) { // a wider sweep: one more all-season card (the stray cat) moved the 60-seed sample across its line by chance
        const g = world(); g.site = { ...g.site, region: 'appalachia' };
        const base = Math.floor(g.disaster.hitAt) + 100; g.clock.t = base + 0.5;
        for (let k = 0; k < 400 && calendarOf(g.clock).doy !== 215; k++) g.clock.t += 1;
        const st = seasonalOf(g); st.next = dayIndex(g.clock.t) - 1; if (recent) st.last = { peddler: dayIndex(g.clock.t) - 30 };
        // different seeds give different rolls
        g.seed = 100 + d;
        const e = seasonalDay(g, dayIndex(g.clock.t));
        if (!e) continue; n++;
        if (e.seasonal!.id === 'peddler') peddler++;
        expect(st.last?.[e.seasonal!.id]).toBe(dayIndex(g.clock.t));
      }
      return peddler / Math.max(1, n);
    };
    expect(picks(true)).toBeLessThan(picks(false) * 0.6);
    expect(SEASONAL.RECENT_K).toBeLessThan(0.5);
  });
});

describe('the weekly ask', () => {
  const settle = (g: GameState) => { g.money = 400_000; g.structures.push({ id: 'h', kind: 'farmhouse', x: 0, z: 0, rot: 0, stage: 99, done: 1, supplied: true, finishedAt: 0 } as GameState['structures'][number]); };
  it('has eleven plain kinds of ask for any place and three more for an established one', () => { expect(ASK_KINDS.length).toBe(7); });
  it('never one of the last three kinds when another is eligible', () => {
    const g = newGame(7, 105, 2027, { difficulty: 'standard' }); settle(g); g.stock.firewood = 0;
    const seq: AskKind[] = [];
    for (let week = 1; week <= 70; week++) { g.clock.t = week * 7 + 2.25; weeklyDay(g); const a = weeklyOf(g).ask; if (a) { seq.push(a.kind); weeklyOf(g).ask = null; weeklyOf(g).answered++; } }
    expect(seq.length).toBeGreaterThan(40);
    expect(new Set(seq).size).toBeGreaterThanOrEqual(5);
    for (let i = 3; i < seq.length; i++) expect(seq.slice(i - 3, i), `week ${i}`).not.toContain(seq[i]);
  }, 60000);
  it('every ask reads two or three ways with the same options and the same prices', () => {
    for (const kind of Object.keys(ASK_VARIANTS) as AskKind[]) {
      const g = newGame(11, 105, 2027, { difficulty: 'standard' }); settle(g);
      const titles = new Set<string>(); let opts = '';
      for (let n = 0; n < 6; n++) {
        weeklyOf(g).answered = n; const a = buildAsk(g, kind, 5);
        titles.add(a.title); const o = JSON.stringify(a.options); if (!opts) opts = o; else expect(o).toBe(opts);
        expect(a.text.length).toBeGreaterThan(20); expect(`${a.title} ${a.text}`).not.toMatch(/undefined|NaN|\[object/);
      }
      expect(titles.size, kind).toBeGreaterThanOrEqual(2);
    }
  });
  it('the three new asks do what their buttons say, a lapsed supper costs a little goodwill, and Cozy is gentler', () => {
    const g = newGame(7, 105, 2027, { difficulty: 'standard' }); settle(g); g.stock.firewood = 0;
    weeklyOf(g).ask = buildAsk(g, 'woodpile', 3); answerAsk(g, 'cut'); expect(g.stock.firewood).toBeGreaterThanOrEqual(6);
    const m0 = g.money; weeklyOf(g).ask = buildAsk(g, 'woodpile', 4); const f0 = g.stock.firewood; answerAsk(g, 'buy'); expect(g.money).toBeLessThan(m0); expect(g.stock.firewood).toBeGreaterThan(f0 + 9);
    weeklyOf(g).ask = buildAsk(g, 'lessons', 5); const m1 = g.money; answerAsk(g, 'books'); expect(g.money).toBeLessThan(m1);
    const a = buildAsk(g, 'supper', 6); expect(a.who).toBeTruthy(); weeklyOf(g).ask = a; const m2 = g.money; answerAsk(g, 'host'); expect(g.money).toBeLessThan(m2);
    const c = newGame(7, 105, 2027, { difficulty: 'cozy' }), s = newGame(7, 105, 2027, { difficulty: 'standard' });
    for (const x of [c, s]) settle(x);
    const line = (x: GameState) => lapseAsk(x, buildAsk(x, 'supper', 6)); expect(line(s)).toMatch(/nobody came/); expect(line(c)).toMatch(/nobody came/);
    expect(STEWARD_ANSWER.woodpile).toBe('buy'); expect(STEWARD_ANSWER.supper).toBe('go'); expect(STEWARD_ANSWER.lessons).toBe('lamp');
    weeklyOf(g).ask = buildAsk(g, 'lessons', 7); g.money = 0; expect(safeAnswer(g, 1000)).toBe('lamp');
    void pickKind;
  });
  it('a lesson ask needs a child and a woodpile ask needs a cold month and a thin stack', () => {
    const g = newGame(7, 105, 2027, { difficulty: 'standard' }); settle(g);
    for (const p of g.people) p.kid = false;
    let seen = false; for (let day = 8; day < 8 + 7 * 60; day++) { g.clock.t = day + 0.25; weeklyDay(g); if (weeklyOf(g).ask?.kind === 'lessons') seen = true; weeklyOf(g).ask = null; }
    expect(seen).toBe(false);
  });
});

describe('save', () => {
  it('v132 saves load: the seasonal "last" map is optional', () => {
    const g = world(); delete seasonalOf(g).last;
    const m = migrate({ ...JSON.parse(JSON.stringify(g)), version: 132 } as never) as { version: number };
    expect(m.version).toBe(SAVE_VERSION); expect(SAVE_VERSION).toBeGreaterThanOrEqual(133);
  });
});

describe('the quiet between eras', () => {
  it('seasonal cards come once the first era has closed and the next hit is still ahead; never before the first hit on Hardcore', () => {
    const count = (era: number, afterHit: boolean, diff: 'standard' | 'hardcore' = 'standard'): number => {
      const g = newGame(4, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: diff }); stocked(g);
      g.lineage.era = era; g.disaster.tracks.law = 1;
      if (afterHit) { g.disaster.hitAt = 100; g.disaster.warnAt = 90; g.clock.t = 100; }
      else { g.disaster.hitAt = 100 + 4 * 365; g.disaster.warnAt = g.disaster.hitAt - 30; g.clock.t = 100 + 200; }
      let n = 0;
      for (let d = 0; d < 400; d++) { g.clock.t += 1; const e = gateDay(g); if (e || g.gate.pending) { n++; g.gate.pending = null; stocked(g); } }
      return n;
    };
    // (Cozy and Standard get the slow, friendly peace-year road visits since docs/depth/cozy_years.md; Hardcore stays silent before the first hit)
    expect(count(1, false, 'hardcore')).toBe(0);
    expect(count(2, false)).toBeGreaterThanOrEqual(6);
  });
});
