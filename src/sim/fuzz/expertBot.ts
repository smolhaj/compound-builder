/**
 * The "expert" harness bot's judgment (QA only; nothing here is player-facing and no game rule changes): what a good human does that the older
 * scripted bots (careless, homestead, prepper, fortress, passive) do not. The scripts/playtest.test.ts harness owns the build plan, the order of
 * purchases and the day loop; this module holds the decisions that are worth testing on their own:
 *
 *  - `raidStance`    stand and fight when the gate card's own odds (`fightOdds`) say the place holds; parley, then hide, only when it does not.
 *                    The older bots hid in 66 to 94 % of raid waves, so the wall ladder was never tested in live play.
 *  - `defenseTurn`   layered defense by raid-wave pressure: a close ring, then the wall ladder, guard shifts, dogs and tower upgrades, each
 *                    gated by cash left over for a year of food and wages (a bot that spends to zero starves, as the careful bots did).
 *  - `welcomeStance` kin and joiners are taken in while the table can be fed; what the table cannot feed is put on a trial or turned away.
 *  - `housingWanted` a bed block for the next party: when the place is fed and has fewer free beds than a party needs, build a cabin
 *                    (a human who wants the place to grow builds the beds first; parties only come to a place with beds and food to spare).
 *  - `feltTurn`     the disaster's own decision cards a careful household answers the day they come (shovel the roofs before the ash or the snow brings them
 *                    down, muck out the flood, chlorinate the well, bolt the house and strap the tanks before the quake): the older bots never answered one,
 *                    which is why every ash winter in the long runs ended with the roofs down and the family in tents (docs/review/SIM_REEVAL.md, late wipes).
 *  - `fastForward`   (dev/QA helper) fast-forwards a competent game to the Established test without the 12 game years of playing.
 *
 * Every function calls the same pure sim functions the UI buttons call, so it cannot bypass a rule.
 */
import type { GameState } from '../state';
import { dayIndex } from '../state';
import { fightOdds, hideFoundChance, type Encounter, type Stance } from '../encounters';
import { cullAmmo, dampShare } from '../armsKeeping';
import { repairBill, repairLine, repairProblem, wearOf } from '../watchcraft';
import type { Caliber } from '../armory';
import { MAX_GUARDS, GUARD_MONTH, guardCount, guardProblem, hireGuard } from '../guards';
import { PERIMETER, UPGRADE_NEXT, runBill, runFinished, upgradeRun, wallLength, type PerimeterKind } from '../perimeter';
import { TOWER_NEXT, upgradeTower } from '../towers';
import { layCloseRing, ringUnderway } from '../closeRing';
import { isFinished } from '../construction';
import { isHome } from '../blueprints';
import { orderCost, orderProblem, placeOrder, payWith } from '../economy';
import { ESTABLISHED, FOUNDED } from '../founded';
import { stageNow } from '../stage';
import type { MaterialId } from '../materials';
import { cachedPlan } from '../housing';
import { ownBuildQuote } from '../joinerHome';
import { daysOfFood } from '../needs';
import { GROUP_READY } from '../newcomers';
import { cardsFor, resolveCard } from '../physicalFelt';
import { aftermathOf } from '../fireAftermath';
import { answerCard, optionProblem, pendingCard } from '../felt/cards';

/** Wall tier the ring should have reached by this many raid waves (the matrix in docs/review/SIM_FINDINGS.md: a chain-link run alone loses most Standard waves, a barbed iron run holds). */
export const WALL_BY_WAVE: ReadonlyArray<[number, PerimeterKind]> = [[0, 'chain_link'], [2, 'wrought_iron'], [3, 'iron_barbed'], [6, 'steel_wall']];
export const wallTarget = (waves: number): PerimeterKind => [...WALL_BY_WAVE].reverse().find(([n]) => waves >= n)![1];
const TIERS: PerimeterKind[] = ['woven_wire', 'chain_link', 'wrought_iron', 'iron_barbed', 'steel_wall', 'electric_steel', 'concrete_wall'];
const tierIx = (k: PerimeterKind) => TIERS.indexOf(k);

/** Guards the place keeps at this wave pressure (0 before the first wave is in sight). */
export const guardTarget = (waves: number): number => waves <= 0 ? 0 : Math.min(MAX_GUARDS, 1 + Math.ceil(waves / 2));

/**
 * Stand, parley, hide: from the gate card's own numbers. Defend when the odds hold (win 60 % and no more than four in ten to lose someone, or a
 * place that would be found anyway), talk to a crew that talks, hide only when the crew would likely not find the place, and otherwise fight
 * (a found hider loses its stores as well). `odds` is injectable so the rule can be tested without running the battle.
 */
export function raidStance(s: GameState, e: Pick<Encounter, 'stances' | 'kind' | 'temper'> & Partial<Encounter>, odds?: { win: number; loseSomeone: number }, found?: number): Stance {
  const k = e.stances;
  if (!k.includes('defend')) return k.includes('parley') ? 'parley' : k.includes('hide') ? 'hide' : k[0];
  const o = odds ?? fightOdds(s, e as Encounter);
  const f = found ?? (k.includes('hide') ? hideFoundChance(s, e as Encounter) : 1);
  if (o.win >= 0.6 && o.loseSomeone <= 0.4) return 'defend';
  if (o.win >= 0.8) return 'defend';
  if (k.includes('parley') && e.temper !== 'savage') return 'parley';
  if (k.includes('hide') && f < 0.5) return 'hide';
  if (o.win >= 0.35 || f >= 0.5) return 'defend';
  return k.includes('hide') ? 'hide' : 'defend';
}

/** The gate card for an arrival, kin or a shelter request: take in when the table can be fed (the harness's `fed` is its foodCovers), else trial or turn away. */
export function welcomeStance(e: Pick<Encounter, 'stances' | 'kind'>, fed: boolean): Stance {
  const k = e.stances;
  if (fed && k.includes('take_in')) return 'take_in';
  if (e.kind === 'kin' && k.includes('take_in') && fed) return 'take_in';
  if (k.includes('trial') && fed) return 'trial';
  return k.includes('turn_away') ? 'turn_away' : k.includes('trade') ? 'trade' : k[0];
}

const living = (s: GameState) => s.personState.filter(p => p.needs.died == null && !p.needs.left).length;

/** Cash the place keeps back before it spends on defense: a year of the guards' wages already hired, and 30 k. */
export const reserveFor = (s: GameState, extraGuards = 0): number => 15_000 + (guardCount(s) + extraGuards) * GUARD_MONTH * 6;

export interface DefenseLog { rings: number; wallUpgrades: number; towerUpgrades: number; guards: number; dogs: number }
export const newDefenseLog = (): DefenseLog => ({ rings: 0, wallUpgrades: 0, towerUpgrades: 0, guards: 0, dogs: 0 });

/**
 * One visit to the defenses (call about every 3 days). Spends only cash above the reserve and never while another upgrade of the same kind is
 * under way. Wave pressure is `s.gate.waves.n` (raid waves that have come); before the hit it builds the ring, after it the ladder follows the waves.
 */
export function defenseTurn(s: GameState, day: number, L: DefenseLog, opts: { dogs?: number } = {}): void {
  if (!payWith(s) && s.clock.t >= s.disaster.hitAt) return;
  const waves = s.gate.waves?.n ?? 0, cash = s.money;
  if (!s.structures.some(x => isHome(x.kind) && isFinished(x))) return;
  // 0. the wall and gates wear; the bot repairs once a quarter gone (sim/watchcraft.ts) and culls bad ammunition (sim/armsKeeping.ts)
  if (wearOf(s) >= 0.25 && repairProblem(s) === null && s.money > reserveFor(s) + repairBill(s).usd) repairLine(s);
  if (day % 30 === 16) for (const cal of Object.keys(s.armory.damp ?? {}) as Caliber[]) if (dampShare(s, cal) >= 0.15) cullAmmo(s, cal);
  // 1. a close ring around the compound, once there is cash and the hours (the starter yard's fence stands first where there is one)
  if (!s.perimeter.some(r => PERIMETER[r.kind].blocks.people >= 0.5) && cash > reserveFor(s) + 22_000 && !ringUnderway(s)) { if (layCloseRing(s) > 0) L.rings++; }
  // 2. the wall ladder, one rung at a time, by wave pressure (a rung ahead of the waves before the hit, or when rich), paid from cash above the reserve
  const preHit = s.clock.t < s.disaster.hitAt;
  const surplus = cash - reserveFor(s), wealth = surplus > 600_000 ? 3 : surplus > 350_000 ? 2 : surplus > 150_000 ? 1 : 0;   // rich families climb the ladder ahead of the waves
  const want = Math.min(TIERS.length - 3, tierIx(wallTarget(waves)) + (preHit ? 1 : 0) + wealth);
  if (!s.perimeter.some(r => r.replaces && !runFinished(r))) {
    const ring = s.perimeter.filter(r => runFinished(r) && UPGRADE_NEXT[r.kind] && tierIx(r.kind) >= 0 && tierIx(r.kind) < want).sort((a, b) => tierIx(a.kind) - tierIx(b.kind))[0];
    if (ring) {
      const bill = runBill(UPGRADE_NEXT[ring.kind]!, wallLength(ring)), usd = orderCost(Object.entries(bill).map(([material, qty]) => ({ material: material as MaterialId, qty: Math.ceil(qty as number) })));
      if (cash > reserveFor(s) + usd && upgradeRun(s, ring.id) === null) L.wallUpgrades++;
    }
  }
  // 3. guards by pressure, only once the wall is at its tier for these waves (a guard is $62k a year: the wall comes first) and the cash carries the shifts
  const wallOk = s.perimeter.some(r => runFinished(r) && tierIx(r.kind) >= tierIx(wallTarget(waves)));
  const guardsWanted = Math.max(guardTarget(waves), Math.min(MAX_GUARDS, Math.floor(surplus / 150_000)));
  if (wallOk && guardCount(s) < guardsWanted && cash > reserveFor(s, 1) + GUARD_MONTH && !guardProblem(s)) { if (hireGuard(s) === null) L.guards++; }
  // 4. dogs (a pair), once the family is armed
  const dogs = opts.dogs ?? 2;
  if (day % 30 === 0 && (s.stock.dog ?? 0) < dogs && cash > reserveFor(s) + 3000) {
    const lines = [{ material: 'dog' as MaterialId, qty: 1 }];
    if (!orderProblem(s, lines)) { placeOrder(s, lines); L.dogs++; }
  }
  // 5. tower upgrades once waves have come
  if (waves >= 2 && cash > reserveFor(s) + 60_000 && !s.structures.some(x => x.replaces && !isFinished(x))) {
    const tower = s.structures.find(x => isFinished(x) && TOWER_NEXT[x.kind] && x.kind !== 'watchtower_concrete');
    if (tower && upgradeTower(s, tower.id) === null) L.towerUpgrades++;
  }
}

/**
 * DEV / QA helper (not player-facing, never called by the game): fast-forward a competent game to the state in which the Established (or Founded)
 * test is met, for exercising the late-game surfaces (the Established points and chronicle line, the Founded card, Generations, governance at
 * table size) without playing 12 or 20 years. It moves only what the test reads: the calendar (`clock.t`), the fed streak, and for Founded a
 * second generation of kin. It does NOT replay the years, so stores, raids, aging and the era clock are as they were: use it to test late-game
 * code paths, never to judge balance. Returns the days skipped (0 when already eligible). Idempotent.
 */
export function fastForwardTo(s: GameState, goal: 'established' | 'founded' = 'established'): number {
  const years = goal === 'founded' ? FOUNDED.YEARS : ESTABLISHED.YEARS, selfFed = goal === 'founded' ? FOUNDED.SELF_FED_DAYS : ESTABLISHED.SELF_FED_DAYS;
  const from = dayIndex(s.clock.t), skip = Math.max(0, years * 365 + 1 - from);
  s.clock.t += skip;
  s.lineage.selfFedDays = Math.max(s.lineage.selfFedDays, selfFed + 1);
  if (goal === 'founded') {
    const home = s.people.filter(p => { const ps = s.personState.find(x => x.id === p.id); return ps && ps.needs.died == null && !ps.needs.left; });
    const kin = home.filter(p => p.kin);
    if (new Set(kin.map(p => p.gen ?? 1)).size < 2 && kin.length >= 2) { kin[0].gen = 1; kin[kin.length - 1].gen = 2; }
  }
  return skip;
}
export const fastForwardToEstablished = (s: GameState): number => fastForwardTo(s, 'established');


/** Free beds the bot keeps ready: a party's worth (sim/newcomers.ts `GROUP_READY.BEDS`) and a cabin's worth more, so the next household can be roofed the day it comes. */
export const BEDS_KEPT = GROUP_READY.BEDS + 3;
/**
 * The home to stake next, or null: the place is fed (60 days), has fewer free beds than `BEDS_KEPT`, is below `maxHeads`, has no home already going
 * up, and the cash above the reserve pays the cabin (`ownBuildQuote`) with 20 k to spare. Pure of dice; the harness picks the spot.
 */
export function housingWanted(s: GameState, opts: { maxHeads?: number } = {}): string | null {
  if (living(s) >= (opts.maxHeads ?? 28)) return null;
  if (s.structures.some(x => isHome(x.kind) && !isFinished(x))) return null;
  if (!s.structures.some(x => isHome(x.kind) && isFinished(x))) return null;
  if (cachedPlan(s).bedsFree >= BEDS_KEPT || daysOfFood(s) < 60) return null;
  for (const kind of ['timber_cabin', 'cottage']) {
    const q = ownBuildQuote(s, kind, 3);
    if (s.money > reserveFor(s) + q.cost + q.permit + 20_000) return kind;
  }
  return null;
}


/** The felt-disaster cards (sim/physicalFelt.ts) a competent household answers at once, and how: id prefix to choice. Everything else is left to the player (a move or a gift is a choice). */
export const FELT_ANSWERS: Readonly<Record<string, string>> = { a_roofs: 'family', f_muck: 'family', f_well: 'chlorinate', f_prep: 'move', q_prep: 'both', q_jump: 'jump', w_ready: 'ready', w_break: 'hand', d_well: 'rig', f_line: 'ring', f_family: 'bench', fa_assess: 'walk', fa_claim: 'self', fa_smoke: 'masks', fa_neighbors: 'accept', fa_circle: 'watch', fa_shelter: 'outbuildings', i_wood: 'cut', i_room: 'room', i_pipes: 'drain', i_gen: 'essentials', i_stock: 'bed', i_check: 'check' };
/**
 * One visit to the open decision cards of the disaster (call daily). The roofs are shoveled by a crew when there is cash for it (it costs, doubled in the
 * first week, and nobody falls off a ladder), else by the family. Returns how many cards were answered. Same call the card's buttons make.
 */
export function feltTurn(s: GameState): number {
  let n = 0;
  // the decision cards a prepared household answers by the numbers (sim/felt/cards.ts): a paid crew when cash is plain, else stay with two grown-ups, else go; the well by rig
  const pend = pendingCard(s);
  if (pend && (pend.id === 'wildfire:go_or_stay' || pend.id === 'drought:well')) {
    const ids = pend.options.map(o => o.id), pick = pend.id === 'drought:well' ? (s.money > 12_000 ? 'rig' : 'dig') : s.money > 6_000 ? 'crew' : s.people.filter(p => !p.kid).length >= 2 ? 'stay' : 'go';
    if (ids.includes(pick) && !optionProblem(s, pend.options.find(o => o.id === pick)!)) { answerCard(s, pend.id, pick); n++; }
  }
  for (const c of cardsFor(s)) {
    const key = c.id.replace(/_\d.*$/, '');
    let choice = FELT_ANSWERS[key];
    if (!choice) continue;
    if ((key === 'a_roofs' || key === 'f_muck') && s.money > 12_000 && c.choices.some(x => x.id === 'crew')) choice = 'crew';
    if (key === 'f_prep' && s.money > 1_500 && c.choices.some(x => x.id === 'herd')) choice = 'herd';
    if (key === 'f_line' && s.money < 1_500) choice = 'house';
    if (key === 'i_wood' && s.money > 1_500 && c.choices.some(x => x.id === 'buy')) choice = 'buy';
    if (key === 'i_gen' && s.money > 4_000 && c.choices.some(x => x.id === 'house')) choice = 'house';
    if (key === 'fa_claim' && aftermathOf(s)?.records === 'burned') choice = 'adjuster';   // papers burned: the adjuster's 95 percent beats the 80
    if (key === 'fa_shelter' && s.money > 6_000) choice = 'rebuild';
    if (!c.choices.some(x => x.id === choice)) continue;
    resolveCard(s, c.id, choice); n++;
  }
  return n;
}

/** The set of facts the report prints for a game that reached a stage (QA). */
export const stageRank = (st: ReturnType<typeof stageNow>): number => ['homestead', 'compound', 'hamlet', 'walled_village', 'small_town'].indexOf(st);
export const heads = living;
