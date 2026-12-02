import { bullets, table } from '../md';
import { APPETITE, BASE_VALUE, CHAINS, DAY_CAP, GOOD_NAME, MAX_ROUTES, RECIPES, RECIPE_ORDER, SELLABLE } from '../../sim/tradeChains';
import { NEIGHBOR_BLURB, type NeighborKind } from '../../sim/encounters';

/** Trade and production: the chains, what sells, what each kind of household buys, and how a standing order works. */
export function tradeChainsText(): string {
  const chains = CHAINS.map(c => `**${c.name}.** ${c.blurb}`);
  const rec = table(['Step', 'Chain', 'Needs', 'Makes', 'Hours'], RECIPE_ORDER.map(id => { const r = RECIPES[id]; return [r.name, CHAINS.find(c => c.id === r.chain)!.name, r.in, r.out, String(r.hours)]; }));
  const goods = table(['Good', 'Unit', 'Base value'], SELLABLE.map(g => [g, GOOD_NAME[g].unit, `$${BASE_VALUE[g]}`]));
  const kinds = (Object.keys(APPETITE) as NeighborKind[]).map(k => `**${k.replace('_', ' ')}** (${NEIGHBOR_BLURB[k].split('.')[0].toLowerCase()}): ${APPETITE[k].map(g => GOOD_NAME[g].many).join(', ')}`);
  return [
    bullets(chains), rec, goods,
    bullets([
      'The price of a good is its base value moved by the region (a short, cold season wants wool), the calendar (flour with the hungry gap and the harvest, wool and candles with winter, lumber with the building season) and, once the shops are shut, scarcity. Hover a price in **Sell and buy** to see what moved it. A household pays 85% to 95% of the quote, more as it likes you, and sells to you at 105% to 115%.',
      `Nothing runs by itself: each step is a button, at most ${DAY_CAP} runs a day, and it adds to the matching chore backlog (it will not start while that chore is nearly full).`,
      `**Standing orders** (at most ${MAX_ROUTES}): so much of one good to one named household every week, two weeks or month, paid in cash while money works and in the household's spare goods after. A household can spare only about $2.40 a head a day, so a load is capped by that (a dear good sells now and then, not every run): standing orders are a supplement, not a living. A household you owe, or one with a grudge, is late more often; it tries again the next day. Three no-shows in a row, or three short loads, drop the order (Cozy never drops one). A short load costs a little goodwill. A hostile household is not dealing at all.`,
      "**Buying** this week's spare good from a household for cash is one a week per household.",
    ]),
    'What each kind of household will buy:', bullets(kinds),
  ].join('\n\n');
}
