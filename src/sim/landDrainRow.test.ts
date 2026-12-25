/** The cut-slope row of the What-to-do card: its button plans the channel, and it takes its turn like any other calm row when it is ignored. */
import { describe, expect, it } from 'vitest';
import { makeLotSite, siteLot } from './lotListing';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';
import { planRun, runFinished } from './perimeter';
import { undrained } from './drainage';
import { whatToDo } from './whatToDo';
import { CARD_AGE_DAYS, noteCard, rotateAged } from './cardAge';

/** Year three on a hillside, a finished cottage and two barns cut into the slope. */
function hillside(): GameState {
  for (let seed = 1; seed < 60; seed++) {
    const g = newGame(7); g.site = { ...makeLotSite({ kind: 'hillside', relief: 11, elevM: 1800, seed }), creek: false };
    g.structures = []; g.clock.t = 1100; g.stock.staples = 3000; g.stock.meds = 3;
    const lot = siteLot(g.site)!, h = g.site.home;
    for (let x = h.x0 + 6; x < h.x1 - 6 && g.structures.length < 3; x += 12) for (let z = h.z0 + 6; z < h.z1 - 6 && g.structures.length < 3; z += 12) {
      if (Math.hypot(lot.field.h(x + 1, z) - lot.field.h(x - 1, z), lot.field.h(x, z + 1) - lot.field.h(x, z - 1)) / 2 < 0.16) continue;
      const kind = g.structures.length ? 'barn' : 'cottage', st = planStructure(g, kind, x, z, 0); st.stage = BLUEPRINTS[kind].stages.length; st.finishedAt = 1000;
    }
    if (undrained(g).length === 3) return g;
  }
  throw new Error('no steep hillside found');
}
const all = (g: GameState) => whatToDo(g, { goalsClosed: 'dismissed' });

describe('cut slopes with no drainage', () => {
  it('one tap plans a channel above the steepest; when it is dug the next one comes up', () => {
    const g = hillside(); let left = undrained(g).length;
    // (straight from the row, wherever it ranks today)
    const rowOf = () => { const w = all(g); expect(w.offered).toContain('next:land_drain'); return w.rows.find(r => r.id === 'next:land_drain'); };
    for (let n = 0; n < 6 && left > 0; n++) {
      let r = rowOf(); for (let k = 0; !r && k < 12; k++) { g.clock.t += CARD_AGE_DAYS / 2; const w = all(g); noteCard(g, w.rows, w.offered ?? []); r = w.rows.find(q => q.id === 'next:land_drain'); }
      const a = r!.act!; expect(a.label).toMatch(/^Plan a drainage channel/); expect(a.act.type).toBe('drain');
      if (a.act.type !== 'drain') return;
      planRun(g, 'drain_channel', [a.act.a, a.act.b], []);
      const run = g.perimeter[g.perimeter.length - 1];
      expect(all(g).offered).not.toContain('next:land_drain');   // one is being dug: nothing to press
      run.finishedAt = g.clock.t; expect(runFinished(run)).toBe(true);
      const now = undrained(g).length; expect(now).toBeLessThan(left); left = now;
    }
    expect(left).toBe(0);
  });
  it('ignored, it goes behind the fresh rows after two months', () => {
    const g = hillside(), drain = { id: 'next:land_drain', kind: 'next', tone: 'info' }, other = { id: 'next:oven', kind: 'next', tone: 'info' };
    noteCard(g, [drain], [drain.id, other.id]);
    expect(rotateAged(g, [drain, other])[0].id).toBe(drain.id);
    g.clock.t += CARD_AGE_DAYS;
    expect(rotateAged(g, [drain, other])[0].id).toBe(other.id);
  });
});
