/** The four furnishing sets, as data only (no imports, so the drawing can read it without pulling the sim in): sim/furnishSets.ts has the rules. */
export const FURNISH_SETS = ['dining', 'bedroom', 'sitting', 'workroom'] as const;
export type FurnishSet = (typeof FURNISH_SETS)[number];

export interface FurnishSetDef {
  id: FurnishSet;
  name: string;
  blurb: string;
  /** The floor it takes against a wall, in meters (along the wall, out from it). */
  wM: number;
  dM: number;
}

export const SET_DEF: Record<FurnishSet, FurnishSetDef> = {
  dining: { id: 'dining', name: 'Dining and pantry', blurb: 'A table with chairs and a pantry shelf of jars.', wM: 2.2, dM: 2.2 },
  bedroom: { id: 'bedroom', name: 'Bedroom', blurb: 'A dresser, a nightstand, a trunk and a rug by the beds.', wM: 2.6, dM: 1.3 },
  sitting: { id: 'sitting', name: 'Sitting room', blurb: 'Two armchairs on a rug, a bookshelf and a lamp.', wM: 2.6, dM: 1.8 },
  workroom: { id: 'workroom', name: 'Workroom', blurb: 'A workbench with a tool wall, a stool and a rack for gear.', wM: 2.8, dM: 1.2 },
};

