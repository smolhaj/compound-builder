/**
 * Where the questioning is staged (game/battle/QuestionCam.ts): open ground in the yard, in front of the barn when there is one. Pure. The kneeling man, the two
 * people who face him and the path they walk in on must all stand clear of every building, wall, tree and bush box and of anything the renderer's walker cannot enter.
 */
export interface SpotBox { x0: number; x1: number; z0: number; z1: number }
export interface Spot { x: number; z: number; /** atan2(dx, dz) from the prisoner toward the questioners. */ face: number }

const MARGIN = 0.28;
const inBox = (b: SpotBox, x: number, z: number, m: number) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;

/** The cast's footprints for a spot: the man, the two standing places, and the line they walk in along. */
export function castPoints(s: Spot): Array<{ x: number; z: number }> {
  const fx = Math.sin(s.face), fz = Math.cos(s.face), px = Math.cos(s.face), pz = -Math.sin(s.face);
  const out = [{ x: s.x, z: s.z }, { x: s.x - px * 0.2, z: s.z - pz * 0.2 }];
  for (const d of [0.5, 1.0, 1.6, 2.1]) for (const side of [0.13, -0.3, 0.5, -0.7]) out.push({ x: s.x + fx * d + px * side, z: s.z + fz * d + pz * side });
  return out;
}

export function spotClear(s: Spot, boxes: readonly SpotBox[], blocked: (x: number, z: number) => boolean): boolean {
  return castPoints(s).every(p => !blocked(p.x, p.z) && !boxes.some(b => inBox(b, p.x, p.z, MARGIN)));
}

/**
 * The nearest clear spot to `around` (a barn's door or the house), ring by ring, facing `toward` (where the household comes from) when that is clear, else any
 * other way round. Null when the place is so cluttered that nothing fits (the caller skips the scene).
 */
export function questionSpot(around: { x: number; z: number }, toward: { x: number; z: number }, boxes: readonly SpotBox[], blocked: (x: number, z: number) => boolean, ground?: (x: number, z: number) => number): Spot | null {
  // level ground first (a cast on a road cut tilts, and a stock tank or barrel beside them hangs in the air); when nowhere near is level, any clear spot still does
  if (ground) {
    const lv = findSpot(around, toward, boxes, blocked, ground);
    if (lv) return lv;
  }
  return findSpot(around, toward, boxes, blocked);
}

/** The cast's footprints stand within this much height of each other (a person is 0.28 tall). */
export const SPOT_RELIEF = 0.05;
export const spotLevel = (s: Spot, ground: (x: number, z: number) => number): boolean => {
  let lo = Infinity, hi = -Infinity;
  for (const p of castPoints(s)) { const y = ground(p.x, p.z); if (y < lo) lo = y; if (y > hi) hi = y; }
  return hi - lo <= SPOT_RELIEF;
};

function findSpot(around: { x: number; z: number }, toward: { x: number; z: number }, boxes: readonly SpotBox[], blocked: (x: number, z: number) => boolean, ground?: (x: number, z: number) => number): Spot | null {
  const home = Math.atan2(toward.x - around.x, toward.z - around.z);
  for (const r of [0.9, 1.3, 1.8, 2.4, 3.2, 4, 5, 6.5, 8]) {
    for (let k = 0; k < 16; k++) {
      const a = home + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8), x = around.x + Math.sin(a) * r, z = around.z + Math.cos(a) * r;
      // (the household walks in from the house side when it can: the camera then has the open yard behind the questioners)
      for (const turn of [0, 0.5, -0.5, Math.PI]) {
        const s: Spot = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, face: Math.atan2(toward.x - x, toward.z - z) + turn };
        if (spotClear(s, boxes, blocked) && (!ground || spotLevel(s, ground))) return s;
      }
    }
  }
  return null;
}
