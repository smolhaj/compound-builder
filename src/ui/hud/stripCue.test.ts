import { describe, expect, it } from 'vitest';
import { stripCue, stripStep } from './stripCue';

describe('stripCue', () => {
  it('a strip that fits shows no cue', () => { expect(stripCue(0, 300, 300)).toEqual({ left: false, right: false }); expect(stripCue(0, 300, 301)).toEqual({ left: false, right: false }); });
  it('at the start only the right edge has more', () => { expect(stripCue(0, 152, 380)).toEqual({ left: false, right: true }); });
  it('in the middle both edges do', () => { expect(stripCue(100, 152, 380)).toEqual({ left: true, right: true }); });
  it('at the end only the left edge does', () => { expect(stripCue(228, 152, 380)).toEqual({ left: true, right: false }); expect(stripCue(227.4, 152, 380).right).toBe(false); });
  it('a click steps three quarters of the width, never less than a button', () => { expect(stripStep(152)).toBe(114); expect(stripStep(20)).toBe(36); });
});
