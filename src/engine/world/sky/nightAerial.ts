/**
 * nightAerial.ts — pure: how much extra readable light a night frame gets from its camera height (no three.js).
 *
 * Eye-level night is lit by lamps and windows and should stay dark and moody. From above, the walls (and their windows) are
 * hidden and the roofs and ground catch only the thin moon / sky fill, so the compound sinks into black. The lift grows
 * smoothly with height: nothing below LIFT_START, full at LIFT_FULL, scaled by how dark the night is (a bright moon needs less).
 */

/** Camera height (world units, 1 ≈ 20 ft) where the lift starts and where it is complete. */
export const LIFT_START = 7;
export const LIFT_FULL = 40;

/**
 * The lift an eye-level night frame keeps (0 below LIFT_START used to mean none): away from lamps and windows the ground and the trees were
 * a flat black. About a quarter of the full lift (hemi x1.7, fill x2.4, a faint cool floor in the grade) lets the ground and the tree line read as
 * moonlit shapes while lamps and windows still carry the night. Daylight is unaffected (the lift is scaled by the night weight).
 */
export const NIGHT_EYE_LIFT = 0.25;

/** Smoothstep 0-1 of camera height between LIFT_START and LIFT_FULL. */
export function heightLift(h: number): number {
  const t = Math.min(1, Math.max(0, (h - LIFT_START) / (LIFT_FULL - LIFT_START)));
  return t * t * (3 - 2 * t);
}

/** Moon scale: a bright, risen moon already lights the ground, so it takes up to 40 % off the lift. */
export function moonDarkScale(moonIllum: number, moonUp: number): number {
  return 1 - 0.4 * Math.min(1, Math.max(0, moonIllum)) * Math.min(1, Math.max(0, moonUp));
}

export interface NightAerialGains {
  /** Effective lift 0-1 (height × night × other lifts). */
  k: number;
  hemi: number; fill: number; sun: number; env: number;
  /** Cool floor added to the dark tones in the grade (linear RGB). */
  floor: [number, number, number];
  /** Cool moonlit emissive (linear RGB) added to roof materials; 0 at eye level (see `roofMoonlift`). */
  roof: [number, number, number];
  /**
   * 0-1: how far the grade pushes the dark tones from gray-teal to deep moonlit blue (the Purkinje shift leans harder on blue and gives up the
   * green that, on olive ground, read as a milky gray-teal sheet from above). Three times the lift, capped at 1: a middling camera height (lift about a quarter) already gets most of it.
   */
  deep: number;
}

/**
 * @param lift  height lift (0-1) already multiplied by the night weight, or a cutscene / blackout lift
 * @param dark  moonDarkScale
 * @param gain  QA gain (1 as shipped)
 */
export function nightAerialGains(lift: number, dark: number, gain = 1): NightAerialGains {
  const k = Math.max(0, lift) * dark * gain;
  return {
    k,
    hemi: 1 + 3.6 * k, fill: 1 + 7 * k, sun: 1 + 3.2 * k, env: 0.4 * k,
    // a moonlit blue floor: the ground reads as silhouettes against cool shadow, never as pure black
    floor: [0.0024 * k, 0.0056 * k, 0.0150 * k],
    // roofs face the sky: a faint cool moonlit sheen (flat emissive; their lit texture still shows through) so the buildings read from above (windows and lamps still do the eye-level work)
    roof: [0.05 * k, 0.075 * k, 0.13 * k],
    deep: Math.min(1, 3 * k),
  };
}
