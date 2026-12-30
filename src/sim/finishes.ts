/**
 * Finishes: the look of a house's or outbuilding's walls and roof (docs/buildkit/buildkit-pass.md). Pure data and rules.
 * A finish is only a look: price, hours, fire, cover, heat and every other number stay the building's own (housing styles
 * keep their own material and numbers). It is chosen when the piece is placed, and can be changed later on the selected
 * building for nothing (it is paint, shakes and siding, not a build stage). Stored as the optional `Structure.finish`.
 * The geometry swaps shared kit materials (game/buildkit/shell.ts `applyFinish`), so a finish adds no draw calls.
 */

import { isLegacyKind } from './legacyDefs';

export type WallFinish = 'board_batten' | 'lap' | 'painted_lap' | 'log' | 'stone' | 'stucco' | 'shake'
  // dressed limestone: only a legacy work is laid in it, by the family's own answer (sim/legacyWorks.ts), never picked as a look
  | 'cut_stone'
  // painted steel (the container house): its boxes are its walls, so a look is a coat of paint or boards over them
  | 'steel_rust' | 'steel_forest' | 'steel_navy' | 'steel_grey';
export type RoofFinish = 'standing_seam' | 'asphalt' | 'shake' | 'sod';
export interface Finish { wall?: WallFinish; roof?: RoofFinish }

export interface FinishInfo { id: string; name: string; blurb: string }

export const WALL_FINISHES: Record<WallFinish, FinishInfo> = {
  board_batten: { id: 'board_batten', name: 'Board and batten', blurb: 'Upright boards with narrow strips over the seams: the barn look.' },
  lap: { id: 'lap', name: 'Lap siding', blurb: 'Overlapping horizontal boards, left to weather a warm brown.' },
  painted_lap: { id: 'painted_lap', name: 'Painted lap siding', blurb: 'The same boards under white paint.' },
  log: { id: 'log', name: 'Log', blurb: 'Round logs with crossed ends at the corners.' },
  stone: { id: 'stone', name: 'Fieldstone', blurb: 'Laid-up fieldstone, gray and tan.' },
  cut_stone: { id: 'cut_stone', name: 'Cut limestone', blurb: 'Squared, coursed blocks of pale limestone with fine joints.' },
  stucco: { id: 'stucco', name: 'Stucco', blurb: 'Sandy, slightly rough plaster in a warm cream.' },
  shake: { id: 'shake', name: 'Cedar shingles', blurb: 'Rows of split cedar shingles that silver with age.' },
  steel_rust: { id: 'steel_rust', name: 'Rust-red steel', blurb: 'Container steel in a weathered rust-red coat.' },
  steel_forest: { id: 'steel_forest', name: 'Forest-green steel', blurb: 'Container steel in a deep forest green.' },
  steel_navy: { id: 'steel_navy', name: 'Navy steel', blurb: 'Container steel in a dark navy blue.' },
  steel_grey: { id: 'steel_grey', name: 'Gray steel', blurb: 'Container steel in a flat shipyard gray.' },
};
export const ROOF_FINISHES: Record<RoofFinish, FinishInfo> = {
  standing_seam: { id: 'standing_seam', name: 'Standing-seam metal', blurb: 'Steel panels with raised seams; sheds snow and rain.' },
  asphalt: { id: 'asphalt', name: 'Asphalt shingles', blurb: 'Gray asphalt shingles in staggered courses.' },
  shake: { id: 'shake', name: 'Cedar shakes', blurb: 'Split cedar, brown to silver.' },
  sod: { id: 'sod', name: 'Sod', blurb: 'Turf over a membrane: green in summer, a look from the hills of old country.' },
};
export const WALL_ORDER: readonly WallFinish[] = ['board_batten', 'lap', 'painted_lap', 'log', 'stone', 'stucco', 'shake', 'steel_rust', 'steel_forest', 'steel_navy', 'steel_grey'];
export const ROOF_ORDER: readonly RoofFinish[] = ['standing_seam', 'asphalt', 'shake', 'sod'];

const HOUSE_WALLS: readonly WallFinish[] = ['board_batten', 'lap', 'painted_lap', 'log', 'stone', 'stucco', 'shake'];
const CONTAINER_WALLS: readonly WallFinish[] = ['steel_rust', 'steel_forest', 'steel_navy', 'steel_grey', 'board_batten'];
const CONTAINER_ROOFS: readonly RoofFinish[] = ['standing_seam', 'asphalt', 'sod'];   // (flat roofs: no pitched shakes)
const SHED_WALLS: readonly WallFinish[] = ['board_batten', 'lap', 'painted_lap', 'log', 'stone', 'shake'];

/** The pieces that take a finish: houses take every look, wooden outbuildings the plainer ones. */
export const FINISHABLE: Readonly<Record<string, { walls: readonly WallFinish[]; roofs: readonly RoofFinish[] }>> = Object.fromEntries([
  ...['timber_cabin', 'log_house', 'cottage', 'guest_house', 'moms_house', 'farmhouse', 'modular_home'].map(k => [k, { walls: HOUSE_WALLS, roofs: ROOF_ORDER }] as const),
  // the housing styles (look only): a lodge and a stone house take any cladding and roof; the solar lodge keeps its roof (the panels sit on it);
  // a container house takes a coat of paint or boards over its steel boxes and a flat-roof look; both boxes and the roof deck follow it
  ['container_house', { walls: CONTAINER_WALLS, roofs: CONTAINER_ROOFS }] as const,
  ...['lodge', 'lodge_plinth', 'stone_house'].map(k => [k, { walls: HOUSE_WALLS, roofs: ROOF_ORDER }] as const),
  ['lodge_solar', { walls: HOUSE_WALLS, roofs: [] as readonly RoofFinish[] }] as const,
  ...['outhouse', 'chicken_coop', 'sheep_barn', 'barn', 'schoolroom', 'grain_mill', 'trade_post', 'meeting_hall', 'clinic'].map(k => [k, { walls: SHED_WALLS, roofs: ROOF_ORDER }] as const),
]);

export const isFinishable = (kind: string): boolean => kind in FINISHABLE;
export const wallChoices = (kind: string): readonly WallFinish[] => FINISHABLE[kind]?.walls ?? [];
export const roofChoices = (kind: string): readonly RoofFinish[] => FINISHABLE[kind]?.roofs ?? [];

/** A finish cleaned against what the piece can take (anything else is dropped); undefined when nothing is left. */
export function cleanFinish(kind: string, f: Finish | undefined | null): Finish | undefined {
  if (f && isLegacyKind(kind)) return f.wall === 'stone' || f.wall === 'cut_stone' ? { wall: f.wall } : undefined;   // (its stone is the family's choice, not a look: no picker)
  if (!f || !isFinishable(kind)) return undefined;
  const out: Finish = {};
  if (f.wall && wallChoices(kind).includes(f.wall)) out.wall = f.wall;
  if (f.roof && roofChoices(kind).includes(f.roof)) out.roof = f.roof;
  return out.wall || out.roof ? out : undefined;
}

/** The finish in words for a card: "Stucco, sod roof", or null when it is as designed. */
export function finishWords(f: Finish | undefined): string | null {
  if (!f || (!f.wall && !f.roof)) return null;
  const bits: string[] = [];
  if (f.wall) bits.push(WALL_FINISHES[f.wall].name);
  if (f.roof) bits.push(`${ROOF_FINISHES[f.roof].name.toLowerCase()} roof`);
  return bits.join(', ');
}

/** What the Build menu card says a piece can take, or null. */
export function finishChoicesLine(kind: string): string | null {
  const d = FINISHABLE[kind];
  if (!d) return null;
  const bits = [d.walls.length ? `walls in ${d.walls.map(w => WALL_FINISHES[w].name.toLowerCase()).join(', ')}` : '', d.roofs.length ? `roof in ${d.roofs.map(r => ROOF_FINISHES[r].name.toLowerCase()).join(', ')}` : ''].filter(Boolean);
  return `Finishes: ${bits.join('; ')}. A look only: it changes no price or strength.`;
}

/** A short key for a structure's look, furnishing and age tier (sim/buildingAge.ts): the drawing is made again when it changes. */
export const looksKey = (st: { finish?: Finish; furnish?: readonly string[]; age?: number }): string => `${st.finish?.wall ?? ''}.${st.finish?.roof ?? ''}.${st.furnish?.join(',') ?? ''}${st.age ? '.a' + st.age : ''}`;
