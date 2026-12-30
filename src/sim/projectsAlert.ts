/** The Projects chip's amber (pure). */
import { blueprintOf, holdReason, isFinished, orderHold } from './construction';
import { freeDue, freeStock } from './setAside';
import { shortfall, type Stock } from './materials';
import { permitHold } from './paperwork';
import type { GameState, Structure } from './state';
import { isPaceHold } from './legacyDefs';

/**
 * A project the player has to do something about: held for a reason that is not simply the county's permit clock
 * (a plain permit wait is calm: the Projects tab shows the "ready about" date and nothing for you to press), nor materials already on order.
 * Drives the Projects chip's amber; pure (tested).
 */
export function projectNeedsYou(s: GameState, st: Structure): boolean {
  if (isFinished(st) || permitHold(s, st)) return false;
  const why = holdReason(s, st);
  if (!why || isPaceHold(why)) return false;   // (a legacy work at its masons' pace: only the calendar is awaited)
  if (!st.supplied && !orderHold(s, st)) {
    const miss = shortfall(freeStock(s, `s:${st.id}`), blueprintOf(st).stages[st.stage].materials);
    const keys = Object.keys(miss) as Array<keyof Stock>;
    const due: Partial<Record<keyof Stock, number>> = freeDue(s, `s:${st.id}`);
    if (keys.length > 0 && keys.every(k => (due[k] ?? 0) >= (miss[k] ?? 0))) return false;   // it is all on the truck
  }
  return true;
}
