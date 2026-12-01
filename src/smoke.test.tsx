// @vitest-environment node
/**
 * The fast smoke suite (`npm run test:smoke`, well under two minutes): the things that must work for the game to boot at all.
 * It runs this file plus src/manual/manual.test.ts (the Field Guide is fresh and every good, piece and disaster is described)
 * and src/sim/unitsLint.test.ts (no metric unit reaches the player). Nothing here steps more than a week of game time.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { newGame, SAVE_VERSION } from './sim/state';
import { step } from './sim/engine';
import { exportJson, importJson, migrate, SaveVersionError } from './sim/save/migrations';
import { useGameStore } from './store/gameStore';
import { PeopleSection } from './ui/PeoplePanel';

describe('smoke: save load and migrate', () => {
  it('round-trips the current version through JSON and refuses saves from the future', () => {
    const g = step(newGame(7), 1);
    const back = importJson(exportJson(g));
    expect(back).toEqual(g);
    expect(back.version).toBe(SAVE_VERSION);
    expect(() => migrate({ ...newGame(1), version: SAVE_VERSION + 1 })).toThrow(SaveVersionError);
  });

  it('migrates a version 1 save up to the current version and it still runs', () => {
    const v1 = structuredClone(newGame(3)) as unknown as Record<string, unknown>;
    v1.version = 1;
    delete v1.forestry; delete v1.heat;
    delete (v1.stock as Record<string, number>).firewood;
    const g = migrate(v1);
    expect(g.version).toBe(SAVE_VERSION);
    expect(() => step(g, 1)).not.toThrow();
  });
});

describe('smoke: one sim week', () => {
  it('steps a new game a week with sane numbers and without touching its input', () => {
    const g0 = newGame(11);
    const before = JSON.stringify(g0);
    const g = step(g0, 7);
    expect(JSON.stringify(g0)).toBe(before);
    expect(g.clock.t).toBeGreaterThan(g0.clock.t + 6);
    expect(Number.isFinite(g.money)).toBe(true);
    expect(g.people.length).toBe(g0.people.length);
    for (const ps of g.personState) for (const v of [ps.needs.health, ps.needs.hunger]) expect(Number.isFinite(v)).toBe(true);
    expect(step(newGame(11), 7)).toEqual(g);   // seeded: same game, same week
  });
});

describe('smoke: UI mount', () => {
  it('renders the people panel for a fresh household', () => {
    Object.assign(useGameStore.getInitialState(), { game: newGame(11), tool: null, selected: null });
    const html = renderToStaticMarkup(<PeopleSection />);
    expect(html.length).toBeGreaterThan(200);
    expect(html).toContain('Take a rest day');
  });
});
