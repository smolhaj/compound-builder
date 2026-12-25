import { describe, expect, it } from 'vitest';
import { captionForPoses, crewPosture, type Posture } from './captionPose';
import { styleCaption } from './raiderKinds';

const FLAT = 'Two men lie flat at the edge of the field. One has a pair of binoculars.';
describe('captions follow the poses in the picture', () => {
  it('keeps a line that is true', () => {
    expect(captionForPoses(FLAT, ['flat', 'flat'])).toBe(FLAT);
    const ditch = 'Two men lie in the ditch along the far fence, close enough to count the windows.';
    expect(captionForPoses(ditch, ['flat', 'flat'])).toBe(ditch);
    expect(captionForPoses('Torches on the county road.', ['standing'])).toBe('Torches on the county road.');
  });
  it('changes the verb when they are drawn another way, and says neither when they differ', () => {
    expect(captionForPoses(FLAT, ['low', 'low'])).toMatch(/^Two men crouch at the edge/);
    expect(captionForPoses(FLAT, ['standing', 'standing'])).toMatch(/^Two men stand at the edge/);
    expect(captionForPoses(FLAT, ['flat', 'standing'])).toMatch(/^Two men wait at the edge/);
    expect(captionForPoses('Two men at the edge of the field, crouched, looking at the line.', ['standing', 'low'])).toBe('Two men at the edge of the field, looking at the line.');
    expect(captionForPoses('They stand at the gate, looking at the house.', ['low', 'low', 'low'])).toBe('They crouch at the gate, looking at the house.');
  });
  it('ignores the hurt, and leaves the line alone when nobody is drawn yet', () => {
    expect(captionForPoses(FLAT, ['down', 'flat'])).toBe(FLAT);
    expect(captionForPoses(FLAT, null)).toBe(FLAT); expect(captionForPoses(FLAT, [])).toBe(FLAT);
    expect(crewPosture(['flat', 'low'])).toBeNull();
  });
  it('no scout line says a posture the pictures do not have', () => {
    const all: Posture[][] = [['flat', 'flat'], ['low', 'low'], ['standing', 'standing'], ['flat', 'standing']];
    for (const night of [true, false]) for (let sd = 0; sd < 60; sd++) for (const crew of all) {
      const raw = styleCaption('scouts', 'probing', 'lead', night, sd); if (!raw) continue;
      const l = captionForPoses(raw, crew), p = crewPosture(crew);
      if (/\blie\b|flat on/.test(l)) expect(p, l).toBe('flat');
      if (/crouch/.test(l)) expect(p, l).toBe('low');
      if (/\bstand\b/.test(l)) expect(p, l).toBe('standing');
    }
  });
});
