/**
 * Regional building style (docs/depth/regions.md): the same kit pieces dressed in what the region builds with.
 * Pure data and one lookup, no THREE. `Parts.add` asks `dressed` for every piece on the roof and walls layers, so a
 * footprint, a mesh count and a collider never change, only which procedural material a mesh uses.
 *
 * A plain roof (`metal_roof`) and the plain sidings (`timber_lap`, `board_batten`, `lap_white`) are what a region
 * replaces; anything a piece or a housing style names on purpose (green or grey standing seam, adobe, log, shingle)
 * is left alone. Outbuildings and homes can differ (a sod roof on a Montana shed, painted metal on its house).
 */
import type { RegionId } from '../../sim/regions';
import type { BuildLayer } from './shell';
import type { KitMaterialId } from './materials';

type Mat = KitMaterialId;
export interface RegionDress {
  /** What the plain metal roof becomes, for homes and for everything else. */
  roof: { home: Mat; other: Mat };
  /** What the plain sidings become (a missing key stays as it is), for homes and for everything else. */
  walls: { home: Partial<Record<Mat, Mat>>; other: Partial<Record<Mat, Mat>> };
  /** One line for the Field Guide and the build menu: what the region builds with. */
  line: string;
}

const SAME: RegionDress['walls'] = { home: {}, other: {} };
const PLAIN: RegionDress = { roof: { home: 'metal_roof', other: 'metal_roof' }, walls: SAME, line: 'Painted metal roofs and lap or board siding, the common farm build.' };

export const REGION_DRESS: Record<RegionId, RegionDress> = {
  new_england: {
    roof: { home: 'slate', other: 'slate' },
    walls: { home: { timber_lap: 'lap_white', board_batten: 'lap_white' }, other: {} },
    line: 'Slate roofs and white clapboard on the houses, stone walls and weathered boards on the barns.',
  },
  desert: {
    roof: { home: 'metal_roof_grey', other: 'metal_roof_grey' },
    walls: { home: { timber_lap: 'adobe', lap_white: 'adobe', board_batten: 'adobe' }, other: { timber_lap: 'adobe' } },
    line: 'Thick adobe walls and pale metal roofs that shed the sun and the rare rain.',
  },
  north_woods: {
    roof: { home: 'cedar_shake', other: 'cedar_shake' },
    walls: { home: { timber_lap: 'log_wall', lap_white: 'log_wall' }, other: {} },
    line: 'Round-log walls under cedar shakes: what the woods around the place provide.',
  },
  pnw: {
    roof: { home: 'cedar_shake', other: 'cedar_shake' },
    walls: { home: { timber_lap: 'board_batten', lap_white: 'board_batten' }, other: {} },
    line: 'Cedar shakes and board-and-batten walls that stand up to the wet.',
  },
  mountain_west: {
    roof: { home: 'metal_roof_green', other: 'sod_roof' },
    walls: SAME,
    line: 'Green standing-seam metal on the houses, turf roofs on the sheds and outbuildings, heavy timber.',
  },
  appalachia: {
    roof: { home: 'tin_rust', other: 'tin_rust' },
    walls: { home: { timber_lap: 'board_batten' }, other: {} },
    line: 'Old tin roofs gone to rust on weatherboard farmhouses, tucked up the hollows.',
  },
  ozarks: {
    roof: { home: 'tin_rust', other: 'tin_rust' },
    walls: SAME,
    line: 'Corrugated tin on lap-sided houses and barns, rust and all.',
  },
  hill_country: {
    roof: { home: 'metal_roof_grey', other: 'metal_roof_grey' },
    walls: { home: { timber_lap: 'limestone', lap_white: 'limestone', board_batten: 'limestone' }, other: {} },
    line: 'Pale limestone walls quarried on the ranch under standing-seam metal.',
  },
  plains: PLAIN,
  upper_midwest: PLAIN,
  rust_belt: PLAIN,
};

/** The material a piece is drawn in here: the region's own for a plain roof or siding, the piece's own for anything else. */
export function dressed(region: RegionId | undefined, layer: BuildLayer, m: Mat, home: boolean): Mat {
  if (!region) return m;
  const d = REGION_DRESS[region];
  if (layer === 'roof') return m === 'metal_roof' ? (home ? d.roof.home : d.roof.other) : m;
  if (layer === 'walls') return (home ? d.walls.home : d.walls.other)[m] ?? m;
  return m;
}
