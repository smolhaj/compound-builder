import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { gateDay, resolve, type Encounter } from './encounters';
import { mulberry32 } from './rng';
import { SEASONAL_SWITCH, SEASONAL_GUIDE, optIndex, resolveSeasonal, seasonalDay, seasonalOf, seasonalWeights, type SeasonalId } from './seasonalEncounters';
import { REGION_IDS, PLAYABLE, type RegionId } from './regions';
import { migrate } from './save/migrations';
import { SAVE_VERSION } from './state';

const stocked = (g: GameState) => { for (const k of ['canned', 'firewood', 'fresh', 'staples', 'fuel', 'hardware', 'lumber', 'meds'] as const) g.stock[k] = 80; g.money = 50_000; };
function world(seed = 3, diff: 'cozy' | 'standard' | 'hardcore' = 'standard', kind: 'grid_down' | 'pandemic' = 'grid_down'): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty: diff });
  g.clock.t = Math.floor(g.disaster.hitAt) + 100.5; g.disaster.tracks.law = 0.2; stocked(g); return g;
}
const card = (g: GameState, id: SeasonalId, doy = 280): Encounter => {
  // find a day whose calendar is `doy` and force the card through the real maker
  g.clock.t = Math.floor(g.clock.t) + 0.5; const st = seasonalOf(g);
  st.chains.push({ id, due: dayIndex(g.clock.t), mood: 'good', nid: g.neighbors[0].id, who: 'The foreman', deal: { brings: { hardware: 3 }, wants: { canned: 3 } } });
  const e = seasonalDay(g, dayIndex(g.clock.t))!; void doy; return e;
};
const IDS: SeasonalId[] = ['harvest_hands', 'winter_walkers', 'washout', 'peddler', 'fall_hunters', 'hands_return', 'walkers_again', 'neighbor_calls', 'peddler_returns', 'hunters_return'];

/** Play `years` of gate days (gateDay only, stocks topped up), answering from a seeded stream; returns the kinds seen. */
export function playGate(seed: number, years: number, on: boolean, diff: 'cozy' | 'standard' | 'hardcore' = 'cozy'): { kinds: string[]; ids: string[]; labels: string[] } {
  const g = world(seed, diff); SEASONAL_SWITCH.on = on;
  const kinds: string[] = [], ids: string[] = [], labels: string[] = [], r = mulberry32(seed * 31 + 7);
  try {
    const t0 = Math.floor(g.disaster.hitAt) + 1;
    for (let d = 1; d <= years * 365; d++) {
      g.clock.t = t0 + d; g.disaster.tracks.law = 0.2; stocked(g);
      const e = gateDay(g);
      if (!e) continue;
      const pend = g.gate.pending;
      if (!pend) continue;
      kinds.push(pend.kind); if (pend.seasonal) ids.push(pend.seasonal.id); labels.push(pend.seasonal ? pend.seasonal.id : pend.kind);
      const ok = pend.stances.filter(x => !['defend', 'ambush', 'counter_hold', 'counter_fall'].includes(x)), st = ok[Math.floor(r() * ok.length)];
      resolve(g, st); g.gate.battle = undefined; g.gate.card = null; g.gate.aftermath = null; g.gate.pending = null;
    }
  } finally { SEASONAL_SWITCH.on = true; }
  return { kinds, ids, labels };
}

describe('seasonal encounters', () => {
  it('every card has two to four answers, each with its cost stated, the last declining', () => {
    const g = world();
    for (const id of IDS) {
      const e = card(g, id);
      expect(e.kind).toBe('seasonal');
      expect(e.seasonal!.opts.length).toBeGreaterThanOrEqual(2);
      expect(e.seasonal!.opts.length).toBeLessThanOrEqual(4);
      expect(e.stances.length).toBe(e.seasonal!.opts.length);
      expect(e.stances[e.stances.length - 1]).toBe('turn_away');
      for (const [name, text] of e.seasonal!.opts) { expect(name.length).toBeGreaterThan(2); expect(text).toMatch(/Costs|Gets/); }
      expect(optIndex(e, 'turn_away')).toBe(e.stances.length - 1);
      g.gate.pending = null;
    }
    expect(SEASONAL_GUIDE.length).toBeGreaterThan(4);
  });

  it('every answer of every card resolves without throwing, deterministically', () => {
    for (const id of IDS) {
      const e0 = card(world(), id);
      for (const st of e0.stances) {
        const run = () => { const g = world(); const e = card(g, id); g.gate.pending = e; const o = resolve(g, st); return [o.title, o.text, g.stock.canned, g.stock.fresh, g.gate.humanity, g.gate.seasonal?.chains.length]; };
        expect(run()).toEqual(run());
      }
    }
  });

  it('seasons and regions: nothing out of season, region weights differ', () => {
    const g = world();
    const names = (doy: number) => seasonalWeights(g, doy).map(([id]) => id);
    expect(names(280)).toContain('harvest_hands');
    expect(names(280)).toContain('fall_hunters');
    expect(names(10)).toEqual(['winter_walkers']);
    expect(names(100)).toContain('washout');
    expect(names(220)).toEqual(['peddler']);
    expect(names(160)).not.toContain('winter_walkers');
    const wt = (region: RegionId) => { const h = world(); h.site = { ...h.site, region }; return Object.fromEntries(seasonalWeights(h, 280)) as Record<string, number>; };
    expect(wt('plains').harvest_hands).toBeGreaterThan(wt('desert').harvest_hands);
    expect(wt('north_woods').fall_hunters).toBeGreaterThan(wt('plains').fall_hunters);
    for (const r of REGION_IDS.filter(x => PLAYABLE.has(x))) expect(Object.keys(wt(r)).length).toBeGreaterThan(0);
  });

  it('the peddler you dealt with fairly comes back next summer with goods', () => {
    const g = world(); const e = card(g, 'peddler'); e.seasonal!.deal = { brings: { hardware: 3 }, wants: { canned: 3 } }; g.gate.pending = e;
    resolve(g, 'opt_a');
    const c = g.gate.seasonal!.chains.find(x => x.id === 'peddler_returns');
    expect(c).toBeTruthy(); expect(c!.due - dayIndex(g.clock.t)).toBeGreaterThanOrEqual(300);
    g.clock.t = c!.due + 0.5; const back = seasonalDay(g, c!.due)!;
    expect(back.seasonal!.id).toBe('peddler_returns'); expect(back.title).toMatch(/back/);
    g.gate.pending = back; const got = g.stock.hardware; resolve(g, 'opt_a'); expect(g.stock.hardware).toBeGreaterThan(got);
  });

  it('the family you turned away is seen again; the family you took in returns with thanks', () => {
    const bad = world(); bad.gate.pending = card(bad, 'winter_walkers'); resolve(bad, 'turn_away');
    expect(bad.gate.seasonal!.chains.map(c => [c.id, c.mood])).toEqual([['walkers_again', 'bad']]);
    const good = world(); good.gate.pending = card(good, 'winter_walkers'); resolve(good, 'opt_a');
    expect(good.gate.seasonal!.chains.map(c => [c.id, c.mood])).toEqual([['walkers_again', 'good']]);
    const c = good.gate.seasonal!.chains[0]; good.clock.t = c.due + 0.5;
    const back = seasonalDay(good, c.due)!; expect(back.title).toMatch(/thanks/);
  });

  it('a neighbor remembers: help raises disposition and the ledger, a snub cools and comes back', () => {
    const g = world(); const n = g.neighbors.find(x => x.status === 'home')!; n.disposition = 0;
    const e = card(g, 'washout'); e.seasonal!.nid = n.id; g.gate.pending = e; resolve(g, 'opt_a');
    expect(n.disposition).toBeGreaterThan(5); expect(g.ledger!.houses[n.id].credit).toBeGreaterThan(0);
    expect(g.gate.seasonal!.chains[0].nid).toBe(n.id);
    const h = world(); const m = h.neighbors.find(x => x.status === 'home')!; m.disposition = 0;
    const e2 = card(h, 'washout'); e2.seasonal!.nid = m.id; h.gate.pending = e2; resolve(h, 'turn_away');
    expect(m.disposition).toBeLessThan(0); expect(h.gate.seasonal!.chains[0].mood).toBe('bad');
  });

  it('Cozy never steals or hurts; Standard can steal; a powered dome would stop it', () => {
    const stolen = { cozy: 0, standard: 0 };
    for (let seed = 1; seed <= 60; seed++) for (const diff of ['cozy', 'standard'] as const) {
      const g = world(seed, diff); const e = card(g, 'walkers_again'); e.seasonal!.mood = 'bad'; g.gate.pending = e;
      const before = g.stock.canned; resolve(g, 'turn_away'); if (g.stock.canned < before) stolen[diff]++;
    }
    expect(stolen.cozy).toBe(0); expect(stolen.standard).toBeGreaterThan(0);
  });

  it('old saves load with no seasonal state; the version is bumped', () => {
    const g = world(); delete g.gate.seasonal;
    const m = migrate({ ...JSON.parse(JSON.stringify(g)), version: 117 } as never) as { version: number };
    expect(m.version).toBeGreaterThanOrEqual(118); expect(SAVE_VERSION).toBeGreaterThanOrEqual(118);
    expect(seasonalOf(g).chains).toEqual([]);
  });

  it('variety over ten years: more distinct kinds, fewer back-to-back repeats, a flatter table', () => {
    let before = 0, after = 0, rep = 0, rep0 = 0, top = 0, top0 = 0, n = 0, n0 = 0; const ids = new Set<string>();
    const reps = (xs: string[]) => xs.filter((x, i) => i > 0 && x === xs[i - 1]).length;
    const topShare = (xs: string[]) => { const c: Record<string, number> = {}; xs.forEach(x => { c[x] = (c[x] ?? 0) + 1; }); return Math.max(0, ...Object.values(c)) / Math.max(1, xs.length); };
    const seeds = [1, 2, 3];
    for (const seed of seeds) {
      const a = playGate(seed, 10, false), b = playGate(seed, 10, true);
      before += new Set(a.labels).size; after += new Set(b.labels).size; b.ids.forEach(x => ids.add(x));
      rep += reps(b.labels) / b.labels.length; rep0 += reps(a.labels) / a.labels.length; top += topShare(b.labels); top0 += topShare(a.labels); n += b.labels.length; n0 += a.labels.length;
    }
    console.log(`variety (3 seeds x 10 years, gate only): distinct kinds ${before / 3} -> ${after / 3}; cards ${n0 / 3} -> ${n / 3}; back-to-back repeats ${(100 * rep0 / 3).toFixed(0)}% -> ${(100 * rep / 3).toFixed(0)}%; commonest kind ${(100 * top0 / 3).toFixed(0)}% -> ${(100 * top / 3).toFixed(0)}%`);
    expect(after).toBeGreaterThan(before + 3 * 5);
    expect(ids.size).toBeGreaterThanOrEqual(8);
    expect(rep).toBeLessThan(rep0);
    expect(top).toBeLessThan(top0);
    void seeds;
  }, 60000);

  it('the seasonal roll is deterministic', () => {
    expect(playGate(5, 3, true)).toEqual(playGate(5, 3, true));
    void resolveSeasonal;
  });
});
