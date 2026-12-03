// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FirstMonthBar, HomeEtaLine } from './FirstMonthBar';
import { useGameStore } from '../../store/gameStore';
import { newGame } from '../../sim/state';
import { planStructure } from '../../sim/construction';
import { emptyStock } from '../../sim/materials';
import { placeOrder } from '../../sim/economy';
import { structureNeedLines } from '../../sim/structureNeed';

const setup = (order: boolean) => {
  const g = newGame(5); g.structures = []; g.perimeter = []; g.orders = []; g.crews = []; g.stock = emptyStock(); g.money = 400_000;
  const h = planStructure(g, 'timber_cabin', 0, 0, 0); h.permit = 'review'; h.permitAt = g.clock.t + 13;
  if (order) placeOrder(g, structureNeedLines(g, h));
  Object.assign(useGameStore.getInitialState(), { game: g });
};

describe('the first-month bar', () => {
  it('shows no ETA until the house is ordered, then the date and the day count', () => {
    setup(false);
    expect(renderToStaticMarkup(<HomeEtaLine />)).not.toContain('Your house is ready');
    setup(true);
    expect(renderToStaticMarkup(<HomeEtaLine />)).toMatch(/Your house is ready about [A-Z][a-z]{2} \d{1,2} \(\d+ days\)/);
  });
  it('offers Fix the basics with its total, and the card can leave the ETA to the line above', () => {
    setup(true);
    const html = renderToStaticMarkup(<FirstMonthBar />);
    expect(html).toContain('data-testid="fix-basics"'); expect(html).toMatch(/Fix the basics \(\$[\d,]+\)/);
    expect(html).toContain('data-testid="home-eta"');
    expect(renderToStaticMarkup(<FirstMonthBar eta={false} />)).not.toContain('data-testid="home-eta"');
  });
});
