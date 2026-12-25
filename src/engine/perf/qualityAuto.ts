/**
 * Automatic graphics quality (pure: no THREE, no DOM; the canvas feeds it).
 *
 * Start: `pickStartTier` guesses a tier from what the browser tells us about the device (cores, memory, the WebGL renderer string).
 * It is deliberately conservative: nothing starts on High by itself while `AUTO_HIGH` is off, anything else starts on Medium, a software renderer on Low.
 * Run: `FrameBudget` watches the frame time and says "step down" when it stays over budget; it never says "step up" (the player does that,
 * from Settings), so the picture never gets better and worse again by itself.
 */
export type Tier = 'high' | 'medium' | 'low';

export interface DeviceInfo {
  /** navigator.hardwareConcurrency (0 / undefined when unknown). */
  cores?: number;
  /** navigator.deviceMemory in GB (Chromium only; capped at 8 by the browser). */
  memoryGB?: number;
  /** UNMASKED_RENDERER_WEBGL, or '' when hidden. */
  gpu?: string;
  /** window.devicePixelRatio. */
  dpr?: number;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/i;
const STRONG = /apple (m\d|gpu)|apple,.*metal renderer|nvidia|geforce|rtx|radeon (rx|pro)|\bamd radeon rx|arc a\d/i;
const WEAK = /intel.*(hd|uhd|iris(?! xe max))|mali|adreno|powervr|videocore|vivante|apple a\d/i;

/** A known-strong GPU (Apple M-series incl. Pro / Max / Ultra and the generic "Apple GPU" string Safari gives, discrete NVIDIA / Radeon RX, Arc). */
export function isStrongGpu(gpu: string): boolean { return STRONG.test(gpu); }

/** Until real frame times from an M1 Pro are in, nothing starts on High by itself; the player opts in (and it is remembered). Flip to allow it. */
export const AUTO_HIGH = false;

export function pickStartTier(d: DeviceInfo, autoHigh: boolean = AUTO_HIGH): Tier {
  const gpu = d.gpu ?? '';
  if (SOFTWARE.test(gpu)) return 'low';
  if ((d.memoryGB ?? 8) <= 2 || (d.cores ?? 8) <= 2) return 'low';
  // a normal non-gaming laptop (integrated Intel / Mali / Adreno graphics, or 4 GB / 4 cores) starts with no shadows or post-processing
  if (WEAK.test(gpu) || (!STRONG.test(gpu) && ((d.memoryGB ?? 8) <= 4 || (d.cores ?? 8) <= 4))) return 'low';
  if (autoHigh && STRONG.test(gpu) && (d.cores ?? 0) >= 8) return 'high';
  return 'medium';
}

/** Weak = anything that is not clearly a strong GPU with room to spare. Unknown (renderer string hidden) counts as weak for the frame cap. */
export function isWeakDevice(d: DeviceInfo): boolean {
  const gpu = d.gpu ?? '';
  if (SOFTWARE.test(gpu) || WEAK.test(gpu)) return true;
  if ((d.memoryGB ?? 8) <= 4 || (d.cores ?? 8) <= 4) return true;
  return !STRONG.test(gpu);
}

/** The first-run frame cap: 30 on weak devices and on battery, 60 only when a strong GPU is plugged in. */
export function pickStartFpsCap(d: DeviceInfo, onBattery: boolean): 30 | 60 { return isWeakDevice(d) || onBattery ? 30 : 60; }

/** Highest device pixel ratio the renderer may use: 1 on weak devices (a 2x laptop screen would draw 4x the pixels), 1.5 otherwise. */
export function pixelRatioCap(d: DeviceInfo): number { return isWeakDevice(d) ? 1 : 1.5; }

/** Frame cap while the window is unfocused (still visible) or the clock is paused with nothing moving: a gentle 15 / 30 fps. */
/** The slow-frame threshold for a cap: a frame is only slow when it is well over the cap's own gap (1.6x), never less than the 40 ms default. */
export function slowMsForCap(capFps: number): number { return capFps > 0 ? 1600 / capFps : 0; }

/**
 * Effective frame cap this frame (pure). The idle throttles never apply to cinematic work (tour, cutscene, a disaster in progress),
 * to automation (webdriver), or while the player is moving the view. `throttled` tells the caller to keep the slow-frame watcher out of it.
 */
export function effectiveCap(o: { cap: number; focused: boolean; clockPaused: boolean; idleMs: number; cinematic: boolean; automated: boolean }): { fps: number; throttled: boolean } {
  if (o.automated || o.cinematic) return { fps: o.cap, throttled: false };
  if (!o.focused) return { fps: o.cap > 0 ? Math.min(o.cap, BLURRED_FPS) : BLURRED_FPS, throttled: true };
  if (o.clockPaused && o.idleMs > 1500) return { fps: o.cap > 0 ? Math.min(o.cap, PAUSED_FPS) : PAUSED_FPS, throttled: o.cap === 0 || o.cap > PAUSED_FPS };
  return { fps: o.cap, throttled: false };
}

export const BLURRED_FPS = 10;
export const PAUSED_FPS = 30;

export const TIER_ORDER: readonly Tier[] = ['high', 'medium', 'low'];
/** The next tier down, or null at the bottom. */
export function lowerTier(t: Tier): Tier | null { const i = TIER_ORDER.indexOf(t); return i >= 0 && i < TIER_ORDER.length - 1 ? TIER_ORDER[i + 1] : null; }

export interface BudgetOptions {
  /** A frame slower than this counts against the budget (ms). */
  slowMs?: number;
  /** ...for this long (seconds of play, not counting a frame longer than `ignoreMs`: a tab switch or a load hitch). */
  holdSeconds?: number;
  ignoreMs?: number;
}

/**
 * Rolling frame-time watcher. `push(dtMs)` per rendered frame; returns true once when the frames have been over budget long enough.
 * Time over budget builds at the frame's length and drains at twice that when the frame is fine, so a brief hitch never trips it.
 */
export class FrameBudget {
  private readonly slowMs: number; private readonly hold: number; private readonly ignore: number;
  private over = 0;
  /** Smoothed frame time (ms) for the readout. */
  avgMs = 0;
  constructor(o: BudgetOptions = {}) { this.slowMs = o.slowMs ?? 40; this.hold = (o.holdSeconds ?? 3) * 1000; this.ignore = o.ignoreMs ?? 1000; }
  /** `slowOverride`: the slow threshold for this frame (ms); pass a larger one when a frame-rate cap makes long frames normal. */
  push(dtMs: number, slowOverride?: number): boolean {
    if (dtMs > this.ignore) return false;
    const slow = Math.max(this.slowMs, slowOverride ?? 0);
    this.avgMs = this.avgMs === 0 ? dtMs : this.avgMs + (dtMs - this.avgMs) * 0.05;
    this.over = dtMs > slow ? this.over + dtMs : Math.max(0, this.over - dtMs * 2);
    if (this.over >= this.hold) { this.over = 0; return true; }
    return false;
  }
  reset(): void { this.over = 0; this.avgMs = 0; }
}

/** The frame-rate cap's minimum frame gap in ms (0 = uncapped). A little under the target so a 60 Hz display is never skipped. */
export function capGapMs(fps: number): number { return fps > 0 ? 1000 / fps - 1.5 : 0; }

/**
 * Seconds of animation time for one frame: 0 to 0.1. The first animation-frame timestamp after a long block (the boot) is the start of that
 * frame, up to a second or more BEFORE `last` was read, so the plain difference is negative. A negative step runs every decay backward: the
 * lightning flash grew past 5 and the world opened burned out white for about a second (a player saw it with the frame cap off, since the cap
 * drops that frame; every on-demand QA frame could catch it).
 */
export function frameDt(now: number, last: number): number { return Math.min(0.1, Math.max(0, (now - last) / 1000)); }
