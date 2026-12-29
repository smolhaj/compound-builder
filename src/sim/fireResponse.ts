/**
 * The wildfire answer (docs/depth/disasters.md). On Standard the fire front no longer rolls on the first morning whatever the family does:
 * it is resolved when the family has answered "go, or stay and defend" (or, if nobody does, on day 6 as a "go"), and what burns follows the
 * answer and the preparation made in the warning days (a wet-down, a pump and hose, a firebreak). Cozy and Hardcore keep the old day-0 roll.
 *
 * The multipliers below scale the same burn chance the Fire overlay shows (sim/fireRisk.ts `burnChance`), so a careful player can read the
 * odds before the fire: leaving is the old chance, staying with a pump cuts a house's chance to about a third, a paid crew to under a third.
 * Pure; the answers are read from the saved decision records (no new state).
 */
import type { GameState } from './state';
import { feltOf } from './felt/state';

export type FireStance = 'crew' | 'stay' | 'go';
export type FireReady = 'none' | 'ready' | 'pump';
export type FireBreak = 'none' | 'hand' | 'dozer';

/** The new rules apply on Standard only (an unset difficulty is Standard, as in the decision cards). */
export const fireDepthOn = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

/** What the family decided at the "go, or stay and defend" card (null: not yet). */
export function stanceOf(s: Pick<GameState, 'disaster'>): FireStance | null {
  const o = feltOf(s)?.cards.done['wildfire:go_or_stay'];
  return o === 'crew' || o === 'stay' || o === 'go' ? o : null;
}

const physDone = (s: Pick<GameState, 'disaster'>, id: string): string | undefined =>
  (s.disaster.fx?.physical as { cards?: Record<string, { done?: string }> } | undefined)?.cards?.[id]?.done;

/** The warning-days preparation: wet-down and gutters, or a pump and hose. */
export function readyOf(s: Pick<GameState, 'disaster'>): FireReady { const d = physDone(s, 'w_ready'); return d === 'ready' || d === 'pump' ? d : 'none'; }
/** The firebreak cut before the front: by hand or by dozer. */
export function breakOf(s: Pick<GameState, 'disaster'>): FireBreak { const d = physDone(s, 'w_break'); return d === 'hand' || d === 'dozer' ? d : 'none'; }

/** Has the family answered this warning-days card at all ("wait and see" counts: it does not come again)? */
export const prepAnswered = (s: Pick<GameState, 'disaster'>, id: 'w_ready' | 'w_break'): boolean => physDone(s, id) !== undefined;
/** What the family has decided about the fire so far, as a short key for the HUD's memos. */
export const fireKey = (s: Pick<GameState, 'disaster'>): string => (s.disaster.kind === 'wildfire' ? `${physDone(s, 'w_ready') ?? ''}/${physDone(s, 'w_break') ?? ''}/${stanceOf(s) ?? ''}/${s.disaster.done?.includes('fire_front') ? 1 : 0}` : '');

/** Days after the hit when an unanswered front is resolved anyway (the family went). */
export const FRONT_LATEST_DAY = 6;

/** Is the front to be resolved today? Standard waits for the answer; the others roll on day 0 as they always did. */
export function frontDue(s: GameState, day: number): boolean {
  if (!fireDepthOn(s)) return day === 0;
  return day >= 1 && (stanceOf(s) !== null || day >= FRONT_LATEST_DAY);
}

/** The factor on a building's burn chance: preparation, then the stand taken. `adults` is how many grown-ups can fight, `water` how near open water is to the building (sim/farmPond.ts fireWaterAt, 0 to 1): a family that stays has something to pump. */
export function fireMult(s: Pick<GameState, 'disaster'>, home: boolean, stance: FireStance, adults: number, water = 0): number {
  const ready = readyOf(s), brk = breakOf(s);
  let m = 1;
  if (ready !== 'none') m *= 0.85;
  if (brk === 'dozer') m *= 0.65; else if (brk === 'hand') m *= 0.85;
  if (stance === 'crew') m *= home ? 0.3 : 0.5;
  else if (stance === 'stay') m *= home ? (ready === 'pump' ? 0.3 : adults >= 2 ? 0.45 : 0.7) : (ready === 'pump' ? 0.7 : 0.9);
  if (stance === 'stay' && adults > 0) m *= 1 - 0.1 * water;
  return m;
}

/** Price of each warning-days step (dollars; the by-hand firebreak costs a day of work instead). */
export const FIRE_PREP_USD = { ready: 120, pump: 650, dozer: 900 } as const;
export const FIRE_BREAK_HAND_HOURS = 14;
