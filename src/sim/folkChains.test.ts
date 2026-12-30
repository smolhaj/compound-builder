import { describe, expect, it } from 'vitest';
import { MATERIALS, type MaterialId } from './materials';
import { materialCount } from './words';
import { newGame, dayIndex, type GameState } from './state';
import { gateDay, resolve, type Encounter } from './encounters';
import { mulberry32 } from './rng';
import { seasonalDay, seasonalOf, seasonalWeights, SEASONAL, type SeasonalId } from './seasonalEncounters';
import { FOLK_IDS, FOLK_GUIDE, costText, folkOpts, folkWeights, resolveFolk, type FolkId } from './folkChains';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const stocked = (g: GameState) => { for (const k of ['canned', 'firewood', 'fresh', 'staples', 'fuel', 'hardware', 'lumber', 'meds'] as const) g.stock[k] = 80; g.money = 50_000; };
function world(seed = 3, diff: 'cozy' | 'standard' | 'hardcore' = 'standard'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: diff });
  g.clock.t = Math.floor(g.disaster.hitAt) + 100.5; g.disaster.tracks.law = 0.2; stocked(g); return g;
}
const card = (g: GameState, id: FolkId, mood: 'good' | 'bad' = 'good'): Encounter => {
  g.clock.t = Math.floor(g.clock.t) + 0.5;
  seasonalOf(g).chains.push({ id: id as SeasonalId, due: dayIndex(g.clock.t), mood, nid: g.neighbors.find(n => n.status === 'home')?.id, who: 'Dale' });
  return seasonalDay(g, dayIndex(g.clock.t))!;
};

describe('folk chains', () => {
  it('twelve chains, 27 cards, each with 2 to 4 priced answers and a free last one', () => {
    expect(FOLK_IDS.length).toBe(27);
    expect(FOLK_GUIDE.length).toBe(12);
    const g = world();
    for (const id of FOLK_IDS) for (const mood of ['good', 'bad'] as const) {
      const e = card(g, id, mood);
      expect(e.kind).toBe('seasonal');
      const opts = folkOpts(g, e.seasonal!);
      expect(opts.length).toBeGreaterThanOrEqual(2);
      expect(opts.length).toBeLessThanOrEqual(4);
      expect(e.seasonal!.opts.length).toBe(opts.length);
      expect(e.stances[e.stances.length - 1]).toBe('turn_away');
      opts.forEach((o, i) => {
        const text = e.seasonal!.opts[i][1];
        expect(text).toBe(costText(o));
        expect(text).toMatch(/^Costs /);
        for (const [k, n] of Object.entries(o.fx.take ?? {}) as Array<[MaterialId, number]>) expect(text).toContain(materialCount(k, n, MATERIALS[k].name));   // (the count and the unit, as the shop says it)
      });
      const last = opts[opts.length - 1].fx;
      expect(last.take, `${id} last`).toBeUndefined();
      expect(last.money ?? 0).toBeGreaterThanOrEqual(0);
      g.gate.pending = null;
    }
  });

  it('every answer resolves, deterministically, and pays exactly what the button says', () => {
    for (const id of FOLK_IDS) {
      const n = folkOpts(world(), card(world(), id).seasonal!).length;
      for (let i = 0; i < n; i++) {
        const run = () => {
          const g = world(); const e = card(g, id); g.gate.pending = e;
          const before = { ...g.stock }, money = g.money, o = resolve(g, e.stances[i]);
          return { o: [o.title, o.text], stock: { ...g.stock }, before, money: g.money - money, chains: g.gate.seasonal!.chains.length, e };
        };
        const a = run(), b = run();
        expect(a.o).toEqual(b.o);
        expect(a.stock).toEqual(b.stock);
        const opt = folkOpts(world(), a.e.seasonal!)[i];
        if (!opt.better && !opt.fx.lost && !opt.fx.work) {
          for (const k of Object.keys(a.stock) as Array<keyof typeof a.stock>) expect(a.stock[k] - a.before[k], `${id}/${i}/${k}`).toBe((opt.fx.give?.[k] ?? 0) - (opt.fx.take?.[k] ?? 0));
          expect(a.money).toBe(opt.fx.money ?? 0);
        }
      }
    }
  });

  it('an answer that cannot be paid for applies nothing', () => {
    const g = world(); const e = card(g, 'drifters_ask'); g.gate.pending = e;
    for (const k of Object.keys(g.stock) as Array<keyof typeof g.stock>) g.stock[k] = 0;
    const before = JSON.stringify([g.stock, g.money, g.gate.humanity]);
    resolve(g, e.stances[0]);
    expect(JSON.stringify([g.stock, g.money, g.gate.humanity])).toBe(before);
  });

  it('consequences apply once and a chain is queued once', () => {
    const g = world(); const e = card(g, 'drifters_ask'); g.gate.pending = e;
    resolve(g, e.stances[0]);
    expect(g.gate.seasonal!.chains.filter(c => c.id === 'drifters_week').length).toBe(1);
    expect(g.gate.seasonal!.seen.drifters_ask).toBe(1);
    expect(g.stock.canned).toBe(80 - 6);
  });

  it('a neighbor chain moves disposition and the ledger', () => {
    const g = world(); const e = card(g, 'barnfire_seen'); const nid = e.seasonal!.nid!;
    const d0 = g.neighbors.find(n => n.id === nid)!.disposition; g.gate.pending = e;
    resolve(g, e.stances[0]);
    expect(g.neighbors.find(n => n.id === nid)!.disposition).toBeGreaterThan(d0);
    expect(g.ledger!.houses[nid].credit).toBeGreaterThan(50);
    expect(g.gate.seasonal!.chains.some(c => c.id === 'barnfire_after' && c.nid === nid)).toBe(true);
  });

  it('a talker can turn the line dispute, and a weak one mostly cannot', () => {
    const rate = (talk: number) => { let ok = 0; for (let sd = 1; sd <= 60; sd++) { const g = world(3); g.people.forEach(p => { p.skills.negotiator = talk; }); const e = card(g, 'water_claim'); e.day = sd; const o = resolveFolk(g, e.seasonal!, 0, mulberry32(sd * 977), 1); if (o.tone === 'good') ok++; } return ok; };
    expect(rate(8)).toBeGreaterThan(rate(0));
  });

  it('Standard only: Cozy and Hardcore tables are the old ones', () => {
    for (const d of ['cozy', 'hardcore'] as const) {
      const g = world(3, d);
      for (const doy of [100, 220, 260, 300, 340, 400]) { expect(folkWeights(g, doy)).toEqual([]); expect(seasonalWeights(g, doy).some(([id]) => (FOLK_IDS as string[]).includes(id))).toBe(false); }
    }
    const g = world(3, 'standard');
    expect([100, 220, 260, 300].some(doy => folkWeights(g, doy).length > 0)).toBe(true);
  });

  it('three years of gate days: Cozy and Hardcore never see a folk card; Standard does, none twice within 60 days', () => {
    const play = (diff: 'cozy' | 'standard' | 'hardcore') => {
      const g = world(5, diff); const seen: Array<[string, number]> = [], r = mulberry32(9), t0 = Math.floor(g.disaster.hitAt) + 1;
      for (let d = 1; d <= 3 * 365; d++) {
        g.clock.t = t0 + d; g.disaster.tracks.law = 0.2; stocked(g);
        gateDay(g); const p = g.gate.pending; if (!p) continue;
        if (p.seasonal) seen.push([p.seasonal.id, d]);
        const ok = p.stances.filter(x => !['defend', 'ambush', 'counter_hold', 'counter_fall'].includes(x));
        resolve(g, ok[Math.floor(r() * ok.length)]); g.gate.battle = undefined; g.gate.card = null; g.gate.aftermath = null; g.gate.pending = null;
      }
      return seen;
    };
    const folk = (a: Array<[string, number]>) => a.filter(([id]) => (FOLK_IDS as string[]).includes(id));
    expect(folk(play('cozy')).length).toBe(0);
    expect(folk(play('hardcore')).length).toBe(0);
    const std = folk(play('standard'));
    expect(std.length).toBeGreaterThan(2);
    const lastAt: Record<string, number> = {};
    for (const [id, d] of std) { if (lastAt[id] !== undefined) expect(d - lastAt[id]).toBeGreaterThan(Math.min(60, SEASONAL.RECENT_DAYS)); lastAt[id] = d; }
  }, 120_000);

  it('the Field Guide rows are complete and old saves migrate', () => {
    for (const [n, w, a] of FOLK_GUIDE) { expect(n.length).toBeGreaterThan(5); expect(w).toMatch(/Standard/); expect(a.length).toBeGreaterThan(40); }
    expect(migrate({ ...JSON.parse(JSON.stringify(world())), version: 138 } as never).version).toBe(SAVE_VERSION);
  });
});
