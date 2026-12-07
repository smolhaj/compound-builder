/**
 * skyHaze.ts — the colour a hazy or foggy sky is pulled toward (pure, no three.js).
 *
 * A thin haze (fog 0.1 to 0.4, a hazy summer noon) whitens a blue sky but keeps it blue; a thick fog or a low cloud deck is a neutral gray-white.
 * Blending toward a neutral white at every strength turned a clear blue noon with a trace of haze into a dull lavender sheet (the red channel
 * rose while the blue fell), so the target keeps the fog colour's hue until the fog is heavy.
 */
export type Rgb = readonly [number, number, number];

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Target (linear RGB) for the horizon / zenith to lerp toward as `fogAmt` (0-1) grows. */
export function hazeTarget(fog: Rgb, fogAmt: number): [number, number, number] {
  const l = Math.max(fog[0], fog[1], fog[2]);
  const neutral: [number, number, number] = [l * 1.15, l * 1.17, l * 1.2];
  const tinted: [number, number, number] = [fog[0] * 1.22, fog[1] * 1.2, fog[2] * 1.14];
  const w = smooth(0.25, 0.75, fogAmt);
  return [tinted[0] + (neutral[0] - tinted[0]) * w, tinted[1] + (neutral[1] - tinted[1]) * w, tinted[2] + (neutral[2] - tinted[2]) * w];
}

/**
 * How much of a tint (a drought's dust, a smoke haze, the collapse's cast) reaches the zenith, 0-1 of its horizon share: nothing under a quarter
 * strength (the horizon takes the haze, the sky overhead stays blue), all of it from about 85 %.
 */
export function zenithShare(tintAmt: number): number { return smooth(0.25, 0.85, tintAmt); }

/** How far the sky gradient goes gray under a cloud deck of `overcast` 0-1 (the old straight 0.85 x overcast, but none for the odd cloud of a clear or partly cloudy day). */
export function overcastGrayAmount(overcast: number): number { return 0.85 * smooth(0.12, 0.7, overcast); }

/** How far a ground fog / haze of `fogAmt` 0-1 washes the zenith toward the fog colour: a thin haze keeps the overhead sky blue, a thick fog covers it. */
export function fogZenithPull(fogAmt: number): number { return 0.45 * fogAmt * smooth(0.12, 0.7, fogAmt); }
