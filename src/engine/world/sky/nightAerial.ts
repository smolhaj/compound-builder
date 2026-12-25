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
export const NIGHT_EYE_LIFT = 0.4;

/** Smoothstep 0-1 of camera height between LIFT_START and LIFT_FULL. */
export function heightLift(h: number): number {
  const t = Math.min(1, Math.max(0, (h - LIFT_START) / (LIFT_FULL - LIFT_START)));
  return t * t * (3 - 2 * t);
}

/** Moon scale: a bright, risen moon already lights the ground, so it takes up to 40 % off the lift. */
export function moonDarkScale(moonIllum: number, moonUp: number): number {
  return 1 - 0.4 * Math.min(1, Math.max(0, moonIllum)) * Math.min(1, Math.max(0, moonUp));
}

/**
 * How much stronger the lit panes, lamps and porch pools glow from a high night camera (0 at eye level): a window is a few pixels from above, so the
 * emissive rises (up to x2.2 at full lift) and the bloom carries it as a warm point. Pure; the game layer passes `lift` to setWindowGlow.
 */
export function farGlowBoost(lift: number): number {
  return 1 + 1.2 * Math.min(1, Math.max(0, lift));
}

/** How much of a lit house's halo shows by how steeply the camera looks down on it (`down` = sine of the angle): none from the side, where the lit windows are in sight, all of it from about 35 degrees up. */
export function beaconFromAbove(down: number): number {
  const t = Math.min(1, Math.max(0, (down - 0.25) / 0.3));
  return t * t * (3 - 2 * t);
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
    // (less flat sky fill, more of the directional moon: the hills and the tree line keep their relief and the lawn stops reading as one pale sheet of snow)
    hemi: 1 + 1.5 * k, fill: 1 + 2.6 * k, sun: 1 + 4.2 * k, env: 0.25 * k,
    // a moonlit blue floor: the ground reads as silhouettes against cool shadow, never as pure black
    floor: [0.0014 * k, 0.0050 * k, 0.0092 * k],   // (a blue-green floor: the green stays so the lawn reads as moonlit grass)
    // roofs face the sky: a faint moonlit sheen (flat emissive; their lit texture still shows through) so the buildings read from above (windows and lamps still do the eye-level work)
    roof: [0.1 * k, 0.082 * k, 0.062 * k],   // (a warm-neutral sheen: the blue one printed red and brown roofs mauve)
    deep: Math.min(1, 3 * k),
  };
}
