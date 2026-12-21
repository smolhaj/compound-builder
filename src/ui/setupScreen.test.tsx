// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { newGame, NEW_GAME_START } from '../sim/state';
import { SetupScreen } from './SetupScreen';

describe('New Game charter', () => {
  it('step 1 renders with the region step', () => {
    const html = renderToStaticMarkup(<SetupScreen />);
    expect(html).toContain('1. Region');
  });
  it('the wizard defaults (mode surprise, standard) give the same new game for the same inputs', () => {
    const a = newGame(7, NEW_GAME_START.doy, NEW_GAME_START.year, { difficulty: 'standard', mode: 'surprise', grid: true });
    const b = newGame(7, NEW_GAME_START.doy, NEW_GAME_START.year, { difficulty: 'standard', mode: 'surprise', grid: true });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
