import { describe, expect, it } from 'vitest';
import { cleanFinish, finishChoicesLine, finishWords, isFinishable, roofChoices, wallChoices, FINISHABLE } from './finishes';
import { newGame, type Structure } from './state';
import { FURNISH_SETS, SET_COMFORT_MAX, autoFurnish, furnishPoints, furnishProblem, installSet, removeSet, takesSets } from './furnishSets';
import { piecePoints, PIECES_MAX } from './comfortPieces';
import { comfortPoints, COMFORT_TOTAL_MAX } from './comfort';
import { KIT } from '../game/buildkit/kit';
import { BLUEPRINTS } from './blueprints';

const home = (g: ReturnType<typeof newGame>, kind = 'farmhouse', id = 'h1'): Structure => {
  const st: Structure = { id, kind, x: 10, z: 10, rot: 0, stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0 };
  g.structures.push(st);
  return st;
};

describe('finishes', () => {
  it('houses and wooden outbuildings take a look; the housing styles take the ones that suit them; a dome and a bunker do not', () => {
    for (const k of ['timber_cabin', 'farmhouse', 'barn', 'outhouse', 'cottage']) expect(isFinishable(k), k).toBe(true);
    for (const k of ['stone_house', 'lodge', 'lodge_plinth', 'lodge_solar', 'container_house']) expect(isFinishable(k), k).toBe(true);
    for (const k of ['adobe_house', 'timber_frame', 'workshop', 'metal_garage']) expect(isFinishable(k), k).toBe(false);
    expect(roofChoices('lodge_solar')).toEqual([]);       // the panels sit on its roof
    for (const k of Object.keys(FINISHABLE)) expect(KIT[k], k).toBeDefined();
  });

  it('a finish is cleaned against what the piece offers, and says itself in words', () => {
    expect(cleanFinish('timber_cabin', { wall: 'stucco', roof: 'sod' })).toEqual({ wall: 'stucco', roof: 'sod' });
    expect(cleanFinish('outhouse', { wall: 'stucco' })).toBeUndefined();   // sheds do not take render
    expect(cleanFinish('adobe_house', { wall: 'log' })).toBeUndefined();
    expect(cleanFinish('container_house', { wall: 'stucco', roof: 'sod' })).toEqual({ roof: 'sod' });   // paint and boards only: no render or logs on steel
    expect(cleanFinish('container_house', { wall: 'steel_navy', roof: 'asphalt' })).toEqual({ wall: 'steel_navy', roof: 'asphalt' });
    expect(cleanFinish('cottage', { wall: 'steel_navy' })).toBeUndefined();   // container paint is for containers
    expect(cleanFinish('lodge_solar', { roof: 'sod' })).toBeUndefined();
    expect(cleanFinish('barn', {})).toBeUndefined();
    expect(finishWords({ wall: 'stucco', roof: 'sod' })).toBe('Stucco, sod roof');
    expect(finishWords(undefined)).toBeNull();
    expect(wallChoices('cottage').length).toBe(7); expect(roofChoices('barn').length).toBe(4);
    expect(finishChoicesLine('cottage')).toMatch(/Finishes: walls in .*stucco.*sod/);
    expect(finishChoicesLine('adobe_house')).toBeNull();
    expect(finishChoicesLine('lodge_solar')).toMatch(/^Finishes: walls in /);   // (no roof clause: the panels sit on its roof)
  });
});

describe('furnishing sets', () => {
  it('a finished home takes a set for a bundle of lumber, once, and gives a nudge of comfort', () => {
    const g = newGame(5); const h = home(g);
    g.stock.lumber = 3;
    expect(takesSets('farmhouse')).toBe(true);
    const c0 = comfortPoints(g, false);
    expect(installSet(g, h.id, 'dining')).toBeNull();
    expect(g.stock.lumber).toBe(2);
    expect(h.furnish).toEqual(['dining']);
    expect(installSet(g, h.id, 'dining')).toMatch(/already/);
    expect(furnishPoints(g)).toBeCloseTo(0.1);
    expect(comfortPoints(g, false)).toBeGreaterThan(c0);
    removeSet(g, h.id, 'dining');
    expect(h.furnish).toBeUndefined();
    expect(furnishPoints(g)).toBe(0);
  });

  it('needs lumber, a finished house and floor; autofurnish fills what fits; comfort stays under its caps', () => {
    const g = newGame(5); const h = home(g); g.stock.lumber = 0;
    expect(furnishProblem(g, h, 'bedroom')).toMatch(/lumber/);
    const raw: Structure = { ...h, id: 'h2', stage: 0, finishedAt: null }; g.structures.push(raw); g.stock.lumber = 9;
    expect(furnishProblem(g, raw, 'bedroom')).toMatch(/finish/);
    expect(autoFurnish(g, h.id)).toBeGreaterThan(0);
    expect(furnishPoints(g)).toBeLessThanOrEqual(SET_COMFORT_MAX + 1e-9);
    expect(piecePoints(g, true)).toBeLessThanOrEqual(PIECES_MAX);
    expect(comfortPoints(g, true)).toBeLessThanOrEqual(COMFORT_TOTAL_MAX);
    expect(g.stock.lumber).toBeLessThan(9);
    // only a home takes sets
    const barn = home(g, 'barn', 'b1');
    expect(furnishProblem(g, barn, 'dining')).toMatch(/only a home/);
    expect(FURNISH_SETS.length).toBe(4);
  });

  it('a tiny home has no room for all four', () => {
    const g = newGame(5); const h = home(g, 'timber_cabin'); g.stock.lumber = 9;
    autoFurnish(g, h.id);
    expect(h.furnish!.length).toBeLessThan(4);
  });
});
