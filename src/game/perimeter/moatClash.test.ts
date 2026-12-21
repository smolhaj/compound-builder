import { describe, expect, it } from 'vitest';
import { MOAT_BANK, moatClashProblem, moatStructureClash } from './moatClash';
import { KIT, footprint } from '../buildkit/kit';
import type { Pt } from '../../sim/perimeter';

const tower = { id: 't1', kind: 'watchtower_flood', x: 0, z: 0, rot: 0 };
describe('the moat tool skirts structures that stand', () => {
  it('knows the tower kit piece', () => expect(KIT.watchtower_flood).toBeTruthy());
  const f = footprint(KIT.watchtower_flood, 0, 0, 0, false);
  it('refuses a line through the tower and one that grazes it inside the bank, names it', () => {
    expect(moatStructureClash([tower], [[-10, 0], [10, 0]])?.id).toBe('t1');
    const near: Pt[] = [[f.x1 + MOAT_BANK * 0.5, -10], [f.x1 + MOAT_BANK * 0.5, 10]];
    expect(moatClashProblem([tower], near)).toMatch(/flood the/);
  });
  it('lets a line past with the bank clear, and any line with no structure', () => {
    const far: Pt[] = [[f.x1 + MOAT_BANK + 0.3, -10], [f.x1 + MOAT_BANK + 0.3, 10]];
    expect(moatStructureClash([tower], far)).toBeNull();
    expect(moatStructureClash([], [[-10, 0], [10, 0]])).toBeNull();
    expect(moatStructureClash([tower], [[0, 0]])).toBeNull();
  });
});
