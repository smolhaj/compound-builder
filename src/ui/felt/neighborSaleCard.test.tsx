// @vitest-environment node
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { newGame, dayIndex } from '../../sim/state';
import { lifeOf } from '../../sim/neighborLife';
import { neighborSaleDay } from '../../sim/neighborSale';
import { useGameStore } from '../../store/gameStore';
import { NeighborSaleCard } from './NeighborSaleCard';

describe('the neighbor-sells-up card', () => {
  it('renders the offer with Buy, Decline and Not yet', () => {
    const g = newGame(5); g.money = 400_000; g.clock.t += 100;
    const p = g.land.parcels.find(q => q.name === 'the west forty')!, n = g.neighbors.find(x => x.id === p.owner)!;
    n.members = 3; n.status = 'home'; const l = lifeOf(g, n); l.farm = 'burned'; l.burnedDay = dayIndex(g.clock.t) - 5;
    for (let i = 0; i < 4000 && !g.neighborSale?.card; i++) { g.clock.t += 1; neighborSaleDay(g); }
    useGameStore.setState({ game: g }); Object.assign(useGameStore.getInitialState(), { game: g });   // (server rendering reads the initial state)
    const html = renderToStaticMarkup(<NeighborSaleCard />);
    if (process.env.NS_HTML) writeFileSync(process.env.NS_HTML, `<!doctype html><body style="margin:0;background:#4a5a40;font-family:system-ui,sans-serif">${html}</body>`);
    expect(html).toContain('A neighbor is selling up');
    expect(html).toContain('Buy the place');
    expect(html).toContain('Decline');
    expect(html).toContain('Not yet');
    expect(html).not.toMatch(/\bkm\b|\bkg\b|hectare/);
  });
});
