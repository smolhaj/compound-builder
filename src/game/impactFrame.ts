/**
 * The impact-day camera: the moment a disaster hits (the phase turns to 'impact') the diorama camera glides to a closer, readable frame on the
 * house, chosen by the kind (a fire front wants the tree line behind the house in view, a quake wants the buildings and the ground, a fallout
 * wants the horizon). One glide at the hit: the player's own drag or wheel cancels it and nothing re-frames afterwards. Pure, tested.
 */
import type { DisasterKind } from '../sim/disaster';
import { startFrame, type Frame, type Pt } from './cameraFraming';

/** Orbit radius (world units, 1 = 20 ft) and pitch (radians above the horizon) per kind: closer than the start view of a spread-out place. */
const KIND: Partial<Record<DisasterKind, { radius: number; pitch: number }>> = {
  wildfire: { radius: 40, pitch: 0.52 },
  nuclear: { radius: 46, pitch: 0.46 },
  reactor_meltdown: { radius: 46, pitch: 0.46 },
  ash_winter: { radius: 38, pitch: 0.58 },
  supervolcano: { radius: 42, pitch: 0.5 },
  mega_quake: { radius: 34, pitch: 0.66 },
  pandemic: { radius: 32, pitch: 0.7 },
};
const DEFAULT = { radius: 36, pitch: 0.62 };

/** Closest and farthest an impact frame goes (the house stays readable however wide the place). */
export const IMPACT_MIN_R = 28, IMPACT_MAX_R = 56;

/** The frame for a hit of `kind` over this place: on the buildings near the camp, never wider than IMPACT_MAX_R. */
export function impactFrame(kind: DisasterKind | null | undefined, structures: ReadonlyArray<{ x: number; z: number; unplaced?: boolean }>, camp: Pt): Frame {
  const base = startFrame(structures, camp);
  const k = (kind && KIND[kind]) || DEFAULT;
  // a place of many buildings needs the room its start view already has; a lone house gets the kind's own closer radius
  const radius = Math.max(IMPACT_MIN_R, Math.min(IMPACT_MAX_R, Math.max(k.radius, Math.min(base.radius, k.radius * 1.4))));
  return { x: base.x, z: base.z, radius, pitch: k.pitch };
}

/** True on the frame the phase turns to impact (and only then): `prev` is the phase last frame. */
export function impactBegins(prev: string | null | undefined, now: string | null | undefined): boolean {
  return now === 'impact' && prev !== undefined && prev !== null && prev !== 'impact' && prev !== 'survival';
}
