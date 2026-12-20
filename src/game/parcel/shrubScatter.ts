/**
 * Where sage stands and how big it grows (scatter54, render side only). A flat roll with one size reads as polka dots from the air;
 * real sage grows in stands (broad noise), thicker in swales and along drainages, thinner on steep ground and the driest knolls, with
 * a few big old shrubs among many small ones and young plants crowded round an old one. Pure, tested; `HomesteadWorld._plantShrubs` calls it.
 */
export interface SageSite {
  /** 0..1 broad-noise stand weight (0 = bare gap, 1 = the heart of a stand). */
  stand: number;
  /** 1 - normal.y style slope, 0 flat. */
  slope: number;
  /** 0..1 wetness: 1 in a swale or beside the drainage, 0 on a dry knoll. */
  moist: number;
}

const sm = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Relative density at a site (about 1 on average over the mix; 0.12 floor inside the gaps keeps the odd lone shrub). */
export function sageDensity(s: SageSite): number {
  const gap = 0.1 + 1.9 * s.stand;
  const slope = 1 - 0.85 * sm(0.05, 0.28, s.slope);
  const wet = 0.55 + 0.9 * s.moist;
  return gap * slope * wet;
}

/** Shrub scale: mostly small, a heavy tail of big old plants, bigger in the heart of a stand and in the damp. */
export function sageScale(sR: number, s: SageSite): number {
  const vigor = 0.75 + 0.35 * s.stand + 0.25 * s.moist;
  return Math.min(2.1, 0.55 + 1.15 * Math.pow(sR, 1.9) * vigor + 0.2 * sR);
}

/** Young plants crowded round an old one: 0 to 3 satellites for a shrub of this scale (offsets in units, scale of each). */
export function sageSatellites(s: number, rnd: () => number): Array<{ dx: number; dz: number; s: number }> {
  if (s < 1.15) return [];
  const n = Math.min(3, Math.floor((s - 0.95) * 2.4 * (0.4 + rnd())));
  const out: Array<{ dx: number; dz: number; s: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.2832, d = 0.55 * s + 0.25 + 0.5 * rnd();
    out.push({ dx: Math.cos(a) * d, dz: Math.sin(a) * d, s: Math.max(0.5, s * (0.35 + 0.3 * rnd())) });
  }
  return out;
}
