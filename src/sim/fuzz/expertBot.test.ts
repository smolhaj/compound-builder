import { describe, expect, it } from 'vitest';
import { newGame } from '../state';
import { establishedDay, establishedMet, foundedProgress } from '../founded';
import { MAX_GUARDS } from '../guards';
import { UPGRADE_NEXT } from '../perimeter';
import { fastForwardTo, guardTarget, housingWanted, raidStance, wallTarget, welcomeStance } from './expertBot';

const g = () => newGame(11);
const enc = (stances: string[], temper?: string) => ({ stances, kind: 'gang', temper }) as never;

describe('expert bot: stance', () => {
  it('stands when the odds hold, and does not hide from a fight it wins', () => {
    expect(raidStance(g(), enc(['hide', 'parley', 'defend', 'trade']), { win: 0.9, loseSomeone: 0.1 }, 0.2)).toBe('defend');
    expect(raidStance(g(), enc(['hide', 'defend']), { win: 0.65, loseSomeone: 0.3 }, 0.9)).toBe('defend');
  });
  it('talks to a crew that talks, hides only when it would likely not be found, and fights when hiding would fail', () => {
    expect(raidStance(g(), enc(['hide', 'parley', 'defend']), { win: 0.2, loseSomeone: 0.8 }, 0.3)).toBe('parley');
    expect(raidStance(g(), enc(['hide', 'parley', 'defend'], 'savage'), { win: 0.2, loseSomeone: 0.8 }, 0.3)).toBe('hide');
    expect(raidStance(g(), enc(['hide', 'defend'], 'savage'), { win: 0.5, loseSomeone: 0.5 }, 0.8)).toBe('defend');
    expect(raidStance(g(), enc(['hide', 'warn']), undefined, undefined)).toBe('hide');
  });
});

describe('expert bot: welcome and ladder', () => {
  it('takes people in while the table can be fed, else a trial or no', () => {
    expect(welcomeStance({ stances: ['take_in', 'trial', 'turn_away'], kind: 'arrival' } as never, true)).toBe('take_in');
    expect(welcomeStance({ stances: ['take_in', 'trial', 'turn_away'], kind: 'arrival' } as never, false)).toBe('turn_away');
  });
  it('raises the wall tier and the guard count with wave pressure, never lowers them, and every tier is on the upgrade chain', () => {
    let wi = -1, gi = -1;
    const order = ['chain_link', 'wrought_iron', 'iron_barbed', 'steel_wall'];
    for (let w = 0; w <= 12; w++) {
      const t = order.indexOf(wallTarget(w)), n = guardTarget(w);
      expect(t).toBeGreaterThanOrEqual(wi); expect(n).toBeGreaterThanOrEqual(gi); expect(n).toBeLessThanOrEqual(MAX_GUARDS);
      wi = t; gi = n;
    }
    for (const k of order.slice(0, -1)) expect(UPGRADE_NEXT[k as keyof typeof UPGRADE_NEXT]).toBeDefined();
    expect(guardTarget(0)).toBe(0);
  });
});

describe('fastForwardTo (QA helper)', () => {
  it('makes a game Established-eligible, counted by the daily hook, and is idempotent', () => {
    const s = g();
    expect(establishedMet(s)).toBe(false);
    const skipped = fastForwardTo(s, 'established');
    expect(skipped).toBeGreaterThan(4000);
    expect(establishedMet(s)).toBe(true);
    expect(fastForwardTo(s, 'established')).toBe(0);
    // (the engine calls establishedDay at midnight; a full step would let the new game's empty fields reset the fed streak, so call the day hook as the engine does)
    expect(establishedDay(s)).toMatch(/established/);
    expect(s.lineage.established).toBeTruthy();
  });
  it('can also stand a game at the Founded test', () => {
    const s = g();
    fastForwardTo(s, 'founded');
    expect(foundedProgress(s).tests.filter(x => !x.ok).map(x => x.label)).not.toContain('Years on the place');
    expect(foundedProgress(s).selfFedDays).toBeGreaterThanOrEqual(365);
  });
});

describe('expert bot: housing for the next party', () => {
  const home = () => {
    const s = newGame(11);
    s.structures.push({ id: 'h1', kind: 'timber_cabin', x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
    s.stock.canned = 400; s.stock.staples = 120; s.money = 400_000;
    return s;
  };
  it('stakes a cabin when the beds are full, the place is fed and the cash is there', () => {
    expect(housingWanted(home())).toBe('timber_cabin');
  });
  it('waits when beds are free, food is short, cash is short, a home is already going up, or the place is big', () => {
    const roomy = home(); roomy.structures.push({ id: 'h2', kind: 'log_house', x: 5, z: 5, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 } as never);
    expect(housingWanted(roomy)).toBeNull();
    const hungry = home(); hungry.stock.canned = 0; hungry.stock.staples = 0;
    expect(housingWanted(hungry)).toBeNull();
    const poor = home(); poor.money = 5_000;
    expect(housingWanted(poor)).toBeNull();
    const building = home(); building.structures.push({ id: 'h3', kind: 'timber_cabin', x: 9, z: 9, rot: 0, stage: 1, done: 0, supplied: false, finishedAt: null } as never);
    expect(housingWanted(building)).toBeNull();
    expect(housingWanted(home(), { maxHeads: 2 })).toBeNull();
  });
});
