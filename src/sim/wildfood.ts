/**
 * Wild food (decided with the user: hunting and fishing by habitat; the
 * landscape can be poisoned; seasons and licenses too). Pure.
 *
 *  Habitat     the region's game (regions.ts): elk and deer in the timber,
 *              antelope on open ground, moose in the north woods, javelina in
 *              the desert; trout or bass or catfish in the creek; rabbits and
 *              grouse everywhere. Timber on the place makes big game likelier.
 *  Peacetime   in season and with a tag: deer and elk in the fall, a fishing
 *              license for the year, small game. Meat goes in the freezer.
 *              Without a tag it's poaching: a game warden fine if caught.
 *  After       no seasons, no wardens, everyone hunting: the game thins out
 *              fast and comes back slowly. An ash winter kills half of it; a
 *              drought kills the fish; fallout makes game and fish hot for months.
 *  Farm pond   a pond on the place (sim/farmPond.ts) has fish of its own: a little on top, never past what a full creek gives.
 *  Gear        a rifle and rounds for big game (armory.ts), fishing gear for
 *              the creek, snares for rabbits; a smoker turns meat into jerky
 *              that keeps without a freezer.
 */
import { huntFactor } from './daily';
import { quotaBoost } from './survivalFx';
import { log } from './economy';
import { boatFishK, lakeIce } from './waterfront';
import { calendarOf, type GameState } from './state';
import { REGIONS, type Game } from './regions';
import { huntingRifle, smallGameGun } from './armory';
import { mulberry32 } from './rng';
import { MEAT_WHERE, putUpMeat } from './kitchen';
import { gameCount, killShare, recoveryPerDay } from './wildlife';
import { landDepthOn, abundanceCap, addPressure, aquiferDay, forageDay, pressureDay, recoveryK, trapSeason, waterfowlHere, waterfowlSeason } from './landGives';
import { addFoodKcal } from './pantry';
import { CREEK_FISH, pondFishChance, pondFishDay, takePondFish, WALK_FISH } from './farmPond';

export type GameClass = 'big' | 'small' | 'fish';
const BIG: Game[] = ['elk', 'deer', 'moose', 'antelope', 'javelina', 'turkey'];
const FISH: Game[] = ['trout', 'bass', 'catfish', 'salmon', 'panfish'];
/** Meat a kill gives (fresh baskets of ~2,000 kcal). */
const MEAT: Partial<Record<Game, number>> = { elk: 60, moose: 90, deer: 20, antelope: 14, javelina: 8, turkey: 3 };

export const TAG_USD = { deer: 40, elk: 60, fishing: 35, small: 25 } as const;
export type License = keyof typeof TAG_USD;
export const POACH_FINE = 1500;

export interface Wild {
  /** How much game is left (1 = as it was). */
  abundance: Record<GameClass, number>;
  /** Licenses bought, by year. */
  licenses: Partial<Record<License, number>>;
  /** Hunt without a tag in peacetime (and risk the warden). */
  poach: boolean;
  /** Fallout in the wild meat and fish: until this day. */
  hotUntil: number;
  /** One-time blows applied (ash, drought). */
  done: string[];
  /** Long memory of overhunting, 0..1 (sim/landGives.ts; Standard only). */
  pressure?: number;
  /** How much of each wild crop is left this season, 0..1 (sim/landGives.ts). */
  forage?: Partial<Record<'greens' | 'berries' | 'nuts' | 'mushrooms', number>>;
  /** The water table, 0.55..1 (sim/landGives.ts). */
  aquifer?: number;
  /** How full of fish the farm pond is, 0.05..1 (sim/farmPond.ts); absent: full, or no pond. */
  pond?: number;
  /** Mushroom poisonings so far. */
  poisoned?: number;
}
export const newWild = (): Wild => ({ abundance: { big: 1, small: 1, fish: 1 }, licenses: {}, poach: false, hotUntil: -1, done: [] });

/** What's in season (peacetime): deer and elk in the fall, small game fall and winter, fishing late spring to fall. */
export function inSeason(s: GameState, what: License): boolean {
  const doy = calendarOf(s.clock).doy;
  if (what === 'deer') return doy >= 280 && doy <= 330;
  if (what === 'elk') return doy >= 250 && doy <= 300;
  if (what === 'small') return doy >= 245 || doy <= 60;
  return doy >= 130 && doy <= 300;
}
export const hasLicense = (s: GameState, what: License) => s.wild.licenses[what] === calendarOf(s.clock).year;
export const lawful = (s: GameState) => s.disaster.tracks.law >= 0.5;

export function buyLicense(s: GameState, what: License): string | null {
  if (!lawful(s)) return 'nobody is selling licenses now';
  if (hasLicense(s, what)) return 'already have it this year';
  if (what === 'elk' && !REGIONS[s.site.region].game.includes('elk')) return 'no elk here';
  if (s.money < TAG_USD[what]) return 'not enough money';
  s.money -= TAG_USD[what];
  s.wild.licenses[what] = calendarOf(s.clock).year;
  log(s, `Bought a ${what === 'fishing' ? 'fishing license' : what === 'small' ? 'small-game license' : `${what} tag`} for the year ($${TAG_USD[what]}).`);
  return null;
}

/** The region's game of a class, as it lives on this place. */
function local(s: GameState, cls: GameClass): Game[] {
  const g = REGIONS[s.site.region].game;
  if (cls === 'big') return g.filter(x => BIG.includes(x) && x !== 'turkey');
  if (cls === 'fish') return g.filter(x => FISH.includes(x));
  return g.filter(x => x === 'rabbit' || x === 'grouse' || x === 'turkey');
}

/** Once a day (from the eating step): hunting, fishing, snares; the game thinning out; one-time blows. Returns kcal of meat brought in. */
export function wildDay(s: GameState, freezer: boolean): number {
  const w = s.wild, d = s.disaster, day = Math.floor(s.clock.t + 0.25);
  const r = mulberry32(s.seed * 2357 + day * 19 + 5);
  const after = !!d.kind && s.clock.t >= d.hitAt;
  const hunter = Math.max(0, ...s.people.filter((p, i) => !p.kid && s.personState[i]?.needs.died == null).map(p => p.skills.hunter));
  // the world's blows to the wild
  if (after && d.kind === 'ash_winter' && !w.done.includes('ash')) { w.done.push('ash'); w.abundance.big *= 0.5; w.abundance.small *= 0.5; w.abundance.fish *= 0.6; pondFishDay(s, false, 0.6); }
  if (after && d.kind === 'drought' && !w.done.includes('drought')) { w.done.push('drought'); w.abundance.fish *= 0.2; pondFishDay(s, false, 0.2); }
  if (after && d.kind === 'nuclear' && !w.done.includes('fallout')) { w.done.push('fallout'); w.hotUntil = day + 150; }
  // everyone's out hunting once the stores are gone: the game thins, then slowly comes back
  for (const c of ['big', 'small', 'fish'] as GameClass[]) {
    if (after && d.tracks.stores < 0.5) w.abundance[c] = Math.max(0.05, w.abundance[c] - (c === 'big' ? 0.0012 : 0.0006));
    // (a small place refills faster: its long edge lets neighbors' animals wander in; sim/wildlife.ts)
    // (Standard: a long memory of overhunting caps the woods and slows their refill: sim/landGives.ts)
    if (c !== 'fish') w.abundance[c] = Math.min(w.abundance[c] + recoveryPerDay(s, c) * recoveryK(s), Math.max(abundanceCap(s), w.abundance[c]));
    else w.abundance[c] = Math.min(1, w.abundance[c] + 0.0003);
  }
  pressureDay(s); aquiferDay(s); pondFishDay(s, after && d.tracks.stores < 0.5);
  let meat = 0;
  // foraging: a share of yesterday's Hunt hours goes to what grows wild (greens, berries, nuts, mushrooms by region and season)
  const gathered = forageDay(s, s.daily?.tally?.yesterday.hunt ?? 0);
  if (gathered.fresh > 0) s.stock.fresh += gathered.fresh / 2000;
  if (gathered.dry > 0) addFoodKcal(s, 'home_dry', gathered.dry);
  const bring = (baskets: number, what: string, cls: GameClass) => {
    // the freezer, the smoker, the salt barrel or the canner (sim/kitchen.ts), else it is eaten fresh
    const put = putUpMeat(s, baskets * 2000, { freezer });
    meat += put.kept;
    // one animal's share of what the land holds: on 5 acres a deer is half the deer; on 80 a sixteenth
    w.abundance[cls] = Math.max(0.05, w.abundance[cls] - (cls === 'fish' ? 0.004 : killShare(s, cls)));
    if (cls !== 'fish') addPressure(s, killShare(s, cls));
    if (day <= w.hotUntil) for (const ps of s.personState) if (ps.needs.died == null) ps.needs.dose += 0.004 * baskets / 4;
    if (baskets >= 8) log(s, `${what} down: meat for weeks${put.where === 'fresh' || put.where === 'freezer' ? '' : ` (${MEAT_WHERE[put.where]})`}.${day <= w.hotUntil ? ' It reads hot on the counter.' : ''}`);
  };
  const warden = () => { if (lawful(s) && r() < 0.15) { s.money -= POACH_FINE; log(s, `The game warden caught it: a $${POACH_FINE.toLocaleString('en-US')} fine and the meat taken.`); return true; } return false; };
  // big game: a hunter, a rifle, and (in peacetime) the season and a tag
  const hf = huntFactor(s) * quotaBoost(s);   // yesterday's Hunt hours (sim/daily.ts)
  const timber = Math.min(1.4, 0.6 + s.site.timber * 0.5);
  const bigs = local(s, 'big');
  if (hunter >= 2 && bigs.length) {
    const elk = bigs.includes('elk') && (after || (inSeason(s, 'elk') && hasLicense(s, 'elk')));
    const deerOk = after || (inSeason(s, 'deer') && (hasLicense(s, 'deer') || w.poach)) || (inSeason(s, 'elk') && bigs.includes('elk') && w.poach);
    const winter = calendarOf(s.clock).doy < 60 || calendarOf(s.clock).doy > 340;
    // (few animals on a small place: the hunt finds fewer; the hunt's odds follow the animals that are there)
    const herd = Math.max(0.25, Math.min(1.3, gameCount(s, 'big') / 6));
    if ((elk || deerOk) && r() < 0.03 * hunter / 5 * hf * w.abundance.big * timber * herd * (winter ? 0.5 : 1) && huntingRifle(s, true)) {
      const kind: Game = elk && r() < 0.4 ? 'elk' : bigs.find(x => x !== 'elk') ?? bigs[0];
      const poached = !after && !(kind === 'elk' ? hasLicense(s, 'elk') : hasLicense(s, 'deer'));
      if (!(poached && warden())) bring(MEAT[kind] ?? 15, kind[0].toUpperCase() + kind.slice(1), 'big');
    }
  }
  // small game: snares, or a .22 / shotgun
  const smallOk = after || (inSeason(s, 'small') && hasLicense(s, 'small'));
  if (smallOk && (s.stock.snares >= 1 || (hunter >= 1 && smallGameGun(s))) && r() < 0.06 * hf * w.abundance.small * Math.max(0.3, Math.min(1.2, gameCount(s, 'small') / 8))) {
    if (s.stock.snares < 1) s.armory.ammo['22lr'] = Math.max(0, (s.armory.ammo['22lr'] ?? 0) - 3);
    bring(1, 'A rabbit', 'small');
  }
  // a trap line (a shop good; Standard): sets run through fall and winter, and the line takes more than loose snares do
  const lines = Math.min(2, Math.floor(s.stock.trap_line ?? 0));
  if (lines >= 1 && landDepthOn(s) && trapSeason(calendarOf(s.clock).doy) && (after || hasLicense(s, 'small')) && r() < 0.4 * lines * (0.5 + 0.5 * hf) * w.abundance.small * Math.max(0.3, Math.min(1.2, gameCount(s, 'small') / 8))) bring(0.7, 'Trapped game', 'small');
  // ducks and geese down the flyway (Standard): a shotgun or .22, the small-game license in peacetime
  if (landDepthOn(s) && waterfowlHere(s) && waterfowlSeason(calendarOf(s.clock).doy) && hunter >= 1 && smallGameGun(s) && (after || hasLicense(s, 'small')) && r() < 0.05 * hf * w.abundance.small) {
    s.armory.ammo['22lr'] = Math.max(0, (s.armory.ammo['22lr'] ?? 0) - 2);
    bring(1, 'Waterfowl', 'small');
  }
  // fishing: the creek (yours, or the neighbor's down the road), gear, and a license in peacetime
  const fishOk = after || hasLicense(s, 'fishing') && inSeason(s, 'fishing');
  if (fishOk && s.stock.fishing_gear >= 1 && local(s, 'fish').length && r() < (s.site.creek ? CREEK_FISH : WALK_FISH) * hf * w.abundance.fish) bring(0.6, 'Fish', 'fish');
  // the farm pond's own fish, on a stream of its own (nothing else in the day moves with it)
  if (fishOk && s.stock.fishing_gear >= 1 && mulberry32(s.seed * 6271 + day * 41 + 9)() < pondFishChance(s, hf, (s.site.creek ? CREEK_FISH : WALK_FISH) * hf * w.abundance.fish)) { meat += putUpMeat(s, 0.6 * 2000, { freezer }).kept; takePondFish(s); }
  // a day on the water from the dock (sim/waterfront.ts): a boat reaches the fish the bank cannot; a skiff burns a little gasoline; ice fishing at the creek's rate
  const boatK = boatFishK(s);
  if (boatK > 0 && fishOk && s.stock.fishing_gear >= 1 && r() < 0.15 * boatK * hf * Math.max(0.3, w.abundance.fish)) {
    const skiff = boatK >= 4 && s.stock.fuel >= 0.3;
    if (skiff) s.stock.fuel -= 0.3;
    bring(skiff ? 1.6 : boatK >= 3 ? 1.1 : 0.6, lakeIce(s) === 'ice' ? 'Ice-fishing perch' : 'Lake fish', 'fish');
  }
  return meat;
}
