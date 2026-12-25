/**
 * One look at the place, one answer. A card or a board is put together from readouts that call each other (the power summary asks the hookups, the checklist asks the
 * power summary, the defense report asks the wall line), so one reading of the card worked the same readout out up to eighteen times. Inside `reading(s, f)` a readout
 * wrapped in `once` is worked out the first time and handed back after that. Nothing outlives the reading, so nothing can go stale: a click, an order or a day changes the
 * state only after it. `f` must not change the state, and nobody may write on a shared answer (`readOnce.test.ts` freezes them).
 */
import type { GameState } from './state';

let open: { s: GameState; kept: Map<string, unknown> } | null = null;

export function reading<T>(s: GameState, f: () => T): T {
  if (open?.s === s) return f();
  const outer = open;
  open = { s, kept: new Map() };
  try { return f(); } finally { open = outer; }
}

/** Tests only: `off` works every readout out each time it is asked; `kept` is called with every answer that is kept. */
export const readOnceQa: { off: boolean; kept: ((key: string, v: unknown) => void) | null } = { off: false, kept: null };

/** `f()`, or what it gave earlier in this reading of `s` under the same key (the readout's name and its arguments). Outside a reading it just runs. */
export function once<T>(s: GameState, key: string, f: () => T): T {
  if (open?.s !== s || readOnceQa.off) return f();
  const kept = open.kept;
  if (kept.has(key)) return kept.get(key) as T;
  const v = f();
  kept.set(key, v);
  readOnceQa.kept?.(key, v);
  return v;
}
