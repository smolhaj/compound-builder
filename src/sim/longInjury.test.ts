import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { whatToDo } from './whatToDo';
import { longMendLine } from './longInjury';

const mended = () => {
  const g = newGame(3); g.clock.t = 200;
  g.personState[0].needs.hurt.push({ what: 'broken hip', sev: 40, med: { kind: 'fracture', day: 100, care: 'set', bone: 'hip', set: 'good' } });
  return g;
};

describe('a long mend is a calm line, not a red blocker', () => {
  it('shows a calm Mending row instead of the red hurt alarm', () => {
    const g = mended();
    expect(longMendLine(g)).toMatch(/^Mending: .*\(broken hip\)/);
    const rows = whatToDo(g).rows;
    expect(rows.map(r => r.id)).not.toContain('alarm:hurt');
    const m = rows.find(r => r.id === 'next:mending');
    expect(m?.tone).toBe('info');
  });
  it('is still red when the injury is new, unset, severe, or the patient is weak', () => {
    const fresh = mended(); fresh.personState[0].needs.hurt[0].med!.day = 195;
    expect(longMendLine(fresh)).toBeNull();
    const unset = mended(); delete unset.personState[0].needs.hurt[0].med!.set;
    expect(longMendLine(unset)).toBeNull();
    const weak = mended(); weak.personState[0].needs.health = 30;
    expect(longMendLine(weak)).toBeNull();
    const cut = mended(); cut.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 });
    expect(longMendLine(cut)).toBeNull();
    expect(whatToDo(cut).rows.map(r => r.id)).toContain('alarm:hurt');
  });
});
