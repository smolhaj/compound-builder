import { describe, expect, it } from 'vitest';
import { newGame, type GameState } from './state';
import { planStructure } from './construction';
import { compoundBoard } from './compoundBoard';
import { calmStart, topChips, barChips, settingUp } from './vitals';
import { triggerDisaster } from './disaster';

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
  it('day one reads Getting set up with a plain tooltip, water says No water yet, numbers unchanged', () => {
    const g = fresh();
    expect(settingUp(g)).toBe(true);
    const bar = barChips(chips(g)), th = bar.find(c => c.id === 'threat')!;
    expect(th.full).toBe('Getting set up'); expect(th.tone).toBe('good'); expect(th.lines.join(' ')).toMatch(/nothing of yours is built yet/i);
    expect(th.lines.join(' ')).toMatch(/score is out of 100/);
    const w = bar.find(c => c.id === 'water')!; expect(w.full).toBe('No water yet'); expect(w.tone).toBe('good');
  });
  it('after the first day (or the first stake) the real defense readout shows, still neutral until the week ends', () => {
    const g = fresh(); g.clock.t += 1.2;
    expect(settingUp(g)).toBe(false); expect(calmStart(g)).toBe(true);
    const th = barChips(chips(g)).find(c => c.id === 'threat')!;
    expect(th.full).toMatch(/Exposed \d+/); expect(th.tone).toBe('good');
    const g2 = fresh(); planStructure(g2, 'timber_cabin', 0, 0, 0);
    expect(settingUp(g2)).toBe(false);
  });
  it('a real threat is red at once, even on day one', () => {
    const g = fresh(); triggerDisaster(g.disaster, g.clock.t, 'grid_down', g.seed, 10); g.clock.t = g.disaster.warnAt + 0.5;
    expect(settingUp(g)).toBe(false);
    const th = barChips(chips(g)).find(c => c.id === 'threat')!;
    expect(th.tone).not.toBe('good'); expect(th.full).not.toBe('Getting set up');
  });
  it('what came with the land (a pre-built well or shed) does not end the calm start', () => {
    const g = fresh(); const st = planStructure(g, 'timber_cabin', 0, 0, 0); st.finishedAt = 0; st.stage = 99; st.pre = true;
    expect(calmStart(g)).toBe(true); expect(settingUp(g)).toBe(true);
    for (const c of chips(g)) if (c.id !== 'cash') expect(c.tone, c.id).toBe('good');
  });
});
