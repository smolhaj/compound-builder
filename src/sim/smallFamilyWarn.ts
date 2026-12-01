/** The early warning for a young small family with no defense (see sim/smallFamily.ts). Pure. */
import type { GameState } from './state';
import { defenseReport } from './defenseReport';
import { ableAdults, smallFamilyOn } from './smallFamily';

/** Same cut as the checklist's Defense row (sim/operational.ts DEFENSE_OK; not imported, to keep encounters.ts out of an import cycle). */
const DEFENSE_OK = 40;

/** The warning for a young small family with no defense to speak of; null when it does not apply. */
export function smallFamilyWarning(s: GameState): string | null {
  if (!smallFamilyOn(s)) return null;
  if (s.clock.t - s.disaster.hitAt > 365 * 3) return null;
  const rep = defenseReport(s);
  if (rep.score >= DEFENSE_OK) return null;
  const n = ableAdults(s);
  return `${n === 1 ? 'One adult' : `${n} adults`} cannot hold a place with no defense. A fence and a rifle each, or a bunker or safe room, before the first crew comes. If one does, take cover and send for help rather than fight in the open.`;
}
