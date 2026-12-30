// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { newGame, type GameState } from '../../sim/state';
import { addFood } from '../../sim/pantry';
import { answerNotice, answerStop, fairDay, fairDayOf, fairStep, NOTICE_DAYS } from '../../sim/countyFair';
import { feltCardPending } from '../../sim/felt/state';
import { useGameStore } from '../../store/gameStore';
import { FairCard } from './FairCard';
import { FairSection } from '../FairSection';

const show = (g: GameState) => { useGameStore.setState({ game: g }); Object.assign(useGameStore.getInitialState(), { game: g }); return renderToStaticMarkup(<FairCard />); };
describe('the county fair cards', () => {
  it('notice, afternoon and evening: each holds the clock and says what it costs', () => {
    const g = newGame(5, 105, 2027); g.money = 9000; g.clock.t = fairDayOf(0, 105) - NOTICE_DAYS; g.gate.pending = null; addFood(g, 'home_canned', 4); g.stock.goat = 3;
    fairDay(g); expect(feltCardPending(g)).toBe(true);
    let html = show(g);
    for (const t of ['The county fair', 'A jar of preserves', 'A milk doe', 'To beat: the ', 'Who keeps the place', 'eyes from 6 to 6', 'on the day', 'Stay home this year', 'The clock waits for you']) expect(html).toContain(t);
    expect(answerNotice(g, { go: true, entries: ['jar', 'goat'], stay: 1 })).toBeNull(); expect(feltCardPending(g)).toBe(false);
    expect(renderToStaticMarkup(<FairSection game={g} />)).toContain('Change the sheet');
    g.clock.t = g.fair!.at!; fairDay(g); g.clock.t += 0.25; fairStep(g); expect(feltCardPending(g)).toBe(true);
    html = show(g); expect(html).toContain('Set up a table and sell'); expect(html).toContain('Costs nothing');
    answerStop(g, 'news'); g.clock.t += 0.3; fairStep(g); html = show(g);
    expect(html).toContain('Home from the fair'); expect(html).toContain('The judge gave it'); expect(html).toContain('gate and fees $');
    expect(html).not.toMatch(/\bkm\b|\bkg\b|undefined|NaN/);
  });
});
