/**
 * Shrubs (sage, willow clumps, understory) keep off tree trunks: a clump is not planted where a trunk would stand inside it.
 * Pure (collide-18); `HomesteadWorld._plantShrubs` builds one index per plant.
 */
export interface TrunkAt { x: number; z: number; scale: number }

/** Trunk radius of a parcel tree (units), the figure `HomesteadWorld` uses for its trunk cells. */
export const trunkRadius = (scale: number): number => 0.07 * scale + 0.03;

/** A shrub of scale `s` has a body of about 0.6 u per scale (the same radius `lowCover` uses), kept this far (plus the trunk) from every trunk. */
export const SHRUB_BODY = 0.6;

const CELL = 2;

/** A lookup: `clear(x, z, s)` is true when a shrub of scale `s` at (x, z) touches no trunk. */
export function trunkIndex(trees: readonly TrunkAt[]): (x: number, z: number, s: number) => boolean {
  const cells = new Map<number, TrunkAt[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  for (const t of trees) {
    const k = key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(t);
  }
  return (x, z, s) => {
    const reach = SHRUB_BODY * s + trunkRadius(2.5);
    const i0 = Math.floor((x - reach) / CELL), i1 = Math.floor((x + reach) / CELL), j0 = Math.floor((z - reach) / CELL), j1 = Math.floor((z + reach) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = cells.get(key(i, j));
      if (l) for (const t of l) if (Math.hypot(t.x - x, t.z - z) < SHRUB_BODY * s + trunkRadius(t.scale)) return false;
    }
    return true;
  };
}
