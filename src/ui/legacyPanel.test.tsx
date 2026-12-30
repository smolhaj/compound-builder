import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useGameStore } from '../store/gameStore';
import { newGame, type GameState } from '../sim/state';
import { planStructure } from '../sim/construction';
import { answerWork, LEGACY, payStage, workOf } from '../sim/legacyWorks';
import { LegacyWorksView } from './LegacyPanel';

const place = (): GameState => {
  const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'medium', kind: 'grid_down' });
  g.clock.t = 13 * 365 + 40; g.money = 2_000_000; g.disaster.hitAt = 20 * 365; g.disaster.warnAt = 20 * 365 - 60; g.lineage.established = { day: 4400, year: 12 }; g.stock.staples = 5000;
  for (const kind of ['timber_cabin', 'well_drilled']) g.structures.push({ id: kind, kind, x: 30, z: 30, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
  return g;
};
const html = (g: GameState) => renderToStaticMarkup(<LegacyWorksView g={{ ...useGameStore.getState(), game: g }} />);

describe('Years > Works', () => {
  it('a young place sees the three works, their prices and why not yet', () => {
    const g = place(); delete g.lineage.established; const h = html(g);
    for (const k of ['Stone chapel', 'County library', 'Hilltop observatory', '$290,000', '$380,000', '$420,000']) expect(h).toContain(k);
    expect(h.match(/Not yet: opens once the place is Established/g)).toHaveLength(3); expect(h).not.toContain('Pay the masons');
  });
  it('an open place can choose the ground; a work under way shows its stages, its question and the priced button', () => {
    const g = place(); expect(html(g).match(/Choose the ground/g)).toHaveLength(3);
    const st = planStructure(g, 'stone_chapel', 40, 40, 0); let h = html(g);
    expect(h).toContain('Which stone?'); expect(h).toContain('Pay the masons $10,000'); expect(h).toContain('one great work at a time');
    answerWork(g, st.id, { q: 'stone', a: 'local' }); payStage(g, st.id); h = html(g);
    expect(h).not.toContain('Pay the masons'); expect(h).toContain('day 0 of 25'); expect(h).toContain('$36,000');   // (rubble off the place: a fifth less on the footing)
    st.stage = 4; h = html(g); expect(h).toContain('Whose names'); expect(h).toContain('open to?');
  });
  it('a finished one shows its name, its stone and what it gives', () => {
    const g = place(), st = planStructure(g, 'observatory', 40, 40, 0), w = workOf(g, st.id)!; st.stage = 5; st.finishedAt = 1;
    Object.assign(w, { stone: 'cut', names: 'founders', door: 'county', paid: 5, spent: 420_000, done: { day: 5000, year: 2041, by: 'June Hale' } });
    const h = html(g); expect(h).toContain('Observatory'); expect(h).toContain('June Hale'); expect(h).toContain(`+${LEGACY.observatory.warning} warning`); expect(h).toContain('open to the county');
  });
});
