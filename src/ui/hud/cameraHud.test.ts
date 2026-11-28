import { describe, expect, it } from 'vitest';
import { FOLDED, cameraHint, cameraHudMove, goalChipOnly, type HudView } from './cameraHud';

const busy: HudView = { drawer: 'projects', viewOpen: true, hudHidden: false, shopOpen: true, boardOpen: false };

describe('the HUD in the Walk, Fly and Tour cameras', () => {
  it.each(['walk', 'fly', 'cinematic'] as const)('entering %s folds every panel and remembers what was up', mode => {
    const m = cameraHudMove('diorama', mode, busy, null);
    expect(m.apply).toEqual(FOLDED);
    expect(m.apply!.drawer).toBeNull(); expect(m.apply!.viewOpen).toBe(false); expect(m.apply!.shopOpen).toBe(false);
    expect(m.saved).toEqual(busy);
  });
  it('leaving restores the panels exactly, whatever H did in between', () => {
    const entered = cameraHudMove('diorama', 'walk', busy, null);
    const peeked: HudView = { ...FOLDED, hudHidden: false, drawer: 'family' };   // H brought the panels back and a drawer was opened
    const back = cameraHudMove('walk', 'diorama', peeked, entered.saved);
    expect(back.apply).toEqual(busy);
    expect(back.saved).toBeNull();
  });
  it('switching between cameras keeps the first snapshot and touches nothing', () => {
    const entered = cameraHudMove('diorama', 'walk', busy, null);
    const sw = cameraHudMove('walk', 'fly', FOLDED, entered.saved);
    expect(sw.apply).toBeNull(); expect(sw.saved).toEqual(busy);
    expect(cameraHudMove('fly', 'diorama', FOLDED, sw.saved).apply).toEqual(busy);
  });
  it('a panels-hidden Diorama stays hidden after a round trip', () => {
    const hid: HudView = { ...busy, drawer: null, viewOpen: false, shopOpen: false, hudHidden: true };
    const e = cameraHudMove('diorama', 'cinematic', hid, null);
    expect(cameraHudMove('cinematic', 'diorama', FOLDED, e.saved).apply).toEqual(hid);
  });
  it('leaving with nothing saved changes nothing', () => {
    expect(cameraHudMove('walk', 'diorama', FOLDED, null).apply).toBeNull();
  });
  it('the hint names H and Esc in every camera, and says which way H goes', () => {
    for (const m of ['walk', 'fly', 'cinematic'] as const) {
      expect(cameraHint(m, true)).toMatch(/H shows the panels/); expect(cameraHint(m, false)).toMatch(/H hides the panels/);
      expect(cameraHint(m, true)).toMatch(/Esc to leave/);
    }
  });
  it('the goal card is a chip only in a camera with the panels folded', () => {
    expect(goalChipOnly('walk', true)).toBe(true); expect(goalChipOnly('walk', false)).toBe(false); expect(goalChipOnly('diorama', true)).toBe(false);
  });
});
