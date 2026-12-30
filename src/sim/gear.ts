/**
 * The armory, part 2 (decided with the user: personal kit; watching the
 * place; hardening). Bought like any other goods; what's in the stockpile is
 * in use. Pure.
 *
 *  Personal kit   plate carriers (wounds in a fight hurt less), IFAKs (a
 *                 tourniquet and chest seal on the spot), night vision and a
 *                 thermal monocular (the night watch), GMRS radios (the
 *                 family keeps in touch on the line).
 *  Watching       IR cameras and floodlights (need power), a thermal camera,
 *                 driveway motion sensors, tripwire alarms, the dogs
 *                 (named family pets, sim/pets.ts: they warn, and the ones
 *                 posted on the line also deter).
 *  Hardening      steel entry doors and window bars on the house, sandbag
 *                 positions, a safe room (hide in it like a bunker).
 */
import { fogNow } from './fogFx';
import { fogSightFactor } from './fog';
import { petCare } from './daily';
import type { GameState } from './state';
import type { MaterialId } from './materials';
import { dogWatch } from './pets';
import { ARMORY_LIGHTS, floodlightArmed, floodlightLit } from './lights';
import { hasSafeRoom, houseBarrier } from './houseHardening';
import { GATE_HOUSE, hasGateHouse } from './richSinks';
import { legacyWarning } from './legacyWorks';
import { wallTopPosture } from './wallTops';
import { gatePosture } from './gateSecurity';
import { responseSigns } from './armedResponse';
import { communityPosture } from './watch';

export const KIT_GOODS: MaterialId[] = ['plate_carrier', 'soft_armor', 'helmet', 'ifak', 'nvg', 'thermal', 'radios', 'sw_radio', 'ham_rig', 'radio_mast'];
export const WATCH_GOODS: MaterialId[] = ['cameras', 'thermal_cam', 'driveway_alarm', 'floodlights', 'blackout_curtains', 'wall_insulation', 'gen_baffles', 'gen_vault', 'ai_sensor_module', 'tripwire', 'dog', 'puppy', 'ground_sensor'];
export const HARDEN_GOODS: MaterialId[] = ['steel_door', 'security_door', 'window_bars', 'window_shutters', 'ballistic_panels', 'sandbags', 'safe_room', 'safe_room_hardened', 'trellis_gates', 'gate_intercom', 'gate_motor', 'sally_gate', 'bollards', 'flares', 'gun_mount', 'turret_head', 'gate_house'];
/** What the family packs to leave (sim/bugout.ts). */
export const BUGOUT_GOODS: MaterialId[] = ['bugout_bag', 'bugout_cache'];

const n = (s: GameState, m: MaterialId) => Math.floor(s.stock[m] ?? 0);
export const powered = (s: GameState) => s.utilities.lit.length > 0 || (s.utilities.grid && s.disaster.tracks.grid > 0.5);

/** What the gear adds at the gate. */
export function gearPosture(s: GameState, fighters: number): { detection: number; barrier: number; fight: number; visibility: number; deter: number; signs: number; safeRoom: boolean } {
  const p = powered(s), dogs = dogWatch(s);
  // fog (sim/fog.ts): a visible-light camera, the floodlights and a night-vision tube lose most of their reach in dense fog; thermal (the
  // camera and the handheld) mostly ignores it; the alarm, the trip wire, the dogs and the radios do not care
  const fog = fogNow(s), kCam = fogSightFactor(fog, 'camera'), kEye = fogSightFactor(fog, 'eye'), kNvg = fogSightFactor(fog, 'nvg'), kIr = fogSightFactor(fog, 'thermal');
  const detection0 = Math.round((p && n(s, 'cameras') ? 15 * kCam : 0) + (p && n(s, 'thermal_cam') ? 15 * kIr : 0) + (n(s, 'driveway_alarm') ? 10 : 0) + (n(s, 'floodlights') && floodlightArmed(s, ARMORY_LIGHTS) ? 5 * kEye : 0)
    + (n(s, 'tripwire') ? 5 : 0) + dogs.detection * petCare(s) + (hasGateHouse(s) ? GATE_HOUSE.detection : 0) + legacyWarning(s) + (n(s, 'radios') ? 5 : 0) + Math.min(10, n(s, 'nvg') * 5 * kNvg + n(s, 'thermal') * 5 * kIr));
  // the tops of the walls (sim/wallTops.ts): a live electric fence is an alarm; brush against the walls shades the cameras
  const gs = gatePosture(s), com = communityPosture(s);
  const wt = wallTopPosture(s), detection = Math.max(0, Math.round(detection0 + wt.detection + gs.detection + com.detection - wt.cameraLoss * ((p && n(s, 'cameras') ? 15 * kCam : 0) + (p && n(s, 'thermal_cam') ? 7.5 * kIr : 0))));
  const barrier = houseBarrier(s) + gs.barrier + Math.min(15, n(s, 'sandbags') * 5) + (hasGateHouse(s) ? GATE_HOUSE.barrier : 0);
  const f = Math.max(1, fighters);
  const fight = 1 + 0.08 * Math.min(1, n(s, 'plate_carrier') / f) + 0.04 * Math.min(1, n(s, 'radios') * 2 / f) + 0.05 * Math.min(1, (n(s, 'nvg') + n(s, 'thermal')) / f);
  return { detection, barrier, fight, visibility: (n(s, 'floodlights') && floodlightLit(s, ARMORY_LIGHTS, false) ? 5 : 0), deter: dogs.deter * petCare(s), signs: wt.signsDeter + responseSigns(s), safeRoom: hasSafeRoom(s) };
}

/** A wound in a fight: plates take some of it, and an IFAK on the spot takes more (one is used up). */
export function softenWound(s: GameState, sev: number, gunshot: boolean): number {
  let out = sev;
  const fighters = s.people.filter((p, i) => s.personState[i]?.needs.died == null && (!p.kid || p.age >= 15)).length;
  if (gunshot && n(s, 'plate_carrier') >= Math.max(1, fighters) * 0.5) out *= 0.65;
  if (gunshot && n(s, 'ifak') >= 1) { s.stock.ifak -= 1; out *= 0.7; }
  return Math.round(out);
}
