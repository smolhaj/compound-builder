/** The cross-section of a dome link's walkway tube (world units, 1 u about 20 ft; one tube for the run in `perimeterGeometry` and for the airlock module that mates to it in `fx/DomeLinks`). */
const M = 1 / 6;
export type WalkTier = 'earthen' | 'geodesic' | 'glass' | 'arcology';
export function walkTube(tier: WalkTier): { /** Inside width, clear height of the cladding, and the floor's height off the ground. */ iw: number; H: number; FLH: number; /** Outer width (both ribs and panels) and outer height (ground to the roof rib). */ outerW: number; outerH: number } {
  const big = tier === 'arcology', H = (big ? 3.4 : 2.9) * M, iw = (big ? 2.7 : 2.3) * M, FLH = 0.5 * M, hw2 = iw / 2 + 0.07 * M;
  return { iw, H, FLH, outerW: 2 * hw2 + 0.08 * M, outerH: FLH + H + 0.1 * M };
}
/** The atlas of the lit walkway's lining (`link_lining` in buildkit/materials), one bay long: the floor in the lower share of v, the wall above it. */
export const LINING_FLOOR_V = 0.34, LINING_WALL_V = 0.36;
