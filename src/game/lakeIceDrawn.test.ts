import { describe, expect, it } from 'vitest';
import { lakeIceDrawn } from './lakeIceDrawn';

describe('lake ice drawn', () => {
  it('a summer view never shows a frozen lake, whatever the clock says', () => {
    expect(lakeIceDrawn(1, 0)).toBe(0);
    expect(lakeIceDrawn(0.32, 0.01)).toBe(0);
  });
  it('a winter view follows the sim: open, skim or hard ice', () => {
    for (const v of [0, 0.32, 1]) expect(lakeIceDrawn(v, 1)).toBe(v);
  });
});
