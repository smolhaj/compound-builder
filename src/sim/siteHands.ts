/**
 * Who is on a building site right now (a look-only readout for the world's site dressing, docs/buildkit/construction-stages.md).
 * A person whose task is "build" on a structure counts one; a hired crew counts its four while its weekday hours (8 to 5) are running.
 * Pure: reads the state, changes nothing, never saved.
 */
import { CREW_HOURS, CREW_SIZE } from './crews';
import { dayIndex, hourOf, type GameState } from './state';

/** At most this many workers are drawn on one site, whatever the crowd (a work party of twelve still reads as a crew). */
export const SITE_HANDS_MAX = 4;

/** Structure or wall run id → hired hands at work on it now (the family's own builders are drawn as themselves). */
export function hiredHands(s: Pick<GameState, 'clock' | 'crews'>): Record<string, number> {
  const out: Record<string, number> = {}, h = hourOf(s.clock.t);
  if (dayIndex(s.clock.t) % 7 < 5 && h >= CREW_HOURS[0] && h < CREW_HOURS[1]) for (const c of s.crews) out[c.target] = Math.min(SITE_HANDS_MAX, (out[c.target] ?? 0) + CREW_SIZE);
  return out;
}

/** Structure id → people at work on it now (only sites with someone on them are listed). */
export function siteHands(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ps of s.personState) if (ps.task === 'build' && ps.target) out[ps.target] = (out[ps.target] ?? 0) + 1;
  const h = hourOf(s.clock.t), crewDay = dayIndex(s.clock.t) % 7 < 5 && h >= CREW_HOURS[0] && h < CREW_HOURS[1];
  if (crewDay) for (const c of s.crews) out[c.target] = (out[c.target] ?? 0) + CREW_SIZE;
  for (const k of Object.keys(out)) out[k] = Math.min(SITE_HANDS_MAX, out[k]);
  return out;
}
