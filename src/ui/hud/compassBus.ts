/** The line from the canvas to the HUD compass (Compass.tsx): the bearing the camera looks along, in degrees clockwise from true north, only when it has changed by half a degree. */
type Listener = (deg: number) => void;
let last = 0, fn: Listener | null = null;
export const compassBus = {
  /** The canvas's own way to turn the Diorama camera north up (set while a world is mounted). */
  faceNorth: null as (() => void) | null,
  listen(f: Listener): () => void { fn = f; f(last); return () => { if (fn === f) fn = null; }; },
  set(deg: number): void { if (Math.abs(((deg - last + 540) % 360) - 180) < 0.5) return; last = deg; fn?.(deg); },
};
