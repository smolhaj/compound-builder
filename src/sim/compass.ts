/**
 * Which way the place faces (docs/layout/variety.md). The game's frame has always had the
 * county road on the +x side and read +x as east, so every place in the county fronted a
 * road on its east line. The frame is kept (the sim, the ground, the raids and the drive all
 * stay in it) and the compass is laid on it instead: a site's `facing` is the side of the
 * place the road runs along. North, the sun, the winter shade, the words "north wall" and the
 * camera a game opens with all read it here. No `facing`: east, exactly as before. Pure.
 */
import type { Site } from './site';

export type Facing = 'E' | 'S' | 'W' | 'N';
/** Quarter turns from the frame's angle (0 = +x, clockwise on the map) to the compass angle (0 = east, clockwise). */
const TURN: Record<Facing, number> = { E: 0, S: 1, W: 2, N: 3 };
export const FACINGS: readonly Facing[] = ['E', 'S', 'W', 'N'];
export const FACING_WORD: Record<Facing, string> = { E: 'east', S: 'south', W: 'west', N: 'north' };

type Placed = { layout?: Pick<NonNullable<Site['layout']>, 'facing'> | null } | null | undefined;
export const facingOf = (site: Placed): Facing => site?.layout?.facing ?? 'E';
export const quarterTurns = (site: Placed): number => TURN[facingOf(site)];
/** Add to a frame angle (0 = +x, π/2 = +z) to get the compass angle (0 = east, π/2 = south). */
export const compassRot = (site: Placed): number => quarterTurns(site) * Math.PI / 2;

const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];
/** A compass vector (east, south) in the frame. */
export function fromCompass(q: number, east: number, south: number): [number, number] {
  const c = COS[q & 3], s = SIN[q & 3];
  return [east * c + south * s, -east * s + south * c];
}
/** A frame vector as (east, south). */
export function toCompass(q: number, dx: number, dz: number): [number, number] {
  const c = COS[q & 3], s = SIN[q & 3];
  return [dx * c - dz * s, dx * s + dz * c];
}
/** Where the noon sun stands: the unit vector toward the south, in the frame. Undefined for a place that faces east (+z, the old arithmetic). */
export const southOf = (site: Placed): readonly [number, number] | undefined => { const q = quarterTurns(site); return q ? fromCompass(q, 0, 1) : undefined; };

/** The opening camera's yaw for this place: the compass stays put on the screen (north up and to the right), the road moves. */
export const homeYaw = (site: Placed): number => { const y = Math.PI / 4 + compassRot(site); return y > Math.PI ? y - 2 * Math.PI : y; };

/** Degrees clockwise from true north of a direction in the frame (0 = north, 90 = east). */
export const bearingOf = (site: Placed, dx: number, dz: number): number => { const [e, s] = toCompass(quarterTurns(site), dx, dz); return (Math.atan2(e, -s) * 180 / Math.PI + 360) % 360; };
/** The orbit camera's yaw that puts north at the top of the picture. */
export const northUpYaw = (site: Placed): number => { const y = compassRot(site); return y > Math.PI ? y - 2 * Math.PI : y; };

// (index: eighths of a turn clockwise from east)
const EIGHTHS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
const IDX = new Map(EIGHTHS.map((w, i) => [w, i]));
/** A bearing as a word: "northeast". */
export const bearingWord = (deg: number): string => EIGHTHS[(Math.round(deg / 45) + 6) % 8];
/** A bearing as one of the four sides of a place: "north". */
export const cardinalWord = (deg: number): string => ['north', 'east', 'south', 'west'][Math.round(((deg % 360) + 360) % 360 / 90) % 4];
/** The compass words of a text written in the frame ("the north forty", "south-east corner") as they are on this place. */
export function turnWords(text: string, site: Placed): string {
  const q = quarterTurns(site);
  if (!q) return text;
  return text.replace(/\b([Nn]orth|[Ss]outh)?(-?)([Ee]ast|[Ww]est)?\b/g, (m, ns: string | undefined, dash: string, ew: string | undefined) => {
    if (!ns && !ew) return m;
    if (dash && !(ns && ew)) return m;
    const i = IDX.get(`${ns ?? ''}${ew ?? ''}`.toLowerCase());
    if (i === undefined) return m;
    let w = EIGHTHS[(i + 2 * q) % 8];
    if (dash) w = w.replace(/^(north|south)/, '$1-');
    return /^[NSEW]/.test(m) ? w[0].toUpperCase() + w.slice(1) : w;
  });
}
