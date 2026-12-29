/**
 * A wildfire from the red flag to the last ember, as the card tells it (ring166, the hands-on pass): what the card names while the fire is at the door, that it goes when the front has
 * passed, that no yearly advice card pops up in the middle of it, and what open water on the place does for a family that stays.
 */
import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { CLASSIC, HOME_RECT } from './site';
import { planStructure } from './construction';
import { BLUEPRINTS } from './blueprints';
import { triggerDisaster } from './disaster';
import { activeChain, feltChain } from './felt/goalLib';
import { ensureFelt } from './felt/state';
import { cardsFor } from './felt/cards';
import { feltSpec } from './felt/registry';
import { fireWaterAt, farmPond } from './farmPond';
import { fireOdds, gauges, pondPoints, resolveCard } from './physicalFelt';
import { fireMult } from './fireResponse';
import { survivalDay, survivalOf } from './survivalCards';
import { effectsDay } from './effects';

const fire = (days: number, seed = 3, pond = true): GameState => {
  const g = newGame(seed, 105, 2027, { site: { ...CLASSIC, id: 'p', region: 'ozarks', home: HOME_RECT[40], creek: false, layout: { facing: 'E', ...(pond ? { pond: 'yes' } : {}) } } as GameState['site'], difficulty: 'standard' });
  triggerDisaster(g.disaster, 0, 'wildfire', g.seed, 5); g.disaster.difficulty = 'standard'; g.clock.t = g.disaster.hitAt + days; g.disaster.phase = days < 0 ? 'warning' : days < 3 ? 'impact' : 'survival';
  const p = farmPond(g), st = planStructure(g, 'timber_cabin', p ? p.x + p.r + 2 : 20, p ? p.z : 20, 0); st.stage = BLUEPRINTS.timber_cabin.stages.length; st.finishedAt = 0; g.disaster.fuel = { [st.id]: 9 };
  return g;
};
const titles = (g: GameState) => (feltChain(g)?.goals ?? []).map(x => x.title).join(' / ');

describe('the card in a wildfire', () => {
  it('before it comes: the firebreak, and a paid or raked line counts as one', () => {
    const g = fire(-2); expect(feltChain(g)!.current!.id).toBe('wildfire:firebreak');
    g.money = 5000; resolveCard(g, 'w_break', 'dozer');
    expect(feltChain({ ...g })!.current!.id).not.toBe('wildfire:firebreak');
  });
  it('at the door: the stand, the hoses and the way out, no digging and no cistern', () => {
    const g = fire(1.2), t = titles(g); expect(t).not.toMatch(/firebreak|cistern|Hold water/i); expect(t).toMatch(/stay|go/i); expect(t).toMatch(/hoses/i);
    ensureFelt(g).cards.done['wildfire:go_or_stay'] = 'stay'; const a = feltChain({ ...g })!.current!; expect(a.id).toBe('wildfire:hoses'); expect(a.act).toBeTruthy();
    ensureFelt(g).cards.done['wildfire:go_or_stay'] = 'go'; expect(feltChain({ ...g })!.current!.id).toBe('wildfire:bugout');
  });
  it('once the front has passed the chain goes away', () => {
    const g = fire(3.2); g.disaster.done = ['fire_front']; expect(activeChain(g)).toBeNull();
  });
  it('the yearly small-family card waits until the first two weeks are over', () => {
    const g = fire(1.2); while (g.people.filter(p => !p.kid).length > 2) { const i = g.people.findIndex((p, k) => !p.kid && k > 0); g.people.splice(i, 1); g.personState.splice(i, 1); }
    survivalDay(g); expect(survivalOf(g)?.card).toBeUndefined();
    g.clock.t = g.disaster.hitAt + 20.2; g.disaster.phase = 'survival'; survivalDay(g); expect(survivalOf(g)?.card?.kind).toBe('small');
  });
});

describe('the pond in a wildfire', () => {
  it('fills the tubs: staying costs no drinking water where there is open water or a full tank, and two jugs where there is neither', () => {
    const stay = cardsFor('wildfire', feltSpec('wildfire')).find(c => c.id === 'wildfire:go_or_stay')!.options.find(o => o.id === 'stay')!;
    const wet = fire(1.2), dry = fire(1.2, 3, false); wet.stock.water_jugs = dry.stock.water_jugs = 0; wet.utilities.storedL = dry.utilities.storedL = 0;
    expect(farmPond(wet)).toBeTruthy(); expect(stay.cost!(wet).stock?.water_jugs ?? 0).toBe(0); expect(stay.cost!(dry).stock?.water_jugs).toBe(2);
    dry.utilities.storedL = 5000; expect(stay.cost!(dry).stock?.water_jugs ?? 0).toBe(0);
  });
  it('the player is told what it is worth, and it is what the odds use', () => {
    const g = fire(-1), h = g.structures.at(-1)!, w = fireWaterAt(g, [h.x, h.z]); expect(w).toBeGreaterThan(0);
    const pts = pondPoints(g); expect(pts).toBeGreaterThan(0);
    expect(fireMult(g, true, 'stay', 2, w)).toBeCloseTo(fireMult(g, true, 'stay', 2, 0) * (1 - 0.1 * w), 9);
    expect(gauges(g).join(' ')).toMatch(/pond/); expect(fireOdds(g).byStance.stay).toBeLessThanOrEqual(fireOdds(g).byStance.go);
    expect(gauges(fire(-1, 3, false)).join(' ')).not.toMatch(/pond/);
  });
  it('and told afterwards that the hoses drew on it, only when they stayed', () => {
    const say = (s: 'stay' | 'go') => { const g = fire(1.2); ensureFelt(g).cards.done['wildfire:go_or_stay'] = s; return effectsDay(g).join(' '); };
    expect(say('stay')).toMatch(/pond/); expect(say('go')).not.toMatch(/pond/);
  });
});
