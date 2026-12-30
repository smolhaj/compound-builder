/**
 * Scripted playtest (v1): a sim-only agent plays whole runs with different
 * build strategies against the disasters, and writes a report of how each
 * went (ending, grade, survivors, hunger, what broke) plus anything that
 * looks like a bug (NaN, negative stock, a stuck run). Slow: only with
 *   PLAYTEST=1 npx vitest run scripts/playtest.test.ts
 * Report: playtest-report.md (repo root).
 * Default: each run stops at its first ending, about 400 days after the hit (the year-one measure). YEARS=6 plays on to about three years
 * after the hit (the horizon the Hardcore prepper target is measured at; docs/DECISIONS.md). Other env: SEEDS (long mode: only these seeds), STRATS, KINDS, DIFF, SEEDOFF, LIFESTYLE, WELCOME, STAY, ADMIT, STUCK_ORDERS (press the Next-step "Order it" card for a stalled project).
 */
import { hasFarmPond } from '../src/sim/farmPond';
import type { Archetype } from '../src/sim/archetype';
import { layCloseRing } from '../src/sim/closeRing';
import { describe, expect, it } from 'vitest';
import { cachedPlan } from '../src/sim/housing';
import { appendFileSync, writeFileSync } from 'node:fs';
import { newGame, type GameState } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { midGoals } from '../src/sim/midGoals';
import { feedsItself } from '../src/sim/lineage';
import { askOf, answerAsk } from '../src/sim/threatChains';
import { hireGuard } from '../src/sim/guards';
import { peaceOpen } from '../src/sim/peaceProjects';
import { placeOrder, orderProblem, orderCost, payWith } from '../src/sim/economy';
import { foodNudge } from '../src/sim/spendGuard';
import { foodCrewNudge } from '../src/sim/crewNudge';
import { FOOD_OK_DAYS } from '../src/sim/operational';
import { planStructure, planProblem, isFinished } from '../src/sim/construction';
import { affordable, CLASSIC, listings, type Lifestyle, type Site } from '../src/sim/site';
import { gradeAt } from '../src/sim/slope';
import { generateFamily } from '../src/sim/family';
import { startFunds } from '../src/sim/startFunds';
import { BLUEPRINTS, isHome } from '../src/sim/blueprints';
import { fixBill, fixBlocked, orderHookup, pendingFixes, placeImprovements } from '../src/sim/improvements';
import { hireCrew, hoursLeft } from '../src/sim/crews';
import { stuckProject } from '../src/sim/stalls';
import { applyForPermit } from '../src/sim/paperwork';
import { sweepChimney } from '../src/sim/upkeep';
import { stockUpRx } from '../src/sim/body';
import { buyAmmo, buyGun, takeClass, type Caliber } from '../src/sim/armory';
import { buyLicense } from '../src/sim/wildfood';
import { isRadiationHurt } from '../src/sim/radiation';
import { isColdHurt } from '../src/sim/cold';
import { HAND_PUMP_MAX_M } from '../src/sim/water';
import { markTree } from '../src/sim/forestry';
import { buyFreight, buyOut, hireMerc } from '../src/sim/lastResort';
import { askRansom, canPay, openCaptives } from '../src/sim/rescue';
import { calendarOf } from '../src/sim/state';
import { planRun, upgradeRun, runBill, runFinished, wallLength, UPGRADE_NEXT, type PerimeterKind } from '../src/sim/perimeter';
import { TOWER_NEXT, upgradeTower } from '../src/sim/towers';
import { orderFit, fitProblem, plant, repairPump, replaceFried } from '../src/sim/utilities';
import { orderHardenAll } from '../src/sim/hardening';
import { defenseOf, fightOdds, hideFoundChance, postureOf, resolve, type Stance } from '../src/sim/encounters';
import { resolveAftermath, type AftermathChoice } from '../src/sim/aftermath';
import type { PlannedBattle } from '../src/sim/battle';
const AFTER: Record<string, AftermathChoice> = { passive: 'leave', careless: 'leave', idle: 'leave', homestead: 'treat_release', prepper: 'hold', fortress: 'leave', expert: 'treat_release' };
import { setAutopilot, type AutoPolicy } from '../src/sim/autopilot';
import { botTurn } from '../src/sim/fuzz/passiveBot';
import { firewoodLead, leadWatch } from '../src/sim/heating';
import { defenseTurn, feltTurn, housingWanted, newDefenseLog, type DefenseLog } from '../src/sim/fuzz/expertBot';
import { raidStance, welcomeStance } from '../src/sim/fuzz/expertBot';
import { stressDebt, stressHamlet, cardInvariants, cardSummary, cardTurn, cardWatch, newCardLog, seasonalStance, styleOf, type CardLog } from '../src/sim/fuzz/cardBot';
import { reportCard } from '../src/sim/report';
import { setBelt } from '../src/sim/weekender';
import { weekendBudget } from '../src/sim/weekendPlan';
import { bestShelter } from '../src/sim/nuclear';
import { daysOfFood, FIELD_KCAL, fieldHarvest, KCAL, needOf } from '../src/sim/needs';
import { SOIL_YIELD } from '../src/sim/site';
import { REGION_IDS, REGIONS, seasons, type RegionId } from '../src/sim/regions';
import { MATERIAL_IDS, MATERIALS, type MaterialId } from '../src/sim/materials';
import type { DisasterKind } from '../src/sim/disaster';
import type { Difficulty } from '../src/sim/difficulty';
import { joinersOf, stayOptions, type StayKind } from '../src/sim/joinerHome';
import { householdsOf, livingPeople, moveHousehold, setRole } from '../src/sim/quarters';
import { HOME_BEDS } from '../src/sim/blueprints';
import type { RichStart } from '../src/sim/richStart';
import { domeBarrier } from '../src/sim/dome/siege';
import { domeCost } from '../src/sim/dome/cost';
import { parseDomeKind, kindOfCells, TIER as DOME_TIER, type DomeTier } from '../src/sim/dome/tiers';

/** (STAY / ADMIT) bots that take joiners in. STAY: bed | rig | modular | build | tent | mixed (cycles); ADMIT: fraction 0-1 of arrivals / kin admitted (a deterministic roll). Same calls as the gate card + StayPicker. */
const STAY_MODES: Record<string, StayKind[]> = { bed: ['bed'], rig: ['rig'], modular: ['modular'], build: ['own_build'], tent: ['tent'], mixed: ['bed', 'rig', 'modular', 'own_build', 'tent', 'player_build'] };
const roll = (a: number, b: number, c: number) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
interface JoinerTally { admitted: number; fellBack: number; quarters: number }


/** (GATES=<file>) append a debug line to a file (vitest swallows console output). */
const dbg = (m: string) => appendFileSync(process.env.GATES!, m + '\n');

export type Strategy = 'idle' | 'homestead' | 'prepper' | 'fortress' | 'careless' | 'passive' | 'expert';
/** The two bots that build nothing themselves (passive presses only what the on-screen cards offer, src/sim/fuzz/passiveBot.ts). */
/** (LAPSE=<day>) the bot plays its strategy until that day, then stops acting: the "builds, then acts rarely" player. AUTOPILOT=caretaker|steward puts every household on that standing policy (sim/autopilot.ts) from day 0. */
let LAPSED = false;
const LAZY = (st: Strategy): boolean => LAPSED || st === 'idle' || st === 'passive';

/** What a strategy builds, in order (x, z in the 67-unit parcel). */
const PLANS: Record<Strategy, Array<[string, number, number]>> = {
  idle: [],
  passive: [],
  // careless: a house, a well and a garden, then whatever; no guns, no reserve, no stockpile, whatever the first button says
  careless: [['timber_cabin', 30, 30], ['outhouse', 36, 26], ['well_hand', 26, 34], ['garden', 22, 28]],
  homestead: [['timber_cabin', 30, 30], ['outhouse', 36, 26], ['well_hand', 26, 34], ['garden', 22, 28], ['field', 10, 12], ['field', 17, 12], ['field', 24, 12], ['chicken_coop', 24, 22], ['root_cellar', 34, 36], ['cistern', 28, 38]],
  prepper: [['timber_cabin', 30, 30], ['outhouse', 36, 26], ['well_drilled', 26, 34], ['garden', 22, 28], ['field', 10, 12], ['field', 17, 12], ['field', 24, 12], ['field', 10, 19], ['chicken_coop', 24, 22], ['root_cellar', 34, 36], ['cistern', 28, 38], ['solar_array', 40, 30], ['battery_shed', 40, 34], ['generator_shed', 42, 36],
    ['bunker_hatch', 20, 40], ['bunker_corridor', 20.75, 40], ['bunker_dorm', 21.75, 40.25], ['bunker_stores', 21.75, 41.25], ['bunker_plant', 22.75, 40.25], ['bunker_medical', 22.75, 41.25], ['bunker_comms', 20.5, 41]],
  // (balance pass) a real fortress: a house, water and a food base first (a siege is a hunger problem as much as a gunfight), then the watch and the shop;
  // the wall round the compound (FORTRESS_RING) is laid out on day 20, a tower on each corner, and both are upgraded in place as the money and the hours allow
  fortress: [['timber_cabin', 30, 30], ['well_hand', 26, 34], ['outhouse', 36, 26], ['garden', 22, 28], ['field', 10, 12], ['field', 17, 12], ['chicken_coop', 24, 22], ['watchtower_wood', 19, 21], ['watchtower_wood', 43, 39], ['root_cellar', 34, 36], ['cistern', 28, 38], ['workshop', 38, 28]],
  // (expert, sim/fuzz/expertBot.ts) shelter, water, food base and a food reserve first, then the lookouts, a cellar and cistern, more fields, a barn's worth of
  // beds for kin and joiners (none: they bring rigs and tents, a cottage is $44k), a workshop is $46k so no; the wall ladder, guards and dogs come from expertBot.defenseTurn by raid-wave pressure
  expert: [['timber_cabin', 30, 30], ['outhouse', 36, 26], ['well_hand', 26, 34], ['garden', 22, 28], ['field', 10, 12], ['field', 17, 12], ['chicken_coop', 24, 22], ['watchtower_wood', 19, 21], ['field', 24, 12], ['cistern', 28, 38], ['root_cellar', 34, 36], ['watchtower_wood', 43, 39], ['field', 10, 19], ['field', 17, 19]],
};
/** (expert) the first nine plan items are the core (house, water, food base, one lookout, a cistern); the rest wait for cash above what the wall ladder needs (the expert's ladder is bought first). */
const EXPERT_CORE = 9, EXPERT_SAVE = 100_000;
/** (expert) where its extra cabins go (plan coordinates, clear of the plan's own buildings), tried in turn. */
const HOUSE_SPOTS: Array<[number, number]> = [[42, 30], [14, 36], [36, 44], [20, 44], [46, 24], [10, 28], [28, 46], [48, 34], [8, 40], [50, 44], [4, 30], [56, 30]];
/** (expert) where its extra fields go (plan coordinates), tried in turn: two more rows beside the plan's five. */
const FIELD_SPOTS: Array<[number, number]> = [[24, 19], [31, 12], [31, 5], [24, 5], [17, 5], [10, 5], [38, 12], [38, 5], [45, 12], [45, 5], [52, 12], [52, 5], [3, 12], [3, 19]];
/** The fortress's wall: a closed ring round the compound (plan coordinates), about 100 world units. */
const FORTRESS_RING: Array<[number, number]> = [[17, 19], [45, 19], [45, 41], [17, 41], [17, 19]];
/** The wall's tiers, up the chain, as far as the fortress takes it (steel and electrified need more than a family builds in three years). */
const RING_TOP: PerimeterKind = 'iron_barbed';
/** (round 4) The odds the gate card shows: the battle sim run a couple of dozen times (encounters.fightOdds). */
const odds = (s: GameState) => fightOdds(s, s.gate.pending!);
/** Likely to lose the fight, or someone in it (what the gate card shows). Round 3 compared their strength with defenseOf, which didn't predict the fight. */
const outgunned = (s: GameState) => { const o = odds(s); return o.win < 0.6 || o.loseSomeone > 0.25; };
/** A fight the place should win easily, and nobody lost. */
const outclassed = (s: GameState) => { const o = odds(s); return o.win >= 0.85 && o.loseSomeone <= 0.1; };
const livingCount = (s: GameState) => s.personState.filter(p => p.needs.died == null).length;
/**
 * (expert) Can the place put `size` more under a roof? Late wipes (docs/review): a household with food for years took in a party in the fall, slept the
 * newcomers in tents and on the porch, and froze in the first hard winter. A competent bot takes people in when a bed is free for each (a tent in summer is a
 * tent in the first hard winter: the gate card says "Below freezing: a night in a tent costs health"; the bot reads the same plan). EXPERT_ROOF=0 turns the check off.
 */
/** (expert) a party is taken in on a year of stores for everyone after it (it plants more; the fields step below keeps building), the way a household with a full cellar says yes; single arrivals still have to be covered by the fields. */
const PARTIES = new Set(['church_group', 'work_crew', 'travelers']);
const roofedFor = (s: GameState, size: number): boolean => process.env.EXPERT_ROOF === '0' || cachedPlan(s).bedsFree >= size;
/** Days of food left per head if `size` more join (what the gate card shows). */
const roomFor = (s: GameState, size: number) => { const here = livingCount(s); return daysOfFood(s) * here / (here + size); };
/** A quarter-acre field in an ordinary year, on this soil, with the family's best gardener (needs.ts fieldHarvest, without the weather). */
const perFieldBook = (s: GameState) => FIELD_KCAL * (0.6 + 0.08 * Math.max(0, ...s.people.filter((_, i) => s.personState[i].needs.died == null).map(p => p.skills.gardener))) * SOIL_YIELD[s.site.soil];
/** What a field actually made the last few harvests (the bot learns from its own fields: the short northern seasons, hail, drought). */
let observed: number[] = [], season = 0;
const perField = (s: GameState) => observed.length ? observed.reduce((a, x) => a + x, 0) / observed.length : perFieldBook(s);
function watchHarvest(s: GameState): void {
  const today = fieldHarvest(s), fields = s.structures.filter(x => x.kind === 'field' && isFinished(x)).length;
  if (today > 0) season += today;
  else if (season > 0) { if (fields) observed = [...observed, season / fields].slice(-3); season = 0; }
}
/** A year of what the place grows in an ordinary year (fields, garden, hens; rough). */
const yearGrown = (s: GameState) => { const fin = s.structures.filter(isFinished); return fin.filter(x => x.kind === 'field').length * perField(s) + fin.filter(x => x.kind === 'garden').length * 250_000 + fin.filter(x => x.kind === 'chicken_coop').length * 180_000; };
/** A year of eating for everyone here plus `size` adults. */
const yearNeed = (s: GameState, size: number) => (s.people.reduce((a, p, i) => a + (s.personState[i].needs.died == null ? needOf(p) : 0), 0) + size * 2400) * 365;
/** Days until the next field harvest is in (the end of the region's harvest window). */
const toHarvest = (s: GameState) => { const doy = calendarOf(s.clock).doy, [, h1] = seasons(REGIONS[s.site.region]).harvest; return (h1 - doy + 365) % 365; };
/**
 * Would the food cover `size` more (`margin` 1.2 = 20 % over): what's put by
 * has to last everyone to the next harvest, and the harvest the fields have
 * been making has to feed them after that.
 */
const foodCovers = (s: GameState, size: number, margin: number) => {
  const stored = (['fresh', 'frozen', 'canned', 'staples'] as const).reduce((a, f) => a + s.stock[f] * KCAL[f], 0);
  const year = yearNeed(s, size), day = year / 365;
  // (an earlier try let a big pantry stand in for the harvest: the long game's families then ate the pantry down with the people taken in and starved)
  return stored >= day * toHarvest(s) * margin && yearGrown(s) >= year * margin;
};
/** (round 4) The end of a month's trial: take them in if the food covers them, as for an arrival (the idle family and the fortress send them on). */
const MARGIN: Record<Strategy, number> = { idle: 0, passive: 0, careless: 0, homestead: 1.1, prepper: 1.25, fortress: 1.25, expert: 1.05 };
const trialEnd = (strat: Strategy, s: GameState, n: number): Stance => MARGIN[strat] && foodCovers(s, n, MARGIN[strat]) ? 'take_in' : 'turn_away';
const STANCE: Record<Strategy, (kinds: Stance[], kind: string, s: GameState, size: number) => Stance> = {
  idle: k => k.includes('turn_away') ? 'turn_away' : k.includes('hide') ? 'hide' : k[0],
  passive: k => k.includes('turn_away') ? 'turn_away' : k.includes('hide') ? 'hide' : k[0],
  careless: k => k[0],
  // (expert) welcome kin and joiners while the table can be fed; stand at the wall when the gate card's odds hold, parley or hide when not
  expert: (k, kind, s, n) => ['arrival', 'kin', 'refugees'].includes(kind) && k.includes('take_in') ? welcomeStance({ stances: k, kind } as never, foodCovers(s, n, 1.05) && roomFor(s, n) > 90 && roofedFor(s, n))
    : kind === 'arrival' ? (k.includes('trade') ? 'trade' : k.includes('turn_away') ? 'turn_away' : k[0])
    : kind === 'refugees' && k.includes('parley') ? 'parley' : raidStance(s, s.gate.pending ?? ({ stances: k, kind } as never)),
  // a sensible family: talk first, and if they're clearly outgunned, hide rather than fight
  // (v2: only take people in when the stores and the year's harvest cover them too; before, anyone was taken in while the shops were open)
  homestead: (k, kind, s, n) => kind === 'arrival' ? (foodCovers(s, n, 1.1) && roomFor(s, n) > 120 ? 'take_in' : 'trade') : outgunned(s) && k.includes('hide') ? 'hide' : k.includes('parley') ? 'parley' : k[0],
  // a prepper hides, and stands and fights only when the place clearly outclasses them
  // (round 4: on the honest odds, by default; PREPPER_HIDES=1 for the old always-hide bot)
  prepper: (k, kind, s, n) => kind === 'arrival' ? (foodCovers(s, n, 1.25) && roomFor(s, n) > 240 ? 'trial' : 'turn_away')
    : !process.env.PREPPER_HIDES && k.includes('defend') && outclassed(s) ? 'defend' : k.includes('hide') ? 'hide' : k[0],
  // (balance pass) a fortress stands at its wall when the odds are good, and does not throw the family at a crew it cannot beat: it parleys, or hides
  fortress: (k, kind, s, n) => kind === 'arrival' ? (foodCovers(s, n, 1.25) && roomFor(s, n) > 240 ? 'trial' : 'turn_away')
    : kind === 'refugees' && k.includes('parley') ? 'parley' : k.includes('defend') && !outgunned(s) ? 'defend' : k.includes('hide') ? 'hide' : k.includes('parley') ? 'parley' : k.includes('defend') ? 'defend' : k[0],
};

/** Order what the plans still need (like the HUD's button), and a pantry for when the stores close. */
function orderNeeds(s: GameState, strat: Strategy): void {
  const need: Partial<Record<MaterialId, number>> = {};
  for (const st of s.structures) {
    if (isFinished(st)) continue;
    BLUEPRINTS[st.kind].stages.forEach((sg, i) => {
      if (i < st.stage || (i === st.stage && st.supplied)) return;
      for (const [k, n] of Object.entries(sg.materials) as Array<[MaterialId, number]>) need[k] = (need[k] ?? 0) + n;
    });
  }
  // (balance pass) the walls too: the bill of every run not yet supplied
  for (const r of s.perimeter) if (!runFinished(r) && !r.supplied) for (const [k, n] of Object.entries(runBill(r.kind, wallLength(r))) as Array<[MaterialId, number]>) need[k] = (need[k] ?? 0) + n;
  const pending: Partial<Record<MaterialId, number>> = {};
  for (const o of s.orders) if (o.status === 'ordered') for (const l of o.lines) pending[l.material] = (pending[l.material] ?? 0) + l.qty;
  const lines = MATERIAL_IDS.map(m => ({ material: m, qty: Math.max(0, Math.ceil((need[m] ?? 0) - s.stock[m] - (pending[m] ?? 0))) })).filter(l => l.qty > 0 && MATERIALS[l.material].price !== null);
  // food: a prepper keeps a year put by, the fortress a siege year too (v2: it had none), a homesteader three months
  const months = strat === 'prepper' ? 12 : strat === 'fortress' ? 12 : strat === 'expert' ? 9 : strat === 'homestead' ? 3 : 0;
  const kcalYear = s.people.reduce((a, p, i) => a + (s.personState[i].needs.died == null ? (p.kid ? 1700 : 2400) : 0), 0) * 30 * months;
  const haveKcal = s.stock.staples * 80000 + s.stock.canned * 6000 + (pending.staples ?? 0) * 80000;
  if (haveKcal < kcalYear) lines.push({ material: 'staples', qty: Math.ceil((kcalYear - haveKcal) / 80000) });
  const jars = strat === 'prepper' ? 400 : strat === 'homestead' || strat === 'fortress' || strat === 'expert' ? 200 : 0;
  if (s.stock.lids + (pending.lids ?? 0) < jars / 2) lines.push({ material: 'lids', qty: jars });
  // (farm & kitchen) a pressure canner for the jars, crocks for ferments
  if (jars > 0 && s.stock.canner + (pending.canner ?? 0) < 1) lines.push({ material: 'canner', qty: 1 });
  if (jars > 0 && s.stock.crocks + (pending.crocks ?? 0) < 1) lines.push({ material: 'crocks', qty: 1 });
  // a winter's firewood (about 4 cords) in by fall
  // (expert) from the warning signs a winter's worth, not 12: the shop closes at the hit and green wood takes nine months (sim/heating.ts firewoodLead; the card the game shows)
  const woodWant = strat === 'expert' && leadWatch(s) ? Math.min(40, Math.max(12, Math.ceil(firewoodLead(s).need))) : 12;
  if (!LAZY(strat) && s.stock.firewood + (pending.firewood ?? 0) < woodWant) lines.push({ material: 'firewood', qty: woodWant - Math.floor(s.stock.firewood + (pending.firewood ?? 0)) });
  // soap and paper for when the stores close: a year (prepper) or three months (homestead) a head
  const heads = s.people.length, hyg = strat === 'prepper' ? 12 * heads : strat === 'expert' ? 6 * heads : strat === 'homestead' ? 3 * heads : 0;
  if (s.stock.hygiene + (pending.hygiene ?? 0) < hyg / 2) lines.push({ material: 'hygiene', qty: hyg });
  // traps in the stores, stabilizer in the gas
  if (!LAZY(strat) && s.stock.traps + (pending.traps ?? 0) < 1) lines.push({ material: 'traps', qty: 3 });
  if (strat === 'prepper' && s.stock.stabilizer + (pending.stabilizer ?? 0) < Math.ceil((s.stock.fuel + (pending.fuel ?? 0)) / 10)) lines.push({ material: 'stabilizer', qty: 2 });
  if (strat === 'prepper' && s.stock.meds + (pending.meds ?? 0) < 4) lines.push({ material: 'meds', qty: 2 });
  if (strat === 'prepper' && s.stock.fuel + (pending.fuel ?? 0) < 20) lines.push({ material: 'fuel', qty: 10 });
  if (strat === 'prepper' && s.stock.inverter + (pending.inverter ?? 0) < 1) lines.push({ material: 'inverter', qty: 1 });
  // (v2) a spare well pump on the shelf, and hardware kits to fix pumps and fit spares with, once nobody comes out to do it
  if ((strat === 'prepper' || strat === 'homestead' || strat === 'expert') && s.structures.some(x => x.kind === 'well_drilled') && s.stock.pump + (pending.pump ?? 0) < 1) lines.push({ material: 'pump', qty: 1 });
  // (survival realism) a hand pump down the drilled well for when the power's out; iodide and a radiation meter for the prepper
  if ((strat === 'prepper' || strat === 'homestead' || strat === 'expert') && s.structures.some(x => x.kind === 'well_drilled') && s.site.gwDepth <= HAND_PUMP_MAX_M && s.stock.hand_pump + (pending.hand_pump ?? 0) < 1) lines.push({ material: 'hand_pump', qty: 1 });
  if (strat === 'prepper' && s.stock.potassium_iodide + (pending.potassium_iodide ?? 0) < heads) lines.push({ material: 'potassium_iodide', qty: heads });
  if (strat === 'prepper' && s.stock.geiger_counter + (pending.geiger_counter ?? 0) < 1) lines.push({ material: 'geiger_counter', qty: 1 });
  // seed and fence for the fields still to come, after the shops close (v2): enough for a field per head and a few to spare
  if (PLANS[strat].some(p => p[0] === 'field')) {
    const extra = FIELD_SPARE[strat] + Math.max(0, fieldsWanted(s) - s.structures.filter(x => x.kind === 'field').length);
    const keep: Partial<Record<MaterialId, number>> = { seed: extra, lumber: 4 * extra, wire: 2 * extra, hardware: extra + 3 };
    for (const [m, n] of Object.entries(keep) as Array<[MaterialId, number]>) {
      const have = s.stock[m] + (pending[m] ?? 0) + (lines.find(l => l.material === m)?.qty ?? 0) - (need[m] ?? 0);
      if (have < n) lines.push({ material: m, qty: Math.ceil(n - have) });
    }
  }
  // (balance 2026-12, FOODROW) the food is its own order, as a person fills the shelf and the building list apart: one combined bill over the
  // account refused the staples with the rest, and families went into the collapse on thirty days' food with the cash idle (staples are $85 for 80,000 Calories)
  if (process.env.FOODROW !== '0') {
    const food = lines.filter(l => l.material === 'staples' || l.material === 'lids' || l.material === 'canner' || l.material === 'crocks');
    if (food.length && !orderProblem(s, food)) { placeOrder(s, food); for (const f of food) lines.splice(lines.indexOf(f), 1); }
  }
  if (lines.length && !orderProblem(s, lines)) placeOrder(s, lines);
}

/**
 * (weekender, round 5) A family with little cash orders a stage at a time, as a person at the Shop does: the open buildings' next
 * unsupplied stage (and the one after it for the oldest building, so the weekend crew is never waiting on a truck), oldest first,
 * as far as the money goes less a month's bills. The all-or-nothing order of the full-time bot never went through at $30k.
 */
function orderStages(s: GameState, reserve: number): void {
  const avail: Record<string, number> = {};
  for (const m of MATERIAL_IDS) avail[m] = s.stock[m];
  for (const o of s.orders) if (o.status === 'ordered') for (const l of o.lines) avail[l.material] = (avail[l.material] ?? 0) + l.qty;
  let left = s.money - reserve, first = true;
  const lines: Partial<Record<MaterialId, number>> = {};
  for (const st of s.structures) {
    if (isFinished(st)) continue;
    const stages = BLUEPRINTS[st.kind].stages, from = st.supplied ? st.stage + 1 : st.stage, to = Math.min(stages.length, first ? from + 2 : from + 1);
    for (let i = from; i < to; i++) {
      const need = Object.entries(stages[i].materials).map(([material, qty]) => ({ material: material as MaterialId, qty: Math.max(0, Math.ceil((qty as number) - (avail[material] ?? 0))) })).filter(l => l.qty > 0 && MATERIALS[l.material].price !== null);
      if (!need.length) { for (const [m, n] of Object.entries(stages[i].materials)) avail[m] = (avail[m] ?? 0) - (n as number); continue; }
      const cost = orderCost(need);
      if (cost > left) { left = -1; break; }
      left -= cost;
      for (const l of need) lines[l.material] = (lines[l.material] ?? 0) + l.qty;
      for (const [m, n] of Object.entries(stages[i].materials)) avail[m] = Math.max(0, (avail[m] ?? 0) - (n as number));
    }
    first = false;
    if (left < 0) break;
  }
  const order = (Object.entries(lines) as Array<[MaterialId, number]>).map(([material, qty]) => ({ material, qty }));
  if (order.length && !orderProblem(s, order)) placeOrder(s, order);
}

/** Fields put by for after the collapse, beyond what today's mouths need (arrivals, lost crops). */
const FIELD_SPARE: Record<Strategy, number> = { idle: 0, passive: 0, careless: 0, homestead: 3, prepper: 6, fortress: 3, expert: 5 };
/** Fields to keep for the mouths here: a year of eating over an ordinary year's field (less the garden and the hens), at least one per 1.5 mouths, 16 at most. */
function fieldsWanted(s: GameState): number {
  const fin = s.structures.filter(isFinished);
  const rest = fin.filter(x => x.kind === 'garden').length * 250_000 + fin.filter(x => x.kind === 'chicken_coop').length * 180_000;
  return Math.min(16, Math.max(Math.ceil(livingCount(s) / 1.5), Math.ceil((yearNeed(s, 0) - rest) / perField(s))));
}
/** Seed and fence lumber not yet spoken for by fields still waiting for their stage. */
function fieldStock(s: GameState): boolean {
  const open = s.structures.filter(x => x.kind === 'field' && !isFinished(x));
  const seedOwed = open.filter(x => x.stage < 2 || (x.stage === 2 && !x.supplied)).length;
  const fenceOwed = open.filter(x => x.stage < 3 || (x.stage === 3 && !x.supplied)).length;
  return s.stock.seed - seedOwed >= 1 && s.stock.lumber - 4 * fenceOwed >= 4 && s.stock.wire - 2 * fenceOwed >= 2 && s.stock.hardware - fenceOwed >= 1;
}
/** Where the next field goes: the first free plot on the strips along the parcel's north and south edges (plan coordinates). */
function fieldSpot(s: GameState, M: (x: number, z: number) => [number, number]): [number, number] | null {
  const plots: Array<[number, number]> = [];
  for (const z of [5, 60, 12, 19]) for (let x = 5; x <= 61; x += 7) plots.push([x, z]);
  for (const [px, pz] of plots) {
    const [x, z] = M(px, pz), [x1] = M(px + 6, pz);
    const r = Math.abs(x1 - x);
    if (!s.structures.some(st => Math.hypot(st.x - x, st.z - z) < r)) return [x, z];
  }
  return null;
}

/**
 * The listing the old bots bought (the seed's pick of the first four); if this family can't afford it, the priciest one it can.
 * (weekender, round 5) The weekend family's own budget, not the full-time one, and a lot that leaves at least a third of it to build with:
 * the bot used to buy the full-time family's lot with the weekend family's money and start the game at zero.
 */
/**
 * LOTPOND=1 plays an ordinary lot of 20 acres or more with a farm pond on it, LOTPOND=0 the same lot, family and dice with the pond filled in (sim/farmPond.ts;
 * a five-acre or mountain lot never has one, so the search goes on to the first affordable lot that can). Unset: as listed.
 */
export function siteFor(seed: number, region?: RegionId): Site {
  const want = process.env.LOTPOND;
  if (!want) return listedSite(seed, region);
  const life = (process.env.LIFESTYLE as Lifestyle | undefined) ?? 'fulltime', budget = startFunds(generateFamily(seed), life, seed, 0, process.env.TOWN === 'rent' ? 'rent' : 'own').budget;
  for (let k = 0; k < 400; k++) {
    const site = listings(seed + k * 7919, region, undefined, 6, budget).find(l => !l.lot && l.acres !== 5 && affordable(l, budget));
    if (!site || !hasFarmPond({ site: { ...site, layout: { ...site.layout, pond: 'yes' } }, seed })) continue;
    const layout = { ...site.layout };
    delete layout.pond;
    return { ...site, layout: want === '1' ? { ...layout, pond: 'yes' } : layout };
  }
  return listedSite(seed, region);
}
function listedSite(seed: number, region?: RegionId): Site {
  const life = (process.env.LIFESTYLE as Lifestyle | undefined) ?? 'fulltime';
  // (FUNDS=<usd> sets the nest egg and LANDSHARE=<0-1> caps the land at that share of it and buys the priciest listing under the cap: the wealth harness, scripts/wealth.test.ts)
  const budget = process.env.FUNDS ? Number(process.env.FUNDS) : startFunds(generateFamily(seed), life, seed, 0, process.env.TOWN === 'rent' ? 'rent' : 'own').budget;
  if (process.env.LANDSHARE) {
    const cap = Number(process.env.LANDSHARE) * budget, under = listings(seed, region, undefined, 6, budget).filter(l => affordable(l, budget) && l.price <= cap);
    if (under.length) return under.sort((a, b) => b.acres - a.acres || b.price - a.price)[0];
    return listings(seed, region, undefined, 6, budget).sort((a, b) => a.price - b.price)[0];
  }
  // LOTKIND=gorge plays the first affordable listing of that lot archetype (sim/lots.ts) in the search for this seed; LOTKIND=none plays an
  // affordable listing's acreage and money on the region's ordinary ground (the control: the same family, no relief)
  const lotKind = process.env.LOTKIND;
  if (lotKind) {
    for (let k = 0; k < 400; k++) {
      const found = listings(seed + k * 7919, region, undefined, 6, budget).find(l => (lotKind === 'none' ? l.lot === null || l.lot === undefined : l.lot?.kind === lotKind) && affordable(l, budget));
      if (found) return lotKind === 'none' ? { ...found, lot: null } : found;
    }
  }
  const ls = listings(seed, region, undefined, 6, budget), want = ls[seed % 4];
  const room = life === 'weekend' ? 0.66 * budget : budget;
  if (affordable(want, budget) && want.price <= room) return want;
  const ok = ls.filter(l => affordable(l, budget) && l.price <= room);
  return (ok.length ? ok : ls.filter(l => affordable(l, budget))).sort((a, b) => b.price - a.price)[0];
}
/** (neighbors and strangers who joined) how many came, left and how many shelter stays. */
const newcomerNote = (s: GameState): string => {
  const N = s.newcomers;
  if (!N) return '';
  const bonds = Object.values(N.bonds), came = bonds.filter(b => b.kind !== 'guest').length, stays = Object.keys(N.stays).reduce((a, k) => a + N.stays[k], 0);
  const gone = N.departed.filter(d => d.kind !== 'guest');
  return came || stays ? `joined ${came} (${gone.length} left${gone.some(d => /stole|night/.test(d.why)) ? ', incl. thief/scout' : ''}), ${stays} shelter stays` : '';
};
const usdK = (n: number): string => '$' + n.toLocaleString('en-US');
export interface RunResult { cards: string; causes: string; often: Array<[string, number]>; minMoney: number; peakMoney: number; endMoney: number; site: string; strat: Strategy; kind: DisasterKind; variant: string; ending: string; grade: string; alive: string; hungry: number; days: number; moneyAtHit: number; builtAtHit: number; bugs: string[]; lines: string[]; fights: string[]; prisoners: number; hides: number; hidFound: number; owed: number; debtStage: string; trials: string; stripped: number; burned: number; joiners: string }

/** Telemetry for the balance harness (src/sim/fuzz/balanceHarness.test.ts); unset in the ordinary playtest. */
export const HOOKS: { day?: (s: GameState, day: number) => void; gate?: (s: GameState, e: NonNullable<GameState['gate']['pending']>, stance: string, def: number) => void; after?: (s: GameState, e: NonNullable<GameState['gate']['pending']>) => void; halt?: (s: GameState) => boolean; stance?: (s: GameState, e: NonNullable<GameState['gate']['pending']>, dflt: string) => string | undefined } = {};
/** (DOME=geodesic|glass|arcology) when the bot's dome was staked, permitted and finished (days from the start; builtSince = days after the hit, negative = before it). */
export const DOME_LOG: { tier: string | null; kind: string | null; staked: boolean; problem: string | null; builtDay: number | null; builtSince: number | null; stageAtHit?: string; coversHome?: boolean; barrierAtHit?: number; standingAtHit?: boolean; standingAtWave1?: boolean | null; downDaysAfterHit?: number; lostTimes?: number } = { tier: null, kind: null, staked: false, problem: null, builtDay: null, builtSince: null };
const passiveLog = { placed: 0, orders: 0, crews: 0 };
/** The card / ask policy's counters for the run in progress (src/sim/fuzz/cardBot.ts). CARDBOT=0 turns the policy off (the old harness: nothing answers a card). */
export let CARDS: CardLog = newCardLog();
/** The expert bot's defense actions this game (rings laid, wall upgrades, guards hired, ...). */
export let DEF: DefenseLog = newDefenseLog();
const cardsOn = (): boolean => process.env.CARDBOT !== '0';

/** Best Settle-in count a run reached (and what was still missing), and the day the peace-year projects first opened (-1: never). */
const midBest = { done: 0, missing: '', open: -1, fedMax: 0, fedDays: 0, days: 0, rawRun: 0, rawMax: 0, prev: 0, threats: 0, chains: 0, asks: 0, lastThreat: '', lastChain: '', lastAsk: '' };
export function play(strat: Strategy, kind: DisasterKind, seed: number, peace: 'short' | 'medium', site: Site = CLASSIC, years = 0, afterHit = 0): RunResult & { s: GameState } {
  // (LIFESTYLE=weekend plays the weekender: the family in town on weekdays, the move-in card, the road home; TOWN=rent sells the town house at setup and rents; BELT=1 tightens the belt from day one)
  const life = process.env.LIFESTYLE as Lifestyle | undefined;
  // (START_MODE=sandbox|god: no scripted collapse; RICH=founder|magnate: the rich starts of sim/richStart.ts)
  const START_MODE = process.env.START_MODE === 'sandbox' || process.env.START_MODE === 'god' ? process.env.START_MODE : undefined;
  const funds = process.env.FUNDS ? { ...startFunds(generateFamily(seed), life ?? 'fulltime', seed, 0, process.env.TOWN === 'rent' ? 'rent' : 'own'), budget: Number(process.env.FUNDS) } : undefined;
  midBest.done = 0; midBest.missing = ''; midBest.open = -1; midBest.fedMax = 0; midBest.fedDays = 0; midBest.days = 0; midBest.rawRun = 0; midBest.rawMax = 0; midBest.threats = midBest.chains = midBest.asks = 0; midBest.lastThreat = midBest.lastChain = midBest.lastAsk = '';
  let s = newGame(seed, 105, 2027, { site: site === CLASSIC && !life ? undefined : site, lifestyle: life, funds, townPlan: process.env.TOWN === 'rent' ? 'rent' : 'own', mode: START_MODE ?? 'scenario', peace, kind: START_MODE ? null : kind, dayJobs: true, grid: true, difficulty: process.env.DIFF as Difficulty | undefined, rich: process.env.RICH as RichStart | undefined, archetype: process.env.ARCHETYPE as Archetype | undefined });
  // the plans are drawn on the 40; squeeze them into the place actually bought
  const h = s.site.home, M0 = (x: number, z: number): [number, number] => [h.x0 + x / 67 * (h.x1 - h.x0), h.z0 + z / 67 * (h.z1 - h.z0)];
  // on a lot with relief a player picks level ground: the nearest spot under a 7 % grade that is not on top of one already picked
  const picked = new Map<string, [number, number]>(), mem: Array<[number, number]> = [];
  const M = (x: number, z: number): [number, number] => {
    const want = M0(x, z);
    if (!s.site.lot) return want;
    const key = `${x},${z}`, hit = picked.get(key);
    if (hit) return hit;
    for (let r = 0; r <= 40; r += 1.5) for (let a = 0; a < (r ? 16 : 1); a++) {
      const px = want[0] + Math.cos(a * Math.PI / 8 + r) * r, pz = want[1] + Math.sin(a * Math.PI / 8 + r) * r;
      if (px < h.x0 + 2 || px > h.x1 - 2 || pz < h.z0 + 2 || pz > h.z1 - 2) continue;
      if (gradeAt(s.site, px, pz, 1.0) > 0.07 || mem.some(m => Math.hypot(m[0] - px, m[1] - pz) < 2.6)) continue;
      picked.set(key, [px, pz]); mem.push([px, pz]);
      return [px, pz];
    }
    return want;
  };
  let C = M(30, 30);
  const bugs: string[] = [];
  // what came with the land: laid in beside the plans' cabin spot (the world would pick these)
  const spots: Record<string, { x: number; z: number; rot: number }> = {};
  s.structures.filter(x => x.unplaced).forEach((st, i) => { const [x, z] = M(44 + (i % 2) * 8, 44 + Math.floor(i / 2) * 8); spots[st.id] = { x, z, rot: 0 }; });
  placeImprovements(s, spots);
  const pre = s.structures.find(x => x.pre && isHome(x.kind));
  if (pre) C = [pre.x, pre.z];
  const has = (k: string) => s.structures.some(x => x.kind === k || (k === 'timber_cabin' && isHome(x.kind)) || (k === 'well_hand' && x.kind === 'well_drilled'));
  if (strat === 'prepper' || strat === 'homestead' || strat === 'expert') s.shelf.rotate = true;
  // raw land: the line and the drive first thing
  for (const what of ['drive', 'power'] as const) orderHookup(s, what);
  const fights: string[] = [];
  let armed = false, planned = 0, houseSpot = 0, fieldN = 0, moneyAtHit = 0, builtAtHit = 0, hitSeen = false, lastLog = -Infinity, minMoney = s.money, lastMoney = s.money, townSold = false, peakMoney = s.money;
  // (round 4) hiding, debt and the trial camps
  const jt: JoinerTally = { admitted: 0, fellBack: 0, quarters: 0 };
  let hides = 0, hidFound = 0, owed = 0, debtStage = 'none', burned = 0, stripped = 0;
  const trial: { started: number; in: number; on: number; stole: number; left: number; fostered?: number } = { started: 0, in: 0, on: 0, stole: 0, left: 0 };
  let nobodyHome = false;
  let goneDay: number | null = null;
  const seen = new Map<string, number>();
  observed = []; season = 0;
  // how each one was lost (read off their state the day it happened)
  const causes = new Map<string, number>(), mourned = new Set<string>();
  const tallyDeaths = (fought: boolean) => s.personState.forEach((ps, i) => {
    const n = ps.needs, p = s.people[i];
    if (n.died == null || n.left || mourned.has(ps.id)) return;   // (people who moved away are not lost)
    mourned.add(ps.id);
    const why = n.taken ? 'taken' : fought ? 'killed in a fight' : n.hunger > 5000 ? 'hunger' : n.hurt.some(h => h.trauma) ? 'wounds' : (n.dry ?? 0) >= 5 ? 'thirst' : n.hurt.some(h => isRadiationHurt(h.what)) ? 'radiation' : n.hurt.some(h => isColdHurt(h.what)) || (n.chill ?? 0) >= 10 ? 'cold' : n.hurt.some(h => h.what === 'fever' || /dysentery|infect|food poisoning/.test(h.what) || h.med?.kind === 'dysentery') ? 'sickness' : (p?.age ?? 0) >= 65 ? 'old age' : 'other';
    causes.set(why, (causes.get(why) ?? 0) + 1);
  });
  const maxDays = afterHit ? s.disaster.hitAt + afterHit : years ? years * 365 : s.disaster.hitAt + 730;
  passiveLog.placed = passiveLog.orders = passiveLog.crews = 0;
  // (DOME=geodesic|glass|arcology, DOME_CELLS=<n> default the tier's smallest, DOME_ALL=1 the usual size) the owner's question: the competent bot stakes a dome over the home on day 0, applies for the permit, orders its bill and hires a crew
  const domeTier = process.env.DOME as DomeTier | undefined;
  Object.assign(DOME_LOG, { tier: domeTier ?? null, kind: null, staked: false, problem: null, builtDay: null, builtSince: null });
  let domeId: string | null = null, wasUp = false;
  if (process.env.AUTOPILOT) setAutopilot(s, process.env.AUTOPILOT as AutoPolicy);
  CARDS = newCardLog();
  DEF = newDefenseLog();
  const cardStyle = cardsOn() ? styleOf(strat) : null;
  const lapseDay = Number(process.env.LAPSE ?? 0);
  for (let day = 0; day < maxDays; day++) {
    LAPSED = lapseDay > 0 && day >= lapseDay;
    if (domeTier && !domeId && day === 0) {
      const kind = kindOfCells(domeTier, process.env.DOME_CELLS ? Number(process.env.DOME_CELLS) : process.env.DOME_ALL ? DOME_TIER[domeTier].cells : DOME_TIER[domeTier].minCells);
      DOME_LOG.kind = kind;
      const why = planProblem(s, kind);
      if (why) DOME_LOG.problem = why;
      else {
        const st = planStructure(s, kind, C[0], C[1], 0); domeId = st.id; DOME_LOG.staked = true;
        // (DOME_INSTANT=1: the hypothetical "family already lives in a finished dome": charge the bill, stand it finished and wire it, as dome/live.test.ts does)
        if (process.env.DOME_INSTANT) {
          const p = parseDomeKind(kind)!; if (!process.env.DOME_FREE) s.money -= domeCost(domeTier, p.cells ?? DOME_TIER[domeTier].cells).totalUsd;
        // (DOME_POWER=1: the dome's own plant, 180 solar farms and 20 battery banks in a ring outside the shell, so the arcology is never shed)
        if (process.env.DOME_POWER) for (let i = 0; i < 200; i++) { const a = i * 2.399, rr = 14 + 0.25 * i; s.structures.push({ id: `dp${i}`, kind: i < 180 ? 'solar_farm' : 'battery_bank', x: st.x + Math.cos(a) * rr, z: st.z + Math.sin(a) * rr, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); }
          Object.assign(st, { stage: BLUEPRINTS[kind].stages.length, done: 0, supplied: true, finishedAt: 0, permit: 'ok' });
          s.utilities.fittings.push({ building: st.id, kind: 'wire', done: 1, hours: 1, supplied: true, finishedAt: 0 });
        } else applyForPermit(s, st);
      }
    }
    if (domeId) {
      const st = s.structures.find(x => x.id === domeId);
      if (st) {
        const up = isFinished(st), after = s.clock.t >= s.disaster.hitAt;
        if (DOME_LOG.builtDay !== null && !up && wasUp) DOME_LOG.lostTimes = (DOME_LOG.lostTimes ?? 0) + 1;
        wasUp = up;
        if (after) {
          if (DOME_LOG.standingAtHit === undefined) DOME_LOG.standingAtHit = up;
          if (!up) DOME_LOG.downDaysAfterHit = (DOME_LOG.downDaysAfterHit ?? 0) + 1;
          if (DOME_LOG.standingAtWave1 === undefined && (s.gate.waves?.n ?? 0) >= 1) DOME_LOG.standingAtWave1 = up;
        }
      }
      if (st && !DOME_LOG.stageAtHit && s.clock.t >= s.disaster.hitAt) { const h0 = s.structures.find(x => isHome(x.kind) && isFinished(x)); DOME_LOG.barrierAtHit = h0 ? Math.round(domeBarrier(s, h0)) : -1; DOME_LOG.coversHome = DOME_LOG.barrierAtHit > 0; }
      if (st && !DOME_LOG.stageAtHit && s.clock.t >= s.disaster.hitAt) DOME_LOG.stageAtHit = `${st.stage}/${BLUEPRINTS[st.kind].stages.length}${st.permit ? ' permit ' + st.permit : ''}`;
      if (st && isFinished(st) && DOME_LOG.builtDay === null) { DOME_LOG.builtDay = day; DOME_LOG.builtSince = Math.floor(s.clock.t - s.disaster.hitAt); }
      if (st && !isFinished(st) && day % 3 === 0 && !(s.crews ?? []).some(c => c.target === domeId)) { const w = hireCrew(s, domeId); if (w && !DOME_LOG.problem) DOME_LOG.problem = 'crew: ' + w; }
    }
    if (strat === 'passive' && day % 2 === 0) botTurn(s, passiveLog);
    if (process.env.CARDS_STRESS && Math.floor(s.clock.t - s.disaster.hitAt) === 10) stressDebt(s);
    if (process.env.GOV_STRESS && Math.floor(s.clock.t - s.disaster.hitAt) === 30) stressHamlet(s);
    if (cardStyle && !LAPSED && !s.gate.pending) cardTurn(s, cardStyle, CARDS);
    // build: one new plan when there's money for it (keep a reserve)
    const plans = PLANS[strat];
    while (planned < plans.length && ['timber_cabin', 'well_hand', 'well_drilled', 'septic'].includes(plans[planned][0]) && has(plans[planned][0])) planned++;
    if (!LAPSED && planned < plans.length && s.money > (strat === 'expert' && planned >= EXPERT_CORE ? EXPERT_SAVE : 25000) && s.structures.filter(x => !isFinished(x)).length < 2) {
      const [k0, x0, z0] = plans[planned++];
      // too deep to dig by hand: drill it
      const k = planProblem(s, k0) && k0 === 'well_hand' ? 'well_drilled' : k0;
      const [x, z] = M(x0, z0);
      const st = planStructure(s, k, x, z, 0);
      applyForPermit(s, st);
      // money to spare: hire it out
      if ((strat === 'prepper' || strat === 'fortress' || (strat === 'expert' && process.env.EXPERT_CREW)) && s.money > (s.weekend?.mode === 'split' ? 60_000 : 150_000) && hoursLeft(st) > 300) hireCrew(s, st.id);
      if (k === 'solar_array' || k === 'battery_shed' || k === 'generator_shed') { const r = planRun(s, 'power_cable', [[x, z], C]); void r; }
      if (k === 'well_drilled' || k === 'cistern') planRun(s, 'water_pipe', [[x, z], C]);
    }
    // (expert) a bed block for the next party: parties only come to a place with beds and food to spare (sim/newcomers.ts groupReady), so a bot that wants the place to grow builds them (EXPERT_HOUSE=0: off)
    if (strat === 'expert' && !LAPSED && process.env.EXPERT_HOUSE !== '0' && day > 45 && planned >= EXPERT_CORE && day % 5 === 0) {
      // the cabin goes up with a hired crew when the cash is there (the family's own hours go to the fields and the watch: a staked cabin sat at stage 1 for two years)
      const half = s.structures.find(x => isHome(x.kind) && !isFinished(x) && x.supplied);
      if (half && s.money > 60_000 && !(s.crews ?? []).some(c => c.target === half.id) && hoursLeft(half) > 100) hireCrew(s, half.id);
      const kind = housingWanted(s);
      if (kind && !planProblem(s, kind)) {
        const spot = HOUSE_SPOTS[houseSpot++ % HOUSE_SPOTS.length], [x, z] = M(spot[0], spot[1]);
        applyForPermit(s, planStructure(s, kind, x, z, 0));
      }
      // ...and the fields to feed them: the bot's own gate rule (foodCovers) wants the harvest to feed everyone, so a place that wants six more grows enough for six more
      const fieldsUp = s.structures.filter(x => x.kind === 'field' && !isFinished(x)).length;
      if (fieldsUp < 1 && fieldN < FIELD_SPOTS.length && livingCount(s) < 28 && yearGrown(s) < yearNeed(s, 6) * 1.05 && s.money > 20_000 + 15_000) {
        const spot = FIELD_SPOTS[fieldN++], [x, z] = M(spot[0], spot[1]);
        applyForPermit(s, planStructure(s, 'field', x, z, 0));
      }
    }
    // (weekender, round 5) the Next-step card "Tighten the belt in town", taken when the account barely moves (BELT=0 turns the bot's belt off)
    if (s.weekend?.mode === 'split' && process.env.BELT !== '0' && day % 30 === 0) {
      const b = weekendBudget(s);
      if (b && !b.belt && b.beltSaves > 600 && b.net < 4000 && s.money < 200_000) setBelt(s, true);
    }
    // (weekender, round 5) a crew builds on the weekdays the family is in town: when the stage is supplied and a month of crew is in the account
    if (s.weekend?.mode === 'split' && !LAZY(strat) && day % 7 === 0 && s.money > 55_000 && !(s.crews ?? []).length) {
      const st = s.structures.find(x => !isFinished(x) && x.supplied && hoursLeft(x) > 200);
      if (st) hireCrew(s, st.id);
    }
    // fields for the mouths here (v2: before and after the collapse, from the seed and fence put by; before, no field was ever added once it hit)
    // (SETTLE=always: a family with no field yet buys the seed, lumber, wire and hardware for one, as the Next-step card says; the later fields follow below)
    if (process.env.SETTLE === 'always' && !LAZY(strat) && day % 10 === 5 && (s.clock.t < s.disaster.hitAt + 1 || payWith(s)) && !s.structures.some(x => x.kind === 'field') && s.money > 3000) {
      const bill = [{ material: 'seed' as MaterialId, qty: 2 }, { material: 'lumber' as MaterialId, qty: 8 }, { material: 'wire' as MaterialId, qty: 4 }, { material: 'hardware' as MaterialId, qty: 2 }];
      if (!orderProblem(s, bill)) placeOrder(s, bill);
      const spot = fieldSpot(s, M);
      if (spot) applyForPermit(s, planStructure(s, 'field', spot[0], spot[1], 0));
    }
    if (!LAZY(strat) && day % 10 === 0 && s.structures.some(x => x.kind === 'field')) {
      const fields = s.structures.filter(x => x.kind === 'field'), open = fields.filter(x => !isFinished(x)).length;
      const busy = s.structures.filter(x => !isFinished(x)).length;
      const spot = fields.length < fieldsWanted(s) && open < 2 && busy < 4 && fieldStock(s) ? fieldSpot(s, M) : null;
      if (spot) applyForPermit(s, planStructure(s, 'field', spot[0], spot[1], 0));
    }
    // firewood for next winter once the yard can't sell it: mark a few trees in the woodlot (the world's trees stand in as numbered ones)
    // (expert) the game's long-look card (guidance.ts "Wood for the winter ahead"): mark trees as soon as the winter ahead is short, in proportion to what is short
    const woodLead = strat === 'expert' && leadWatch(s) ? firewoodLead(s) : null;
    const oldRule = s.disaster.tracks.stores < 0.5 && s.stock.firewood + s.upkeep.green.reduce((a, g) => a + g.ricks, 0) < 15 && s.forestry.jobs.length < 3;
    if (!LAZY(strat) && day % 10 === 0 && (oldRule || (woodLead && woodLead.short >= 3 && s.forestry.jobs.length < 8))) {
      for (let k = 0; k < (woodLead && woodLead.short >= 3 ? Math.min(8, Math.ceil(woodLead.short / 3)) : 3); k++) { const id = 1_000_000 + s.nextId; const [x, z] = M(4 + (id % 9) * 7, 64); markTree(s, { id, x, z, kind: 'broad', scale: 1 }, 20); }
    }
    if (strat === 'fortress') {
      if (day === 20) planRun(s, 'woven_wire', FORTRESS_RING.map(([x, z]) => M(x, z)));
      // up the chain: one upgrade at a time, once the last is done and there is money for the next
      if (day > 20 && day % 5 === 0 && s.money > 80_000) {
        const ring = s.perimeter.find(r => runFinished(r) && FORTRESS_RING.length === r.pts.length && UPGRADE_NEXT[r.kind] && r.kind !== RING_TOP);
        if (ring && !s.perimeter.some(r => r.replaces)) upgradeRun(s, ring.id);
        const tower = s.structures.find(x => isFinished(x) && TOWER_NEXT[x.kind] && x.kind !== 'watchtower_concrete');
        if (tower && !s.structures.some(x => x.replaces)) upgradeTower(s, tower.id);
      }
    }
    // (SETTLE=always: and after the hit too, while the trucks still deliver, so a long run keeps working down the Settle-in card) (SETTLE=1) a player who follows the Settle-in card: a cistern, a root cellar and a lookout where they fit, and a contract guard once there is money (the other Settle-in goals come from the strategy)
    if (process.env.SETTLE && !LAZY(strat) && day >= 60 && day % 15 === 0 && (s.clock.t < s.disaster.hitAt + 1 || (process.env.SETTLE === 'always' && payWith(s)))) {
      const have = (f: (k: string) => boolean) => s.structures.some(x => f(x.kind));
      for (const [k, f] of [['cistern', (q: string) => q === 'cistern' || q.startsWith('well')], ['root_cellar', (q: string) => q === 'root_cellar'], ['rise_lookout', (q: string) => q === 'rise_lookout' || q.startsWith('watchtower')]] as Array<[string, (q: string) => boolean]>) {
        const spot = have(f) ? null : fieldSpot(s, M);
        if (spot) { planStructure(s, k, spot[0], spot[1], 0); break; }
      }
      if (!s.guards?.staff.length && s.money > 40_000) hireGuard(s);
      // the wall: a closed compound ring (not the whole property line), as the fortress strategy lays it
      if (strat !== 'fortress' && !s.perimeter.length && s.money > 30_000) { if (process.env.SETTLE === 'old') planRun(s, 'woven_wire', FORTRESS_RING.map(([x, z]) => M(x, z))); else layCloseRing(s); }
    }
    if (strat === 'expert' && !LAPSED && day % 3 === 1 && day > 15) defenseTurn(s, day, DEF);
    if (strat === 'expert' && !LAPSED && process.env.EXPERT_FELT !== '0') feltTurn(s);   // (the disaster's own cards: roofs shoveled, mud-out, well, bolting; EXPERT_FELT=0: off)
    if (strat === 'prepper' && day === 600) for (const id of ['fallout', 'faraday', 'nbc'] as const) orderHardenAll(s, id, 1);
    // the Get-operational Food row, pressed as a person would (FOODROW=0 turns it off): under a month on the shelf and cash to fix it, press "Stock some food"
    // (sim/operational.ts, the same order the shelf button places), and stake a garden when nothing is growing or planned
    if (process.env.FOODROW !== '0' && !LAZY(strat) && day % 5 === 0 && (s.clock.t < s.disaster.hitAt || payWith(s))) {
      const nudge = foodNudge(s, FOOD_OK_DAYS);
      if (nudge && !orderProblem(s, nudge.lines) && !s.orders.some(o => o.status === 'ordered' && o.lines.some(l => l.material === 'staples'))) placeOrder(s, nudge.lines);
      // and the row's "Hire a crew" for a garden the family's own hours leave half built
      const fc = day % 10 === 0 && daysOfFood(s) >= 14 ? foodCrewNudge(s) : null;
      if (fc) { if (fc.lines.length && !orderProblem(s, fc.lines)) placeOrder(s, fc.lines); hireCrew(s, fc.id); }
    }
    // (v2: and after the hit too, for as long as the trucks still deliver)
    if (day % 3 === 0 && (s.clock.t < s.disaster.hitAt || payWith(s))) {
      // (weekender, round 5) a stage at a time while the family is in two homes; the whole list once the house is up and the cash is easy
      if (s.weekend?.mode === 'split' && s.clock.t < s.disaster.hitAt) {
        orderStages(s, 6000);
        if (s.structures.some(x => isHome(x.kind) && isFinished(x)) && s.money > 90_000) orderNeeds(s, strat);
      } else if (!LAPSED) orderNeeds(s, strat);
    }
    // (STUCK_ORDERS=1) the Next-step card's "Order it" button, pressed: site works such as a retaining wall or a cut into the slope add materials the plans' bills do not list, and the bot never ordered them
    if (process.env.STUCK_ORDERS && !LAZY(strat) && day % 3 === 1 && (s.clock.t < s.disaster.hitAt || payWith(s))) { const st = stuckProject(s); if (st && st.lines.length && !orderProblem(s, st.lines)) placeOrder(s, st.lines); }
    // (v2) someone taken: send word that the family will pay, whenever there's a lead to carry it
    if (!LAZY(strat) && day % 10 === 0) for (const c of openCaptives(s)) askRansom(s, c.pid);
    // (v2) a dead pump gets a hardware kit, an EMP-fried one its spare, as the HUD's buttons would
    if (!LAZY(strat)) {
      for (const id of [...s.utilities.broken]) repairPump(s, id);
      for (const id of [...s.utilities.fried]) replaceFried(s, id);
    }
    // the prescriptions, three months ahead, once the news turns
    if (!LAZY(strat) && s.disaster.phase === 'warning' && day % 30 === 0) stockUpRx(s);
    // (SINKS=noop: a control that buys one $25 hygiene pack at the same moment, to show a purchase alone moves a run)
    if (process.env.SINKS === 'noop' && !LAZY(strat) && s.disaster.phase === 'warning' && day % 30 === 15 && s.structures.some(x => isHome(x.kind) && isFinished(x)) && !(s.stock as Record<string, number>).__noop) { (s.stock as Record<string, number>).__noop = 1; placeOrder(s, [{ material: 'hygiene', qty: 1 }]); }
    // (last resorts, optional: LASTRESORT=1, sim/lastResort.ts) once ordinary buying has failed: a convoy when food runs short, hired guns, a broker for anyone held
    if (process.env.LASTRESORT && !LAZY(strat) && s.clock.t >= s.disaster.hitAt) {
      if (daysOfFood(s) < 12) buyFreight(s);
      if (day % 7 === 0) hireMerc(s);
      for (const c of openCaptives(s)) buyOut(s, c.pid);
    }
    // (money sinks, optional: SINKS=1) a family with spare money fits the clinic, the radio mast and the gate house once the warning is out (sim/richSinks.ts)
    if (process.env.SINKS && !LAZY(strat) && s.disaster.phase === 'warning' && day % 30 === 15 && s.structures.some(x => isHome(x.kind) && isFinished(x))) {
      for (const m of ['clinic_suite', 'radio_mast', 'gate_house'] as const) if ((process.env.SINKS === '1' || (process.env.SINKS === 'noop' ? [] : process.env.SINKS!.split(',')).some(w => m.startsWith(w))) && (s.stock[m] ?? 0) < 1 && s.money > MATERIALS[m].price! + 120_000) placeOrder(s, [{ material: m, qty: 1 }]);
    }
    // the armory, bought early (a deer rifle and a .22; more for the preppers and the fortress)
    // (weekender, round 5) the guns wait for the roof: bought on day 10 they took the cash the cabin's first stages needed. Bought when the house is up and
    // there is money, or once the warning is out
    const armoryDue = s.weekend?.mode === 'split' ? !armed && (s.disaster.phase === 'warning' || (s.structures.some(x => isHome(x.kind) && isFinished(x)) && s.money > 60_000)) : day === 10;
    if (armoryDue && !LAZY(strat) && strat !== 'careless') {
      armed = true;
      const kit: Record<string, string[]> = { homestead: ['marlin_336', 'ruger_1022'], expert: ['marlin_336', 'ruger_1022', 'mossberg_500', 'sw_mp15', 'glock_19'], prepper: ['rem_700', 'sw_mp15', 'sw_mp15', 'mossberg_500', 'glock_19', 'ruger_1022'], fortress: ['sw_mp15', 'sw_mp15', 'ruger_mini14', 'mossberg_500', 'rem_700'] };
      for (const m of kit[strat] ?? []) buyGun(s, m);
      const ammo: Partial<Record<Caliber, number>> = strat === 'homestead' ? { '3030': 6, '22lr': 2 } : strat === 'expert' ? { '3030': 8, '22lr': 4, '12ga': 10, '556': 40, '9mm': 15 } : strat === 'prepper' ? { '308': 15, '556': 50, '12ga': 12, '9mm': 20, '22lr': 4 } : { '556': 75, '12ga': 12, '308': 10 };
      for (const [c, n] of Object.entries(ammo) as Array<[Caliber, number]>) buyAmmo(s, c, n);
      if (strat !== 'homestead') for (const p of s.people.filter(x => !x.kid)) takeClass(s, p.id);
      placeOrder(s, [{ material: 'gun_safe', qty: 1 }, { material: 'gun_cleaning', qty: 2 }]);
      const gear: Partial<Record<MaterialId, number>> = strat === 'prepper' ? { driveway_alarm: 1, cameras: 1, dog: 1, ifak: 6, radios: 2, plate_carrier: 2, nvg: 1, water_filter: 2, water_jugs: 30, ibc_tote: 4, fishing_gear: 1, snares: 2, smoker: 1 }
        : strat === 'expert' ? { driveway_alarm: 1, dog: 1, plate_carrier: 3, ifak: 6, radios: 2, floodlights: 2, tripwire: 4, water_filter: 2, water_jugs: 20, fishing_gear: 1, snares: 2, steel_door: 1, window_bars: 1 }
        : strat === 'fortress' ? { water_filter: 1, water_jugs: 20, sandbags: 3, steel_door: 2, window_bars: 1, driveway_alarm: 1, dog: 2, plate_carrier: 4, ifak: 6, radios: 2 } : { driveway_alarm: 1, ifak: 2, water_filter: 1, water_jugs: 10, fishing_gear: 1, snares: 1 };
      placeOrder(s, (Object.entries(gear) as Array<[MaterialId, number]>).map(([material, qty]) => ({ material, qty })));
    }
    // the year's tags and licenses
    if (!LAZY(strat) && calendarOf(s.clock).doy === 240) for (const l of ['deer', 'elk', 'fishing', 'small'] as const) buyLicense(s, l);
    // sweep the chimney each fall
    if (!LAZY(strat) && calendarOf(s.clock).doy === 260) sweepChimney(s);
    // wire and plumb the house once it can be; order what its repairs need
    const cabin = s.structures.find(x => isHome(x.kind) && isFinished(x));
    if (cabin && !LAPSED && day % 5 === 0) for (const f of pendingFixes(cabin)) if (fixBlocked(s, cabin, f) && !orderProblem(s, Object.entries(fixBill(f)).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number })))) { placeOrder(s, Object.entries(fixBill(f)).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number }))); break; }
    if (cabin && !LAPSED && day % 10 === 0) { const p = plant(s); for (const k of ['wire', 'plumb'] as const) if (!fitProblem(s, p, cabin, k)) orderFit(s, cabin.id, k); }
    s = step(s, 1);
    // the day's log, with the numbers taken out, tallied: what keeps happening
    let insured = 0;   // (an insurance payout for burned buildings is real money, not a bug)
    // the weekender's town house sale is real money too (sim/weekender.ts), and so is day one's town-house bills on the card
    if (s.weekend?.town.status === 'sold' && !townSold) { townSold = true; insured += Math.max(0, s.weekend.town.net ?? 0); }
    if (s.weekend && day === 0) insured += 1e9;
    for (const l of s.log) if (l.t > lastLog) {
      const m = /The insurance paid \$([\d,]+)/.exec(l.text);
      if (m) insured += Number(m[1].replace(/,/g, ''));
      const k = l.text.replace(/[\d,.$]+/g, '#'); seen.set(k, (seen.get(k) ?? 0) + 1);
      if (process.env.LOGDUMP) appendFileSync(process.env.LOGDUMP, `d${day} ${l.text}\n`);
      if (l.text.includes('gone in the night')) trial.stole++;
      if (l.text.includes('they moved on. There wasn')) trial.left++;
    }
    if ((s.fin.debt?.owed ?? 0) > owed) { owed = s.fin.debt!.owed; }
    if (s.fin.debt && ['none', 'card', 'late', 'collections', 'judgment'].indexOf(s.fin.debt.stage) > ['none', 'card', 'late', 'collections', 'judgment'].indexOf(debtStage)) debtStage = s.fin.debt.stage;
    lastLog = s.log.length ? s.log[s.log.length - 1].t : lastLog;
    minMoney = Math.min(minMoney, s.money); peakMoney = Math.max(peakMoney, s.money);
    watchHarvest(s);
    tallyDeaths(false);
    HOOKS.day?.(s, day);
    { // threats, chains and asks seen (a bot player answers an ask with its default the day it appears)
      const L2 = s.lineage, th = L2.threat ? `${L2.threat.kind}@${L2.threatYear}` : '', ch = L2.chain ? `${L2.chain.kind}#${L2.chain.stage}@${L2.chain.askDay}` : '', ak = L2.chain?.ask ? `${L2.chain.kind}${L2.chain.ask.stage}@${L2.chain.ask.due}` : '';
      if (th && th !== midBest.lastThreat) midBest.threats++; midBest.lastThreat = th;
      if (ch && ch.split('@')[0] + L2.chain!.who !== midBest.lastChain) { midBest.chains++; } midBest.lastChain = ch ? ch.split('@')[0] + L2.chain!.who : '';
      if (ak && ak !== midBest.lastAsk) { midBest.asks++; const v = askOf(s); if (v && process.env.ANSWER_ASKS && !cardStyle) answerAsk(s, v.def, () => {}); } midBest.lastAsk = ak;
    }
    { cardWatch(s, CARDS); cardInvariants(s, CARDS); for (const b of CARDS.bugs) if (!bugs.some(x => x.startsWith(`cards: ${b}`))) bugs.push(`cards: ${b} (day ${day}, seed ${seed}, ${strat})`);    }
    if (s.food.needKcal > 0) { midBest.days++; midBest.fedMax = Math.max(midBest.fedMax, s.lineage.selfFedDays); if (feedsItself(s)) midBest.fedDays++; if (process.env.FEDLOG && s.lineage.selfFedDays === 0 && midBest.prev > 20) appendFileSync(process.env.FEDLOG, `RESET d${day} was ${midBest.prev} need ${Math.round(s.food.needKcal)} prod ${Math.round(s.food.producedKcal)} avgG ${Math.round(s.lineage.fedGrown ?? 0)} avgN ${Math.round(s.lineage.fedNeed ?? 0)}\n`); midBest.prev = s.lineage.selfFedDays; midBest.rawRun = s.food.producedKcal >= s.food.needKcal * 0.9 ? midBest.rawRun + 1 : 0; midBest.rawMax = Math.max(midBest.rawMax, midBest.rawRun); if (process.env.FEDLOG && day % 90 === 0) appendFileSync(process.env.FEDLOG, `d${day} y${Math.floor(day / 365)} era${s.lineage.era} stDays ${s.stats.days} ratio ${((s.lineage.fedGrown ?? 0) / Math.max(1, s.lineage.fedNeed ?? 1)).toFixed(2)} today ${(s.food.producedKcal / Math.max(1, s.food.needKcal)).toFixed(2)} streak ${s.lineage.selfFedDays} pantryDays ${Math.round(daysOfFood(s))} fields ${s.structures.filter(x => x.kind === "field" && isFinished(x)).length}/${s.structures.filter(x => x.kind === "field").length} live ${livingCount(s)} money ${Math.round(s.money)} seed ${s.stock.seed}\n`); }
    if (HOOKS.halt?.(s)) break;
    // (checked after the day's tally; a death at the gate is tallied the next midnight)
    // (a line whose children were fostered by a neighbor (sim/orphans.ts) has an empty roster but is alive: that is an outcome, not a bug)
    if (livingCount(s) === 0 && !s.ending && (s.lineage.wards?.length ?? 0) > 0) { if (!nobodyHome) { nobodyHome = true; trial.fostered = day; } }
    // (a last death at the gate is tallied at the next midnight, so the empty roster is only a stuck run if it is still empty and unended a full day later)
    else if (livingCount(s) === 0 && !s.ending) { if (goneDay === null) goneDay = day; else if (day > goneDay) bugs.push(`everyone is gone but the run goes on (day ${day}, ${s.disaster.phase})`); }
    else goneDay = null;
    if (s.money - lastMoney - insured > 100_000) bugs.push(`money jumped $${Math.round(s.money - lastMoney).toLocaleString('en-US')} on day ${day}`);
    lastMoney = s.money;
    if (day % 10 === 0) { const m = midGoals(s); if (m.done >= midBest.done) { midBest.done = m.done; midBest.missing = m.goals.filter(g => g.status !== 'done').map(g => g.id.replace('mid_', '')).join(','); } if (midBest.open < 0 && peaceOpen(s)) midBest.open = day; }
    if (process.env.YEARLY && years && day % Number(process.env.YEARLY_EVERY ?? 91) === 0 && (!process.env.SEED || seed === Number(process.env.SEED))) {
      const liv = s.personState.filter(p => p.needs.died == null);
      appendFileSync(process.env.YEARLY!, `${seed} y${(day / 365).toFixed(2)} era ${s.lineage.era} ${s.disaster.kind} ph ${s.disaster.phase} hit ${Math.round(s.disaster.hitAt)} ppl ${liv.length} hp ${Math.round(Math.min(...liv.map(p => p.needs.health)))} hunger ${Math.round(Math.max(...liv.map(p => p.needs.hunger)))} days food ${Math.round(daysOfFood(s))} grown ${Math.round(s.food.producedKcal)} need ${Math.round(s.food.needKcal)} $${Math.round(s.money)} stores ${s.disaster.tracks.stores.toFixed(2)} deliv ${s.disaster.tracks.deliveries.toFixed(2)} med ${s.disaster.tracks.medical.toFixed(2)} grid ${s.disaster.tracks.grid.toFixed(2)} fields ${s.structures.filter(x => x.kind === 'field' && isFinished(x)).length} water ${Math.round(s.utilities.report.waterL)}/${Math.round(s.utilities.report.useL)} short ${Math.round(s.utilities.report.shortL)} stored ${Math.round(s.utilities.storedL)} banks ${s.disaster.tracks.banks.toFixed(2)} wells ${s.structures.filter(x => x.kind.startsWith('well')).map(x => `${x.kind}:${x.stage}${s.utilities.broken.includes(x.id) ? 'B' : ''}${s.utilities.fried.includes(x.id) ? 'F' : ''}${s.utilities.lit.includes(x.id) ? 'L' : ''}`).join(',')} hw ${Math.round(s.stock.hardware)} dose ${Math.max(0, ...liv.map(p => p.needs.dose)).toFixed(2)} haul ${s.utilities.hauling ? 1 : 0} shelter ${Math.round(bestShelter(s)[0])} creek ${s.site.creek ? 1 : 0} spring ${s.site.spring ? 1 : 0} end ${s.ending?.kind ?? ''}\n`);
    }
    if (process.env.TRACE && strat === process.env.TRACE && kind === process.env.KIND && day % 15 === 0 && s.clock.t >= s.disaster.hitAt) {
      const k = (f: string) => Math.round((s.stock as Record<string, number>)[f] * ({ fresh: 2000, frozen: 10000, canned: 6000, staples: 80000 } as Record<string, number>)[f] / 1000);
      console.log(`d${Math.floor(s.clock.t - s.disaster.hitAt)} ppl ${s.personState.filter(p => p.needs.died == null).length} need ${Math.round(s.food.needKcal)} grown ${Math.round(s.food.producedKcal)} fresh ${k('fresh')}k can ${k('canned')}k stap ${k('staples')}k jars ${Math.round(s.stock.lids)} fields ${s.structures.filter(x => x.kind === 'field' && isFinished(x)).length} grow ${s.stats.grownYear | 0}/${s.stats.needYear | 0}`);
    }
    if (process.env.WKTRACE && day % 30 === 0) appendFileSync(process.env.WKTRACE, `${strat} ${kind} d${day} ph ${s.disaster.phase} hit ${Math.round(s.disaster.hitAt)} wk ${s.weekend?.mode ?? '-'} asked ${s.weekend?.asked ?? '-'} here ${s.weekend?.here ? 1 : 0} built ${s.structures.filter(isFinished).length}/${s.structures.length} money ${Math.round(s.money)} ppl ${livingCount(s)} planned ${planned} | ${s.structures.filter(x => !isFinished(x)).map(x => `${x.kind} st${x.stage} done${Math.round(x.done)} sup${x.supplied ? 1 : 0} permit ${x.permit}`).join('; ')} | orders ${s.orders.filter(o => o.status === 'ordered').length}\n`);
    if (!hitSeen && s.clock.t >= s.disaster.hitAt) { hitSeen = true; moneyAtHit = Math.round(s.money); builtAtHit = s.structures.filter(isFinished).length; }
    // answer the gate
    let guard = 0;
    while (s.gate.pending && guard++ < 5) {
      // (v2: compare with the battle on file before this answer: the day's step clones the state, so the last fight used to be counted again at every later gate)
      const e = s.gate.pending, before = s.gate.battle, def = Math.round(defenseOf(postureOf(s)));
      // word from a crew holding one of ours: pay it if it can be paid, talk it down if six in ten can, else no deal (the idle family never pays)
      const ransom = e.kind === 'ransom' && e.ransom ? (LAZY(strat) ? 'refuse' : canPay(s, e.ransom) ? 'pay' : canPay(s, e.ransom, 0.6) ? 'parley' : 'refuse') : null;
      if (process.env.GATES) { const q = postureOf(s); dbg(`  posture d${Math.floor(s.clock.t - s.disaster.hitAt)}: barrier ${Math.round(q.barrier)} fighters ${q.fighters} fire ${(q.firepower ?? 0).toFixed(2)} det ${Math.round(q.detection)} towers ${s.structures.filter(x => x.kind.startsWith('watchtower') && isFinished(x)).length} built ${s.structures.filter(isFinished).length} runs ${s.perimeter.filter(runFinished).map(r => r.kind).join('+')} fields ${s.structures.filter(x => x.kind === 'field' && isFinished(x)).length} food ${Math.round(daysOfFood(s))}d people ${livingCount(s)}`); }
      const oddsNow = process.env.GATES && e.stances.includes('defend') ? odds(s) : null, foundNow = e.stances.includes('hide') ? hideFoundChance(s, e) : 0;
      // (the weekender's cards: the idle family holds on; the others move in as soon as it is asked, selling while the market is open; caught in town, they drive straight home)
      const weekender = e.kind === 'move_in' ? (LAZY(strat) ? 'hold_on' : e.stances.includes('move_sell') ? 'move_sell' : 'move_keep') : e.kind === 'stranded' ? 'drive_now' : null;
      const welcome = process.env.WELCOME && e.stances.includes('take_in') && ['arrival', 'kin', 'shelter', 'trial_end'].includes(e.kind) ? 'take_in' : null;
      // (STAY / ADMIT) admit a fraction of arrivals and kin and pick where they sleep: the StayPicker's setStay, then the same take_in
      let admit: Stance | null = null;
      const mode = process.env.STAY ? STAY_MODES[process.env.STAY] : strat === 'expert' ? STAY_MODES.mixed : undefined;
      if (mode && e.people?.length && e.stances.includes('take_in') && ['arrival', 'kin', 'shelter'].includes(e.kind) && (strat === 'expert' ? (foodCovers(s, e.size, 1.05) || (PARTIES.has(e.arche ?? '') && roomFor(s, e.size) > 300)) && roomFor(s, e.size) > 90 && roofedFor(s, e.size) : roll(seed, day, jt.admitted + guard) < Number(process.env.ADMIT ?? 0.5))) {
        const want = mode[jt.admitted % mode.length], opts = stayOptions(s, e), o = opts.find(x => x.kind === want && !x.off);
        e.stay = o ? want : 'bed'; e.placeRig = false;
        if (!o) jt.fellBack++;
        jt.admitted++; admit = 'take_in';
      }
      const stance0 = ransom ?? weekender ?? admit ?? welcome ?? seasonalStance(cardStyle, e, () => { CARDS.seasonalPicked++; }) ?? (e.kind === 'trial_end' ? trialEnd(strat, s, e.size) : e.kind === 'shelter' ? (MARGIN[strat] && foodCovers(s, e.size, MARGIN[strat]) ? 'take_in' : 'turn_away') : STANCE[strat](e.stances, e.kind, s, e.size));
      // (soak) a harness may swap the bot's answer for any stance the card offers (bad ones too)
      const stance = (HOOKS.stance?.(s, e, stance0) ?? stance0) as typeof stance0;

      const hidBefore = s.gate.history.length;
      HOOKS.gate?.(s, e, stance, def);
      const out = resolve(s, stance); s.gate.card = null;
      HOOKS.after?.(s, e);
      if (out.lines.some(l => l.includes('set fire'))) burned++;
      if (stance === 'hide' && out.lines.some(l => l.startsWith('Lost:'))) stripped++;
      if (stance === 'hide') { hides++; const h = s.gate.history[hidBefore]; if (h && h.stance === 'hide' && h.tone === 'bad') hidFound++; }
      if (stance === 'trial') trial.started++;
      if (e.kind === 'trial_end') trial[stance === 'take_in' ? 'in' : 'on']++;
      if (process.env.GATES && stance === 'hide') dbg(`hide ${strat} ${kind} d${Math.floor(s.clock.t - s.disaster.hitAt)} ${e.kind} ${e.temper ?? ''} n${e.size}${e.back ? ' back' : ''} found ${Math.round(foundNow * 100)}%: ${s.gate.history[hidBefore]?.tone} ${s.gate.history[hidBefore]?.stance}`);
      const b = s.gate.battle as (PlannedBattle | undefined);
      if (b && b !== before) { if (process.env.GATES) dbg(`gate ${strat} ${kind} d${Math.floor(s.clock.t - s.disaster.hitAt)} ${e.kind} ${e.temper ?? ''} n${e.size} str ${e.strength} vs def ${def} odds ${oddsNow ? `${Math.round(oddsNow.win * 100)}%/${Math.round(oddsNow.loseSomeone * 100)}%` : '-'}: ${b.result} people ${livingCount(s)}`); fights.push(`${b.result}${b.events.some(x => x.kind === 'death' && x.unit.startsWith('h_')) ? ' (lost people)' : ''}`); }
      // after the shooting: what each kind of family does with the wounded raiders
      if (s.gate.aftermath) resolveAftermath(s, AFTER[strat]);
    }
    tallyDeaths(true);
    // (STAY) quarters: every 20 days move the first joined household into another home and mark a sick bay, as the Quarters panel does
    if (process.env.STAY && jt.admitted && day % 20 === 10) {
      const homes = s.structures.filter(x => isFinished(x) && HOME_BEDS[x.kind] > 0), hh = householdsOf(livingPeople(s));
      if (homes.length >= 2 && hh.length >= 2) {
        const h = hh[(day / 20 | 0) % hh.length], to = homes[(day / 20 | 0) % homes.length];
        const why = moveHousehold(s, h.id, to.id, Object.fromEntries(homes.map(x => [x.kind, HOME_BEDS[x.kind]])));
        setRole(s, homes[(homes.length - 1 - (day / 20 | 0) % homes.length)].id, day % 40 === 10 ? 'sickbay' : 'guards');
        if (!why) jt.quarters++;
      }
    }
    if (s.gate.pending) bugs.push(`gate stuck on day ${day}`);
    // sanity
    if (!Number.isFinite(s.money)) bugs.push(`money is ${s.money} on day ${day}`);
    for (const m of MATERIAL_IDS) if (s.stock[m] < -1e-6 || !Number.isFinite(s.stock[m])) bugs.push(`stock ${m} = ${s.stock[m]} on day ${day}`);
    for (const ps of s.personState) if (!Number.isFinite(ps.needs.health) || !Number.isFinite(ps.needs.dose)) bugs.push(`needs NaN on day ${day}`);
    if (bugs.length > 5) break;
    // the long game: play on through the eras until the line ends
    if (s.ending && (years || afterHit) && s.ending.kind !== 'wipe') s.ending.continued = true;
    else if (s.ending) break;
  }
  const r = reportCard(s);
  const alive = s.personState.filter(ps => ps.needs.died == null).length;
  const often = [...seen].filter(([, n]) => n >= 40).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const jk = (k: StayKind) => joinersOf(s).stays.filter(x => x.kind === k).length;
  const joiners = process.env.STAY ? `${jt.admitted} adm, ${joinersOf(s).rigsParked} rigs, ${jk('modular')} mod, ${jk('own_build') + jk('player_build')} built, ${jt.quarters} qtr${jt.fellBack ? `, ${jt.fellBack} fell back` : ''}` : '-';
  return { cards: cardSummary(s, CARDS), joiners, causes: [...causes].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', '), often, minMoney: Math.round(minMoney), peakMoney: Math.round(peakMoney), endMoney: Math.round(s.money), site: `${s.site.lot ? s.site.lot.kind + ' ' + s.site.lot.elevM + ' m, ' : ''}${s.site.acres} ac ${s.site.creek ? 'creek' : s.site.spring ? 'spring' : 'dry'} ${s.site.gwDepth} m ${s.site.improvements.house ? s.site.improvements.house.kind + ' ' : 'raw '}$${Math.round(s.site.price / 1000)}k`, strat, kind, variant: s.disaster.variant, ending: s.ending?.kind ?? (nobodyHome && livingCount(s) === 0 ? 'line alive, nobody home (fostered)' : 'still going (2 yrs)'), grade: r.grade, alive: `${alive}/${s.personState.filter(ps => !ps.needs.left).length}`, hungry: s.stats.hungryDays, days: s.stats.days, moneyAtHit, builtAtHit, bugs: [...new Set(bugs)].slice(0, 5), lines: r.lines, fights, prisoners: s.gate.prisoners?.length ?? 0, hides, hidFound, owed: Math.round(owed), debtStage, trials: [trial.started ? `${trial.started}: ${trial.in} in, ${trial.on} sent on, ${trial.stole} stole, ${trial.left} left` : '', newcomerNote(s)].filter(Boolean).join(' · ') || '-', stripped, burned, s };
}

describe.skipIf(process.env.PLAYTEST !== 'long')('the long game', () => {
  it('plays on through the eras for 40 years', () => {
    const rows: string[] = ['# Long-game playtest (scripted, 40 years)', '', '| Seed | Region | Strategy | Eras | Living | Lost to | Ended | Born here | Generations | Dynasty | Milestones | Peace projects | Settle-in | Fed days (best streak; old day-by-day streak) | Founded | Established | Cash end / peak | Threats / chains / asks | Cards | Bugs |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
    const notes: string[] = [];
    const bugs: string[] = [];
    /** Cause-of-death tally over every run, and the years of the wipes (docs/DECISIONS.md 2026-12-01 "Hunger and long-run survival"). */
    const tally = new Map<string, number>(), wipes: string[] = [];
    let seed = 41;
    // (round 3: every region, a homestead and a prepper in each, then the idle and fortress baselines)
    const runs: Array<[Strategy, RegionId]> = [...REGION_IDS.flatMap(g => [['homestead', g], ['prepper', g]] as Array<[Strategy, RegionId]>), ['idle', 'mountain_west'], ['fortress', 'mountain_west']];
    for (const [strat, region] of runs) {
      if (process.env.SEEDS && !process.env.SEEDS.split(',').includes(String(seed))) { seed++; continue; }
      const kind = (['grid_down', 'pandemic', 'financial', 'drought', 'wildfire', 'cyberattack'] as DisasterKind[])[seed % 6];
      const r = play(strat, kind, seed, 'short', siteFor(seed, region), Number(process.env.LONG_YEARS ?? 40));
      const s = r.s, L = s.lineage;
      const living = s.people.filter((_, i) => s.personState[i].needs.died == null);
      const total = s.people.filter((_, i) => !s.personState[i].needs.left).length;
      rows.push(`| ${seed} | ${region} | ${strat} | ${L.eras.map(e => `${e.name} ${e.grade} (${e.fate})`).join(', ') || '-'}${s.ending?.kind === 'wipe' ? ' · wiped' : ''} | ${living.length}/${total} | ${r.causes || '-'} | ${s.ending?.kind === 'wipe' ? `${calendarOf(s.clock).year} (${s.disaster.phase})` : '-'} | ${s.people.filter(p => p.bornHere).length} | ${new Set(living.filter(p => p.kin).map(p => p.gen)).size} | ${Math.round(L.points)} | ${L.milestones.length} | ${(L.projects ?? []).length} | ${midBest.done}/6 (open day ${midBest.open}; missing ${midBest.missing || '-'}) | ${midBest.fedDays}/${midBest.days} (best streak ${midBest.fedMax}; day-by-day test: ${midBest.rawMax}) | ${L.founded ? `year ${L.founded.year} ${L.founded.grade}` : '-'} | ${L.established ? `year ${L.established.year}` : '-'} | ${usdK(r.endMoney)} / ${usdK(r.peakMoney)} |${midBest.threats} / ${midBest.chains} / ${midBest.asks} | ${r.cards} | ${r.bugs.join('; ')} |`);
      for (const part of r.causes.split(', ').filter(Boolean)) { const m = /^(\d+) (.+)$/.exec(part); if (m) tally.set(m[2], (tally.get(m[2]) ?? 0) + Number(m[1])); }
      if (s.ending?.kind === 'wipe') wipes.push(`seed ${seed} (${strat}, ${region}): year ${Math.max(0, Math.floor((s.clock.t - s.disaster.hitAt) / 365))} after the hit, ${r.causes || '-'}`);
      notes.push(`## Seed ${seed} (${strat}, ${region})`, '', ...L.chronicle.map(e => `- ${e.year}: ${e.text}`), '');
      bugs.push(...r.bugs);
      if (s.people.length !== s.personState.length) bugs.push('people / personState out of step');
      seed++;
    }
    const causes = ['', '## Causes of death (all runs above)', '', '| Cause | Deaths |', '|---|---|', ...[...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`), '', '## Wipes (years after the hit)', '', ...(wipes.length ? wipes.map(w => `- ${w}`) : ['- none']), ''];
    writeFileSync(process.env.LONG_OUT ?? 'playtest-long.md', [...rows, ...causes, '', ...notes].join('\n'));
    expect(bugs).toEqual([]);
  }, 3_600_000);
});

describe.skipIf(!process.env.PLAYTEST || process.env.PLAYTEST === 'long')('playtest', () => {
  it('plays the strategies against the disasters', () => {
    const kinds: DisasterKind[] = (process.env.KINDS ? process.env.KINDS.split(',') : ['grid_down', 'nuclear', 'drought', 'pandemic', 'wildfire', 'ash_winter', 'financial', 'solar_flare', 'zombies']) as DisasterKind[];
    const strats: Strategy[] = (process.env.STRATS ? process.env.STRATS.split(',') : ['idle', 'homestead', 'prepper', 'fortress']) as Strategy[];
    const results: Array<RunResult & { s: GameState }> = [];
    // (the seed is fixed by the disaster's and the strategy's place in the full table, so a filtered run replays the same game)
    const ALL_KINDS = ['grid_down', 'nuclear', 'drought', 'pandemic', 'wildfire', 'ash_winter', 'financial', 'solar_flare', 'zombies'], ALL_STRATS: Strategy[] = ['idle', 'homestead', 'prepper', 'fortress'];
    for (const kind of kinds) for (const strat of strats) { const seed = 11 + ALL_KINDS.indexOf(kind) * 4 + ALL_STRATS.indexOf(strat) + Number(process.env.SEEDOFF ?? 0), site = siteFor(seed); const t0 = Date.now(); const yrs = Number(process.env.YEARS ?? 0); const r = play(strat, kind, seed, 'medium', site, yrs); results.push(r); if (process.env.TIMING) appendFileSync(process.env.TIMING, `${kind} ${strat} seed ${seed} ${yrs}y ${((Date.now() - t0) / 1000).toFixed(1)}s ${r.days} days ${(((Date.now() - t0) / Math.max(1, r.days))).toFixed(1)} ms/day ending ${r.ending} alive ${r.alive}\n`); }
    const md = ['# Playtest report (scripted)', '', '| Site | Disaster | Strategy | Variant | Ending | Grade | Alive | Lost to | Hungry days | Days | $ at hit | $ at end | Built at hit | Fights | Hid (found) | Trials | Joiners | Bugs |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
      ...results.map(r => `| ${r.site} | ${r.kind} | ${r.strat} | ${r.variant} | ${r.ending} | ${r.grade} | ${r.alive} | ${r.causes || '-'} | ${r.hungry} | ${r.days} | ${r.moneyAtHit.toLocaleString('en-US')} | ${Math.round(r.s.money).toLocaleString('en-US')} | ${r.builtAtHit} | ${r.fights.join(', ') || '-'}${r.prisoners ? ` · ${r.prisoners} held` : ''} | ${r.hides ? `${r.hides} (${r.hidFound})${r.burned ? `, ${r.burned} burned` : ''}` : '-'} | ${r.trials} | ${r.joiners} | ${r.bugs.join('; ')} |`),
      '', '## Report card lines', '', ...results.map(r => `- **${r.kind} / ${r.strat}:** ${r.lines.join(' ')}`),
      '', '## What keeps happening (log lines seen 40+ times in a run, numbers taken out)', '', ...results.filter(r => r.often.length).map(r => `- **${r.kind} / ${r.strat}:** ${r.often.map(([k, n]) => `${n}× "${k}"`).join('; ')}`),
      // (round 4: checking can dip a few dollars under zero within a day, until the next morning moves it onto the card)
      '', '## Money', '', ...results.filter(r => r.minMoney < -100).map(r => `- **${r.kind} / ${r.strat}:** went as low as $${r.minMoney.toLocaleString('en-US')}`),
      ...results.filter(r => r.owed > 0).map(r => `- **${r.kind} / ${r.strat}:** owed as much as $${r.owed.toLocaleString('en-US')} (worst: ${r.debtStage})`)];
    writeFileSync(process.env.REPORT ?? 'playtest-report.md', md.join('\n'));
    expect(results.flatMap(r => r.bugs)).toEqual([]);
  }, 1_800_000);
});
