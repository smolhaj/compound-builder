/**
 * The marks a fight leaves on the buildings and the ground, beyond a gap in the line (GDS §8.1 damage states: scorch marks, rubble heaps, bullet-pocked
 * walls; a collapsed wall is laid by raidDamage.ts and broken windows are the house's glass repair). Pure and seeded.
 *
 *   rubble   a heap where a rocket or a charge went off (up to two)
 *   scorch   soot on the wall of a building a blast or a fire reached (drawn as char through the weathering shader, plus a scorched patch at its foot)
 *   pocks    a wall of a building shot full of holes, on the side the fight was on, when a lot of rounds missed
 *
 * They stay until the family mends them (engine.ts works the oldest damage when nothing is under construction), exactly like the fence and the
 * gate: `RaidDamage` rows with hours and a bill. They never weaken the line (PENALTY 0), so nothing here changes a battle's odds.
 */
import type { Battle } from './battleTypes';
import { KIT, footprint } from '../game/buildkit/kit';
import { isFinished } from './construction';
import { pushDamage, openDamage, type RaidDamage } from './raidDamage';
import type { GameState, Structure } from './state';

type Add = (d: Omit<RaidDamage, 'id' | 'day' | 'done' | 'supplied'>) => void;

/** A building's footprint on the ground (a unit square around it when the kit has no piece for it). */
export function boxOf(st: Pick<Structure, 'kind' | 'x' | 'z' | 'rot'>): { x0: number; z0: number; x1: number; z1: number } {
  const def = KIT[st.kind];
  return def ? footprint(def, st.x, st.z, st.rot, false) : { x0: st.x - 0.6, z0: st.z - 0.6, x1: st.x + 0.6, z1: st.z + 0.6 };
}

/** The face of a building that looks toward a point: the point on its wall, the yaw of the outward normal and the face's length. */
export function faceToward(box: { x0: number; z0: number; x1: number; z1: number }, px: number, pz: number): { x: number; z: number; face: number; w: number } {
  const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2, hx = (box.x1 - box.x0) / 2 || 0.5, hz = (box.z1 - box.z0) / 2 || 0.5;
  const dx = px - cx, dz = pz - cz;
  if (Math.abs(dx) / hx > Math.abs(dz) / hz) {
    const sx = dx >= 0 ? 1 : -1;
    return { x: sx > 0 ? box.x1 : box.x0, z: Math.max(box.z0 + 0.15, Math.min(box.z1 - 0.15, pz)), face: Math.atan2(sx, 0), w: box.z1 - box.z0 };
  }
  const sz = dz >= 0 ? 1 : -1;
  return { x: Math.max(box.x0 + 0.15, Math.min(box.x1 - 0.15, px)), z: sz > 0 ? box.z1 : box.z0, face: Math.atan2(0, sz), w: box.x1 - box.x0 };
}

const nameOf = (st: Structure): string => `the ${st.kind.replace(/_/g, ' ')}`;
const nearestStructure = (s: GameState, x: number, z: number, within: number): Structure | null => {
  let best: Structure | null = null, bd = within;
  for (const st of s.structures) {
    if (!isFinished(st)) continue;
    const b = boxOf(st), dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1), d = Math.hypot(dx, dz);
    if (d < bd) { bd = d; best = st; }
  }
  return best;
};

/** Whether a structure already has an open mark of this kind on it. */
const marked = (s: GameState, kind: 'scorch' | 'pocks', st: Structure): boolean => openDamage(s).some(d => d.kind === kind && d.structure === st.id);

/** Soot on a building's wall on the side of a point (a fire put out, a blast against it). */
export function addScorch(s: GameState, st: Structure, px: number, pz: number): boolean {
  if (marked(s, 'scorch', st)) return false;
  const f = faceToward(boxOf(st), px, pz);
  return !!pushDamage(s, { kind: 'scorch', x: f.x, z: f.z, face: f.face, w: f.w, structure: st.id, hours: 6, bill: {}, what: nameOf(st) });
}

/** Lay the marks of a fight (called from applyRaidDamage with its `add`). Returns lines for the outcome card. */
export function layRaidMarks(s: GameState, battle: Battle | null, overrun: boolean, r: () => number, add: Add): string[] {
  const lines: string[] = [];
  if (!battle) return lines;
  const blasts: Array<{ x: number; z: number }> = [];
  for (const e of battle.events) {
    if (e.kind === 'rocket' && !e.from.startsWith('h_')) blasts.push({ x: e.x, z: e.z });
    else if (e.kind === 'charge' && e.ok !== false) blasts.push({ x: e.x, z: e.z });
  }
  // rubble where they went off (up to two), well apart
  let heaps = 0;
  for (const b of blasts) {
    if (heaps >= 2) break;
    if (openDamage(s).some(d => d.kind === 'rubble' && Math.hypot(d.x - b.x, d.z - b.z) < 2)) continue;
    add({ kind: 'rubble', x: b.x, z: b.z, hours: 5 + Math.round(r() * 3), bill: {}, what: 'the yard' });
    heaps++;
  }
  if (heaps) lines.push(heaps === 1 ? 'A blast tore up the yard: there is rubble to clear.' : 'Blasts tore up the yard: there is rubble to clear.');
  // soot on the buildings a blast reached
  let soot = 0;
  for (const b of blasts) {
    const st = nearestStructure(s, b.x, b.z, 3.5);
    if (st && soot < 2 && addScorch(s, st, b.x, b.z)) { soot++; lines.push(`The blast scorched ${nameOf(st)}.`); }
  }
  // bullet holes: a lot of rounds missed, and the crew was at the house or in the yard
  const stray = battle.events.filter(e => e.kind === 'shot' && !e.hit && !e.from.startsWith('h_')).length;
  const inYard = overrun || battle.raid?.reached === 'yard' || battle.raid?.reached === 'house' || battle.events.some(e => e.kind === 'breach');
  if (stray >= 10 && inYard) {
    const fight = battle.events.find(e => e.kind === 'breach') as { x: number; z: number } | undefined ?? blasts[0];
    const home = s.structures.filter(st => isFinished(st) && /house|cabin|cottage|lodge|farmhouse|home|trailer|container_house/.test(st.kind));
    let target: Structure | null = null, bd = Infinity;
    for (const st of home) { const d = fight ? Math.hypot(st.x - fight.x, st.z - fight.z) : 0; if (d < bd) { bd = d; target = st; } }
    if (target && !marked(s, 'pocks', target)) {
      const f = faceToward(boxOf(target), fight?.x ?? target.x, fight?.z ?? target.z + 5);
      if (pushDamage(s, { kind: 'pocks', x: f.x, z: f.z, face: f.face, w: f.w, structure: target.id, hours: 6 + Math.min(8, Math.round(stray / 4)), bill: { hardware: 1 }, what: nameOf(target) })) lines.push(`Bullets chewed up the wall of ${nameOf(target)}.`);
    }
  }
  return lines;
}
