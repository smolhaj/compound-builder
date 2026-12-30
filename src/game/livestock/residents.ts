/**
 * The animals that belong to a building: the barnyard's cows, goats and pigs, the flock of the sheep barn and its paddock, the coop's hens. They used to be boxes
 * and balls baked into the building's mesh; now each is an instance of the same modeled, animated animal the herd is drawn with (LivestockRenderer), at the same
 * place. They stand for head the herd has beyond the eight of a kind drawn walking about, never for more: no animal is shown twice. Presentation only: no sim, no
 * counts. Pure (tested).
 */
import type { StockKind } from './livestockPlan';

export interface Resident {
  kind: StockKind;
  /** Coat (index into the model's breeds). */
  breed: number;
  rooster?: boolean;
  /** In the building's frame (x across the front, z out of the front, y above the pad), facing `rot` (0: out of the front). */
  x: number; z: number; y: number; rot: number;
  /** Behind walls: only worth drawing from close by. */
  indoor?: boolean;
}
export interface PlacedResident extends Resident { key: string; wx: number; wy: number; wz: number; wrot: number }

const hash = (a: number, b = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
/** The barnyard (2.0 by 1.5 u): three stalled in the loafing shed at the back, the rest in the yard. */
const BARNYARD: readonly Resident[] = [
  { kind: 'cow', breed: 2, x: -0.66, z: -0.52, y: 0.045, rot: 0.08 },            // (a Jersey; the straw is deep, the hooves stand in it)
  { kind: 'cow', breed: 0, x: 0.2, z: -0.44, y: 0.045, rot: -0.06 },
  { kind: 'goat', breed: 0, x: 0.56, z: -0.52, y: 0.045, rot: 0.15 },
  { kind: 'goat', breed: 2, x: 0.75, z: -0.5, y: 0.045, rot: -0.2 },
  ...[0, 1, 2].map((k): Resident => ({ kind: 'goat', breed: k === 1 ? 2 : k, x: -0.72 + k * 0.27, z: 0.05 + 0.08 * hash(k, 1), y: 0.004, rot: hash(k, 2) * 6 })),
  { kind: 'pig', breed: 0, x: 0.62, z: -0.11, y: 0.004, rot: 1.17 },
  { kind: 'pig', breed: 1, x: 0.34, z: 0.06, y: 0.004, rot: -2.03 },
  { kind: 'cow', breed: 0, x: 0.0, z: 0.4, y: 0.004, rot: 1.37 },
];
/** The sheep barn (1.5 by 2.0 u, the paddock in front of it): three in the pens, ten scattered over the paddock. */
const SHEEP_IN: readonly Resident[] = [
  { kind: 'sheep', breed: 0, x: -0.3, z: -0.27, y: 0.042, rot: 0.2, indoor: true }, { kind: 'sheep', breed: 1, x: 0.3, z: -0.2, y: 0.042, rot: 2.9, indoor: true },
  { kind: 'sheep', breed: 0, x: -0.32, z: 0.14, y: 0.042, rot: 0.3, indoor: true },
];
const FLOCK: readonly Resident[] = ([[0.147, 1.647, 4.994], [-0.565, 1.462, 5.924], [-0.037, 1.315, 3.415], [0.141, 1.235, 0.011], [0.446, 1.29, 1.353], [0.554, 1.511, 4.257], [-0.221, 1.472, 4.425],
  [-0.387, 1.202, 0.935], [0.301, 1.496, 0.84], [-0.385, 1.628, 4.113]] as const).map(([x, z, rot], k): Resident => ({ kind: 'sheep', breed: hash(k, 5) < 0.72 ? 0 : 1 + Math.floor(hash(k, 6) * 2), x, z, y: 0.004, rot }));
/** The coop and its run (1 by 1 u): six in the run, two up on the roosts. */
const HENS: readonly Resident[] = [
  ...([[-0.32, 0.13, 0.4, 0], [0.05, 0.2, 2.2, 1], [0.28, 0.05, -1.2, 2], [-0.1, 0.32, 3.4, 0], [0.27, 0.4, 1.0, 1], [-0.36, 0.27, -0.6, 2]] as const).map(([x, z, rot, breed]): Resident => ({ kind: 'hen', breed, x, z, y: 0.004, rot })),
  { kind: 'hen', breed: 1, x: -0.1, z: -0.33, y: 0.207, rot: 0.1, indoor: true }, { kind: 'hen', breed: 2, x: 0, z: -0.3, y: 0.257, rot: -0.1, indoor: true },
];
const SHEEP_IN_FLOCK: readonly Resident[] = [...SHEEP_IN, ...FLOCK];
const NONE: readonly Resident[] = [];

/** The places animals are drawn at in a finished building of this kind (as many are filled as the herd has head to spare: livestockPlan `spareHead`). */
export function residentsOf(kind: string): readonly Resident[] {
  if (kind === 'barnyard') return BARNYARD;
  if (kind === 'sheep_barn') return SHEEP_IN_FLOCK;
  return kind === 'chicken_coop' ? HENS : NONE;
}

/** The same, standing in the world: the building at (x, y, z), turned by `rot` rad. */
export function placeResidents(id: string, kind: string, x: number, y: number, z: number, rot: number): PlacedResident[] {
  const c = Math.cos(rot), s = Math.sin(rot);
  return residentsOf(kind).map((r, i) => ({ ...r, key: `${id}:${i}`, wx: x + r.x * c + r.z * s, wy: y + r.y, wz: z - r.x * s + r.z * c, wrot: r.rot + rot }));
}
