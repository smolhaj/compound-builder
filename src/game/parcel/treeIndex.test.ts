import { describe, expect, it } from 'vitest';
import type { ParcelTree } from './parcelTrees';
import { TreeIndex } from './treeIndex';

const t = (id: number): ParcelTree => ({ id, x: id, y: 0, z: 0, kind: 'broad', scale: 1 }) as unknown as ParcelTree;

describe('the trees by id', () => {
  it('answers for a drawn tree without planning the rest, and for one marked on a higher tier by planning it once', () => {
    let plans = 0;
    const ix = new TreeIndex([t(1), t(4)], () => { plans++; return [1, 2, 3, 4].map(t); });
    expect(ix.get(4)?.x).toBe(4); expect(plans).toBe(0);
    expect(ix.get(3)?.x).toBe(3); expect(ix.get(9)).toBeUndefined(); expect(ix.get(8)).toBeUndefined(); expect(plans).toBe(1);
    expect([...ix.entries()].map(([id]) => id)).toEqual([1, 2, 3, 4]);
  });
  it('without a fuller plan the drawn trees are all there is', () => {
    const ix = new TreeIndex([t(5)]); expect(ix.get(6)).toBeUndefined(); expect([...ix.entries()]).toHaveLength(1);
  });
});
