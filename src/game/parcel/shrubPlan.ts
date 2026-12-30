/**
 * Where the shrubs and loose rocks of a parcel can stand, in two halves (docs/perf/speed146.md).
 *
 *  1. `planShrubSites`: everything the land itself decides (the seeded grid, the natural ground, the creek, the timber, the stands of sage). About 25,000 grid points,
 *     each a full read of the natural ground: the costly half. It depends only on the parcel, the tier, the land owned and the camp clearing, so a replant reuses it.
 *  2. `placeShrubs`: what stands in the way now (buildings, the drive, fences, pits, the trees that were planted, a sown field) and the graded height. Asked again on every replant.
 *
 * The two together give exactly the lists the one-pass grid gave (shrubPlan.test.ts keeps that grid as the reference). Pure: no THREE, no world.
 */
import { mulberry32 } from '../../sim/rng';
import { creekDist, creekYNear } from '../../sim/creekLine';
import { vnoise } from '../../engine/world/ground/groundCoverPlan';
import type { ShrubSpec } from '../../engine/world/trees/ShrubField';
import type { RockSpec } from '../../engine/world/terrain/RockField';
import type { RegionWorld } from '../region/regionWorld';
import type { ParcelTerrain } from './parcelTerrain';
import { sageDensity, sageSatellites, sageScale } from './shrubScatter';

export interface ShrubRect { x0: number; z0: number; x1: number; z1: number }

/** The sites the land allows, packed (a few hundred kilobytes at most): `scrub` is x, z, scale, turn, tone, code; `willow` x, z, scale, turn, tone; `rocks` x, z, radius, flat, turn, tone. */
export interface ShrubSites { scrub: Float64Array; willow: Float64Array; rocks: Float64Array }

/** `scrub` code: understory in the timber; else a sage plant, bit i set when its satellite i stands on ground sage grows on. */
const UNDERSTORY = -1;
const SCRUB_N = 6, WILLOW_N = 5, ROCK_N = 6;

/** What stands on the land now. */
export interface ShrubLive {
  blocked(x: number, z: number): boolean;
  inKillZone(x: number, z: number): boolean;
  onPerimeterLine(x: number, z: number, pad: number): boolean;
  trunkClear(x: number, z: number, s: number): boolean;
  underCrown(x: number, z: number): boolean;
  /** On a road or a drive, or within `pad` of its edge (absent: `blocked` says all there is to say). */
  onWay?(x: number, z: number, pad: number): boolean;
  /** The ground there is a sown field. */
  sown(x: number, z: number): boolean;
  groundAt(x: number, z: number): number;
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const satelliteRnd = (tone: number): (() => number) => mulberry32(Math.floor(tone * 4294967) ^ 0x51ed);

/** The radius of a clump's crown at scale 1 (units): a big old sage or willow reaches out over a road its root is well clear of. */
export const SHRUB_R = 0.6;

/** `rects[0]` is the home square (with its margin); the rest are bought parcels, where a point `inHome` is skipped. `keep` is the tier's share of the grid. */
export function planShrubSites(parcel: ParcelTerrain, rw: RegionWorld, rects: readonly ShrubRect[], inHome: (x: number, z: number) => boolean, keep: number): ShrubSites {
  const scrub: number[] = [], willow: number[] = [], rocks: number[] = [];
  const creek = parcel.creek, hw = creek.halfWidth;
  const slopeAt = (x: number, z: number) => (parcel.lot ? parcel.lotSlope(x, z) : parcel.region.slope(x, z));
  rects.forEach((r, k) => {
    const rnd = mulberry32(parcel.seed * 7703 + k * 97 + 5);
    const C = 0.75;
    for (let z = r.z0; z < r.z1; z += C) for (let x = r.x0; x < r.x1; x += C) {
      const px = x + rnd() * C, pz = z + rnd() * C, roll = rnd(), sR = rnd(), rot = rnd() * 6.283, tone = rnd();
      if (k > 0 && inHome(px, pz)) continue;
      if (roll > keep) continue;
      const s = parcel.natural(px, pz), dz = creekDist(creek, px, pz);
      if (s.h < creekYNear(creek, px, pz) + 0.05 || (parcel.lot?.lake && parcel.isCreek(px, pz)) || (parcel.pond && parcel.pondOff(px, pz) < 0.8)) continue;
      // willow on the banks: a dense band just above the water
      if (dz > hw + 0.25 && dz < hw + 2.6) {
        // (a clump's crown reaches about 0.55 u per unit of scale: keep it off the water, and off a planned fence line, so no crown hangs over the water or through the bars)
        const ws = 0.8 + sR * 0.6;
        // (in thickets with open bank between them, as beaver, stock and floods leave it: an even hedge of clumps hid the water from eye level all along the creek)
        const thicket = smooth(0.46, 0.6, vnoise(px * 0.085, pz * 0.085, 61));
        if (roll / keep < (0.55 * (1 - (dz - hw) / 2.6) + 0.12) * rw.willow * thicket && dz > hw + 0.55 * ws) willow.push(px, pz, ws, rot, tone);
        continue;
      }
      // rocks: ledges and loose stone, more on the steep and wooded ground (one chance in a few hundred cells)
      if (rw.rocks.count > 0 && dz > hw + 1.5 && (tone * 997) % 1 < rw.rocks.count / 4000 * (0.35 + 1.5 * smooth(0.35, 0.65, vnoise(px * 0.05, pz * 0.05, 47))) * (1 + 3 * Math.min(1, slopeAt(px, pz) * 4 + s.forest * 0.5) + (parcel.lot ? 14 * parcel.lot.rock(px, pz) : 0))) {
        const [r0, r1] = rw.rocks.size;
        rocks.push(px, pz, r0 + (r1 - r0) * sR * sR, (tone * 31.7) % 1 < rw.rocks.flat ? 1 : 0, rot, (tone * 13.3) % 1);
      }
      // understory under the timber (laurel / fern / huckleberry, by region): in the sage field's instances
      if (rw.understory && s.forest > 0.45 && dz > hw + 1.2 && roll / keep < 0.045 * rw.understory * Math.min(1, s.forest + 0.2)) {
        scrub.push(px, pz, 0.9 + sR * 0.9, rot, tone, UNDERSTORY);
        continue;
      }
      // sage on the open benches, thinning into the timber's edge, in stands with bare gaps (broad noise), thicker in swales and along the drainage, thinner on steep ground,
      // a heavy tail of big old shrubs among many small ones, and young plants crowded round an old one (scatter54: one size on a flat roll read as polka dots)
      if (s.forest > 0.25 || dz < hw + 5) continue;
      const stand = smooth(0.36, 0.64, vnoise(px * 0.06, pz * 0.06, 41) * 0.65 + vnoise(px * 0.23, pz * 0.23, 43) * 0.35);
      const forestFade = 1 - s.forest / 0.25;
      if (roll / keep >= 0.3 * rw.sage * 2.9 * forestFade) continue;   // (the most any site can give: skip the slope and swale reads for the rest)
      const slope = slopeAt(px, pz);
      const swale = smooth(-0.005, 0.05, (parcel.naturalH(px + 1.4, pz) + parcel.naturalH(px - 1.4, pz) + parcel.naturalH(px, pz + 1.4) + parcel.naturalH(px, pz - 1.4)) / 4 - s.h);
      const site = { stand, slope, moist: Math.min(1, 0.65 * (1 - smooth(0, 18, dz - hw)) + 0.5 * swale) };
      if (roll / keep >= 0.3 * rw.sage * sageDensity(site) * forestFade) continue;
      const ss = sageScale(sR, site);
      let mask = 0;
      sageSatellites(ss, satelliteRnd(tone)).forEach((t, i) => {
        const qx = px + t.dx, qz = pz + t.dz, qh = parcel.natural(qx, qz);
        if (!(qh.forest > 0.25 || qh.h < creekYNear(creek, qx, qz) + 0.05 || creekDist(creek, qx, qz) < hw + 3)) mask |= 1 << i;
      });
      scrub.push(px, pz, ss, rot, tone, mask);
    }
  });
  return { scrub: Float64Array.from(scrub), willow: Float64Array.from(willow), rocks: Float64Array.from(rocks) };
}

/** The shrubs and rocks standing now, on the sites the land allows. */
export function placeShrubs(sites: ShrubSites, live: ShrubLive): { sage: ShrubSpec[]; willow: ShrubSpec[]; rocks: RockSpec[] } {
  const sage: ShrubSpec[] = [], willow: ShrubSpec[] = [], rocks: RockSpec[] = [];
  const { blocked, trunkClear, underCrown, onPerimeterLine, sown, groundAt } = live;
  const w = sites.willow, k = sites.rocks, c = sites.scrub, over = (x: number, z: number, s: number): boolean => !!live.onWay?.(x, z, SHRUB_R * s);
  for (let i = 0; i < w.length; i += WILLOW_N) {
    const x = w[i], z = w[i + 1], s = w[i + 2];
    if (!blocked(x, z) && !over(x, z, s) && trunkClear(x, z, s) && !underCrown(x, z) && !onPerimeterLine(x, z, 0.6 + 0.3 * s)) willow.push({ x, y: groundAt(x, z) - 0.02, z, s, rot: w[i + 3], tone: w[i + 4] });
  }
  for (let i = 0; i < k.length; i += ROCK_N) {
    const x = k[i], z = k[i + 1];
    if (!live.inKillZone(x, z) && !blocked(x, z)) rocks.push({ x, y: groundAt(x, z), z, s: k[i + 2], flat: k[i + 3], rot: k[i + 4], tone: k[i + 5] });
  }
  for (let i = 0; i < c.length; i += SCRUB_N) {
    const x = c[i], z = c[i + 1], s = c[i + 2], tone = c[i + 4], code = c[i + 5];
    if (blocked(x, z) || over(x, z, s) || !trunkClear(x, z, s) || underCrown(x, z)) continue;
    if (code !== UNDERSTORY && (onPerimeterLine(x, z, 0.5) || sown(x, z))) continue;   // (no sage in a sown field)
    sage.push({ x, y: groundAt(x, z) - 0.01, z, s, rot: c[i + 3], tone });
    if (code === UNDERSTORY || s < 1.15) continue;
    // (the same stream the sites were judged with: the satellites' offsets first, then a turn and a tone for each that is planted)
    const sr = satelliteRnd(tone), sats = sageSatellites(s, sr);
    for (let j = 0; j < sats.length; j++) {
      const t = sats[j], qx = x + t.dx, qz = z + t.dz;
      if (!(code & (1 << j)) || blocked(qx, qz) || over(qx, qz, t.s) || !trunkClear(qx, qz, t.s) || underCrown(qx, qz) || onPerimeterLine(qx, qz, 0.5) || sown(qx, qz)) continue;
      sage.push({ x: qx, y: groundAt(qx, qz) - 0.01, z: qz, s: t.s, rot: sr() * 6.283, tone: sr() });
    }
  }
  return { sage, willow, rocks };
}
