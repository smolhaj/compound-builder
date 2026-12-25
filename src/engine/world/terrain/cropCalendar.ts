/**
 * cropCalendar — what the farmland beyond the town is growing, per region
 * and day of the year (pure, no Three.js; regional terrain shader input).
 *
 * Each region gets its real crop mix (share of the fields) and every crop a
 * color calendar keyed on the day of the year: bare tilled soil at
 * planting, green-up, full canopy, ripening, harvest stubble, winter
 * residue. The terrain shader picks a crop slot per field from the field's
 * hash, so a region's fields change together through the year the way
 * real ones do (lying snow is applied on top by the shader).
 *
 * Real-world references (crop shares are rounded; phenology from USDA NASS
 * Crop Progress "usual planting and harvesting dates" and state extension
 * calendars):
 *   plains   Story County IA / Champaign County IL — corn ~50 %, soybeans
 *            ~40 % in a two-year rotation, a little hay / oats. Black
 *            Mollisol soil at planting (late Apr–May), corn canopy dark
 *            green July–Aug, soybeans yellow mid-Sept, harvest Oct.
 *   mountain Cache Valley UT / Gallatin Valley MT / Boulder County — irrigated
 *            alfalfa cut three times a summer (brief tan swaths), winter
 *            wheat / malting barley golden in July, dry range pasture,
 *            summer fallow strips, some silage corn.
 *   drumlin  Upper Connecticut River valley (Hanover NH, Amherst / Hadley MA)
 *            — hay and pasture dominate, dairy silage corn on the bottomland,
 *            vegetable plots.
 *   bayou    Lafayette County MS / Oconee County GA — bermuda-grass pasture
 *            and hay (dormant tan in winter), cotton (white open bolls
 *            Sept–Oct, brown stalks after the picker), soybeans, corn on red
 *            or brown loess soils.
 *   sound    Willamette Valley OR (Corvallis, Eugene) — the "grass seed
 *            capital of the world": fall-sown perennial ryegrass / fescue
 *            green all winter, gold in late June, swathed and baled in July,
 *            straw stubble till the fall rains; winter wheat, hay, berry
 *            rows.
 *   coast    Oxnard plain / Irvine Ranch / Santa Maria valley — year-round
 *            row crops (strawberries, lettuce, celery), golden dry pasture
 *            from May, fallow beds (orchards are drawn by the shader itself).
 */
import type { RegionKind } from './regionalLandscape';

/** Linear-ish diffuse color as used by the terrain shader (0–1 per channel). */
export type Rgb = [number, number, number];
/** [day of year, color] key; the calendar wraps around the new year. */
export type CropKey = [number, Rgb];

export type CropId =
  | 'corn' | 'soy' | 'hay' | 'pasture' | 'wheat' | 'cotton' | 'grassSeed'
  | 'alfalfa' | 'rangePasture' | 'prairie' | 'fallow' | 'rowVeg' | 'warmPasture' | 'silage';

// shared colors
// (gfx144: residue and fresh-drilled ground were 0.44 to 0.56 in linear light, which prints as pale gray-cream blocks beside the cured fall meadow: stubble is tan, drilled soil is brown)
const STUBBLE: Rgb = [0.31, 0.24, 0.135];
const BLACK_SOIL: Rgb = [0.21, 0.17, 0.12];
const RED_CLAY: Rgb = [0.47, 0.27, 0.17];

export const CROPS: Record<CropId, CropKey[]> = {
  // Corn belt: stalk residue → tilled black soil → rows → full canopy → dent / dry → harvest
  corn: [
    [1, STUBBLE], [105, [0.40, 0.33, 0.22]], [122, BLACK_SOIL], [150, [0.23, 0.22, 0.13]],
    [172, [0.17, 0.30, 0.09]], [200, [0.11, 0.24, 0.06]], [238, [0.14, 0.26, 0.07]],
    [258, [0.34, 0.32, 0.12]], [276, [0.45, 0.35, 0.16]], [300, [0.35, 0.27, 0.145]], [340, STUBBLE],
  ],
  // Silage corn (dairy country): chopped green in early September
  silage: [
    [1, [0.40, 0.34, 0.24]], [118, [0.30, 0.24, 0.16]], [150, [0.27, 0.25, 0.15]],
    [178, [0.20, 0.33, 0.11]], [205, [0.15, 0.29, 0.08]], [245, [0.20, 0.31, 0.10]],
    [256, [0.42, 0.36, 0.23]], [300, [0.36, 0.34, 0.21]], [340, [0.40, 0.34, 0.24]],
  ],
  // Soybeans: pale residue → soil → bright green rows → yellow → brown → harvested
  soy: [
    [1, [0.32, 0.255, 0.155]], [128, [0.33, 0.265, 0.165]], [142, [0.25, 0.20, 0.14]],
    [168, [0.27, 0.31, 0.14]], [192, [0.30, 0.46, 0.14]], [236, [0.31, 0.46, 0.14]],
    [256, [0.47, 0.42, 0.13]], [270, [0.36, 0.265, 0.13]], [286, [0.34, 0.265, 0.155]], [365, [0.32, 0.255, 0.155]],
  ],
  // Cool-season hay: dormant → green → first cut (tan swaths) → regrowth → second cut
  hay: [
    [1, [0.40, 0.38, 0.25]], [95, [0.35, 0.38, 0.20]], [125, [0.28, 0.42, 0.15]],
    [152, [0.31, 0.44, 0.16]], [164, [0.38, 0.44, 0.19]], [186, [0.29, 0.42, 0.15]],
    [216, [0.31, 0.41, 0.16]], [228, [0.37, 0.42, 0.19]], [248, [0.30, 0.40, 0.16]],
    [300, [0.28, 0.275, 0.12]], [335, [0.40, 0.38, 0.25]],
  ],
  // Grazed pasture: never cut, a touch darker and patchier
  pasture: [
    [1, [0.38, 0.37, 0.24]], [100, [0.32, 0.37, 0.19]], [130, [0.25, 0.38, 0.14]],
    [215, [0.29, 0.37, 0.16]], [300, [0.265, 0.255, 0.11]], [335, [0.38, 0.37, 0.24]],
  ],
  // Southern bermuda pasture / hay: green Apr–Oct, tan dormant Dec–Mar
  warmPasture: [
    [1, [0.50, 0.43, 0.29]], [75, [0.46, 0.41, 0.26]], [105, [0.30, 0.39, 0.16]],
    [150, [0.26, 0.40, 0.14]], [250, [0.29, 0.39, 0.16]], [310, [0.40, 0.40, 0.22]],
    [335, [0.50, 0.43, 0.29]],
  ],
  // Winter wheat / barley: green over winter → heading → golden → straw stubble → drilled again
  wheat: [
    [1, [0.20, 0.22, 0.09]], [80, [0.27, 0.38, 0.15]], [130, [0.23, 0.42, 0.13]],
    [160, [0.45, 0.46, 0.18]], [182, [0.58, 0.40, 0.12]], [198, [0.60, 0.41, 0.12]],
    [262, [0.38, 0.28, 0.12]], [280, [0.20, 0.145, 0.085]], [305, [0.16, 0.20, 0.07]], [365, [0.20, 0.22, 0.09]],
  ],
  // Cotton on red / brown southern soils: open white bolls Sept–Oct
  cotton: [
    [1, [0.43, 0.31, 0.21]], [112, RED_CLAY], [150, [0.42, 0.30, 0.18]],
    [178, [0.25, 0.36, 0.12]], [228, [0.21, 0.34, 0.11]], [250, [0.40, 0.37, 0.23]],
    [266, [0.70, 0.68, 0.62]], [298, [0.72, 0.70, 0.64]], [316, [0.44, 0.32, 0.22]], [365, [0.43, 0.31, 0.21]],
  ],
  // Willamette grass seed: green winter → gold late June → swathed / baled July → stubble → green again
  grassSeed: [
    [1, [0.24, 0.40, 0.15]], [120, [0.28, 0.44, 0.15]], [160, [0.46, 0.46, 0.20]],
    [180, [0.65, 0.56, 0.30]], [198, [0.62, 0.54, 0.33]], [225, [0.57, 0.51, 0.34]],
    [285, [0.50, 0.46, 0.30]], [305, [0.33, 0.38, 0.18]], [330, [0.24, 0.39, 0.15]], [365, [0.24, 0.40, 0.15]],
  ],
  // Irrigated alfalfa: vivid green, three cuttings. Fields are mown on different days, so the one slot color only leans toward tan for a few weeks (a pure tan for a week made every alfalfa field read a pale gray-cream block beside the gold wheat, scatter54)
  alfalfa: [
    [1, [0.40, 0.36, 0.24]], [95, [0.30, 0.36, 0.17]], [122, [0.15, 0.36, 0.08]],
    [150, [0.16, 0.38, 0.08]], [162, [0.31, 0.42, 0.14]], [184, [0.21, 0.41, 0.11]],
    [196, [0.16, 0.38, 0.08]], [207, [0.31, 0.42, 0.14]], [226, [0.18, 0.39, 0.10]],
    [240, [0.17, 0.37, 0.08]], [252, [0.30, 0.41, 0.14]], [270, [0.25, 0.40, 0.13]],
    [300, [0.34, 0.36, 0.20]], [335, [0.40, 0.36, 0.24]],
  ],
  // Unirrigated range / foothill pasture: brief spring green, tan from June
  rangePasture: [
    [1, [0.45, 0.40, 0.27]], [85, [0.36, 0.40, 0.20]], [130, [0.34, 0.42, 0.18]],
    [172, [0.53, 0.43, 0.22]], [300, [0.54, 0.43, 0.26]], [335, [0.47, 0.41, 0.27]], [365, [0.45, 0.40, 0.27]],
  ],
  // Great Plains native mixed-grass prairie (shots67: the shared range pasture, 0.53 0.43 0.22 from June to October, read as a pale cream block from the air beside the green corn and gold wheat; mid-July prairie is a tawny olive, greener in
  // late spring, with the warm cast of cured bluestem in the fall)
  prairie: [
    [1, [0.42, 0.37, 0.24]], [90, [0.33, 0.36, 0.17]], [130, [0.27, 0.37, 0.13]], [172, [0.33, 0.34, 0.14]],
    [215, [0.37, 0.32, 0.14]], [300, [0.43, 0.34, 0.18]], [335, [0.42, 0.37, 0.24]], [365, [0.42, 0.37, 0.24]],
  ],
  // Summer fallow / disced ground
  // (crop block 60: held at 0.46 0.36 0.23 all summer it was a pale gray-cream block from the air, brighter and less saturated than the gold wheat beside it in Mountain West and Plains aerials; disced summer soil is a darker, warmer brown. gfx144: the winter ends came down with the stubble)
  fallow: [[1, [0.30, 0.225, 0.14]], [95, [0.30, 0.22, 0.135]], [140, [0.30, 0.21, 0.12]], [230, [0.30, 0.21, 0.12]], [300, [0.30, 0.215, 0.13]], [335, [0.30, 0.225, 0.14]], [365, [0.30, 0.225, 0.14]]],
  // Coastal row crops (strawberries, lettuce, celery): green most of the year, beds re-made in the fall
  rowVeg: [
    [1, [0.27, 0.36, 0.15]], [90, [0.24, 0.40, 0.14]], [200, [0.29, 0.39, 0.15]],
    [262, [0.30, 0.37, 0.16]], [290, [0.42, 0.34, 0.24]], [318, [0.40, 0.33, 0.23]], [345, [0.29, 0.35, 0.16]],
  ],
};

/** Crop mix per region: [crop, share]. Shares need not sum to 1 (normalised). */
export const REGION_CROPS: Record<RegionKind, Array<[CropId, number]>> = {
  // Great Plains (Kansas / Nebraska): winter wheat and summer fallow, irrigated corn under the pivots, native range
  plains: [['wheat', 0.42], ['corn', 0.2], ['prairie', 0.18], ['fallow', 0.12], ['soy', 0.08]],
  city: [['corn', 0.48], ['soy', 0.36], ['hay', 0.1], ['wheat', 0.06]],
  mountain: [['alfalfa', 0.38], ['wheat', 0.27], ['rangePasture', 0.2], ['fallow', 0.08], ['silage', 0.07]],
  drumlin: [['hay', 0.48], ['pasture', 0.22], ['silage', 0.22], ['rowVeg', 0.08]],
  bayou: [['warmPasture', 0.36], ['cotton', 0.24], ['soy', 0.24], ['corn', 0.1], ['fallow', 0.06]],
  sound: [['grassSeed', 0.46], ['hay', 0.22], ['wheat', 0.16], ['pasture', 0.1], ['rowVeg', 0.06]],
  coast: [['rowVeg', 0.55], ['rangePasture', 0.28], ['fallow', 0.17]],
  // hay and pasture in the creek bottoms (beef cow-calf country), a little corn
  appalachia: [['hay', 0.5], ['pasture', 0.38], ['corn', 0.12]],
  // (no farmland drawn: ranch range only)
  desert: [['rangePasture', 0.8], ['fallow', 0.2]],
  north_woods: [['hay', 0.6], ['pasture', 0.4]],
  // Wisconsin dairy rotation: hay, silage corn, corn, soybeans, pasture
  // fescue pasture and hay (cow-calf), a few broiler-house farms
  ozarks: [['pasture', 0.5], ['hay', 0.4], ['fallow', 0.1]],
  // coastal Bermuda hay, oats, peach orchards around Fredericksburg (rowVeg stands in), native range
  hill_country: [['rangePasture', 0.5], ['hay', 0.25], ['wheat', 0.15], ['rowVeg', 0.1]],
  // old dairy ground: hay, corn, soybeans, some gone to brush
  rust_belt: [['hay', 0.35], ['corn', 0.25], ['soy', 0.25], ['fallow', 0.15]],
  upper_midwest: [['hay', 0.32], ['silage', 0.24], ['corn', 0.22], ['soy', 0.12], ['pasture', 0.1]],
};

/** How a crop's field is worked, for the terrain shader's field-level marks: 1 hay / meadow, 2 row crop, 3 pasture / range, 4 fallow, 0 plain. */
export function cropTexture(id: CropId): number {
  switch (id) {
    case 'hay': case 'alfalfa': case 'grassSeed': return 1;
    case 'corn': case 'soy': case 'wheat': case 'cotton': case 'rowVeg': case 'silage': return 2;
    case 'pasture': case 'warmPasture': case 'rangePasture': case 'prairie': return 3;
    case 'fallow': return 4;
    default: return 0;
  }
}

/** Number of crop slots the shader takes. */
export const CROP_SLOTS = 6;

/** Color of one crop on a day of the year (linear interpolation, wrapping around the new year). */
export function cropColor(keys: ReadonlyArray<CropKey>, doy: number): Rgb {
  const d = ((doy - 1) % 365 + 365) % 365 + 1;
  const n = keys.length;
  for (let i = 0; i < n; i++) {
    const [d1, c1] = keys[i];
    if (d < d1) {
      const [d0, c0] = i === 0 ? [keys[n - 1][0] - 365, keys[n - 1][1]] : keys[i - 1];
      const t = (d - d0) / Math.max(1e-6, d1 - d0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  // past the last key: blend toward the first key of next year
  const [d0, c0] = keys[n - 1];
  const [d1r, c1] = keys[0];
  const d1 = d1r + 365;
  const t = (d - d0) / Math.max(1e-6, d1 - d0);
  return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
}

export interface CropSlots {
  /** Colors of the CROP_SLOTS slots (unused slots repeat the last). */
  colors: Rgb[];
  /** Cumulative upper share of each slot (field hash < cum[i] → slot i); last is 1. */
  cum: number[];
  /** Which crop each slot is (QA / tests). */
  crops: CropId[];
}

/** The region's crop slots on a day of the year (terrain shader uniforms). */
export function cropSlotsFor(kind: RegionKind, doy: number): CropSlots {
  const mix = REGION_CROPS[kind] ?? REGION_CROPS.plains;
  const total = mix.reduce((s, [, w]) => s + w, 0) || 1;
  const colors: Rgb[] = [], cum: number[] = [], crops: CropId[] = [];
  let acc = 0;
  for (const [id, w] of mix.slice(0, CROP_SLOTS)) {
    acc += w / total;
    colors.push(cropColor(CROPS[id], doy));
    cum.push(acc);
    crops.push(id);
  }
  cum[cum.length - 1] = 1;
  while (colors.length < CROP_SLOTS) { colors.push(colors[colors.length - 1]); cum.push(1); crops.push(crops[crops.length - 1]); }
  return { colors, cum, crops };
}
