/**
 * The endless sandbox (user, task #34): there is no scripted final collapse, so each later era leans on the place a
 * little harder instead. The pressure multiplies how often and how many come (opsec.raidPressure): 1 in era I, then
 * a step an era up to a ceiling, so a century-old dynasty is still being tested without ever being buried. Cozy
 * barely moves, Standard stays fair, Hardcore climbs steeply. Pure.
 */
import type { GameState } from './state';
import { dayIndex } from './state';

const STEP: Record<string, [step: number, cap: number]> = { cozy: [0.03, 1.2], standard: [0.08, 1.6], hardcore: [0.16, 2.4] };

/** Late pressure (docs/depth/latelife.md): Standard only, from year LATE.FROM on, +LATE.STEP a year to at most LATE.CAP. A place that has stood a decade is known to everyone. */
export const LATE = { FROM: 10, STEP: 0.03, CAP: 1.2 } as const;
export function latePressure(s: Pick<GameState, 'disaster' | 'clock'>): number {
  if ((s.disaster?.difficulty ?? 'standard') !== 'standard' || !s.clock) return 1;
  const years = Math.floor(dayIndex(s.clock.t) / 365);
  return Math.min(LATE.CAP, 1 + LATE.STEP * Math.max(0, years - LATE.FROM));
}

export function eraPressure(s: Pick<GameState, 'lineage' | 'disaster'> & Partial<Pick<GameState, 'clock'>>): number {
  const n = Math.max(0, (s.lineage?.era ?? 1) - 1);
  const [step, cap] = STEP[s.disaster?.difficulty ?? 'standard'] ?? STEP.standard;
  return Math.min(cap, 1 + step * n) * (s.clock ? latePressure({ disaster: s.disaster, clock: s.clock }) : 1);
}
