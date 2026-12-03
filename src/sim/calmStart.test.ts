import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { compoundBoard } from './compoundBoard';
import { calmStart, topChips } from './vitals';

const fresh = (): GameState => { const g = newGame(11); g.structures = []; g.perimeter = []; g.site = { ...g.site, gwDepth: 5 }; return g; };
const chips = (g: GameState) => topChips(g, compoundBoard(g));

describe('calm start', () => {
  it('before anything is built, the need chips are neutral; money keeps its own tone; a finished building ends it', () => {
    const g = fresh();
    expect(calmStart(g)).toBe(true);
    for (const c of chips(g)) if (c.id !== 'cash') expect(c.tone, c.id).toBe('good');
    g.money = -50;
    expect(chips(g).find(c => c.id === 'cash')!.tone).toBe('bad');
    const g2 = fresh(); const st = planStructure(g2, 'timber_cabin', 0, 0, 0)!; st.finishedAt = 0; st.stage = 99;
    expect(calmStart(g2)).toBe(false);
  });
  it('a coming disaster or a week of play is not calm', () => {
    const g = fresh(); g.clock.t += 8;
    expect(calmStart(g)).toBe(false);
    const g3 = fresh(); g3.disaster.phase = 'warning';
    expect(calmStart(g3)).toBe(false);
  });
});
