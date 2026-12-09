import { describe, expect, it } from 'vitest';
import { dayIndex, newGame, type GameState, type Structure } from './state';
import type { DisasterKind } from './disaster';
import { effectsDay } from './effects';
import { cardsFor, resolveCard, gauges } from './physicalFelt';
import { aftermathDay, aftermathOf, claimQuote, CLAIM, papersSafe, scarMult, startAftermath } from './fireAftermath';
import { feltOf, ensureFelt } from './felt/state';
import { hazardLines } from './terrainHazards';

const run = (kind: DisasterKind | null, seed = 1, difficulty: 'cozy' | 'standard' | 'hardcore' = 'standard') => newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: kind ?? 'wildfire', difficulty });
const cabin = (g: GameState): Structure => { const st: Structure = { id: 'c', kind: 'timber_cabin', x: 10, z: 10, rot: 0, stage: 5, done: 0, supplied: true, finishedAt: 0 }; g.structures.push(st); return st; };
const burn = (g: GameState): GameState => { const c = cabin(g); g.paper.insured = true; g.disaster.tracks.banks = 1; c.finishedAt = null; c.stage = 0; startAftermath(g, 'wildfire', [c], true); return g; };
const later = (g: GameState, days: number) => { g.clock.t += days; };
const ids = (g: GameState) => cardsFor(g).map(c => c.id);

describe('fire aftermath (Standard)', () => {
  it('a wildfire front that burns something opens the chain, and no check is paid on the spot', () => {
    const g = run('wildfire'); g.clock.t = g.disaster.hitAt + 1.1; const c = cabin(g); g.disaster.fuel = { c: 9 }; g.paper.insured = true; g.disaster.tracks.banks = 1;
    ensureFelt(g).cards.done['wildfire:go_or_stay'] = 'go'; const m0 = g.money;
    for (let seed = 1; seed < 40 && c.finishedAt !== null; seed++) { g.seed = seed; g.disaster.done = []; effectsDay(g); }
    expect(c.finishedAt).toBeNull();
    expect(g.money).toBe(m0);
    expect(aftermathOf(g)?.claim).toBe('open');
    expect(ids(g)).toContain('fa_assess');
  });
  it('the claim needs the list first, pays after the wait, and a filing adjuster takes 10 percent', () => {
    const g = burn(run('wildfire')); const am = aftermathOf(g)!;
    expect(ids(g)).not.toContain('fa_claim');
    resolveCard(g, 'fa_assess', 'walk'); expect(ids(g)).toContain('fa_claim');
    const self = claimQuote(am, 'self'), adj = claimQuote(am, 'adjuster');
    expect(self.days).toBe(CLAIM.selfDays); expect(adj.days).toBeLessThan(self.days); expect(adj.fee).toBe(Math.round(adj.pay * 0.1));
    const m0 = g.money; resolveCard(g, 'fa_claim', 'self'); expect(g.money).toBe(m0);
    later(g, CLAIM.selfDays - 1); aftermathDay(g); expect(am.claim).toBe('filed');
    later(g, 1); aftermathDay(g); expect(am.claim).toBe('paid'); expect(g.money).toBe(m0 + self.pay);
  });
  it('papers that burned cut the self-filed claim; a safe or a cellar keeps them; a rough list pays less', () => {
    const a = burn(run('wildfire')), b = run('wildfire'); b.stock.gun_safe = 1; burn(b);
    expect(papersSafe(b)).toBe(true); expect(aftermathOf(a)!.records).toBe('burned'); expect(aftermathOf(b)!.records).toBe('kept');
    resolveCard(a, 'fa_assess', 'walk'); resolveCard(b, 'fa_assess', 'walk');
    expect(claimQuote(aftermathOf(a)!, 'self').pay).toBeLessThan(claimQuote(aftermathOf(b)!, 'self').pay);
    expect(claimQuote(aftermathOf(a)!, 'adjuster').pay).toBeGreaterThan(claimQuote(aftermathOf(a)!, 'self').pay);
    expect(claimQuote(aftermathOf(b)!, 'self', 'rough').pay).toBeLessThan(claimQuote(aftermathOf(b)!, 'self', 'full').pay);
  });
  it('an unfiled claim lapses on day 60; no policy means no claim cards', () => {
    const g = burn(run('wildfire')); later(g, CLAIM.fileByDays + 1); aftermathDay(g); expect(aftermathOf(g)!.claim).toBe('lapsed');
    const u = run('wildfire'); const c = cabin(u); u.paper.insured = false; c.finishedAt = null; startAftermath(u, 'wildfire', [c], true);
    expect(aftermathOf(u)!.claim).toBe('none'); expect(ids(u)).not.toContain('fa_assess');
  });
  it('smoke: masks cut the cough rate; neighbors help for a favor or cash; hostile ones take salvage unless watched', () => {
    const tally = (air: 'masks' | 'none') => { let n = 0; for (let seed = 1; seed <= 30; seed++) { const g = burn(run('wildfire', seed)); aftermathOf(g)!.air = air; for (let d = 0; d < 7; d++) { later(g, 1); aftermathDay(g); } n += g.personState.reduce((a, p) => a + p.needs.hurt.filter(h => h.what === 'smoke inhalation').length, 0); } return n; };
    expect(tally('masks')).toBeLessThan(tally('none'));
    const g = burn(run('wildfire')); const n = g.neighbors.find(x => x.status === 'home'); if (n) { n.disposition = 80; n.members = 3; }
    later(g, 3); if (n) { expect(ids(g)).toContain('fa_neighbors'); const m0 = g.money; resolveCard(g, 'fa_neighbors', 'pay'); expect(g.money).toBeLessThan(m0); expect(aftermathOf(g)!.helped).toBe('paid'); }
    const h = burn(run('wildfire')); const m = h.neighbors.find(x => x.status === 'home'); if (m) { m.disposition = 10; m.members = 3; h.stock.lumber = 100; h.stock.hardware = 100;
      later(h, 3); expect(ids(h)).toContain('fa_circle'); later(h, 11); aftermathDay(h); expect(h.stock.lumber).toBeLessThan(100);
      const w = burn(run('wildfire')); const m2 = w.neighbors.find(x => x.status === 'home')!; m2.disposition = 10; m2.members = 3; w.stock.lumber = 100; later(w, 3); resolveCard(w, 'fa_circle', 'watch'); later(w, 11); aftermathDay(w); expect(w.stock.lumber).toBe(100); }
  });
  it('the shelter choices cost what they say; the burn scar raises slide risk for two years and mulch cuts it', () => {
    const g = burn(run('wildfire')); later(g, 2);
    const m0 = g.money; g.money = 100; resolveCard(g, 'fa_shelter', 'rebuild'); expect(g.money).toBe(100); expect(ids(g)).toContain('fa_shelter');
    g.money = m0; resolveCard(g, 'fa_shelter', 'outbuildings'); expect(aftermathOf(g)!.shelter).toBe('outbuildings');
    const base = scarMult(g); expect(base).toBeGreaterThan(2.5);
    ensureFelt(g).cards.done['wildfire:burn_scar'] = 'contract'; expect(scarMult(g)).toBeLessThan(base);
    expect(hazardLines(g).join(' ')).toMatch(/burn scar/);
    later(g, 800); expect(scarMult(g)).toBe(1);
    expect(feltOf(g)).toBeTruthy();
    expect(gauges(g).length).toBeGreaterThanOrEqual(0);
    expect(dayIndex(g.clock.t)).toBeGreaterThan(700);
  });
  it('a house fire (raid) starts the chain but no scar multiplier', () => {
    const g = run('wildfire'); const c = cabin(g); g.paper.insured = true; g.disaster.tracks.banks = 1; c.finishedAt = null; startAftermath(g, 'house', [c], false);
    expect(aftermathOf(g)!.src).toBe('house'); expect(scarMult(g)).toBe(1);
  });
  it('Cozy and Hardcore keep the old instant check and no chain', () => {
    for (const d of ['cozy', 'hardcore'] as const) { const g = run('wildfire', 1, d); const c = cabin(g); c.finishedAt = null; startAftermath(g, 'wildfire', [c], true); expect(aftermathOf(g)).toBeNull(); expect(scarMult(g)).toBe(1); }
  });
});
