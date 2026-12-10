/** The four furnishing sets, as data only (no imports, so the drawing can read it without pulling the sim in): sim/furnishSets.ts has the rules. */
export const FURNISH_SETS = ['dining', 'bedroom', 'sitting', 'workroom'] as const;
/** Room kits (docs/buildkit/room-kits.md): a room dressed by what it is used for. Same price and comfort as a set; each has its own furniture. */
export const ROOM_KITS = ['kitchen', 'bunks', 'shop', 'clinic', 'armory', 'school'] as const;
export type GenericSet = (typeof FURNISH_SETS)[number];
export type RoomKit = (typeof ROOM_KITS)[number];
export type FurnishSet = GenericSet | RoomKit;
/** Every set and kit, the order the drawing packs them (the four generic sets first, so an older home looks the same). */
export const ALL_SETS: readonly FurnishSet[] = [...FURNISH_SETS, ...ROOM_KITS];

export interface FurnishSetDef {
  id: FurnishSet;
  name: string;
  blurb: string;
  /** The floor it takes against a wall, in meters (along the wall, out from it). */
  wM: number;
  dM: number;
}

export const SET_DEF: Record<FurnishSet, FurnishSetDef> = {
  kitchen: { id: 'kitchen', name: 'Kitchen', blurb: 'A counter run with a sink, an icebox, open shelves of jars and a work island with stools.', wM: 3.0, dM: 1.85 },
  bunks: { id: 'bunks', name: 'Bunk room', blurb: 'Two bunk beds, a trunk and a lamp: room for four more to sleep.', wM: 2.6, dM: 2.05 },
  shop: { id: 'shop', name: 'Workshop', blurb: 'A bench with a vise, a pegboard tool wall, a table saw and a stool.', wM: 3.0, dM: 1.4 },
  clinic: { id: 'clinic', name: 'Sick room', blurb: 'Two cots, a washstand, a cabinet of supplies and an exam lamp with a tray.', wM: 3.2, dM: 2.0 },
  armory: { id: 'armory', name: 'Gun room', blurb: 'Two steel gun racks, a parts rack of ammo cans and a cleaning bench.', wM: 3.3, dM: 1.3 },
  school: { id: 'school', name: 'Schoolroom corner', blurb: 'A chalkboard on the wall, a teacher\'s table and two school desks with benches.', wM: 2.8, dM: 1.7 },
  dining: { id: 'dining', name: 'Dining and pantry', blurb: 'A table with chairs and a pantry shelf of jars.', wM: 2.2, dM: 2.2 },
  bedroom: { id: 'bedroom', name: 'Bedroom', blurb: 'A dresser, a nightstand, a trunk and a rug by the beds.', wM: 2.6, dM: 1.3 },
  sitting: { id: 'sitting', name: 'Sitting room', blurb: 'Two armchairs on a rug, a bookshelf and a lamp.', wM: 2.6, dM: 1.8 },
  workroom: { id: 'workroom', name: 'Workroom', blurb: 'A workbench with a tool wall, a stool and a rack for gear.', wM: 2.8, dM: 1.2 },
};

