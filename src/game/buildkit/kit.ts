/**
 * Build kit — the pieces the player places (GDS §2.2 "kits plus
 * customisation"; modular foundation → walls → roof, each with a material).
 * Pure data + placement rules; geometry lives in cabinGeometry.ts.
 *
 * Grid: structures snap to a 3 m sub-grid (docs/DECISIONS.md) = 0.5 world
 * units. Footprints are in cells; `rot` turns in quarter turns.
 */
import type { KitMaterialId } from './materials';
import { CELL } from './cell';
import { FINISHABLE } from '../../sim/finishes';
import { TIER, DOME_TIERS, parseDomeKind, withSizedDomes } from '../../sim/dome/tiers';
import { rectVsCircle } from '../../sim/dome/siting';
import { physicalProblem, SITING_TEXT, type SitingProblem } from '../../sim/siting';
import { BUNKER_PROBLEM_TEXT } from '../../sim/dome/bunker';
import { CONTROL_PROBLEM_TEXT } from '../../sim/dome/controlBlock';

const TIER_CELLS = Object.fromEntries(DOME_TIERS.map(t => [t, TIER[t].cells])) as Record<(typeof DOME_TIERS)[number], number>;
const TIER_BLURB = Object.fromEntries(DOME_TIERS.map(t => [t, TIER[t].blurb])) as Record<(typeof DOME_TIERS)[number], string>;

/** World units per build cell (3 m). */
export { CELL };

export interface KitPieceDef {
  id: string;
  name: string;
  /** Footprint in cells, before rotation (x across the gable, z along the ridge). */
  cellsX: number;
  cellsZ: number;
  /** Extra clearance (cells) in front of the door side (+z) — porch and steps. */
  frontCells: number;
  /** Materials per part (the player will choose later). */
  parts: { foundation: KitMaterialId; walls: KitMaterialId; roof: KitMaterialId };
  /** Steepest ground (rise / run) under the footprint before it needs a bigger pad. */
  maxSlope: number;
  /** Build-menu group and one-line description. */
  category: 'home' | 'work' | 'legacy' | 'food' | 'comfort' | 'sanitation' | 'water' | 'power' | 'bunker' | 'defense' | 'enclosure';
  blurb: string;
  /** Floor height above the pad (walking height inside) and porch depth in front of the +z wall (world units). */
  floorY: number;
  porch: number;
  /** A stair or a ramp: it joins two levels along its length (local z); the ground must climb at least `min` and at most `max` (world units) from one end to the other, and it takes no pad of its own. */
  climbs?: { min: number; max: number };
  /** On piles: no graded pad and no retaining wall; the floor stands above the highest ground under it, and the piles run down to the ground on the low side. */
  stilts?: boolean;
  /** A pier: it must reach from dry land out over the water (and stands on the water, not on a graded pad). */
  waterside?: boolean;
  /** People it sleeps (0 = not a home). */
  sleeps: number;
  /** Interior lamp position (local, above the floor), or null for no lamplight. */
  light: [number, number, number] | null;
  /**
   * Level it occupies (underground.ts): bunker rooms are underground (they
   * don't clash with what stands above them); entrances, wells, cellars and
   * septic fields reach both. Default surface.
   */
  level?: 'surface' | 'underground' | 'both' | 'cover';
  /** People it shelters in an emergency (bunker rooms). */
  shelters?: number;
  /** Floodlights on a mast: a hard white lamp over the approach at night, with power (towers.ts tier 4+). */
  floodlit?: boolean;
  /**
   * A walkout basement (the lodge): the ground must fall toward the back (local −z) by at least this much (rise over run between the
   * front and back halves of the footprint), so the basement's back wall stands out of the hill and its front is cut into it.
   */
  walkoutFall?: number;
}

export const TIMBER_CABIN: KitPieceDef = {
  id: 'timber_cabin', name: 'Timber cabin', category: 'home',
  blurb: '20 × 30 ft one-room cabin with a bedroom and a kids\' loft, wood stove, porch.',
  cellsX: 2,   // 6 m
  cellsZ: 3,   // 9 m
  frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.35, floorY: 0.09, porch: 0.42, sleeps: 4, light: [-0.2, 0.32, -0.05],
};

/** A flight of stone steps between two terraces (3 m wide, 6 m long: climbs 0.45 m to 3.6 m at up to 31 degrees). Set along the slope with R. */
export const TERRACE_STAIR: KitPieceDef = {
  id: 'terrace_stair', name: 'Stone stair', category: 'work',
  blurb: 'A flight of dry-laid fieldstone steps with cheek walls and a pipe handrail, set along the slope between two terraces. Turn it with R until it runs up the hill; it climbs from 20 in to 12 ft.',
  cellsX: 1, cellsZ: 2, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'steel' },
  maxSlope: 3, floorY: 0, porch: 0, sleeps: 0, light: null, climbs: { min: 0.075, max: 0.6 },
};

/** A gravel ramp between two terraces (3 m wide, 12 m long: climbs up to 1.2 m): for the cart, the wheelbarrow and the wheelchair. */
export const TERRACE_RAMP: KitPieceDef = {
  id: 'terrace_ramp', name: 'Terrace ramp', category: 'work',
  blurb: 'A packed-gravel ramp in timber curbs with a rail, set along the slope between two terraces: a 1:10 grade for the garden cart, the wheelbarrow, a wheelchair and the tractor trailer. Climbs up to 4 ft over 39 ft.',
  cellsX: 1, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'gravel', walls: 'wood_dark', roof: 'steel' },
  maxSlope: 3, floorY: 0, porch: 0, sleeps: 0, light: null, climbs: { min: 0.05, max: 0.2 },
};

export const TERRACE_ORDER: readonly string[] = ['terrace_stair', 'terrace_ramp'];

export const OUTHOUSE: KitPieceDef = {
  id: 'outhouse', name: 'Outhouse', category: 'sanitation',
  blurb: 'Pit privy with a crescent-moon door. Keep it downhill and well away from the water.',
  cellsX: 1, cellsZ: 1, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.45, floorY: 0.03, porch: 0, sleeps: 0, light: null,
};

export const WORKSHOP: KitPieceDef = {
  id: 'workshop', name: 'Workshop & garage', category: 'work',
  blurb: '30 × 40 ft steel-sided shop on a slab: a vehicle bay, workbench, tool wall, forge corner.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.03, porch: 0, sleeps: 0, light: [0, 0.4, 0],
};

export const ROOT_CELLAR: KitPieceDef = {
  id: 'root_cellar', name: 'Root cellar', category: 'food',
  blurb: 'Earth-bermed stone vault: cool, dark and steady for potatoes, roots, crocks and canning jars.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'earth' },
  maxSlope: 0.5, floorY: 0.02, porch: 0, sleeps: 0, light: [0, 0.25, -0.1], level: 'both',
};

export const WOOD_OVEN: KitPieceDef = {
  id: 'wood_oven', name: 'Wood-fired oven', category: 'food',
  blurb: 'A cob dome on a stone base with a little roof: bread, roasts and pies without the house stove. Burns a little wood on bake days.',
  cellsX: 1, cellsZ: 1, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'whitewash', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const FORGE: KitPieceDef = {
  id: 'forge', name: 'Forge', category: 'work',
  blurb: 'An open-sided smithy: a stone hearth, bellows, an anvil on a stump and a quench trough. Mends tools from scrap iron with no hardware, and turns out better improvised steel tools.',
  cellsX: 2, cellsZ: 1, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'fieldstone', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.02, porch: 0, sleeps: 0, light: [0, 0.25, 0],
};

export const SAWMILL: KitPieceDef = {
  id: 'sawmill', name: 'Sawmill', category: 'work',
  blurb: 'An open-sided shed with a log carriage on rails, a band-saw head, a log deck and a stack of boards. Turns your logs into lumber: a bundle from 6 logs, not 8, in 3 hours, not 8.',
  cellsX: 2, cellsZ: 1, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.02, porch: 0, sleeps: 0, light: [0, 0.25, 0],
};

export const SCHOOLROOM: KitPieceDef = {
  id: 'schoolroom', name: 'Schoolroom', category: 'work',
  blurb: 'A one-room schoolhouse, 20 × 30 ft: tall windows, a stove, a blackboard, rows of desks and a bell cupola. The children learn at a table; it counts toward the peace-year schoolroom project.',
  cellsX: 2, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'lap_white', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.06, porch: 0.1, sleeps: 0, light: [0, 0.3, 0],
};

export const GRAIN_MILL: KitPieceDef = {
  id: 'grain_mill', name: 'Grain mill', category: 'work',
  blurb: 'A small plank mill house with a millstone and hopper, turned by hand or by a wheel in a race, with a grain bin and a sack hoist. Counts toward the peace-year working-farm project.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.05, porch: 0, sleeps: 0, light: [0, 0.25, 0],
};

export const TRADE_POST: KitPieceDef = {
  id: 'trade_post', name: 'Trade post', category: 'work',
  blurb: 'A roadside plank store with a deep porch and a counter, a hanging sign, barrels and crates. Neighbors stop to swap; it counts toward the peace-year friends project.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.05, porch: 0.2, sleeps: 0, light: [0, 0.25, 0.1],
};

export const MEETING_HALL: KitPieceDef = {
  id: 'meeting_hall', name: 'Meeting hall', category: 'work',
  blurb: 'A 30 × 40 ft plank hall: a deep porch, benches in two blocks with an aisle, a low stage with a lectern and a flag, a stove and a notice board. The table votes here: votes can come every 20 days, the overruled feel it less, and everyone is a little less alone. Near the road the neighbors can find it and think better of you.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.2, floorY: 0.06, porch: 0.3, sleeps: 0, light: [0, 0.32, 0.1],
};

export const CLINIC: KitPieceDef = {
  id: 'clinic', name: 'Clinic', category: 'work',
  blurb: 'A 30 × 30 ft clapboard clinic with a porch ramp and a red cross sign: a waiting room, an exam room with a sink and a cabinet, and a ward of two cots. It works as a medical bay for everyone on the place (wounds heal faster, infections are rarer, the sick can be kept apart), the sick are put to bed in its cots, and neighbors think better of a clinic near the road.',
  cellsX: 3, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'lap_white', roof: 'metal_roof' },
  maxSlope: 0.2, floorY: 0.08, porch: 0.2, sleeps: 0, light: [0, 0.3, 0.1],
};

/** The legacy works (sim/legacyWorks.ts): each opens only once the place is Established. */
export const LEGACY_KIT: readonly KitPieceDef[] = [{
  id: 'stone_chapel', name: 'Stone chapel', category: 'legacy',
  blurb: 'A 30 × 50 ft stone chapel with a 38 ft bell tower: lancet windows, oak pews, a rose window over the altar end. For weddings, funerals and votes. Grief weighs 15 percent less, and the bell carries over the whole place as an alarm (+4 warning). A legacy work: about $290,000 to the masons, paid stage by stage, and about two years.',
  cellsX: 3, cellsZ: 5, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'metal_roof_grey' },
  maxSlope: 0.2, floorY: 0.06, porch: 0, sleeps: 0, light: [0.22, 0.45, 0],
}, {
  id: 'county_library', name: 'County library', category: 'legacy',
  blurb: 'A 40 × 50 ft stone library: a reading room with tall windows and long tables, shelves to the eaves, and a vault at the back with heirloom seed in numbered drawers. Children learn 8 percent faster, and the vault makes up two seasons of heirloom seed every spring. A legacy work: about $380,000 to the masons, paid stage by stage, and about two and a half years.',
  cellsX: 4, cellsZ: 5, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'metal_roof_grey' },
  maxSlope: 0.2, floorY: 0.08, porch: 0, sleeps: 0, light: [0, 0.4, 0.3],
}, {
  id: 'observatory', name: 'Hilltop observatory', category: 'legacy',
  blurb: 'A 30 × 50 ft observatory: a round stone tower under an 18 ft copper dome, a brass telescope on its own pier, a small study with the charts, and a gallery with a rail. The family\'s own forecast is right more often, and the gallery sees over the trees (+3 warning). It looks its best on high ground. A legacy work: about $420,000 to the masons, paid stage by stage, and a little over two years.',
  cellsX: 3, cellsZ: 5, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'copper' },
  maxSlope: 0.3, floorY: 0.06, porch: 0, sleeps: 0, light: [0, 0.3, 0.55],
}];
export const LEGACY_ORDER: readonly string[] = LEGACY_KIT.map(d => d.id);

export const APIARY: KitPieceDef = {
  id: 'apiary', name: 'Apiary', category: 'food',
  blurb: 'Four hives behind an electric bear fence: honey, wax, and a better garden and orchard. Bees come in spring from the Shop.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const SUGAR_SHACK: KitPieceDef = {
  id: 'sugar_shack', name: 'Sugar shack & bush', category: 'food',
  blurb: 'An evaporator house at the edge of the maples, a sap tank and a woodshed. Late-winter syrup where the woods have sugar maples.',
  cellsX: 3, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.5, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const FIRE_PIT: KitPieceDef = {
  id: 'fire_pit', name: 'Fire pit', category: 'comfort',
  blurb: 'Evenings around a fire lift everyone near the house: a stone ring and log benches, 20 × 20 ft. A lit fire shows from the road after the collapse; lights out puts it out.',
  cellsX: 2, cellsZ: 2, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'log_end', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const PLAY_AREA: KitPieceDef = {
  id: 'play_area', name: 'Play area', category: 'comfort',
  blurb: 'Somewhere for the children, and a little ease for the grown-ups watching: a fenced yard with swings, a slide and a sandbox, 30 × 30 ft. A second adds little.',
  cellsX: 3, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'earth', walls: 'wood_dark', roof: 'paint_red' },
  maxSlope: 0.25, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const PORCH: KitPieceDef = {
  id: 'porch', name: 'Porch', category: 'comfort',
  blurb: 'A roofed deck on the front of a house, 30 × 20 ft, with a rail, steps, a bench and a rocking chair: mornings and evenings out of the weather lift everyone. It counts only against a finished house.',
  cellsX: 3, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'trim', roof: 'metal_roof' },
  maxSlope: 0.2, floorY: 0.05, porch: 0, sleeps: 0, light: null,
};

export const BARNYARD: KitPieceDef = {
  id: 'barnyard', name: 'Barnyard', category: 'food',
  blurb: 'A loafing shed, a fenced yard, troughs and a hay rack: a roof and a place for a cow, goats and pigs. Fewer sick animals, and manure for the fields.',
  cellsX: 4, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const CHICKEN_COOP: KitPieceDef = {
  id: 'chicken_coop', name: 'Chicken coop & run', category: 'food',
  blurb: 'Raised coop with roosts and nest boxes, a covered wire run for a dozen hens.',
  cellsX: 2, cellsZ: 2, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.4, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const GARDEN: KitPieceDef = {
  id: 'garden', name: 'Kitchen garden', category: 'food',
  blurb: 'Six raised beds inside a deer fence, compost bins and a rain barrel.',
  cellsX: 3, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const FIELD: KitPieceDef = {
  id: 'field', name: 'Field plot', category: 'food',
  blurb: 'A quarter acre in potatoes, dry beans and wheat inside a deer fence: the calories a garden can\'t grow.',
  cellsX: 10, cellsZ: 10, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const GREENHOUSE: KitPieceDef = {
  id: 'greenhouse', name: 'Greenhouse', category: 'food',
  blurb: '12 × 24 ft aluminum and polycarbonate greenhouse with benches of seedling trays: the garden six weeks earlier and later, greens all winter.',
  cellsX: 2, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'glass', roof: 'glass' },
  maxSlope: 0.2, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const ORCHARD: KitPieceDef = {
  id: 'orchard', name: 'Orchard', category: 'food',
  blurb: 'Twelve trees in four rows: apple, pear, cherry and plum. First plums in the third year, apples and cherries in the fourth, pears in the fifth; a full crop of about 1,350 lb by year 7 to 10. Blossom in spring (frost takes it in a cold hollow), bees help, prune in winter, water the young trees.',
  cellsX: 5, cellsZ: 5, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.35, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

/** The production greenhouse (sim/greenhouse.ts): eight times the glass of the hobby kit, heated through the winter. */
export const GREENHOUSE_HEATED: KitPieceDef = {
  id: 'greenhouse_heated', name: 'Heated greenhouse', category: 'food',
  blurb: '30 × 80 ft glass production house with a heater: fresh greens and tomatoes through the winter (≈ 4,200 Calories a day), the garden ten weeks longer. Heated by the compound\'s power (up to ≈ 34 kWh a day in January) or a wood boiler.',
  cellsX: 3, cellsZ: 8, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'glass', roof: 'glass' },
  maxSlope: 0.12, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

/** The terraced orchard: forty-eight trees on three dry-stack benches. */
export const ORCHARD_TERRACED: KitPieceDef = {
  id: 'orchard_terraced', name: 'Terraced orchard', category: 'food',
  blurb: 'Forty-eight trees (apple, pear, cherry, plum) on three dry-stack stone benches stepping up a slope: the walls let the cold air spill off each bench (a hollow\'s late frost is halved, a bare slope drains), hold the soil and 30% of the drip water, and the benches take the sun the slope gives them. Needs a slope; a long job in stone.',
  cellsX: 8, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'metal_roof' },
  maxSlope: 0.5, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};
/** The cabin village (sim/outposts.ts): six sleeping cabins in a ring. */
export const CABIN_VILLAGE: KitPieceDef = {
  id: 'cabin_village', name: 'Cabin village', category: 'home',
  blurb: 'Six little sleeping cabins in a ring around a green and a fire circle, 80 ft across: twelve bunks for relatives, workers and the people you take in, and the blank backs of the cabins make the ring a wall. The outer cabins hear the drive (+8 warning). Chimneys and lit windows show from the road.',
  cellsX: 8, cellsZ: 8, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.2, floorY: 0.08, porch: 0, sleeps: 0, light: [0, 0.3, 0],
};
/** The helipad. */
export const HELIPAD: KitPieceDef = {
  id: 'helipad', name: 'Helipad', category: 'work',
  blurb: 'A 40 × 40 ft concrete pad with edge lights and a windsock. While the county works, a bad wound, burn, or a broken leg or hip is flown to a trauma center from it ($38,000, 15% with insurance). No helicopter of your own. Loud, lit, and a landmark from the air.',
  cellsX: 4, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'concrete', roof: 'concrete' },
  maxSlope: 0.08, floorY: 0.02, porch: 0, sleeps: 0, light: null,
};
/** The tower pod (a stand-alone tower: sim/towers.ts). */
export const TOWER_POD: KitPieceDef = {
  id: 'tower_pod', name: 'Tower pod', category: 'defense',
  blurb: 'A glazed observation pod on a 33 ft steel mast with a spiral stair: the longest sight of any tower, the worst cover. Two can sleep in it. A landmark for anyone on the road.',
  cellsX: 1, cellsZ: 1, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'glass', roof: 'metal_roof' }, maxSlope: 0.6, floorY: 0.02, porch: 0, sleeps: 0, light: null,
};
/** The stilted house. */
export const STILTED_HOUSE: KitPieceDef = {
  id: 'stilted_house', name: 'Stilted house', category: 'home',
  blurb: 'A two-room house on piles, its floor 8 ft up, 20 × 15 ft with a deck and a stair. Stands on a steep slope with no pad or wall, spared by a flood that passes under it; the space beneath holds firewood and a truck. A wildfire is worse for it, and snow and vermin do not reach the floor. Sleeps 4.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'wood_dark', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.5, floorY: 0.48, porch: 0.28, sleeps: 4, light: [0, 0.78, -0.1], stilts: true,
};
/** The dock (sim/waterfront.ts): a timber pier with two slips. */
export const BOAT_DOCK: KitPieceDef = {
  id: 'boat_dock', name: 'Boat dock', category: 'work',
  blurb: 'A 10 × 50 ft timber pier on piles, two slips and a ladder, running from the bank out over a lake or a river. Keep a jon boat or a skiff at it: lake fish at three times the creek\'s rate, a way off the place by water. It is also a landing for anyone with a boat, and the lake skims over in winter: haul the boats out first.',
  cellsX: 1, cellsZ: 5, frontCells: 0,
  parts: { foundation: 'wood_dark', walls: 'wood_mid', roof: 'wood_mid' },
  maxSlope: 9, floorY: 0.0, porch: 0, sleeps: 0, light: null, waterside: true,
};
/** The marina: a T-head pier with six slips, a fuel dock, a boat shed and a bubbler that keeps the ice off the boats. */
export const MARINA: KitPieceDef = {
  id: 'marina', name: 'Marina', category: 'work',
  blurb: 'A 15 × 70 ft pier with a T-head, six slips, a fuel pump and a boat shed with a bubbler that keeps the ice off the hulls all winter (it runs on power). The way to keep a fleet on the water, and the biggest landing on the shore.',
  cellsX: 2, cellsZ: 7, frontCells: 0,
  parts: { foundation: 'wood_dark', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 9, floorY: 0.0, porch: 0, sleeps: 0, light: [0, 0.5, -0.3], waterside: true,
};
/** The polytunnel (sim/tunnels.ts): hoops and one skin of film, the cheap way to a longer season. */
export const POLYTUNNEL: KitPieceDef = {
  id: 'polytunnel', name: 'Polytunnel', category: 'food',
  blurb: '20 × 40 ft hoop house with one skin of poly: the garden three weeks earlier and later and cold-hardy greens through the winter (250 Calories a day), for a fraction of glass. The film lasts four years; wind and snow tear it. Drip line from the pond.',
  cellsX: 2, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'wood_dark', walls: 'polycarb', roof: 'polycarb' },
  maxSlope: 0.15, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};
/** The high tunnel: nine metres of gothic frame with roll-up sides. */
export const HIGH_TUNNEL: KitPieceDef = {
  id: 'high_tunnel', name: 'High tunnel', category: 'food',
  blurb: '30 × 100 ft gothic frame with roll-up sides and a double door: the garden five weeks earlier and later and 520 Calories a day of winter greens, unheated. Sheds snow badly (knock it off), tears in a gale on a windy spot, and breeds whitefly and mold in damp air. Four-year film.',
  cellsX: 3, cellsZ: 10, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'polycarb', roof: 'polycarb' },
  maxSlope: 0.1, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};
/** The aquaponics bay (sim/aquaponics.ts). */
export const AQUAPONICS: KitPieceDef = {
  id: 'aquaponics', name: 'Aquaponics bay', category: 'food',
  blurb: 'A glazed 20 × 40 ft bay with four 264 gal tilapia tanks feeding 215 sq ft of media beds: fish (about a pound each in six months) and greens all year (≈ 420 Calories a day) on pellets and power. The heater and the air pump must never stop: a blackout in warm water is a fish kill. Wire it.',
  cellsX: 2, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'glass', roof: 'glass' },
  maxSlope: 0.08, floorY: 0.0, porch: 0, sleeps: 0, light: [0, 0.6, 0],
};

/** Forty-eight trees: the orchard at farm scale. */
export const ORCHARD_GROVE: KitPieceDef = {
  id: 'orchard_grove', name: 'Orchard grove', category: 'food',
  blurb: 'Forty-eight trees in eight rows: apple, pear, cherry and plum, four plots of the orchard. Prune it in winter, hens help with the pests, bees set the blossom; a full crop of about 5,400 lb by year 7 to 10.',
  cellsX: 8, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

/** The private pond: the dug basin, the berm and the fish fence. */
export const POND: KitPieceDef = {
  id: 'pond', name: 'Pond', category: 'food',
  blurb: 'A dug, lined pond for trout and crayfish, 60 × 60 ft with a spillway, a dock and a fish fence. Holds 79,300 gal for the garden and the fire (not drinking water). Wire it for an aerator.',
  cellsX: 6, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.1, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

/** A lined freshwater reservoir. */
export const RESERVOIR: KitPieceDef = {
  id: 'reservoir', name: 'Reservoir', category: 'water',
  blurb: 'A lined 50 × 40 ft reservoir with a concrete edge, an intake and a pump pad: 106,000 gal of stored water, drinkable once you filter it (filtration shed or a filter). No fish.',
  cellsX: 5, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'concrete', roof: 'metal_roof' },
  maxSlope: 0.1, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

/** The sheep barn (livestock.ts): a roof for a flock of 30 in winter and a paddock. */
export const SHEEP_BARN: KitPieceDef = {
  id: 'sheep_barn', name: 'Sheep barn', category: 'food',
  blurb: '30 × 40 ft open-front sheep barn with pens, hay racks, a lambing pen and a paddock: shelter for 30 sheep in winter. The family barn shelters 12.',
  cellsX: 3, cellsZ: 4, frontCells: 2,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.03, porch: 0, sleeps: 0, light: [0, 0.3, 0],
};

/** The equipment yard (sim/farm.ts slot API): bays for the tractor and its implements. */
export const EQUIPMENT_YARD: KitPieceDef = {
  id: 'equipment_yard', name: 'Equipment yard', category: 'work',
  blurb: '40 × 40 ft fenced gravel yard with six marked bays, a fuel tank, a hitch rail and a wash pad: the place for the tractor and its implements.',
  cellsX: 4, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.15, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};

export const LOG_HOUSE: KitPieceDef = {
  id: 'log_house', name: 'Log house', category: 'home',
  blurb: '30 × 50 ft house of your own logs: great room with a glass gable and stone fireplace, bath, three bedrooms.',
  cellsX: 3, cellsZ: 5, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'log_wall', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.1, porch: 0.45, sleeps: 6, light: [0, 0.34, 0],
};

/**
 * The lodge (sim/housingStyles.ts): 12 × 15 m log lodge on a stone-faced walkout basement, a wraparound deck all round (1.5 m, inside the
 * footprint) and a glass gable. 15 × 18 m with the deck; floorY is the basement's height (3 m): the pad is the basement floor. Slope only.
 */
export const LODGE: KitPieceDef = {
  id: 'lodge', name: 'Lodge', category: 'home',
  blurb: 'A 40 × 50 ft log lodge on a stone-faced walkout basement: two stories under a green standing-seam roof, a wraparound deck on stone piers, a glass gable and a stone chimney. The basement (cellar, storage, mechanical room) is cut into the slope; its walkout side faces downhill.',
  cellsX: 5, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'log_wall', roof: 'metal_roof_green' },
  maxSlope: 0.45, floorY: 0.5, porch: 0, sleeps: 10, light: [0, 0.55, 0], walkoutFall: 0.07,
};
/** The lodge for level ground: the same 12 x 15 m log house on a raised fieldstone plinth (1.2 m, a vented crawl space), steps up to the wraparound deck, no basement. */
export const LODGE_PLINTH: KitPieceDef = {
  ...LODGE, id: 'lodge_plinth', name: 'Lodge on a stone plinth',
  blurb: 'The lodge for level ground: the same log house, wraparound deck and glass gable on a raised fieldstone plinth with a vented crawl space instead of a basement. Cheaper and quicker; no cold cellar and no family room below.',
  maxSlope: 0.2, floorY: 0.2, walkoutFall: undefined, light: [0, 0.4, 0],
};
/** The lodge with 25 × 400 W panels on the roof slope nearest south (≈ 10 kW). */
export const LODGE_SOLAR: KitPieceDef = {
  ...LODGE, id: 'lodge_solar', name: 'Lodge with a solar roof',
  blurb: 'The same lodge with 25 × 400 W panels on the roof slope that faces south (tilted up on frames when a gable end does): about 10 kW, 36 kWh on a summer day. Wire it to a battery shed beside it.',
};
/** The stone house: 9 × 12 m, two stories of 45 cm fieldstone walls. */
export const STONE_HOUSE: KitPieceDef = {
  id: 'stone_house', name: 'Stone house', category: 'home',
  blurb: 'A two-story 30 × 40 ft house of 18 in fieldstone walls under a slate-gray metal roof: warm in winter, cool in summer, slow to burn and hard to shoot through. Stone is slow to lay.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'fieldstone', walls: 'fieldstone', roof: 'metal_roof_grey' },
  maxSlope: 0.3, floorY: 0.12, porch: 0.3, sleeps: 6, light: [0, 0.4, 0],
};
/** The timber-frame house: 9 × 12 m, two stories of pegged posts and beams with insulated panel walls. */
export const TIMBER_FRAME_HOUSE: KitPieceDef = {
  id: 'timber_frame', name: 'Timber-frame house', category: 'home',
  blurb: 'A two-story 30 × 40 ft post-and-beam house: pegged timbers showing outside, plaster-faced insulated panels between them, a glass gable. The best-insulated wall in the kit.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'plaster', roof: 'metal_roof_green' },
  maxSlope: 0.3, floorY: 0.1, porch: 0.3, sleeps: 6, light: [0, 0.4, 0],
};
/** The container house: three 40 ft containers, two below and one across the top. */
export const CONTAINER_HOUSE: KitPieceDef = {
  id: 'container_house', name: 'Container house', category: 'home',
  blurb: 'Three 40 ft shipping containers: two side by side below, one across the top, cut for big glass, spray-foamed, with a deck and stair. The quickest house in the kit; steel is tough and cold.',
  cellsX: 2, cellsZ: 5, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'container_rust', roof: 'metal_roof_grey' },
  maxSlope: 0.25, floorY: 0.1, porch: 0.3, sleeps: 4, light: [0, 0.3, 0],
};
/** The adobe house: 9 × 12 m, one storey, 45 cm rammed earth with vigas and a covered portal. */
export const ADOBE_HOUSE: KitPieceDef = {
  id: 'adobe_house', name: 'Adobe house', category: 'home',
  blurb: 'A one-story 30 × 40 ft rammed-earth house, 18 in walls, log roof beams (vigas), deep-set windows, a covered portal and a corner fireplace. Dry country only; the walls are rammed from the earth you dig for the footings.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'adobe', roof: 'metal_roof_grey' },
  maxSlope: 0.2, floorY: 0.08, porch: 0.34, sleeps: 4, light: [0, 0.3, 0],
};

/** What comes with improved land (sim/improvements.ts); the barn is also in the build menu. */
export const FARMHOUSE: KitPieceDef = {
  id: 'farmhouse', name: 'Old farmhouse', category: 'home',
  blurb: 'A two-story 30 × 40 ft farmhouse from the last century: front porch, kitchen and parlor, bedrooms up, a basement.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.12, porch: 0.4, sleeps: 6, light: [0, 0.32, 0],
};
export const TRAILER: KitPieceDef = {
  id: 'trailer', name: 'Manufactured home', category: 'home',
  blurb: 'A 1990s manufactured home on piers: kitchen, living room, two bedrooms and a bath.',
  cellsX: 2, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.13, porch: 0, sleeps: 4, light: [0, 0.3, 0],
};
/** A joiner's travel trailer (sim/joinerHome.ts): 2.5 × 8.5 m, hitch at the front, a door on the side. Arrives finished; leaves with its owners. */
export const TRAVEL_TRAILER: KitPieceDef = {
  id: 'travel_trailer', name: 'Travel trailer', category: 'home',
  blurb: 'A 28-foot travel trailer on its own wheels: a bunk end, a dinette and a galley. It hooks up to the water and power within about 230 ft and drives away when its owners do. Sleeps 3.',
  cellsX: 1, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'metal_siding', roof: 'metal_roof_grey' },
  maxSlope: 0.12, floorY: 0.1, porch: 0, sleeps: 3, light: [0, 0.25, 0],
};
/** A joiner's Class C motorhome (sim/joinerHome.ts): 2.6 × 8 m with a cab-over bunk. Arrives finished; leaves with its owners. */
export const RV_CAMPER: KitPieceDef = {
  id: 'rv_camper', name: 'RV (Class C)', category: 'home',
  blurb: 'A 26-foot Class C motorhome: cab-over bunk, dinette, galley and a rear bed. It plugs into the water and power within about 230 ft and drives off when its owners go. Sleeps 4.',
  cellsX: 1, cellsZ: 3, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'metal_siding', roof: 'metal_roof_grey' },
  maxSlope: 0.12, floorY: 0.1, porch: 0, sleeps: 4, light: [0, 0.25, 0],
};
/** A factory-built home: 4.3 × 9.8 m on piers, delivered on a flatbed and set by a crane. */
export const MODULAR_HOME: KitPieceDef = {
  id: 'modular_home', name: 'Modular home', category: 'home',
  blurb: 'A factory-built one-bedroom home with a sofa bed (14 × 32 ft), delivered whole and set on piers by a crane crew: roughly three weeks from a bare pad to a front door. Sleeps 3.',
  cellsX: 2, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'lap_white', roof: 'metal_roof_grey' },
  maxSlope: 0.25, floorY: 0.12, porch: 0.3, sleeps: 3, light: [0, 0.3, 0],
};
export const BARN: KitPieceDef = {
  id: 'barn', name: 'Barn', category: 'work',
  blurb: '40 × 60 ft board-and-batten barn: big doors at both ends, stalls for stock, a hay loft under a steep metal roof.',
  cellsX: 4, cellsZ: 6, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'board_batten', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.03, porch: 0, sleeps: 0, light: [0, 0.4, 0],
};

/** A grandparents' / guest cottage: 6 × 8 m on a 2 × 3-cell lot (the porch takes the front cell). */
export const COTTAGE: KitPieceDef = {
  id: 'cottage', name: 'Cottage', category: 'home',
  blurb: 'A one-story 20 × 25 ft cottage for the grandparents or a family taken in: lap siding, metal roof, a small porch. Sleeps 3.',
  cellsX: 2, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.08, porch: 0.28, sleeps: 3, light: [0, 0.3, -0.1],
};
/** A small guest house for a relative: 6 × 5 m on a 2 × 2-cell lot. Keeps visiting family happy with a front door of their own. */
export const GUEST_HOUSE: KitPieceDef = {
  id: 'guest_house', name: 'Guest house', category: 'home',
  blurb: 'A small one-story 20 × 15 ft guest house with a porch, a bath and a kitchenette. Sleeps 2: a relative with a front door of their own is a happier relative.',
  cellsX: 2, cellsZ: 2, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.3, floorY: 0.08, porch: 0.28, sleeps: 2, light: [0, 0.3, -0.1],
};
/** A house for Mom, the in-laws or the grandparents: 9 × 8 m, step-free, two bedrooms. */
export const MOMS_HOUSE: KitPieceDef = {
  id: 'moms_house', name: 'Mom\u2019s house', category: 'home',
  blurb: 'A one-level 30 × 25 ft house for Mom, the in-laws or the grandparents: ramp, covered porch, two bedrooms, a full kitchen. Sleeps 4. Old people keep their independence and their dignity.',
  cellsX: 3, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'timber_lap', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.08, porch: 0.28, sleeps: 4, light: [0, 0.3, -0.1],
};
export const METAL_GARAGE: KitPieceDef = {
  id: 'metal_garage', name: 'Metal garage', category: 'work',
  blurb: '30 × 40 ft steel pole building on a slab: corrugated walls and roof, two roll-up doors for the trucks.',
  cellsX: 3, cellsZ: 4, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.25, floorY: 0.03, porch: 0, sleeps: 0, light: [0, 0.4, 0],
};
export const GARAGE_SOLAR: KitPieceDef = {
  ...METAL_GARAGE, id: 'garage_solar', name: 'Metal garage with solar roof', category: 'power',
  blurb: 'The same 30 × 40 ft steel garage with 20 × 400 W panels on the roof slope that faces south (tilted up on frames when a gable end does): ≈ 8 kW, about 29 kWh a summer day.',
};

const DEEP = new Set(['well_hand', 'well_drilled', 'septic']);
const util = (id: string, name: string, category: 'water' | 'power' | 'sanitation', cx: number, cz: number, blurb: string, light: [number, number, number] | null = null): KitPieceDef => ({
  id, name, category, blurb, cellsX: cx, cellsZ: cz, frontCells: 0, parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' }, maxSlope: 0.35, floorY: 0.02, porch: 0, sleeps: 0, light,
  level: DEEP.has(id) ? 'both' : 'surface',
});
export const UTILITY_KIT: KitPieceDef[] = [
  util('well_hand', 'Hand-dug well', 'water', 1, 1, 'A stone-lined well with a hand pump. ≈ 238 gal a day, carried by bucket: no pressure, no plumbing.'),
  util('well_drilled', 'Drilled well & pump house', 'water', 1, 1, 'A 200 ft bore (contractor) with a submersible pump and pressure tank: running water, but the pump needs power.', [0, 0.25, 0]),
  util('cistern', 'Rain cistern', 'water', 1, 1, '2,640 gal tank fed by the gutters of every roof on its water line. Storage for dry spells.'),
  util('water_tower', 'Water tower', 'water', 1, 1, 'A 1,060 gal tank on a timber stand: gravity pressure with no pump, and a lookout deck.'),
  util('solar_array', 'Solar array', 'power', 3, 2, '12 × 400 W panels on ground racks: ≈ 12 kWh a summer day, 6 in December.'),
  util('battery_shed', 'Battery & inverter shed', 'power', 1, 1, '20 kWh of batteries, an inverter and charge controller: power through the night.', [0, 0.28, 0]),
  util('generator_shed', 'Generator shed', 'power', 1, 1, 'A 7 kW generator and fuel rack. Backup for dark weeks; burns ≈ 0.1 gal a kWh.', [0, 0.28, 0]),
  util('filtration_shed', 'Water filtration shed', 'water', 1, 1, 'A 6 × 8 ft shed by the pressure tank: sediment and carbon filters and a UV lamp. Well, rain and creek water treated for the house.', [0, 0.25, 0]),
  util('solar_farm', 'Solar farm (20 kW)', 'power', 4, 6, '50 × 400 W panels in five rows on steel racks with three inverters: 20 kW, ≈ 72 kWh on a summer day and 40 in December. Stand a battery container beside it.'),
  util('battery_bank', 'Battery container (60 kWh)', 'power', 2, 1, 'Twelve 5 kWh racks, an inverter and air conditioning in a 20 ft container. Put it beside the array: equipment standing together shares a bus.', [0, 0.28, 0]),
  util('micro_hydro', 'Micro-hydro plant (3 kW)', 'power', 2, 2, 'A turbine house on the creek bank fed by 330 ft of buried pipe (the penstock) from an intake weir upstream. Up to 3 kW day and night (14-36 kWh a day on 10 to 30 feet of fall), most in the spring runoff, least in the August low and under winter ice. Needs the creek to fall 8 ft or more over the pipe, a water right ($1,800 permit) and a clear intake screen.', [0, 0.28, 0]),
  util('wind_turbine', 'Wind turbine (5 kW)', 'power', 1, 1, 'A 5 kW three-blade turbine on a 60 ft guyed tilt-up tower. Output follows the wind your ground gives it: ridges and open benches pay, hollows and timber do not. It furls in a gale (and a severe windstorm may take the tail), ices in freezing fog, can be heard from the road and seen for miles.'),
  util('septic', 'Septic system', 'sanitation', 2, 2, 'Septic tank and leach field. Lets plumbed houses have flush toilets.'),
];

// ── Watch towers: the upgrade chain (sim/towers.ts; sizes match its `cells`) ──
const tower = (id: string, name: string, cx: number, blurb: string, over: Partial<KitPieceDef> = {}): KitPieceDef => ({
  id, name, category: 'defense', blurb, cellsX: cx, cellsZ: cx, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'concrete', roof: 'metal_roof' }, maxSlope: 0.6, floorY: 0.02, porch: 0, sleeps: 0, light: null, ...over,
});
export const TOWER_KIT: KitPieceDef[] = [
  tower('rise_lookout', 'Rise & lookout', 2, 'A mound of earth with a sandbagged nest and a plank roof on top: one rifle and a pair of eyes above the grass. Cheap; a small view bonus. Build it on a natural rise if you have one.', { parts: { foundation: 'fieldstone', walls: 'timber_lap', roof: 'metal_roof' } }),
  tower('watchtower_wood', 'Wooden watchtower', 1, 'A 20 ft timber tower with a roofed cab.', { parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' } }),
  tower('watchtower_octagon', 'Octagonal timber tower', 1, 'An eight-sided timber tower on a stone course with a roofed cab.', { parts: { foundation: 'concrete', walls: 'board_batten', roof: 'metal_roof' } }),
  tower('watchtower_hex', 'Hexagonal concrete tower', 1, 'A six-sided poured shaft with a steel cab and firing slits.'),
  tower('watchtower_concrete', 'Concrete & steel tower', 1, 'A poured shaft with a steel cab and firing slits.'),
  tower('watchtower_flood', 'Tower with floodlights', 1, 'The concrete tower with a light mast (needs power at night).', { floodlit: true, light: [0, 1.4, 0] }),
  tower('watchtower_mount', 'Tower with a mounted gun', 1, 'An armored cab with a ring-mounted machine gun.', { floodlit: true, light: [0, 1.5, 0] }),
  tower('watchtower_turret', 'Tower with an automated turret', 1, 'The armored tower with a remote turret on the roof.', { floodlit: true, light: [0, 1.6, 0] }),
];
/** The gatehouse garage (sim/garage.ts): built into the wall at the gate; a steel gate through the middle, two bays of two parking slots, a roof deck. */
export const GATE_GARAGE_KIT: KitPieceDef = {
  id: 'gate_garage', name: 'Gatehouse garage', category: 'defense',
  blurb: 'A vehicle garage built into the wall at the gate: stacked containers, a steel drive-through gate in the middle, two bays with room for four vehicles, and a roof deck that is a guard post. It fills the gap in the wall, so it holds the line (60 × 30 ft). Place it across the gate gap, or use Fortify my ring.',
  cellsX: 6, cellsZ: 3, frontCells: 1,
  parts: { foundation: 'concrete', walls: 'container_blue', roof: 'metal_roof' }, maxSlope: 0.35, floorY: 0.03, porch: 0, sleeps: 0, light: [0, 0.4, 0.1],
};
/** The motor court (sim/motorCourt.ts): a black-bar-fenced gravel forecourt in front of the gate with six marked bays; the fleet parks here before the open yard. */
export const MOTOR_COURT_KIT: KitPieceDef = {
  id: 'motor_court', name: 'Motor court', category: 'defense',
  blurb: 'A gravel forecourt in front of the gatehouse garage, 60 × 40 ft, fenced on three sides in black steel bars with a double drive gate, six marked bays and light poles. The fleet parks here before it parks in the open: a vehicle behind the bars is much harder to drive off. Built outside the gate, back to the wall.',
  cellsX: 6, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.15, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};
/** The vehicle yard (sim/vehicleYard.ts): a fenced gravel lot for the fleet OUTSIDE the walls, past the motor court. */
export const VEHICLE_YARD_KIT: KitPieceDef = {
  id: 'vehicle_yard', name: 'Vehicle yard', category: 'defense',
  blurb: 'A fenced gravel lot, 40 × 40 ft, six bays, floodlights and a padlocked drive gate, outside the walls. Trucks park here when the garages are full. What stands in it is not behind the wall: a raid can drive it off or burn it, and a big crew sends men for it first.',
  cellsX: 4, cellsZ: 4, frontCells: 0,
  parts: { foundation: 'fieldstone', walls: 'metal_siding', roof: 'metal_roof' },
  maxSlope: 0.15, floorY: 0.0, porch: 0, sleeps: 0, light: null,
};
/** Defense menu: only the first tier is built from scratch; the rest are upgrades from the Defense tab. */
export const TOWER_ORDER: readonly string[] = ['rise_lookout'];
/** The tower pod is a stand-alone tower (not an upgrade of the chain): it joins the Defense menu beside the first tier. */
export const POD_ORDER: readonly string[] = ['tower_pod'];
/** The gatehouse garage joins the Defense menu beside the first tower. */
export const GATEHOUSE_ORDER: readonly string[] = ['gate_garage', 'motor_court', 'vehicle_yard'];

// ── Underground (GDS §2.2; underground.ts) ──
const room = (id: string, name: string, cx: number, cz: number, blurb: string, shelters = 0, level: 'underground' | 'both' = 'underground'): KitPieceDef => ({
  id, name, category: 'bunker', blurb, cellsX: cx, cellsZ: cz, frontCells: 0,
  parts: { foundation: 'concrete', walls: 'concrete', roof: 'concrete' },
  maxSlope: level === 'both' ? 0.3 : 9, floorY: 0, porch: 0, sleeps: 0, light: [0, 0.37, 0], level, shelters,
});
export const BUNKER_KIT: KitPieceDef[] = [
  room('bunker_hatch', 'Bunker hatch', 1, 1, 'The way down: a steel hatch in a concrete collar, a ladder down a 16 ft shaft, a blast door at the bottom. Easy to hide under a woodpile.', 0, 'both'),
  room('bunker_floorhatch', 'Floor hatch', 1, 1, 'A hatch in the floor of a house, hidden under a rug: an insulated lid over a switchback stair down to the bunker, lit warm. Opens when the family goes down. Build it inside a house.', 0, 'both'),
  room('bunker_stairs', 'Bunker stairwell', 1, 3, 'A stair down from a little headhouse on the surface to a blast door 16 ft below. Carries supplies, and people young and old.', 0, 'both'),
  room('bunker_corridor', 'Tunnel', 1, 2, 'A 10 × 20 ft concrete passage between rooms.'),
  room('bunker_container', 'Buried container', 1, 4, 'A 40 ft shipping container in a gravel bed, braced and waterproofed: the cheap first bunker. Bunks, a table, a pantry.', 4),
  room('bunker_dorm', 'Bunkroom', 2, 2, 'Bunks for eight, lockers, a rug and the family pictures: somewhere to sleep through a bad week.', 8),
  room('bunker_galley', 'Galley', 2, 2, 'Kitchen counter, two-burner stove, a table for eight and shelves of food.', 2),
  room('bunker_stores', 'Storeroom', 2, 2, 'Rows of shelving: cans, rice and beans in buckets, water drums, medicine, seed.', 0),
  room('bunker_plant', 'Plant room', 2, 2, 'Air: a fallout and gas filter and blast valves. Power: a battery bank and a vented generator. Water: a 528 gal tank.', 0),
  room('bunker_medical', 'Medical bay', 2, 2, 'An exam table, a cot, a sink, cabinets of supplies and an oxygen bottle.', 1),
  room('bunker_comms', 'Control room & armory', 1, 2, 'A desk under a wall of screens (camera feeds, radar, weather, the radio net), a laptop, a cot and a rifle rack, the site plan on a corkboard, a gun safe and ammunition. The night watch sits here when there are cameras and power.', 1),
];
/** Underground menu order. */
export const BUNKER_ORDER: readonly string[] = BUNKER_KIT.map(d => d.id);

// ── Enclosure (sim/dome/): a shell over part of the property; the family builds whatever it likes under it ──
/** A dome stands over other buildings: it takes no pad, does not clash with what is under it, and is judged on whether anything is cut by its wall. */
const dome = (id: string, name: string, cells: number, blurb: string, maxSlope: number, parts: KitPieceDef['parts'], cover = true): KitPieceDef => ({
  id, name, category: 'enclosure', blurb, cellsX: cells, cellsZ: cells, frontCells: 0, parts, maxSlope, floorY: 0, porch: 0, sleeps: 0, light: null, ...(cover ? { level: 'cover' as const } : {}),
});
export const DOME_KIT: KitPieceDef[] = [
  dome('dome_earthen', 'Earthen dome', TIER_CELLS.earthen, TIER_BLURB.earthen, 0.35, { foundation: 'fieldstone', walls: 'adobe', roof: 'earth' }, false),   // (a solid earthbag hut: an ordinary building on its own pad, nothing stands under it)
  dome('dome_geodesic', 'Geodesic dome', TIER_CELLS.geodesic, TIER_BLURB.geodesic, 0.3, { foundation: 'concrete', walls: 'aluminum', roof: 'polycarb' }),
  dome('dome_glass', 'Glass & steel dome', TIER_CELLS.glass, TIER_BLURB.glass, 0.3, { foundation: 'concrete', walls: 'steel', roof: 'glass' }),
  dome('dome_arcology', 'Arcology dome', TIER_CELLS.arcology, TIER_BLURB.arcology, 0.35, { foundation: 'concrete', walls: 'steel', roof: 'polycarb' }),
];
/** The Enclosure menu order. */
export const DOME_ORDER: readonly string[] = DOME_KIT.map(d => d.id);

const KIT_BASE: Record<string, KitPieceDef> = Object.fromEntries([...DOME_KIT, ORCHARD_TERRACED, CABIN_VILLAGE, HELIPAD, TOWER_POD, STILTED_HOUSE, BOAT_DOCK, MARINA, POLYTUNNEL, HIGH_TUNNEL, AQUAPONICS, LODGE, LODGE_PLINTH, LODGE_SOLAR, STONE_HOUSE, TIMBER_FRAME_HOUSE, CONTAINER_HOUSE, ADOBE_HOUSE, APIARY, FORGE, SAWMILL, SCHOOLROOM, GRAIN_MILL, TRADE_POST, MEETING_HALL, CLINIC, ...LEGACY_KIT, SUGAR_SHACK, BARNYARD, FIRE_PIT, PLAY_AREA, PORCH, WOOD_OVEN, GATE_GARAGE_KIT, MOTOR_COURT_KIT, VEHICLE_YARD_KIT, TIMBER_CABIN, LOG_HOUSE, FARMHOUSE, TRAILER, TRAVEL_TRAILER, RV_CAMPER, MODULAR_HOME, BARN, COTTAGE, GUEST_HOUSE, MOMS_HOUSE, METAL_GARAGE, GARAGE_SOLAR, OUTHOUSE, WORKSHOP, ROOT_CELLAR, CHICKEN_COOP, GARDEN, FIELD, GREENHOUSE, GREENHOUSE_HEATED, ORCHARD, ORCHARD_GROVE, POND, RESERVOIR, SHEEP_BARN, EQUIPMENT_YARD, TERRACE_STAIR, TERRACE_RAMP, ...UTILITY_KIT, ...BUNKER_KIT, ...TOWER_KIT].map(d => [d.id, d]));
// houses and wooden outbuildings take a look (sim/finishes.ts): say so on their menu cards
for (const k of Object.keys(FINISHABLE)) if (KIT_BASE[k] && !KIT_BASE[k].blurb.includes('walls and roof')) KIT_BASE[k] = { ...KIT_BASE[k], blurb: `${KIT_BASE[k].blurb} Pick its walls and roof look when you place it.` };
/** The kit, and the domes the player sized (`dome_geodesic_9`: the same piece 9 cells across; see sim/dome/tiers.ts). */
export const KIT: Record<string, KitPieceDef> = withSizedDomes(KIT_BASE, (b, p) => ({ ...b, cellsX: p.cells, cellsZ: p.cells, id: `${b.id}_${p.cells}` }));
/** Build-menu order. */
/** Rigs a joiner brought (sim/joinerHome.ts): in the build menu only while one is waiting for a pad. */
export const RIG_ORDER: readonly string[] = ['travel_trailer', 'rv_camper'];
export const COMFORT_ORDER: readonly string[] = ['fire_pit', 'play_area', 'porch'];
export const KIT_ORDER: readonly string[] = ['timber_cabin', 'log_house', 'lodge', 'lodge_plinth', 'lodge_solar', 'stone_house', 'timber_frame', 'container_house', 'adobe_house', 'cottage', 'guest_house', 'moms_house', 'modular_home', 'stilted_house', 'cabin_village', 'outhouse', 'garden', 'greenhouse', 'polytunnel', 'high_tunnel', 'greenhouse_heated', 'aquaponics', 'orchard', 'orchard_grove', 'orchard_terraced', 'field', 'chicken_coop', 'sheep_barn', 'pond', 'root_cellar', 'wood_oven', 'apiary', 'sugar_shack', 'barnyard', 'workshop', 'sawmill', 'schoolroom', 'grain_mill', 'trade_post', 'meeting_hall', 'clinic', 'metal_garage', 'barn', 'equipment_yard', 'helipad', 'boat_dock', 'marina', ...COMFORT_ORDER, ...LEGACY_ORDER];
/** Water & power menu order. */
export const UTILITY_ORDER: readonly string[] = ['well_hand', 'well_drilled', 'cistern', 'water_tower', 'filtration_shed', 'septic', 'solar_array', 'solar_farm', 'garage_solar', 'battery_shed', 'battery_bank', 'generator_shed', 'micro_hydro', 'wind_turbine', 'reservoir'];

/** A placed structure (the game state record). */
export interface Placed {
  id: string;
  kind: string;
  /** Center of the footprint (world units). */
  x: number;
  z: number;
  /** Quarter turns (0..3); 0 = door side facing +z. */
  rot: number;
  /** The look of its walls and roof, and the furnishing sets in it (sim/finishes.ts, sim/furnishSets.ts); the structure record carries them. */
  finish?: import('../../sim/finishes').Finish;
  furnish?: ReadonlyArray<import('../../sim/furnishSetDefs').FurnishSet>;
  /** Finished (the sets show only in a finished home). */
  stage?: number;
}

/** Footprint rect (world) of a piece at a center, including the front clearance. */
export function footprint(def: KitPieceDef, x: number, z: number, rot: number, withFront = true): { x0: number; z0: number; x1: number; z1: number } {
  const q = ((rot % 4) + 4) % 4;
  const hx = def.cellsX * CELL / 2, hz = def.cellsZ * CELL / 2;
  const f = withFront ? def.frontCells * CELL : 0;
  // local rect: x ∈ [-hx, hx], z ∈ [-hz, hz + f]; rotate by q quarter turns
  const corners: Array<[number, number]> = [[-hx, -hz], [hx, -hz], [-hx, hz + f], [hx, hz + f]];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [lx, lz] of corners) {
    const [wx, wz] = rotQ(lx, lz, q);
    x0 = Math.min(x0, x + wx); x1 = Math.max(x1, x + wx);
    z0 = Math.min(z0, z + wz); z1 = Math.max(z1, z + wz);
  }
  return { x0, z0, x1, z1 };
}

/** Rotate a local offset by q quarter turns (counter-clockwise seen from above, +x → −z). */
export function rotQ(lx: number, lz: number, q: number): [number, number] {
  // a yard sited along a diagonal drive stands at a fractional turn (rot * pi / 2, the way three turns the group)
  if (!Number.isInteger(q)) { const th = q * Math.PI / 2, c = Math.cos(th), s = Math.sin(th); return [lx * c + lz * s, -lx * s + lz * c]; }
  switch (((q % 4) + 4) % 4) {
    case 0: return [lx, lz];
    case 1: return [lz, -lx];
    case 2: return [-lx, -lz];
    default: return [-lz, lx];
  }
}

/**
 * Snap a cursor point to the build grid so the footprint's cell edges sit on
 * grid lines (odd-sized footprints center on a cell, even ones on a line).
 */
export function snapCenter(def: KitPieceDef, x: number, z: number, rot: number): [number, number] {
  const odd = (n: number) => n % 2 === 1;
  const q = ((rot % 4) + 4) % 4;
  const nx = q % 2 === 0 ? def.cellsX : def.cellsZ;
  const nz = q % 2 === 0 ? def.cellsZ : def.cellsX;
  const s = (v: number, isOdd: boolean) => isOdd ? (Math.floor(v / CELL) + 0.5) * CELL : Math.round(v / CELL) * CELL;
  return [s(x, odd(nx)), s(z, odd(nz))];
}

/**
 * How a stair or ramp at (x, z) meets the ground: `rise` is the height of the +z end over the -z end of its local frame (world units; a stair
 * built from it climbs toward the higher end), `cross` the sideways fall across its width (rise over run), `low` the ground at the lower end.
 */
export function climbOf(def: KitPieceDef, x: number, z: number, rot: number, height: (x: number, z: number) => number): { rise: number; cross: number; low: number } {
  const hx = def.cellsX * CELL / 2, hz = def.cellsZ * CELL / 2, N = 4;
  const at = (lx: number, lz: number): number => { const [wx, wz] = rotQ(lx, lz, rot); return height(x + wx, z + wz); };
  let a = 0, b = 0, left = 0, right = 0;
  for (let i = 0; i <= N; i++) {
    const lx = -hx + 2 * hx * i / N;
    a += at(lx, -hz) / (N + 1); b += at(lx, hz) / (N + 1);
  }
  for (let j = 0; j <= N; j++) { const lz = -hz + 2 * hz * j / N; left += at(-hx, lz) / (N + 1); right += at(hx, lz) / (N + 1); }
  return { rise: b - a, cross: Math.abs(right - left) / (2 * hx), low: Math.min(a, b) };
}

export interface SiteQuery {
  /** Natural ground height. */
  height(x: number, z: number): number;
  /** Inside the player's parcel. */
  owned(x: number, z: number): boolean;
  /** Water (creek channel) at (x, z). */
  water(x: number, z: number): boolean;
  /** Something already there that isn't a kit piece (the camp). */
  blocked?(x: number, z: number): boolean;
  /** Is (x, z) on a standing solid fence or wall line (within a hand's width)? A graded pad (the flat apron and the retaining wall that holds it) is never laid across one: the wall would stand where the fence runs and the fence would climb its face (sweep place106). */
  fenced?(x: number, z: number): boolean;
  /** Is (x, z) on the drive, the county road or the road's cut and fill? A dome covers the camp and the buildings under it by design, but never a road (sweep place106). */
  roadway?(x: number, z: number): boolean;
  /** Pieces that need a particular kind of ground (a creek bank with fall, a shore): why this one cannot go at (x, z), or null. */
  rule?(kind: string, x: number, z: number): PlaceProblem | null;
  /** The ground is a lot archetype (retaining walls are drawn there); false on the classic forty, where every pad is graded with the gentle skirt and no wall. Absent: a lot. */
  lot?: boolean;
  /** Latitude of the place, degrees (the winter sun's height for the shade rule); 40 when absent. */
  lat?: number;
  /** Unit vector toward the south on this place (sim/compass.ts); absent: +z. */
  south?: readonly [number, number];
  /**
   * Names the ground: two calls that return the same text promise the same answer to every question above, at every point, from any query. A search may then
   * remember where it ended (sim/starterCompound.ts). Leave it out unless every input is in it (land owned, roads, water): without it nothing is remembered.
   */
  rev?(): string;
}

export type PlaceProblem = 'cross_slope' | 'needs_house' | 'needs_slope' | 'no_climb' | 'no_creek' | 'no_head' | 'no_water' | 'not_connected' | 'not_on_bank' | 'not_shore' | 'pier_short' | 'off_parcel' | 'overlaps' | 'on_road' | 'pad_clash' | 'pad_over_road' | 'pad_over_fence' | 'straddles_dome' | 'straddles_skirt' | 'airlock_lane' | 'utility_lane' | 'skirt_too_shallow' | 'earthen_hut' | 'thin_cover' | 'too_deep' | 'too_much_climb' | 'too_steep' | 'water' | 'near_water' | 'water_near_dome' | 'control_block' | 'control_path' | SitingProblem;

const levelOf = (d: KitPieceDef) => d.level ?? 'surface';
/** Do pieces at these levels compete for the same ground? (Bunker rooms go under the yard and houses.) */
const levelsMeet = (a: KitPieceDef, b: KitPieceDef) => levelOf(a) === 'cover' || levelOf(b) === 'cover' ? levelOf(a) === levelOf(b) : levelOf(a) === 'both' || levelOf(b) === 'both' || levelOf(a) === levelOf(b);
/** The shell of a dome piece placed at (x, z): a circle inscribed in its square footprint. */
export const domeCircle = (d: KitPieceDef, x: number, z: number) => ({ x, z, r: d.cellsX * CELL / 2 });

/** How far past a dome's footprint water must stay (world units: the graded pad and terraces, the plant yard and the 40 ft kill zone). */
export const DOME_WATER_MARGIN = 2.5;
/** How far dry ground must run past a crop plot (world units, 1 u = 20 ft: 6 ft) before the creek, pond or river (houses have the flood-plain rule). */
export const CROP_WATER_MARGIN = 0.3;
/** The same for every other graded building (Overlap 102: its earth berm, pad and skirt reach about 0.5 u past the footprint, and on a sloping bank they hang over the channel): 12 ft. */
export const BUILDING_WATER_MARGIN = 0.6;
const CROP_PLOTS: ReadonlySet<string> = new Set(['field', 'garden', 'orchard', 'orchard_grove', 'orchard_terraced']);
/** Pieces that stand in or at the water by design, or are too small to grade a pad of their own: they keep no dry margin (Overlap 102 extends the margin to every other graded surface piece). */
const WET_BY_DESIGN = /^(boat_dock|marina|pond|reservoir|micro_hydro|aquaponics|well_|cistern|water_tower|septic|filtration|pump|outhouse|terrace_|fire_pit|helipad)/;
/** Does this piece keep dry bank between its graded pad and the water? */
/** Would the wall of dome `def` at (x, z) cut through this standing building? */
const cutsThrough = (def: KitPieceDef, x: number, z: number, p: Placed): boolean => { const od = KIT[p.kind], l = levelOf(od); return l !== 'underground' && l !== 'cover' && rectVsCircle(domeCircle(def, x, z), footprint(od, p.x, p.z, p.rot, true)) === 'straddles'; };
/** Would a dome here cut through any of them (`placementProblem` finds this last, after thousands of ground samples: a search for ground asks it first)? */
export const domeCuts = (def: KitPieceDef, x: number, z: number, placed: readonly Placed[]): boolean => levelOf(def) === 'cover' && placed.some(p => cutsThrough(def, x, z, p));
const keepsDryBank = (def: KitPieceDef): boolean => CROP_PLOTS.has(def.id) || (!def.waterside && !def.stilts && !WET_BY_DESIGN.test(def.id));

/** Why a piece can't go here (null = it can). Underground pieces also need underground.ts's rules. */
/** A roofed piece stands this far (u, about 3 ft) off open water (the apron it is graded with must not run into the channel). */
export const WATER_MARGIN = 0.15;
const GROUND_PIECE = /^(garden|field|orchard|pond|reservoir|terrace_|helipad|barnyard|solar_farm|boat_dock|marina|dock|pier|pasture|aquaponics|micro_hydro)/;
export function placementProblem(def: KitPieceDef, x: number, z: number, rot: number, site: SiteQuery, placed: readonly Placed[]): PlaceProblem | null {
  const below = levelOf(def) === 'underground', cover = levelOf(def) === 'cover', round = parseDomeKind(def.id) !== null;
  const r = footprint(def, x, z, rot, !below);
  const N = 4;
  const hs: number[][] = [];
  let wet = 0, dry = 0;
  // a piece at a fractional turn (a yard along a diagonal drive) is tested on its own rotated rectangle, not on the box around it
  const turned = !Number.isInteger(rot);
  const hx = def.cellsX * CELL / 2, hz = def.cellsZ * CELL / 2, f0 = !below ? def.frontCells * CELL : 0;
  const spot = (i: number, j: number): [number, number] => {
    if (!turned) return [r.x0 + (r.x1 - r.x0) * i / N, r.z0 + (r.z1 - r.z0) * j / N];
    const [wx, wz] = rotQ(-hx + 2 * hx * i / N, -hz + (2 * hz + f0) * j / N, rot);
    return [x + wx, z + wz];
  };
  for (let i = 0; i <= N; i++) {
    const row: number[] = [];
    for (let j = 0; j <= N; j++) {
      const [px, pz] = spot(i, j);
      if (round && Math.hypot(px - x, pz - z) > hx + 1e-6) { row.push(site.height(px, pz)); continue; }    // (a dome is a circle: the square's corners are not its ground)
      if (!site.owned(px, pz)) return 'off_parcel';
      if (def.waterside) { if (site.water(px, pz)) wet++; else dry++; }
      else if (site.water(px, pz)) return 'water';
      if (!below && !cover && site.blocked?.(px, pz)) return 'on_road';
      row.push(site.height(px, pz));
    }
    hs.push(row);
  }
  // the 5 x 5 samples above are 1 to 1.5 u apart on a big footprint: a creek (1.2 u wide), the drive (0.55 u) or the county road can slip between them,
  // so the things that are thin lines are tested again on a grid no wider than a drive (0.3 u): water, the camp, the drive, the road's banks, the lot's edge.
  // The ground graded for the piece reaches 0.06 u past its footprint, so what it must keep clear of is tested out to there.
  if (!turned) {
    const m = below ? 0 : 0.06, mw = below ? 0 : WATER_MARGIN, x0 = r.x0 - mw, x1 = r.x1 + mw, z0 = r.z0 - mw, z1 = r.z1 + mw;
    const nx = Math.min(28, Math.ceil((x1 - x0) / 0.3)), nz = Math.min(28, Math.ceil((z1 - z0) / 0.3));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const px = x0 + (x1 - x0) * i / nx, pz = z0 + (z1 - z0) * j / nz;
      if (round && Math.hypot(px - x, pz - z) > hx + 1e-6) continue;
      const inside = px >= r.x0 && px <= r.x1 && pz >= r.z0 && pz <= r.z1;
      const near = px >= r.x0 - m && px <= r.x1 + m && pz >= r.z0 - m && pz <= r.z1 + m;
      if (inside && !site.owned(px, pz)) return 'off_parcel';
      // (a roofed piece keeps WATER_MARGIN off the bank too: its graded apron runs down into the channel otherwise: placement sweep)
      if (!def.waterside && site.water(px, pz) && (inside || (!def.climbs && !GROUND_PIECE.test(def.id)))) return 'water';
      if (near && !below && !cover && site.blocked?.(px, pz)) return 'on_road';
    }
  }
  // a dome covers the camp and the buildings under it by design, but its level pad (the square around the shell and the plant yard's ring, 1 u more) never runs onto a road or the road's bank
  if (cover && !turned && site.roadway) {
    const g = 1.0, x0 = r.x0 - g, x1 = r.x1 + g, z0 = r.z0 - g, z1 = r.z1 + g, nx = Math.min(40, Math.ceil((x1 - x0) / 0.3)), nz = Math.min(40, Math.ceil((z1 - z0) / 0.3));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (site.roadway(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz)) return 'pad_over_road';
  }
  // dry ground all round (owner, 2026-12-21): a crop plot does not run to the lip of the creek bank (the graded plot and its rows would run into the water); the ring just past the footprint is tested
  if (!turned && !below && !cover && !round && !def.waterside && keepsDryBank(def)) {
    const m = (CROP_PLOTS.has(def.id) ? CROP_WATER_MARGIN : BUILDING_WATER_MARGIN) + 0.06, x0 = r.x0 - m, x1 = r.x1 + m, z0 = r.z0 - m, z1 = r.z1 + m;
    const nx = Math.min(40, Math.ceil((x1 - x0) / 0.3)), nz = Math.min(40, Math.ceil((z1 - z0) / 0.3));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      if (i > 0 && i < nx && j > 0 && j < nz) { j = nz - 1; continue; }          // (only the outer ring: the inside was tested above)
      const px = x0 + (x1 - x0) * i / nx, pz = z0 + (z1 - z0) * j / nz;
      if (site.water(px, pz)) return 'near_water';
    }
  }
  // a dome keeps off water by more than its footprint (owner, 2026-11-21): its graded pad and terraces, the plant yard and the 40 ft kill zone reach about this far past the footprint,
  // so a river or pond that close would run over the earthwork
  if (round && !below) {
    const M = DOME_WATER_MARGIN, nn = Math.min(40, Math.ceil((2 * (hx + M)) / 0.3));
    for (let i = 0; i <= nn; i++) for (let j = 0; j <= nn; j++) {
      const px = x - hx - M + 2 * (hx + M) * i / nn, pz = z - hz - M + 2 * (hz + M) * j / nn;
      if (Math.hypot(px - x, pz - z) <= hx + M && site.water(px, pz)) return 'water_near_dome';
    }
  }
  // steepest grade across the footprint along either axis
  let grade = 0;
  const runX = turned ? 2 * hx : r.x1 - r.x0, runZ = turned ? 2 * hz + f0 : r.z1 - r.z0;
  for (let j = 0; j <= N; j++) grade = Math.max(grade, Math.abs(hs[N][j] - hs[0][j]) / runX);
  for (let i = 0; i <= N; i++) grade = Math.max(grade, Math.abs(hs[i][N] - hs[i][0]) / runZ);
  // (a floor hatch stands on its house's graded pad, whatever the natural ground does)
  const isFloorHatch = def.id === 'bunker_floorhatch';
  if (grade > def.maxSlope && !isFloorHatch) return 'too_steep';
  if (def.climbs) {
    const c = climbOf(def, x, z, rot, site.height);
    if (c.cross > 0.4) return 'cross_slope';
    if (Math.abs(c.rise) < def.climbs.min) return 'no_climb';
    if (Math.abs(c.rise) > def.climbs.max) return 'too_much_climb';
  }
  // a pier reaches from the bank out over the water: both must be under it (its grade is the bank's and the bed's, not a pad's)
  if (def.waterside) {
    if (wet < 3 || dry < 3) return 'not_shore';
    // it must run out from the bank, not along it: one end on dry land, the other over the water
    const h = def.cellsZ * CELL / 2 - 0.1, [ax, az] = rotQ(0, h, rot), [bx, bz] = rotQ(0, -h, rot);
    if (site.water(x + ax, z + az) === site.water(x + bx, z + bz)) return 'not_shore';
    // ...and far enough out to be founded in the water: along its axis at least half of it is wet (a pier that only wets its toe lies on the sand), with dry planks to step on
    let wetAxis = 0; const K = 10;
    for (let k = 0; k <= K; k++) { const [qx, qz] = rotQ(0, -h + 2 * h * k / K, rot); if (site.water(x + qx, z + qz)) wetAxis++; }
    // ...and across the shore, not along it: the axis within about 40 degrees of the slope's fall line (the ground gradient at its middle)
    const e = 0.4, gx = site.height(x + e, z) - site.height(x - e, z), gz = site.height(x, z + e) - site.height(x, z - e), gl = Math.hypot(gx, gz);
    if (gl > 0.02) { const [ax2, az2] = rotQ(0, 1, rot); if (Math.abs(ax2 * gx + az2 * gz) / gl < 0.77) return 'not_shore'; }
    if (wetAxis < 0.5 * (K + 1) || wetAxis > 0.85 * (K + 1)) return 'pier_short';
  }
  if (grade > def.maxSlope && !isFloorHatch && !def.waterside) return 'too_steep';
  // a walkout basement stands out of the hill: the ground must fall toward the back of the footprint (local -z)
  if (def.walkoutFall) {
    const q = ((rot % 4) + 4) % 4, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    let front = 0, back = 0, nf = 0, nb = 0;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const [, lz] = rotQ(r.x0 + (r.x1 - r.x0) * i / N - cx, r.z0 + (r.z1 - r.z0) * j / N - cz, -q);
      if (lz > 1e-6) { front += hs[i][j]; nf++; } else if (lz < -1e-6) { back += hs[i][j]; nb++; }
    }
    const run = (def.cellsZ * CELL) / 2;                  // front and back halves' centers stand half a depth apart
    if (nf && nb && (front / nf - back / nb) / run < def.walkoutFall) return 'needs_slope';
  }
  // a floor hatch is built inside a house: the house it stands in is not in its way
  const host = def.id === 'bunker_floorhatch' ? floorHatchHost(x, z, placed) : null;
  if (def.id === 'bunker_floorhatch' && !host) return 'needs_house';
  for (const p of placed) {
    if (host && p.id === host.id) continue;
    const od = KIT[p.kind];
    // a dome's wall must not cut through a building (or a building's footprint through a dome's wall): inside and clear are both fine
    if (cover && cutsThrough(def, x, z, p)) return 'straddles_dome';
    if (levelOf(od) === 'cover' && !below && !cover && rectVsCircle(domeCircle(od, p.x, p.z), r) === 'straddles') return 'straddles_dome';
    if (!levelsMeet(def, od)) continue;
    const o = footprint(od, p.x, p.z, p.rot, levelOf(od) !== 'underground');
    if (r.x0 < o.x1 && r.x1 > o.x0 && r.z0 < o.z1 && r.z1 > o.z0) return 'overlaps';
  }
  return site.rule?.(def.id, x, z) ?? physicalProblem(def, x, z, site, rot, footprint(def, x, z, rot, true));
}

export const PROBLEM_TEXT: Record<PlaceProblem, string> = {
  off_parcel: 'Outside your land: place it inside the property line (the Boundary overlay in the View box draws the line)',
  water: 'In the water: move it onto dry ground (a building keeps 12 ft of dry bank from the creek, pond or lake, a crop plot 6 ft)',
  near_water: 'Too close to the water: slide it back until 6 ft of dry bank (12 ft for a building) lies between it and the creek or pond',
  water_near_dome: 'Too close to water: move the dome or pick another spot (its pad, plant yard and cleared ground need dry land)',
  too_steep: 'Too steep: slide it onto flatter ground (the Terrain overlay shows the slope), or pick a smaller piece',
  overlaps: 'Overlaps another building: slide it clear, or turn it with R',
  on_road: 'On the drive, the camp ground or the county road: move it clear of the road',
  not_connected: 'Start a bunker at a hatch or stairwell, then add rooms wall to wall',
  thin_cover: 'Too little earth over it: this ground is too low. Move it under higher ground',
  too_deep: 'Too deep to dig here: move it to higher ground or a shallower level',
  needs_house: 'A floor hatch goes inside a house, well in from the walls',
  no_climb: 'Nothing to climb here: a stair or ramp goes where the ground steps up between two terraces (turn it with R to run along the slope)',
  too_much_climb: 'The ground climbs too much along it: a stair takes up to 12 ft, a ramp 4 ft. Terrace the slope or switch back',
  cross_slope: 'The ground falls away sideways across it: turn it (R) to run up the hill, not across',
  ...SITING_TEXT,
  pad_clash: 'Its graded pad would cut into a neighbor\'s pad at another level',
  ...BUNKER_PROBLEM_TEXT,
  ...CONTROL_PROBLEM_TEXT,
  straddles_dome: 'The dome\'s wall would cut through a building (or a building would stand across the wall): put it wholly inside or wholly outside',
  pad_over_fence: 'Its flat ground (and the wall that holds it) would be graded across a standing fence or wall: move it clear of the line, or take the fence down first',
  pad_over_road: 'Its flat ground (and the wall that holds it) would be graded over the drive, the camp or the road\'s bank: move it clear of the road',
  no_water: 'Your land has no lake or river wide enough for a dock',
  pier_short: 'The pier has to reach into the water, half of its length over it, and keep some dry planks on the bank: slide it out toward the lake (or back toward land)',
  not_shore: 'A dock runs from dry land out over the water: put one end on the bank and the other in the lake (R turns it)',
  no_creek: 'No creek runs through your land: a turbine needs falling water',
  not_on_bank: 'Put the turbine house on the creek bank, within about 260 ft of the water',
  no_head: 'The creek does not fall far enough here: it needs 8 ft of drop over the penstock (try further downstream)',
  needs_slope: 'The lodge needs a slope that falls away behind it: turn it (R) so the walkout side, the back with the big deck, faces downhill',
};

/** The enclosed building a floor hatch at (x, z) sits in: a home or workshop whose body holds the hatch's whole cell, with a wall's thickness to spare. */
export function floorHatchHost(x: number, z: number, placed: readonly Placed[]): Placed | null {
  const half = CELL / 2 + 0.06;
  for (const p of placed) {
    const d = KIT[p.kind];
    if (!d || (d.category !== 'home' && d.category !== 'work') || d.floorY < 0.02) continue;
    const r = footprint(d, p.x, p.z, p.rot, false);
    // (a lodge's wraparound deck is part of its footprint, but the hatch goes inside the body)
    if (d.walkoutFall) { r.x0 += 0.25; r.x1 -= 0.25; r.z0 += 0.25; r.z1 -= 0.25; }
    if (x - half >= r.x0 && x + half <= r.x1 && z - half >= r.z0 && z + half <= r.z1) return p;
  }
  return null;
}
