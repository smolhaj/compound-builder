/** Scroll cue for a sideways strip (the phone action bar's panel buttons): which edges have more to scroll to. Pure. */
export interface StripCue { left: boolean; right: boolean }
/** `slop` ignores sub-pixel rounding at either end. */
export function stripCue(scrollLeft: number, clientWidth: number, scrollWidth: number, slop = 2): StripCue {
  return { left: scrollLeft > slop, right: scrollLeft + clientWidth < scrollWidth - slop };
}
/** Where a click on an edge arrow scrolls to: most of a strip's width, so the last button seen stays in view. */
export const stripStep = (clientWidth: number): number => Math.max(36, Math.round(clientWidth * 0.75));
