/**
 * Rate-limited notification for React subscribers of a store that changes every frame.
 *
 * While the clock runs, `gameStore.tick` replaces `game` on every animation frame (the clock moves), and every mounted
 * HUD component that reads the store re-renders sixty times a second. A person cannot read a number that fast, so React
 * is told at most every `ms` (leading edge, then one trailing call with the latest state). Everything that is not React
 * (the world, the frame loop, tests) still uses the store's own `subscribe` and `getState` and sees every change.
 * When `live()` says nothing is churning (the clock is paused), changes go through at once, so a click on a paused game
 * redraws immediately.
 */
export type Listener = () => void;

export interface Throttled {
  subscribe: (l: Listener) => () => void;
  /** Flush a pending trailing notification now (tests). */
  flush: () => void;
}

export function throttledSubscribe(
  source: (notify: Listener) => () => void,
  live: () => boolean,
  ms = 100,
  now: () => number = () => performance.now(),
  setT: (f: () => void, ms: number) => unknown = (f, d) => setTimeout(f, d),
): Throttled {
  const ls = new Set<Listener>();
  let off: (() => void) | null = null, last = -Infinity, timer: unknown = null, pending = false;
  const fire = () => { last = now(); pending = false; timer = null; for (const l of [...ls]) l(); };
  const onChange = () => {
    if (!live() || now() - last >= ms) { fire(); return; }
    if (pending) return;
    pending = true;
    timer = setT(fire, Math.max(0, ms - (now() - last)));
  };
  return {
    subscribe(l) {
      ls.add(l);
      if (!off) off = source(onChange);
      return () => { ls.delete(l); if (!ls.size && off) { off(); off = null; pending = false; timer = null; } };
    },
    flush() { if (pending) fire(); },
  };
}
