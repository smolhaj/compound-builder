/**
 * District zoning and covenants (GDS peacetime: "zoning and HOA, neighbors' opinions"; docs/DECISIONS.md "District zoning"). A small, legible
 * rule set read off the finished buildings, with no state of its own: what you build and where it stands is judged by the county code (or the
 * subdivision's covenants on a 5-acre lot), and the neighbors' opinion of you drifts a little with the result. Pure (tested).
 *
 * Districts: a kit piece belongs to one (home, farm, work, civic, defense). The place is read in two bands from the entrance, the point where
 * the drive meets the county road (sim/roadPlan.ts `driveLine`): the FRONTAGE (the first 160 ft, in view of the road) and the rest.
 *
 *  Frontage     noisy works (forge, mill, workshop, machine yard, barnyard, garage) in view of the road draw complaints; a wall or fence
 *               closing the yard (sim/rings.ts `ringCount`) screens them and halves it. Civic pieces (schoolroom, trade post, meeting hall,
 *               clinic) within reach of the road earn goodwill: neighbors can find them. Under HOA covenants a noisy work within 100 ft of
 *               a dwelling is a complaint too, wherever it stands.
 *  Density      dwellings the lot allows: one for each 8 acres divided by the county's strictness (1.0 = Mountain West), at least two. More
 *               land is more zoning room (GDS: "more buildings allowed, fewer complaints"). Each dwelling over it is a complaint.
 *
 * The net (credits minus complaints, complaints scaled by strictness) moves every neighbor at home slowly, monthly: cooling those not yet
 * friends (never below the floor, never an ally), warming up to a cap. Nothing is forbidden: the permit stays what it was.
 */
import { isHome } from './blueprints';
import { isFinished } from './construction';
import { COUNTY } from './countyTable';
import { ringCount } from './rings';
import { driveLine } from './roadPlan';
import { roadPlanOf } from './roadState';
import { FT_PER_M } from './units';
import type { GameState } from './state';
import { sentenceName } from './kindName';

export type District = 'home' | 'farm' | 'work' | 'civic' | 'defense' | 'other';
export const CIVIC_KINDS: ReadonlySet<string> = new Set(['schoolroom', 'trade_post', 'meeting_hall', 'clinic', 'stone_chapel', 'county_library', 'observatory']);
const FARM_KINDS: ReadonlySet<string> = new Set(['garden', 'field', 'orchard', 'orchard_grove', 'orchard_terraced', 'greenhouse', 'greenhouse_heated', 'polytunnel', 'high_tunnel', 'aquaponics', 'chicken_coop', 'sheep_barn', 'barn', 'barnyard', 'apiary', 'sugar_shack', 'pond', 'root_cellar']);
const WORK_KINDS: ReadonlySet<string> = new Set(['workshop', 'forge', 'grain_mill', 'metal_garage', 'equipment_yard', 'wood_oven', 'helipad', 'boat_dock', 'marina']);
/** Works that make noise, smoke or a mess. */
export const NOISY_KINDS: ReadonlySet<string> = new Set(['forge', 'workshop', 'grain_mill', 'metal_garage', 'equipment_yard', 'barnyard', 'sheep_barn', 'helipad']);

export function districtOf(kind: string): District {
  if (isHome(kind)) return 'home';
  if (CIVIC_KINDS.has(kind)) return 'civic';
  if (FARM_KINDS.has(kind)) return 'farm';
  if (WORK_KINDS.has(kind)) return 'work';
  if (kind === 'rise_lookout' || kind.startsWith('watchtower') || kind === 'tower_pod') return 'defense';
  return 'other';
}
export const DISTRICT_NAME: Record<District, string> = { home: 'Homes', farm: 'Farm', work: 'Works', civic: 'Civic', defense: 'Defense', other: 'Other' };

/** Every number in one place (world units: 1 = 20 ft). */
export const ZONE = {
  /** The road frontage: this far from the entrance is in view of the road. */
  FRONT: 8,
  /** A civic piece this near the entrance can be found and reached by the neighbors. */
  CIVIC_REACH: 14,
  /** Under covenants: a noisy work this near a dwelling (100 ft). */
  HOA_NOISE: 5,
  /** Acres of lot a dwelling needs at county strictness 1; the least a lot is ever allowed. */
  ACRES_PER_HOME: 8, MIN_HOMES: 2,
  /** Complaint weight of a screened work (a closed yard), and of covenants over the county code. */
  SCREENED: 0.5, HOA_K: 1.5,
  /** Goodwill per civic piece (clinic and hall serve everyone), and the most credit counted. */
  CREDIT: { schoolroom: 1, trade_post: 1, meeting_hall: 1, clinic: 1.5, stone_chapel: 1.5, county_library: 1.5, observatory: 1 } as Record<string, number>, CREDIT_CAP: 3,
  /** Disposition points a day, per net point (the monthly step multiplies it): cooling and warming. */
  COOL: 0.03, WARM: 0.02,
  /** Cooling touches neighbors between the floor and this line; warming stops at the cap. Allies are never cooled. */
  COOL_FLOOR: -20, COOL_BELOW: 30, WARM_CAP: 55,
  /** The most net points (either way) that count. */
  NET_CAP: 3,
} as const;

export interface ZoneFinding { id: 'density' | 'frontage' | 'covenant' | 'civic'; kind: 'complaint' | 'credit'; weight: number; structure?: string; text: string }
export interface ZoneRead {
  /** What governs the lot: the county's code, or the covenants of a small-lot subdivision. */
  code: 'county' | 'hoa';
  strict: number;
  dwellings: number;
  allowed: number;
  findings: ZoneFinding[];
  complaints: number;
  credits: number;
  /** Credits minus complaints, capped. Negative cools the neighbors, positive warms them. */
  net: number;
}

const ft = (u: number): number => Math.round(u * 6 * FT_PER_M / 10) * 10;
const nameOf = (kind: string): string => sentenceName(kind);
type P = readonly [number, number];
/** Distance from a point to the entrance (the first point of the drive: where it leaves the county road). */
const near = (drive: readonly P[], x: number, z: number): number => (drive.length ? Math.hypot(x - drive[0][0], z - drive[0][1]) : Infinity);

/** Dwellings the lot allows (more land, more room; a strict county, fewer). */
export const dwellingsAllowed = (acres: number, strict: number): number => Math.max(ZONE.MIN_HOMES, Math.round(acres / (ZONE.ACRES_PER_HOME * strict)));

/** The rules applied to the finished buildings. `drive` is the way in from the county road (its first point is the entrance). */
export function readZoning(s: GameState, drive: readonly P[], screenedIn?: boolean): ZoneRead {
  let screenedMemo = screenedIn;
  const isScreened = (): boolean => (screenedMemo ??= ringCount(s) >= 1);   // (the wall check costs a pass over the perimeter: only when a work stands in view)
  const strict = COUNTY[s.site.region].strict, hoa = s.site.acres <= 5, k = hoa ? ZONE.HOA_K : 1;
  const done = s.structures.filter(st => isFinished(st) && !st.unplaced);
  const homes = done.filter(st => isHome(st.kind));
  const allowed = dwellingsAllowed(s.site.acres, strict);
  const findings: ZoneFinding[] = [];
  if (homes.length > allowed) findings.push({ id: 'density', kind: 'complaint', weight: homes.length - allowed, text: `${homes.length} dwellings on ${s.site.acres} acres; the ${hoa ? 'covenants' : 'county'} allow ${allowed}` });
  for (const st of done) {
    if (NOISY_KINDS.has(st.kind)) {
      const d = near(drive, st.x, st.z);
      if (d <= ZONE.FRONT) findings.push({ id: 'frontage', kind: 'complaint', weight: isScreened() ? ZONE.SCREENED : 1, structure: st.id, text: `The ${nameOf(st.kind)} stands ${ft(d)} ft from the road, in view and earshot${isScreened() ? ' (screened by your wall)' : ''}` });
      else if (hoa && homes.some(h => Math.hypot(h.x - st.x, h.z - st.z) <= ZONE.HOA_NOISE)) findings.push({ id: 'covenant', kind: 'complaint', weight: 1, structure: st.id, text: `The ${nameOf(st.kind)} is within 100 ft of a dwelling, against the covenants` });
    } else if (CIVIC_KINDS.has(st.kind) && near(drive, st.x, st.z) <= ZONE.CIVIC_REACH) {
      findings.push({ id: 'civic', kind: 'credit', weight: ZONE.CREDIT[st.kind] ?? 1, structure: st.id, text: `The ${nameOf(st.kind)} is ${ft(near(drive, st.x, st.z))} ft from the road: the neighbors can find it` });
    }
  }
  const complaints = findings.filter(f => f.kind === 'complaint').reduce((a, f) => a + f.weight, 0) * strict * k;
  const credits = Math.min(ZONE.CREDIT_CAP, findings.filter(f => f.kind === 'credit').reduce((a, f) => a + f.weight, 0));
  const net = Math.max(-ZONE.NET_CAP, Math.min(ZONE.NET_CAP, credits - complaints));
  return { code: hoa ? 'hoa' : 'county', strict, dwellings: homes.length, allowed, findings, complaints, credits, net };
}

/** Does the read need the road at all (is there a work or a civic piece to place)? Dense dwellings alone do not. */
const needsRoad = (s: GameState): boolean => s.structures.some(st => isFinished(st) && !st.unplaced && (NOISY_KINDS.has(st.kind) || CIVIC_KINDS.has(st.kind)));

/** The read for this game, working out the road only when a placed work or civic piece needs it. */
export function zoningOf(s: GameState, drive?: readonly P[]): ZoneRead {
  return readZoning(s, drive ?? (needsRoad(s) ? driveLine(roadPlanOf(s)) : []));
}

/** One line for a stake-out: what the rules say about putting this kind here (null when there is nothing to say). */
export function zoningNote(s: GameState, kind: string, at: { x: number; z: number }, drive?: readonly P[]): string | null {
  const dr = drive ?? (NOISY_KINDS.has(kind) || CIVIC_KINDS.has(kind) ? driveLine(roadPlanOf(s)) : []);
  const d = near(dr, at.x, at.z);
  if (NOISY_KINDS.has(kind) && d <= ZONE.FRONT) return `Zoning: ${ft(d)} ft from the road, in view and earshot; neighbors will grumble${ringCount(s) >= 1 ? ' (your wall screens half of it)' : ''}. Set it back past ${ft(ZONE.FRONT)} ft.`;
  if (CIVIC_KINDS.has(kind)) return d <= ZONE.CIVIC_REACH ? `Zoning: ${ft(d)} ft from the road; the neighbors can find it, and think better of you for it.` : `Zoning: ${ft(d)} ft in; neighbors will not come this far. Within ${ft(ZONE.CIVIC_REACH)} ft of the road they would.`;
  if (isHome(kind)) {
    const z = readZoning(s, dr);
    if (z.dwellings + 1 > z.allowed) return `Zoning: ${z.allowed} dwellings are allowed on this lot and ${z.dwellings} stand; one more draws a complaint.`;
  }
  return null;
}

/** Neighbors' goodwill drifts monthly with the net (`step` days). Returns no log lines (it is slow); touches only neighbors at home. */
export function zoningDay(s: GameState, step = 30, drive?: readonly P[]): string[] {
  const at = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  if (!at.length) return [];
  const z = zoningOf(s, drive);
  if (Math.abs(z.net) < 1e-9) return [];
  for (const n of at) {
    if (z.net < 0 && n.disposition < ZONE.COOL_BELOW && n.disposition > ZONE.COOL_FLOOR) n.disposition = Math.max(ZONE.COOL_FLOOR, n.disposition + step * ZONE.COOL * z.net);
    else if (z.net > 0 && n.disposition < ZONE.WARM_CAP) n.disposition = Math.min(ZONE.WARM_CAP, n.disposition + step * ZONE.WARM * z.net);
  }
  return [];
}

/** The Compound Board line: the worst standing complaint, or the credit being earned. Null when the lot is in order and there is nothing to praise. */
export function zoningLine(s: GameState, drive?: readonly P[]): { text: string; tone: 'warn' | 'good' } | null {
  const z = zoningOf(s, drive);
  const worst = z.findings.filter(f => f.kind === 'complaint').sort((a, b) => b.weight - a.weight)[0];
  if (z.net < 0 && worst) return { text: `Zoning (${z.code === 'hoa' ? 'covenants' : 'county code'}): ${worst.text}. The neighbors are cooling.`, tone: 'warn' };
  if (z.net > 0) return { text: `Zoning: ${z.findings.find(f => f.kind === 'credit')!.text}.`, tone: 'good' };
  return null;
}
