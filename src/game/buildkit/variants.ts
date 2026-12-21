/**
 * Kit variants (look only): two homesteads should not look alike. A building's variant is picked from its id (the seed
 * `buildLayers` already gets: a hash of the placed id and the parcel) and the region, so it is stable between rebuilds, save
 * and load, and the same for everyone. Nothing here touches the sim: price, hours, cover, heat and fire are the kind's own.
 *
 * What varies: roof pitch, eave and gable overhang, eave style (plain, rafter tails, brackets), dormers, a barn cupola, a gable
 * vent, porch posts and railings, a door hood, window muntins / shutters / heads / flower boxes, the chimney's body, cap and
 * material, and the cladding, roof, trim and door palettes by region and by the era the kind belongs to (an old farmhouse in
 * clapboard and brick, a postwar house in vinyl and shingle, a cabin in boards and metal).
 *
 * Pure (no THREE): the geometry is in variantGeo.ts, applied by shell.ts `buildGabled`.
 */
import type { KitMaterialId } from './materials';
import type { RegionId } from '../../sim/regions';

export type PorchPost = 'square' | 'chamfer' | 'turned' | 'log';
export type PorchRail = 'picket' | 'cross' | 'rail';
export type EaveStyle = 'plain' | 'tails' | 'brackets';
export type DormerStyle = 'none' | 'gable' | 'shed';
export type Muntins = 'four' | 'six' | 'plain' | 'tall';
export type WindowHead = 'flat' | 'pediment';
export type ChimneyBody = 'straight' | 'shouldered' | 'slim';
export type ChimneyCap = 'crown' | 'hood' | 'pots';
export type PipeCap = 'cone' | 'hat' | 'cowl';
export type GableVent = 'none' | 'louver' | 'round';

export interface KitLook {
  /** Multipliers on the spec's rise, eave and gable overhang. */
  pitch: number; eave: number; gableOver: number;
  /** Replacement cladding / roof / trim (null: keep the kind's own, as when the player chose a finish). */
  wall: KitMaterialId | null; roof: KitMaterialId | null; trim: KitMaterialId; door: KitMaterialId;
  eaveStyle: EaveStyle; dormer: DormerStyle; cupola: boolean; gableVent: GableVent; doorHood: boolean;
  porchPost: PorchPost; rail: PorchRail;
  muntins: Muntins; head: WindowHead; shutters: boolean; windowBox: boolean;
  chimneyMat: KitMaterialId; chimneyBody: ChimneyBody; chimneyCap: ChimneyCap; pipeCap: PipeCap;
}

/** Era of a kind: how old its style reads. */
type Era = 'rustic' | 'old' | 'mid' | 'new';

interface KindDef { era: Era; /** the cladding this kind may swap (a log house keeps its logs) */ swap: boolean; pitch: [number, number]; eave: [number, number]; dormer: number; cupola: number; shutters: number; box: number; hood: number; vent: number; /** the roof's rise leaves room for a dormer */ dormerOk: boolean }

/** The kinds that vary: the houses and the wooden outbuildings that already take a finish. */
const KINDS: Record<string, KindDef> = {
  timber_cabin: { era: 'rustic', swap: true, pitch: [1.0, 1.14], eave: [0.9, 1.5], dormer: 0.0, cupola: 0, shutters: 0.3, box: 0.25, hood: 0.3, vent: 0.0, dormerOk: false },
  log_house: { era: 'rustic', swap: false, pitch: [0.95, 1.18], eave: [0.9, 1.6], dormer: 0.0, cupola: 0, shutters: 0.2, box: 0.2, hood: 0.4, vent: 0.0, dormerOk: false },
  farmhouse: { era: 'old', swap: true, pitch: [0.95, 1.3], eave: [0.8, 1.6], dormer: 0.6, cupola: 0, shutters: 0.55, box: 0.45, hood: 0.35, vent: 0.7, dormerOk: true },
  cottage: { era: 'mid', swap: true, pitch: [1.0, 1.5], eave: [0.8, 1.8], dormer: 0.0, cupola: 0, shutters: 0.5, box: 0.55, hood: 0.5, vent: 0.5, dormerOk: false },
  guest_house: { era: 'mid', swap: true, pitch: [1.0, 1.5], eave: [0.8, 1.8], dormer: 0.0, cupola: 0, shutters: 0.4, box: 0.5, hood: 0.5, vent: 0.4, dormerOk: false },
  moms_house: { era: 'new', swap: true, pitch: [0.9, 1.35], eave: [0.8, 1.4], dormer: 0.0, cupola: 0, shutters: 0.25, box: 0.35, hood: 0.35, vent: 0.3, dormerOk: false },
  barn: { era: 'old', swap: true, pitch: [0.88, 1.12], eave: [0.8, 1.5], dormer: 0, cupola: 0.7, shutters: 0, box: 0, hood: 0, vent: 0.6, dormerOk: false },
  sheep_barn: { era: 'old', swap: true, pitch: [0.9, 1.3], eave: [0.8, 1.6], dormer: 0, cupola: 0.5, shutters: 0, box: 0, hood: 0, vent: 0.5, dormerOk: false },
  chicken_coop: { era: 'rustic', swap: true, pitch: [0.9, 1.5], eave: [0.8, 1.8], dormer: 0, cupola: 0, shutters: 0.2, box: 0.1, hood: 0.4, vent: 0.7, dormerOk: false },
  outhouse: { era: 'rustic', swap: true, pitch: [0.9, 1.7], eave: [0.8, 1.8], dormer: 0, cupola: 0, shutters: 0, box: 0, hood: 0.3, vent: 0.5, dormerOk: false },
  workshop: { era: 'rustic', swap: true, pitch: [0.85, 1.4], eave: [0.8, 1.8], dormer: 0, cupola: 0.25, shutters: 0, box: 0, hood: 0.5, vent: 0.6, dormerOk: false },
};

/** Does this kind vary at all? */
export const looksVary = (kind: string): boolean => kind in KINDS;

interface Palette {
  /** Cladding by era (lap family): the first of each list is the region's most common. */
  walls: Record<Era, KitMaterialId[]>;
  roofs: KitMaterialId[];
  trims: KitMaterialId[];
  doors: KitMaterialId[];
  chimneys: KitMaterialId[];
  /** Region bias on pitch (snow country is steeper, desert flatter) and eave depth. */
  pitch: number; eave: number;
  /** Extra odds of a dormer. */
  dormer: number;
}

const P = (p: Partial<Palette> & Pick<Palette, 'walls'>): Palette => ({ roofs: ['metal_roof', 'shingle', 'metal_roof_grey'], trims: ['trim', 'trim_dark', 'trim_green'], doors: ['door', 'paint_red', 'paint_green'], chimneys: ['fieldstone', 'brick'], pitch: 1, eave: 1, dormer: 0, ...p });

const PALETTES: Record<RegionId, Palette> = {
  mountain_west: P({ walls: { rustic: ['timber_lap', 'board_batten', 'lap_grey'], old: ['lap_white', 'timber_lap', 'lap_red'], mid: ['timber_lap', 'lap_sage', 'lap_white'], new: ['vinyl', 'lap_grey', 'timber_lap'] }, roofs: ['metal_roof', 'metal_roof_green', 'metal_roof_grey', 'shingle'], trims: ['trim', 'trim_dark', 'trim_green'], chimneys: ['fieldstone', 'fieldstone', 'brick'], pitch: 1.1, eave: 1.1 }),
  appalachia: P({ walls: { rustic: ['board_batten', 'timber_lap', 'lap_grey'], old: ['lap_white', 'timber_lap', 'lap_butter'], mid: ['lap_white', 'lap_sage', 'timber_lap'], new: ['vinyl', 'lap_white', 'lap_blue'] }, roofs: ['metal_roof', 'metal_roof_grey', 'shingle'], trims: ['trim', 'trim_green', 'trim_dark'], chimneys: ['fieldstone', 'brick', 'fieldstone'], pitch: 1.05, dormer: 0.15 }),
  desert: P({ walls: { rustic: ['timber_lap', 'lap_butter', 'board_batten'], old: ['stucco', 'lap_butter', 'lap_white'], mid: ['stucco', 'lap_butter', 'plaster'], new: ['stucco', 'vinyl', 'lap_butter'] }, roofs: ['metal_roof', 'metal_roof_grey', 'metal_roof_red'], trims: ['trim', 'trim_blue', 'trim_dark'], doors: ['door', 'paint_green', 'door_blue'], chimneys: ['stucco', 'fieldstone', 'brick'], pitch: 0.9, eave: 1.35 }),
  north_woods: P({ walls: { rustic: ['board_batten', 'lap_red', 'timber_lap'], old: ['lap_red', 'lap_white', 'timber_lap'], mid: ['timber_lap', 'lap_red', 'lap_sage'], new: ['vinyl', 'lap_grey', 'timber_lap'] }, roofs: ['metal_roof', 'metal_roof_green', 'shingle', 'metal_roof_red'], trims: ['trim', 'trim_dark', 'trim_green'], chimneys: ['fieldstone', 'fieldstone', 'brick'], pitch: 1.18, eave: 0.95, dormer: 0.1 }),
  plains: P({ walls: { rustic: ['board_batten', 'lap_grey', 'timber_lap'], old: ['lap_white', 'lap_red', 'lap_butter'], mid: ['lap_white', 'lap_butter', 'vinyl'], new: ['vinyl', 'lap_white', 'lap_grey'] }, roofs: ['metal_roof', 'shingle', 'metal_roof_grey', 'metal_roof_red'], trims: ['trim', 'trim_red', 'trim_dark'], chimneys: ['brick', 'fieldstone', 'brick'], pitch: 0.95, eave: 1.1 }),
  pnw: P({ walls: { rustic: ['board_batten', 'timber_lap', 'lap_sage'], old: ['lap_sage', 'lap_white', 'timber_lap'], mid: ['lap_sage', 'lap_blue', 'timber_lap'], new: ['vinyl', 'lap_grey', 'lap_sage'] }, roofs: ['shake', 'metal_roof_green', 'shingle', 'metal_roof'], trims: ['trim', 'trim_green', 'trim_dark'], doors: ['door', 'paint_green', 'paint_red'], chimneys: ['fieldstone', 'brick'], pitch: 1.15, eave: 1.25, dormer: 0.12 }),
  upper_midwest: P({ walls: { rustic: ['board_batten', 'timber_lap', 'lap_red'], old: ['lap_white', 'lap_red', 'lap_butter'], mid: ['lap_white', 'lap_blue', 'lap_butter'], new: ['vinyl', 'lap_white', 'lap_grey'] }, roofs: ['shingle', 'metal_roof', 'metal_roof_grey'], trims: ['trim', 'trim_red', 'trim_green'], chimneys: ['brick', 'fieldstone'], pitch: 1.12, dormer: 0.1 }),
  new_england: P({ walls: { rustic: ['board_batten', 'timber_lap', 'lap_grey'], old: ['lap_white', 'lap_red', 'lap_butter', 'timber_lap'], mid: ['lap_white', 'lap_blue', 'lap_sage'], new: ['vinyl', 'lap_white', 'lap_blue'] }, roofs: ['shake', 'shingle', 'shingle', 'metal_roof'], trims: ['trim', 'trim_dark', 'trim_green'], doors: ['door', 'paint_red', 'paint_green', 'door_blue'], chimneys: ['brick', 'brick', 'fieldstone'], pitch: 1.15, eave: 0.8, dormer: 0.25 }),
  ozarks: P({ walls: { rustic: ['board_batten', 'timber_lap', 'lap_grey'], old: ['lap_white', 'timber_lap', 'lap_sage'], mid: ['lap_sage', 'lap_white', 'timber_lap'], new: ['vinyl', 'lap_white', 'timber_lap'] }, roofs: ['metal_roof', 'metal_roof_grey', 'metal_roof_red', 'shingle'], trims: ['trim', 'trim_dark', 'trim_green'], chimneys: ['fieldstone', 'fieldstone', 'brick'], pitch: 1.0, eave: 1.3 }),
  hill_country: P({ walls: { rustic: ['timber_lap', 'board_batten', 'lap_butter'], old: ['lap_butter', 'lap_white', 'timber_lap'], mid: ['stucco', 'lap_butter', 'lap_white'], new: ['stucco', 'vinyl', 'lap_butter'] }, roofs: ['metal_roof', 'metal_roof_grey', 'metal_roof_red'], trims: ['trim', 'trim_blue', 'trim_dark'], doors: ['door', 'door_blue', 'paint_green'], chimneys: ['fieldstone', 'stucco', 'fieldstone'], pitch: 0.92, eave: 1.35 }),
  rust_belt: P({ walls: { rustic: ['board_batten', 'lap_grey', 'timber_lap'], old: ['lap_white', 'lap_grey', 'lap_blue'], mid: ['vinyl', 'lap_white', 'lap_grey'], new: ['vinyl', 'lap_grey', 'lap_white'] }, roofs: ['shingle', 'metal_roof_grey', 'shingle'], trims: ['trim', 'trim_dark', 'trim_blue'], chimneys: ['brick', 'brick', 'fieldstone'], pitch: 1.0, eave: 0.85 }),
};

/** Stable 0-1 values from a seed and a salt (no Math.random: a rebuilt house keeps its look). */
function h01(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 2654435761) ^ Math.imul(salt + 1, 40503)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489917) >>> 0; h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const pick = <T,>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];
const lerp = (a: [number, number], r: number): number => a[0] + (a[1] - a[0]) * r;

/**
 * The variant of one building, or null for a kind that does not vary. `seed` is the builder's seed (a hash of the placed id and
 * the parcel), `region` the place's region (absent: the Mountain West, the game's first region).
 */
export function kitLook(kind: string, seed: number, region: RegionId | undefined): KitLook | null {
  const k = KINDS[kind];
  if (!k) return null;
  const pal = PALETTES[region ?? 'mountain_west'] ?? PALETTES.mountain_west;
  const r = (n: number): number => h01(seed, n);
  const era = k.era;
  const barn = k.cupola > 0 || kind === 'barn';
  // the cladding follows the region and the era; a brighter-painted house is a farm house or a cottage, not a cabin
  const wall = k.swap ? pick(pal.walls[era], r(1)) : null;
  const trim0 = era === 'rustic' && !barn ? pick(['trim', 'trim', 'trim_dark', 'trim_green'] as const, r(2)) : pick(pal.trims, r(2));
  // (green trim on a sage wall vanishes into a green lot: cream instead)
  const trim = wall === 'lap_sage' && trim0 === 'trim_green' ? 'trim' : trim0;
  const dormerOdds = k.dormerOk ? Math.min(0.85, k.dormer + pal.dormer) : 0;
  const dormer: DormerStyle = r(3) < dormerOdds ? (r(4) < 0.65 ? 'gable' : 'shed') : 'none';
  const posts: PorchPost[] = era === 'rustic' ? ['log', 'square', 'chamfer'] : era === 'old' ? ['turned', 'chamfer', 'square'] : era === 'mid' ? ['chamfer', 'square', 'turned'] : ['square', 'square', 'chamfer'];
  const rails: PorchRail[] = era === 'rustic' ? ['rail', 'cross', 'picket'] : era === 'old' ? ['picket', 'picket', 'cross'] : ['picket', 'rail', 'cross'];
  const eaves: EaveStyle[] = era === 'rustic' ? ['tails', 'tails', 'plain'] : era === 'old' ? ['brackets', 'plain', 'tails'] : era === 'mid' ? ['tails', 'brackets', 'plain'] : ['plain', 'plain', 'tails'];
  const muntins: Muntins[] = era === 'new' ? ['plain', 'four', 'six'] : era === 'old' ? ['six', 'tall', 'four'] : ['four', 'six', 'tall'];
  const stone = pal.chimneys;
  return {
    pitch: lerp(k.pitch, r(5)) * (0.5 + 0.5 * pal.pitch),
    eave: lerp(k.eave, r(6)) * (0.5 + 0.5 * pal.eave),
    gableOver: 0.85 + 0.5 * r(7),
    wall,
    roof: pick(pal.roofs, r(8)),
    trim,
    door: pick(pal.doors, r(9)),
    eaveStyle: pick(eaves, r(10)),
    dormer,
    cupola: r(11) < k.cupola,
    gableVent: r(12) < k.vent ? (r(13) < 0.5 ? 'louver' : 'round') : 'none',
    doorHood: r(14) < k.hood,
    porchPost: pick(posts, r(15)),
    rail: pick(rails, r(16)),
    muntins: pick(muntins, r(17)),
    head: era === 'old' || (era === 'mid' && r(18) < 0.4) ? 'pediment' : 'flat',
    shutters: r(19) < k.shutters,
    windowBox: r(20) < k.box,
    chimneyMat: pick(stone, r(21)),
    chimneyBody: pick(['straight', 'shouldered', 'slim'] as const, r(22)),
    chimneyCap: pick(['crown', 'hood', 'pots'] as const, r(23)),
    pipeCap: pick(['cone', 'hat', 'cowl'] as const, r(24)),
  };
}

/** A one-line signature of a look (tests and the field guide's examples). */
export function lookKey(l: KitLook | null): string {
  if (!l) return 'plain';
  return [l.wall ?? '-', l.roof ?? '-', l.trim, l.door, l.pitch.toFixed(2), l.eave.toFixed(2), l.eaveStyle, l.dormer, l.cupola ? 'cupola' : '', l.gableVent, l.doorHood ? 'hood' : '', l.porchPost, l.rail, l.muntins, l.head, l.shutters ? 'shut' : '', l.windowBox ? 'box' : '', l.chimneyMat, l.chimneyBody, l.chimneyCap, l.pipeCap].join('/');
}

/**
 * The look with the player's choices honored (sim/finishes.ts): a chosen wall finish or roof finish stays; the chimney, the porch
 * posts and the trim follow the wall (stone walls take a fieldstone chimney, stucco a stucco one, logs log posts and a
 * dark trim), so a finish no longer stops at the shell.
 */
export function followFinish(l: KitLook, wall: string | undefined, roof: string | undefined): KitLook {
  const o: KitLook = { ...l };
  if (wall) o.wall = null;
  if (roof) o.roof = null;
  if (wall === 'stone') { o.chimneyMat = 'fieldstone'; if (o.trim === 'trim') o.trim = 'trim_dark'; }
  else if (wall === 'stucco') { o.chimneyMat = 'stucco'; if (o.porchPost === 'log') o.porchPost = 'square'; }
  else if (wall === 'log') { o.chimneyMat = 'fieldstone'; o.porchPost = 'log'; o.trim = 'trim_dark'; }
  else if (wall === 'painted_lap') { if (o.trim === 'trim_dark') o.trim = 'trim'; }
  else if (wall === 'shake') { o.chimneyMat = 'fieldstone'; if (o.trim === 'trim') o.trim = 'trim_dark'; }
  return o;
}
