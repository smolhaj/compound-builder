/**
 * Household signals (docs/depth/security.md): how the people at work outside the wall learn a crew is coming. A code costs a little, and it
 * only works as well as the household has practiced it (shooting drills, sim/courses.ts readiness). Pure; opt-in (`Security.signal`).
 */
import type { GameState } from './state';
import { hourOf } from './state';
import { readiness } from './courses';
import { fogSightK } from './fogFx';
import { securityOf } from './securityState';
import { log } from './economy';

export type SignalKind = 'bell' | 'whistles' | 'flags';
export const SIGNAL: Record<SignalKind, { label: string; warn: number; hint: string }> = {
  bell: { label: 'Yard bell', warn: 0.3, hint: 'Carries to the far field in any weather, day or night. $45.' },
  whistles: { label: 'Whistles', warn: 0.2, hint: 'A whistle on every adult and teen: $4 each. Thin in the dark and wind.' },
  flags: { label: 'Flag code', warn: 0.16, hint: 'Silent, but it needs eyes: useless at night and in fog. $25.' },
};
const night = (s: GameState): boolean => { const h = hourOf(s.clock.t); return h >= 20 || h < 6; };

export const signalOf = (s: GameState): SignalKind | null => s.security?.signal ?? null;
export const signalCost = (s: GameState, k: SignalKind): number => k === 'bell' ? 45 : k === 'flags' ? 25 : 4 * s.people.filter(p => !p.kid || p.age >= 13).length;

/** How well the household has practiced it: a third untrained, all of it at full readiness. */
export const practice = (s: GameState): number => 0.35 + 0.65 * readiness(s);

/** Extra chance (0-0.3) that each person caught outside runs in, now. */
export function signalWarn(s: GameState): number {
  const k = signalOf(s);
  if (!k) return 0;
  const dark = night(s);
  const cond = k === 'flags' ? (dark ? 0.1 : fogSightK(s, 'eye')) : k === 'whistles' ? (dark ? 0.7 : 1) : 1;
  return SIGNAL[k].warn * practice(s) * cond;
}

/** Adopt a code (paid when chosen); null clears it for free. Returns why not, or null. */
export function setSignal(s: GameState, k: SignalKind | null): string | null {
  const sec = securityOf(s);
  if (k === null) { sec.signal = null; return null; }
  if (sec.signal === k) return null;
  const c = signalCost(s, k);
  if (s.money < c) return `needs $${c}`;
  s.money -= c; sec.signal = k;
  log(s, `The family settled on a signal: ${SIGNAL[k].label.toLowerCase()}. It works as well as it is practiced.`);
  return null;
}
