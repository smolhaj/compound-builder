/**
 * One clock for the personal cards of the quiet years (owner-approved 2026-12-29): a say in courtship and an apprentice year
 * (sim/familyChoices.ts), and any later one (a county fair) ask the same question before they show: `quietCardDue(s, day)`. When a card
 * goes up, `noteQuietCard(s, day, id)` starts the gap again, so there is at most one such card in a quiet stretch, whoever made it.
 *
 * Quiet means: peace (never a warning, an impact or the years after one), nobody at the gate or on the way, no other card up, somebody
 * home to answer, no death or taking within six weeks, no break-in within three, no caller in the last few days. Pure; no dice.
 */
import { feltCardPending } from './felt/state';
import { nobodyHome } from './orphans';
import { emptyNow } from './weekender';
import type { GameState } from './state';

export const QUIET = {
  /** Days between two personal cards of any kind. */
  GAP: 60,
  /** The first weeks on the place are for settling in. */
  FROM: 30,
  /** Days after any caller at the gate, after a break-in or a raid, and after a death or a taking. */
  CALLER: 4, RAID: 21, MOURN: 45,
} as const;
export interface QuietClock { last: number; id: string }

const HARD = /^(break_in|looters|gang|militia|patrol|tunnelers|ransom|horde|requisition)$/;

/** Someone of the household died or was taken within the last six weeks. */
export const inMourning = (s: GameState): boolean => s.personState.some(p => p.needs.died != null && !p.needs.left && s.clock.t - p.needs.died < QUIET.MOURN);

/** Is a quiet-year card due today? The one question every such card asks (the caller adds its own conditions). */
export function quietCardDue(s: GameState, day: number): boolean {
  const g = s.gate, d = s.disaster;
  if (day < QUIET.FROM || d.phase !== 'peace' || (!!d.kind && s.clock.t >= d.hitAt)) return false;
  if (g.pending || g.incoming || g.card || g.aftermath || feltCardPending(s) || s.ending) return false;
  if (nobodyHome(s) || emptyNow(s) || !s.personState.some(p => p.needs.died == null)) return false;
  if (g.quiet && day - g.quiet.last < QUIET.GAP) return false;
  for (let i = g.history.length - 1; i >= 0 && day - g.history[i].day < QUIET.RAID; i--) if (day - g.history[i].day < QUIET.CALLER || HARD.test(g.history[i].kind)) return false;
  return !inMourning(s);
}
/** A quiet-year card went up. */
export function noteQuietCard(s: GameState, day: number, id: string): void { s.gate.quiet = { last: day, id }; }
