/**
 * First-time-player guidance (docs/DECISIONS.md, "UX pass"): which Build
 * items are usable right now and why not, what the next sensible one is,
 * what the bunker needs, what the plans still lack, and how the Perimeter
 * list groups by price. Pure (tested); the HUD only draws it.
 */
import { tierOfKind } from './dome/tiers';
import { wealthGate } from './dome/siting';
import { gapLine, homeAdvice, homeAdviceText, logsNeverCome } from './homeAdvice';
import { isDock, waterBody } from './waterfront';
import { partsOutlook, partsYears } from './parts';
import { serviceRate } from './vehicles';
import { sanitationLine, worstWell } from './sanitation';
import { wasteReadout } from './wastePlan';
import { BUNKER_ENTRANCES } from './bunkerEntrances';
import { KIT } from '../game/buildkit/kit';
import { homeBeds, isHome } from './blueprints';
import { foodNudge, foodUrgency } from './spendGuard';
import { daysOfFood, peopleHere, wholeFoodDays } from './needs';
import { enclosure } from './enclosure';
import { hardenCost } from './hardening';
import { blueprintOf, isFinished, planProblem } from './construction';
import { countyWorks, needsPermit, permitFee, reviewDays } from './paperwork';
import { onOrder, orderCost, orderProblem, orderPrice } from './economy';
import { firewoodLead, firewoodOutlook, leadWatch } from './heating';
import { FIT, UTILITY } from './utilities';
import { nagHidden, snoozable } from './nagSnooze';
import { gentleText, theLabel, roadWait, stuckDaysText, stuckProject, stuckAction, linesText, logWait, roadNote, ESCALATE_DAYS, STALL_DAYS } from './stalls';
import { activeNeeds, needDays } from './needsStuck';
import { rxStatus } from './body';
import { driveQuote, fixBill, hookupProblem, pendingFixes } from './improvements';
import { fmtKw } from './powerReport';
import { anyBearing } from './orchard';
import { drawLabel, hookupTone, needsHookup, storageTip, type NeedsWork } from './hookups';
import { MATERIAL_IDS, MATERIALS, type MaterialId } from './materials';
import { isAre, materialCount, pluralize } from './words';
import { crewProblem, crewQuote } from './crews';
import { crewNudge } from './crewNudge';
import { wallCrewCard, wallFirstCard } from './wallCrew';
import { eta } from './pace';
import { reroofLines, winterRoofRisk, WINTER_ROOF_URGENT_DAYS } from './roofSafety';
import { idleCash } from './idleCash';
import { lostPower, rebuildLines } from './powerLoss';
import { permitWait, permitWaitText } from './permitWait';
import { bridgeActs, bridgeCards, bridgeSentence } from './bridgeText';
import { PERIMETER, PERIMETER_ORDER, UPGRADE_NEXT, fenceLive, runBill, runFinished, wallLength, type PerimeterKind, type Pt } from './perimeter';
import { MAX_TOWERS, ringStatus } from './fortress';
import { canHostWalkway } from './walkway';
import { roadGateStatus } from './roadGate';
import type { GameState, OrderLine } from './state';
import { SEPARATE_DWELLINGS, housingShortfall } from './housing';
import { joinNames } from './kin';
import { hasMaples, woodsTaps } from './maple';
import { seedWarning } from './crops';
import { CARETAKER, CARETAKER_KINDS, caretakerProblem, marketFactor, saleBlock, saleQuote, SETTLE_DAYS, type CaretakerKind } from './weekender';
import { CREW_DAY_USD, crewIdea, nextLongStay, nextStageOrder, weekendBudget, weekendsFor } from './weekendPlan';
import { dayIndex } from './state';
import { tension } from './disaster';
import { faithOf, moodSummary, resting } from './mind';
import { COURSES, COURSE_MODE_NAME, bestMode, courseIdea, skillsGoalSteps, type CourseId, type CourseMode } from './courses';
import { eveningGaps, restockNeeds } from './evenings';
import { epidemicCountText, medReport } from './medical';
import { pharmacyOpen } from './body';
import { gatheringProblem, type GatheringKind } from './gatherings';
import { terrainCards, terrainOff } from './terrainFx';
import { gradeBucket, roadDifficulty, winterRoadLine } from './slope';
import { terraceSite, terraceText } from './terrace';
import { restackPallets, slumped, wallOf } from './retaining';
import { nobodyHome } from './orphans';
import { damageHoursLeft, damageName, damageNeed, damageSummary, openDamage } from './raidDamage';
import { lengthText } from './units';
import { fxCards, fxGoal } from './disasterFx';
import { chainWindowOpen } from './felt/goalWindow';
import { sentenceName } from './kindName';
import { once } from './readOnce';
import { legacyIdle, workOf } from './legacyDefs';

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

// ── what the plans still need ──

/** Materials the plans still lack: every unbuilt stage, run and hardening job, less the stockpile and what is on order. */
export function plansNeed(s: GameState): Partial<Record<MaterialId, number>> {
  const need: Partial<Record<MaterialId, number>> = {};
  const add = (bill: Partial<Record<MaterialId, number>>) => { for (const [k, n] of Object.entries(bill) as Array<[MaterialId, number]>) need[k] = (need[k] ?? 0) + n; };
  for (const st of s.structures) {
    if (isFinished(st)) continue;
    const w = workOf(s, st.id), great = !!w && !w.done;   // (a legacy work wants only the stage the masons are paid for: one tap never buys years of stone ahead)
    blueprintOf(st).stages.forEach((sg, i) => {
      if (i < st.stage || (i === st.stage && st.supplied)) return;
      if (great && (i > st.stage || legacyIdle(s, st))) return;
      add(sg.materials);
    });
  }
  for (const r of s.perimeter) if (!runFinished(r) && !r.supplied) add(runBill(r.kind, wallLength(r)));
  for (const j of s.hardenJobs) {
    const st = s.structures.find(x => x.id === j.building);
    if (j.finishedAt !== null || j.supplied || !st) continue;
    add(hardenCost(st.kind, j.upgrade, j.tier).materials);
  }
  // repair jobs on a building (glass, plumbing, wiring, a roof patch) and the plumbing / wiring kits: the family waits on these too
  for (const st of s.structures) for (const f of pendingFixes(st)) if (!f.supplied) add(fixBill(f));
  for (const f of s.utilities.fittings) if (f.finishedAt === null && !f.supplied) add(FIT[f.kind].materials);
  for (const d of openDamage(s)) if (!d.supplied) add(d.bill);
  const pending = onOrder(s);
  const out: Partial<Record<MaterialId, number>> = {};
  for (const k of MATERIAL_IDS) {
    const n = Math.ceil((need[k] ?? 0) - s.stock[k] - (pending[k] ?? 0) - 1e-9);   // (any real shortfall blocks the crew, so no looser slack than that)
    if (n > 0) out[k] = n;
  }
  return out;
}

/** The buyable part of `plansNeed` as order lines (own logs and spoil are not for sale). */
export const plansNeedLines = (s: GameState): OrderLine[] => once(s, 'plansNeedLines', () => plansNeedLinesNow(s));
function plansNeedLinesNow(s: GameState): OrderLine[] {
  const need = plansNeed(s);
  return MATERIAL_IDS.filter(k => (need[k] ?? 0) > 0 && MATERIALS[k].price !== null).map(k => ({ material: k, qty: need[k]! }));
}

export const plansNeedCost = (s: GameState, factor = 1): number => orderCost(plansNeedLines(s), factor);

// ── the bunker ──

export { BUNKER_ENTRANCES } from './bunkerEntrances';
const bunkerKinds = (s: GameState) => s.structures.filter(st => st.kind.startsWith('bunker_'));

export interface BunkerCheck { id: string; label: string; done: boolean; /** Staked out and being built, but not finished (so not done yet). */ building: boolean; /** What to build for it. */ kind: string; detail: string }

/** What the bunker needs right now, in the order to do it: the way down, beds for everyone, air, food, a medic's corner. */
export function bunkerChecklist(s: GameState): BunkerCheck[] {
  // a step counts only when the room is built (finished), not when it is only staked out
  const staked = bunkerKinds(s), rooms = staked.filter(isFinished);
  const has = (...kinds: string[]) => rooms.some(r => kinds.includes(r.kind));
  const going = (...kinds: string[]) => !has(...kinds) && staked.some(r => kinds.includes(r.kind));
  const beds = rooms.reduce((a, r) => a + (KIT[r.kind]?.shelters ?? 0), 0);
  const bedsStaked = staked.reduce((a, r) => a + (KIT[r.kind]?.shelters ?? 0), 0);
  const people = Math.max(1, peopleHere(s));
  const note = (b: boolean, d: string) => (b ? `staked out, still being built: ${d}` : d);
  return [
    { id: 'entrance', label: 'A way down', done: has(...BUNKER_ENTRANCES), building: going(...BUNKER_ENTRANCES), kind: 'bunker_hatch', detail: note(going(...BUNKER_ENTRANCES), 'a hatch, a stairwell, or a hatch in the house floor; every room grows from it') },
    { id: 'beds', label: `Beds for ${people}`, done: beds >= people, building: beds < people && bedsStaked > beds, kind: people <= 4 ? 'bunker_container' : 'bunker_dorm', detail: `${beds} of ${people} places built${bedsStaked > beds ? `, ${bedsStaked - beds} more staked out` : ''}` },
    { id: 'air', label: 'Clean air and power', done: has('bunker_plant'), building: going('bunker_plant'), kind: 'bunker_plant', detail: note(going('bunker_plant'), 'the plant room: fallout and gas filter, batteries, a 528 gal water tank') },
    { id: 'food', label: 'Food and water stored', done: has('bunker_stores', 'bunker_galley'), building: going('bunker_stores', 'bunker_galley'), kind: 'bunker_stores', detail: note(going('bunker_stores', 'bunker_galley'), 'a storeroom (or a galley)') },
    { id: 'medical', label: 'A medic\'s corner', done: has('bunker_medical'), building: going('bunker_medical'), kind: 'bunker_medical', detail: note(going('bunker_medical'), 'a medical bay, for wounds in a long stay') },
  ];
}

/** The first thing the bunker still lacks (null = it has everything on the list). */
export const bunkerNext = (s: GameState): BunkerCheck | null => bunkerChecklist(s).find(c => !c.done) ?? null;

// ── the Build list: greyed or ready, and the next step ──

export interface BuildAdvice {
  /** A short reason it cannot be staked yet (null = it can). */
  off: string | null;
  /** The one to do next in its group. */
  next: boolean;
  /** A line under the name (a hint, a permit, what is missing), or null. */
  note: string | null;
}

const hasKind = (s: GameState, ...kinds: string[]) => s.structures.some(st => kinds.includes(st.kind));
const hasPower = (s: GameState) => (!!s.site.improvements?.power && s.disaster.tracks.grid > 0.5) || s.structures.some(st => ['solar_array', 'garage_solar', 'lodge_solar', 'generator_shed', 'battery_shed'].includes(st.kind) && !(st.lost && !isFinished(st)));

/** What to order for people who are strained: wearing-thin restocks first, then the evenings' missing goods (a strained child wants toys and picture books). At most three lines. */
export function moodOrderLines(s: GameState, mood: ReturnType<typeof moodSummary>): OrderLine[] {
  const lines: OrderLine[] = [];
  const addLine = (material: MaterialId) => { if (!lines.some(l => l.material === material) && lines.length < 3) lines.push({ material, qty: 1 }); };
  restockNeeds(s).forEach(addLine);
  const kidStrain = mood.struggling.some(x => x.p.kid);
  for (const g of eveningGaps(s)) {
    if (g === 'games') addLine(g);
    else if ((g === 'instrument' || g === 'novels') && mood.struggling.length >= 2) addLine(g);
    else if ((g === 'toys' || g === 'picture_books') && kidStrain) addLine(g);
  }
  return lines;
}

/** The one click that fixes a building that is not working yet: the parts to order, the source to stake, or (only when it stands out of reach) the line to draw. Null when the click is the family's own "Wire it". */
export function hookupFix(s: GameState, n: NeedsWork): { label: string; act: SuggestionAct } | null {
  if (n.order) return { label: `Order the ${n.kind === 'plumb' ? 'plumbing' : 'wiring'} parts (${usd(orderPrice(s, n.order))})`, act: { type: 'order', lines: n.order } };
  if (n.tool) return { label: drawLabel(n.tool), act: { type: 'tool', tool: n.tool } };
  if (n.stake && !buildOff(s, n.stake)) return { label: 'Stake solar', act: { type: 'stake', kind: n.stake } };
  return null;
}

/** One thing worth doing now, from what the place lacks. A suggestion, never a requirement: nothing is locked behind it. */
export type SuggestionAct =
  | { type: 'stake'; kind: string }
  | { type: 'order'; lines: OrderLine[] }
  /** The "Spend it now" bundle (sim/spendIt.ts): recomputed when pressed, so it never buys a single twice. */
  | { type: 'spendIt' }
  /** Mark trees to fell: the `n` nearest, or (with `logs`) the nearest pines and aspens that add up to that many saw logs. */
  | { type: 'markTrees'; n: number; logs?: number }
  | { type: 'select'; id: string }
  | { type: 'tool'; tool: string }
  | { type: 'caretaker'; kind: CaretakerKind }
  | { type: 'belt'; on: boolean }
  /** All hands on the fires a raid set (sim/raidFire.ts), or back to the usual share. */
  | { type: 'fire'; on: boolean }
  /** Hire the crew for a project; with `lines`, order those materials first (one tap). */
  | { type: 'crew'; id: string; lines?: OrderLine[]; /** Crews to hire side by side (a perimeter run takes several; default 1). */ count?: number }
  /** Put a project (a wall run) ahead of the other work (sim/priority.ts setFocus). */
  | { type: 'focus'; id: string }
  /** Hire the contractor for the gravel drive (or the power line). */
  | { type: 'hookup'; what: 'drive' | 'power' }
  | { type: 'open'; right: 'family' | 'supplies' | 'utilities' | 'land' | 'defense' | 'outside' | 'chronicle'; supplies?: 'stores' | 'farm'; /** The drawer page to land on (layout A sub-pages, e.g. Utilities: power, water). */ page?: string }
  | { type: 'moveIn' }
  /** Stake the priced closed wall round the homes (sim/closeRing.ts). */
  | { type: 'ringWall' }
  /** Cut a vehicle gate in every wall the drive runs into (sim/roadGate.ts; free). */
  | { type: 'roadGate' }
  /** Rent a place to sleep while the house goes up (sim/shelterBridge.ts). */
  | { type: 'rent'; kind: import('./shelterBridge').RentalKind }
  /** Pay to rush a permit under review. */
  | { type: 'rush'; id: string }
  /** Open the Shop on a shelf (never buys). */
  | { type: 'shop'; tab: string }
  | { type: 'restDay' }
  | { type: 'quarantine'; on: boolean }
  /** Wire or plumb a finished building the power or water already reaches (sim/utilities.ts orderFit). */
  | { type: 'fit'; id: string; fit: 'wire' | 'plumb' }
  /** Who gets a course of antibiotics (sim/medical.ts setPolicy; the People tab's switch). */
  | { type: 'medPolicy'; policy: 'serious' | 'all' }
  /** A disaster kind's decision card button (sim/disasterFx.ts `cards` / `choose`). */
  | { type: 'fx'; choice: string }
  | { type: 'rx' }
  | { type: 'gather'; kind: GatheringKind }
  /** Show the terrain overlay in this mode (the land's suggestions: sim/terrainFx.ts). */
  | { type: 'terrain'; mode: 'high' | 'lanes' | 'water' }
  | { type: 'enroll'; course: CourseId; pid: string; mode: CourseMode; teacher?: string }
  | { type: 'drills'; perWeek: 1 | 2 | 3 }
  /** Lay a tunnel-bridge across the gorge the land invites (the player confirms). */
  | { type: 'span'; a: Pt; b: Pt; /** The kind to lay (default: the tunnel-bridge). */ kind?: 'tunnel_bridge' | 'rock_tunnel' }
  /** Lay a drainage channel along the contour above a building cut into a slope (the player confirms). */
  | { type: 'drain'; a: Pt; b: Pt }
  /** Stake terraced garden beds down a slope, each on its own walled terrace (sim/terrace.ts; the player confirms). */
  | { type: 'terraces'; tiers: Pt[] };
export interface Suggestion {
  id: string;
  /** The kit piece to stake ('' when the suggestion is something else). */
  kind: string;
  why: string;
  urgency: number;
  /** 'alarm': drawn red (a problem that has gone on too long). */
  tone?: 'alarm';
  /** Headline when it is not a kit piece. */
  title?: string;
  /** One-click buttons. When absent, a kit suggestion has "Stake it". */
  acts?: Array<{ label: string; act: SuggestionAct }>;
}

/**
 * What is most pressing right now (at most three), read from the state of the
 * place: no roof, someone without a bed, no water, no food in the pantry or
 * growing, no toilet, no power. There is no fixed route; once something is
 * staked or built it stops being suggested.
 */
/** What the lie of the land asks for (sim/slope.ts, sim/retaining.ts): a retaining wall for a pad cut into a slope, the stone to restack one that came down, a plow before the snow. */
export function landSuggestions(s: GameState): Suggestion[] {
  const out: Suggestion[] = [];
  // the lie of the land (sim/slope.ts): a pad cut into a slope wants a retaining wall; a steep or high road wants a plow before the snow
  { const bucket = (st: { grade?: number }) => (st.grade ? gradeBucket(st.grade) : 0);
    const cut = s.structures.find(st => !isFinished(st) && bucket(st) >= 2 && st.stage <= 1);
    if (cut) {
      const extra = 2 * bucket(cut) ** 2, name = sentenceName(cut.kind), pending = onOrder(s), wall = wallOf(s, cut);
      // short of stone for every plan, not just this wall: the yard's stone is spoken for by all the foundations, and what is on order is not yet in the yard
      const short = Math.max(0, plansNeed(s).fieldstone ?? 0);
      const have = s.stock.fieldstone >= extra && short === 0, coming = !have && short === 0 && (pending.fieldstone ?? 0) > 0;
      const lines: OrderLine[] = short > 0 ? [{ material: 'fieldstone', qty: short }] : [];
      out.push({ id: 'retaining', kind: '', title: 'This slope needs a retaining wall', urgency: 94,
        why: `the ${name} is staked on a ${Math.round((cut.grade ?? 0) * 100)}% slope: the pad is cut into the hill and held by a dry-stack wall${wall ? ` (up to ${lengthText(wall.heightM)} high and ${lengthText(wall.lenM)} long, with ${wall.stairs ? 'a stair' : 'no stair'} set in it${wall.tall ? '; a wall that tall needs a drainage channel above it' : ''})` : ''}, about ${extra} pallets of fieldstone more than level ground${short > 0 ? '' : have ? ' (you have them)' : coming ? ' (they are on order)' : ''}. The wall goes up with the foundation and is paid for by those pallets`,
        acts: [...(lines.length ? [{ label: `Order ${short} pallet${short > 1 ? 's' : ''} of fieldstone${short > extra ? ' for all your plans' : ''} (${usd(orderPrice(s, lines))})`, act: { type: 'order' as const, lines } }] : []), { label: 'Show me', act: { type: 'select', id: cut.id } }] });   // (playthru 92: "Order 99 pallets ($109,993)" under a one-wall title was every plan's stone; the label now says so)
    }
    // a retaining wall that let go (sim/retaining.ts): the stone to put it back
    const down = slumped(s)[0];
    if (down) {
      const need = restackPallets(down.w), have = s.stock.fieldstone, pending = onOrder(s), short = Math.max(0, Math.ceil(need - have - (pending.fieldstone ?? 0)));
      const lines: OrderLine[] = short > 0 ? [{ material: 'fieldstone', qty: short }] : [];
      out.push({ id: 'wall_down', kind: '', title: 'A retaining wall came down', urgency: 61,
        why: `the wall behind the ${sentenceName(down.st.kind)} let go: ${need} pallet${need > 1 ? 's' : ''} of fieldstone to restack it${short > 0 ? '' : ' (you have them: the family does it in a few days)'}. A drainage channel above a tall wall stops it happening again`,
        acts: [...(lines.length ? [{ label: `Order ${short} pallet${short > 1 ? 's' : ''} of fieldstone (${usd(orderPrice(s, lines))})`, act: { type: 'order' as const, lines } }] : []), { label: 'Show me', act: { type: 'select', id: down.st.id } }] });
    }
    const doy = ((s.clock.startDoy + Math.floor(s.clock.t) - 1) % 365 + 365) % 365 + 1;
    if (s.stock.plow < 1 && roadDifficulty(s.site, s.seed) >= 1 && doy >= 230 && doy <= 345) {
      const lines: OrderLine[] = [{ material: 'plow', qty: 1 }];
      out.push({ id: 'plow', kind: '', title: 'The road closes in snow: buy a plow', urgency: 56,
        why: `${winterRoadLine(s) ?? 'the way in is steep and high'} A plow blade on the truck keeps the road open and the deliveries coming`,
        acts: [{ label: `Order a plow blade (${usd(orderPrice(s, lines))})`, act: { type: 'order', lines } }] });
    } }
  return out;
}

/** A slope near the home that suits terraced garden beds, each on its own walled terrace (sim/terrace.ts): a card to confirm, never staked unasked. */
export function terraceSuggestion(s: GameState): Suggestion | null {
  const tp = terraceSite(s);
  if (!tp) return null;
  return { id: 'terraces', kind: '', title: 'A slope that suits terraced garden beds', urgency: 22, why: terraceText(tp),
    acts: [{ label: `Stake ${tp.tiers.length} terraced beds (~${usd(tp.usd)} of fieldstone for the walls)`, act: { type: 'terraces', tiers: tp.tiers.map(t => [t.x, t.z] as Pt) } }, { label: 'Show me on the map', act: { type: 'terrain', mode: 'high' } }] };
}

/** A calm nag the player snoozed, or that something in flight covers (sim/nagSnooze.ts); a card that is already an alarm (hunger that hurts) is never hidden. */
const nagIsHidden = (s: GameState, id: string, tone?: string): boolean => { const n = snoozable(id, tone); return !!n && nagHidden(s, n); };

export const suggestions = (s: GameState, limit = 3, skip?: ReadonlySet<string>): Suggestion[] => once(s, 'suggestions', () => everySuggestion(s)).filter(x => !skip?.has(x.id)).slice(0, limit);
/** Every suggestion there is now, most urgent first (`suggestions` picks from it). */
function everySuggestion(s: GameState): Suggestion[] {
  if (nobodyHome(s)) return [];   // children fostered, nobody on the place: nothing to suggest (the HUD says so: orphans.fosterNote)
  const people = peopleHere(s);
  const homes = s.structures.filter(st => isHome(st.kind));
  const beds = homeBeds(s);
  const out: Suggestion[] = [];
  const add = (id: string, kind: string, why: string, urgency: number) => { if (!buildOff(s, kind)) out.push({ id, kind, why, urgency }); };
  // one home recommendation for the whole screen (sim/homeAdvice.ts): the Build list highlight, the Next-steps card and the Housing panel's Fix line agree
  const homeAdv = homeAdvice(s);
  if (homes.length === 0) add('roof', homeAdv?.kind ?? 'timber_cabin', homeAdv ? `no roof over the family yet: ${homeAdviceText(homeAdv)}` : 'no roof over the family yet', 100);
  else if (beds < people && homes.every(h => structDone(h))) add('beds', homeAdv?.kind ?? 'cottage', homeAdv ? `${gapLine(homeAdv, people)}: ${homeAdviceText(homeAdv)}` : `${people - beds} of ${people} have no bed`, 80);
  // relatives waiting on a place of their own (sim/kin.ts): a guest house for one or two, Mom's house for more
  const wait = s.kin?.waiting ?? [];
  if (wait.length && !s.structures.some(st => SEPARATE_DWELLINGS.has(st.kind) && !isFinished(st))) {
    const n = wait.reduce((a, w) => a + w.people.length, 0);
    add('kin_home', n > 2 ? 'moms_house' : 'guest_house', `${joinNames(wait.flatMap(w => w.people.map(p => p.first)))} ${n === 1 ? 'is' : 'are'} waiting for a place of their own`, 85);
  }
  if (!hasKind(s, 'well_hand', 'well_drilled', 'cistern', 'water_tower')) add('water', s.site.gwDepth > 9 ? 'well_drilled' : 'well_hand', s.site.gwDepth > 9 ? `no water on the place (it is ${lengthText(s.site.gwDepth)} down: drill)` : 'no water on the place', 90);
  // a fire a raid set is burning: it spreads by the hour unless it is fought (sim/raidFire.ts)
  if (s.raidFires?.length) {
    const all = s.raidFires.some(f => f.allHands);
    out.push({ id: 'raid_fire', kind: '', title: s.raidFires.length === 1 ? 'A fire is burning on the place' : `${s.raidFires.length} fires are burning on the place`, urgency: 99, tone: 'alarm', why: 'Raiders set it. It grows every hour and jumps to wooden buildings next to it. Able adults fight it on their own; putting everyone on it is faster and costs the day\'s work.',
      acts: [{ label: all ? 'Back to the usual share' : 'All hands on the fire', act: { type: 'fire', on: !all } }] });
  }
  // what a raid broke and nobody has mended yet (sim/raidDamage.ts)
  { const sum = damageSummary(s), open = openDamage(s);
    if (sum.length && (open.length || s.structures.some(st => st.fixes?.some(f => f.part === 'glass' && f.done < f.hours)))) {
      const miss = damageNeed(s)[0];
      out.push({ id: 'raid_damage', kind: '', title: `Mend what the raid broke: ${sum.join(', ')}`, urgency: 88, why: `${damageHoursLeft(s) > 0 ? `About ${Math.ceil(damageHoursLeft(s))} hours of work. ` : ''}Until the fence is mended the line is weaker, and the next crew will see it.${miss ? ` Needs ${linesText(Object.entries(miss.miss).map(([material, qty]) => ({ material, qty })) as never)}.` : ''}`,
        acts: [{ label: open[0] ? damageName(open[0]) : 'Show me the house', act: { type: 'open', right: 'defense' } }] });
    } }
  // a project that has waited days for materials we could pay for: the loudest card on the list (sim/stalls.ts)
  const stuck = stuckProject(s);
  if (stuck?.gentle) out.push({ id: 'stalled', kind: '', title: gentleText(stuck.gentleCount ?? 1), urgency: 62,
    why: `Staked out but nothing ordered yet. One tap orders the materials (${usd(stuck.cost)}); you have ${usd(s.money)}.${roadNote(s) ? ` ${roadNote(s)}` : ''}`,
    acts: [{ label: `Order materials, ${usd(stuck.cost)}`, act: { type: 'order', lines: stuck.lines } }] });
  else if (stuck) out.push({ id: 'stalled', kind: '', title: stuck.escalated ? `Stuck for ${stuckDaysText(stuck.days)}: waiting on ${linesText(stuck.lines)}` : `Stuck: waiting on ${linesText(stuck.lines)}`, urgency: stuck.escalated ? 100 : 99, ...(stuck.escalated ? { tone: 'alarm' as const } : {}),
    why: `${theLabel(stuck.label, true)} has waited ${stuckDaysText(stuck.days)} for materials, and you have the money (${usd(s.money)}). Work cannot continue until they are ordered${stuck.others > 0 ? `; ${stuck.others} more project${stuck.others > 1 ? 's wait' : ' waits'} too` : ''}.${roadNote(s) ? ` ${roadNote(s)}` : ''}`,
    acts: [{ label: stuckAction(stuck), act: { type: 'order', lines: stuck.lines } }, { label: 'Show me', act: stuck.at ? { type: 'select', id: stuck.at } : { type: 'open', right: 'defense' } }] });
  // a project waits on logs: they cannot be bought, only felled from the family's own trees, so the card says so and marks them (sim/stalls.ts logWait)
  { const lw = logWait(s);
    if (lw && (lw.need > 0 || lw.days >= STALL_DAYS || lw.crewed)) {
      const swap = lw.home && s.site.timber < 0.5 && !planProblem(s, 'modular_home') ? [{ label: 'Stake a modular home instead', act: { type: 'stake' as const, kind: 'modular_home' } }] : [];
      // open ground, and nothing marked after days of waiting: the mark button finds no pines there (playthru 111: it led for 21 years), so the way out is the first button
      const noTrees = swap.length > 0 && lw.queued === 0 && lw.days >= STALL_DAYS;
      const loud = lw.days >= ESCALATE_DAYS || (lw.crewed && lw.days >= STALL_DAYS);
      const idle = lw.crewed ? ' The hired crew stands idle until the logs are in.' : '';
      out.push(lw.need > 0
        ? { id: 'logs', kind: '', title: `Mark trees for logs: the ${lw.label.toLowerCase()} needs ${pluralize(lw.need, 'more log')}`, urgency: loud ? 99 : 98, ...(loud ? { tone: 'alarm' as const } : {}),
            why: `Logs are not for sale; they come from your own trees.${s.site.timber < 0.5 ? ' This lot is mostly open ground: if Mark finds no pines or aspens, drop the log plan and stake a modular home or a cottage instead.' : ''} Only pines and aspens give logs (cottonwoods are firewood), and about ${pluralize(Math.max(1, Math.ceil(lw.need / 3)), 'tree')} will do. The family fells what you mark in work hours.${lw.queued > 0 ? ` ${pluralize(lw.queued, 'log')} from trees already marked ${lw.queued === 1 ? 'is' : 'are'} on the way.` : ''}${idle}`,
            acts: [...(noTrees ? swap : []), { label: `Mark trees for ${pluralize(lw.need, 'log')}`, act: { type: 'markTrees' as const, n: 10, logs: lw.need } }, ...(lw.at ? [{ label: 'Show me', act: { type: 'select' as const, id: lw.at } }] : []),
              // (play 138: on open ground the mark button finds nothing for years; a home waiting on logs there gets a way out in the card)
              ...(noTrees ? [] : swap)] }
        : { id: 'logs', kind: '', title: `Waiting for ${pluralize(lw.short, 'log')}: the marked trees are being felled`, urgency: loud ? 99 : 60, ...(loud ? { tone: 'alarm' as const } : {}),
            why: `The trees you marked will cover it (${pluralize(lw.queued, 'log')} coming). The family fells them in work hours, so keep someone on wood.${idle}`,
            acts: lw.at ? [{ label: 'Show me', act: { type: 'select' as const, id: lw.at } }] : [] }); } }
  // deliveries pile up at the road because there is no drive in: the family carries every load by hand (sim/economy.ts), so say what ends it
  { const hours = (s.roadside ?? []).reduce((a, r) => a + r.hours - r.done, 0), rw = roadWait(s);
    if ((hours >= 24 || (rw && rw.days >= 2)) && !s.site.improvements.drive && hookupProblem(s, 'drive') === null) {
      const q = driveQuote(s.site.improvements, s.site, s.seed);
      out.push({ id: 'road_pile', kind: '', title: rw ? `The ${rw.label.toLowerCase()} is waiting for ${rw.what}: it is at the road, not on the place` : `Put in a gravel drive: ${pluralize(Math.round(hours), 'hour')} of deliveries are waiting at the road`, urgency: rw && rw.days >= STALL_DAYS ? 95 : 92, ...(rw && rw.days >= ESCALATE_DAYS ? { tone: 'alarm' as const } : {}),
        why: `There is no drive in, so the truck leaves every order at the road and the family carries it in by hand (${pluralize(Math.round(hours), 'hour')} of carrying in all, done in the hours after the day job). A contractor puts in the drive in about ${pluralize(q.days, 'day')} for ${usd(q.usd)}; after that the trucks come to the yard. A hired crew also carries the pile in.`,
        acts: [{ label: `Hire the drive contractor (${usd(q.usd)})`, act: { type: 'hookup', what: 'drive' } }, ...(rw?.at ? [{ label: 'Show me', act: { type: 'select' as const, id: rw.at } }] : [])] }); } }
  // the county is reviewing permits: say what to do with the days (sim/permitWait.ts; the rules themselves are not touched)
  { const need = plansNeedLines(s), pw = permitWait(s, need);
    if (pw) {
      const t = permitWaitText(pw);
      const br = bridgeSentence(s);
      out.push({ id: 'permit_wait', kind: '', title: t.title, urgency: 56, why: br ? `${t.why} ${br}` : t.why,
        acts: [
          ...(pw.lines.length && !orderProblem(s, pw.lines) ? [{ label: `Order what the plans need (${usd(pw.linesUsd)})`, act: { type: 'order' as const, lines: pw.lines } }] : []),
          ...bridgeActs(s),
          ...(pw.tents > 0 ? [{ label: `Buy ${pluralize(pw.tents, 'tent')} (${usd(pw.tentUsd)})`, act: { type: 'order' as const, lines: [{ material: 'tent' as const, qty: pw.tents }] } }] : []),
          { label: 'Show me', act: { type: 'select' as const, id: pw.longestId } },
        ] }); } }
  // the cash shelter bridge: a rental for the people with no roof, a rushed permit (sim/shelterBridge.ts, bridgeText.ts)
  // (the permit rush waits until the plans' materials are ordered: UX 115, the order leads and the rush is an add-on to it)
  const unordered = plansNeedLines(s).length > 0;
  for (const c of bridgeCards(s, housingShortfall(s).outside)) if (!(c.id === 'rush_permit' && unordered)) out.push({ id: c.id, kind: '', title: c.title, urgency: c.urgency, why: c.why, acts: c.acts });
  // the family's own hands would take weeks on the house and the cash covers a crew: say so, with the price and a one-click hire (sim/crewNudge.ts)
  { const n = crewNudge(s);
    if (n) out.push({ id: 'house_crew', kind: '', title: n.title, urgency: 93, why: n.why,
      acts: [{ label: n.lines.length ? `Order the materials and hire the crew (~${usd(n.totalUsd)})` : `Hire the crew (~${usd(n.usd)})`, act: { type: 'crew', id: n.id, ...(n.lines.length ? { lines: n.lines } : {}) } },
        ...(n.tents > 0 ? [{ label: `Or buy ${pluralize(n.tents, 'tent')} for now (${usd(n.tentUsd)})`, act: { type: 'order' as const, lines: [{ material: 'tent' as const, qty: n.tents }] } }] : [{ label: 'Show me', act: { type: 'select' as const, id: n.id } }])] }); }
  // the wall ring: the family builds structures first, so a ring can sit at zero for a year; offer to put it first, and to hire crews for it (sim/wallCrew.ts)
  { const w = wallCrewCard(s);
    if (w) out.push({ id: 'wall_crew', kind: '', title: `Hire ${pluralize(w.add, 'crew')} to put up the ${w.name} in about ${pluralize(w.crewWeeks, 'week')} (~${usd(w.lines.length ? w.totalUsd : w.wagesUsd)})`, urgency: 92,
      why: `${w.familyWeeks === null ? 'No one is free to build it' : `The family alone would take ${eta(w.familyWeeks)}`} (${Math.round(w.hours).toLocaleString('en-US')} person-hours). Crews of four work every weekday, side by side on different stretches of the wall, and you pay only for the hours they work: about ${usd(w.wagesUsd)} in wages. Money buys speed here; more crews finish sooner for the same wages. ${w.lines.length ? 'One tap orders the materials and hires them; they start when the delivery lands.' : 'The materials are in.'}`,
      acts: [{ label: `${w.lines.length ? 'Order and hire' : 'Hire'} ${pluralize(w.add, 'crew')} (~${usd(w.totalUsd)})`, act: { type: 'crew', id: w.run.id, count: w.add, ...(w.lines.length ? { lines: w.lines } : {}) } }, { label: 'Show me', act: { type: 'select', id: w.run.id } }] }); }
  { const w = wallFirstCard(s);
    if (w) out.push({ id: 'wall_first', kind: '', title: `Work on the ${w.name} first`, urgency: 74,
      why: `The family finishes buildings before wall, so a ${w.name} of ${Math.round(w.hours).toLocaleString('en-US')} person-hours can wait for months while the other projects go on. This puts it at the front of the list; the family still works on something else whenever it is waiting for materials. You can clear it in the Projects tab.`,
      acts: [{ label: 'Wall first', act: { type: 'focus', id: w.run.id } }] }); }
  // spare cash with a job to do: another crew, a few months of guards once the warning is up, a small metals hedge (sim/idleCash.ts; advice only)
  { const ic = idleCash(s);
    if (ic) {
      const parts = [ic.crew ? `hire a second crew on the ${ic.crew.name} (about ${pluralize(ic.crew.weeks, 'week')})` : '', ic.guards ? `hire ${pluralize(ic.guards.n, 'contract guard')} (${usd(ic.guards.usd)} for the first quarter)` : '', ic.metals > 0 ? `buy ${usd(ic.metals)} of gold and silver for barter` : '', ic.stake ? `stake the next project, a ${ic.stake.name} (~${usd(ic.stake.usd)})` : '', ...ic.sinks.map(k => `${k.name.toLowerCase()} (~${usd(k.usd)})`)].filter(Boolean);
      out.push({ id: 'idle_cash', kind: '', title: `About ${usd(Math.round(ic.spare / 1000) * 1000)} is sitting idle: put it to work`, urgency: 58,
        why: `Cash does not build anything by itself, and money is not what limits the first months: permits, deliveries and labor hours are. You could put it to work: ${parts.join(', ')}. Each is your call; the family keeps a living reserve either way.${ic.sinks.length ? ` What the goods do: ${ic.sinks.map(k => `${k.name}: ${k.effect}`).join(' ')}` : ''}`,
        acts: [
          ...(ic.crew ? [{ label: `${ic.crew.lines.length ? 'Order and hire' : 'Hire'} a crew for the ${ic.crew.name} (~${usd(ic.crew.totalUsd)})`, act: { type: 'crew' as const, id: ic.crew.id, ...(ic.crew.lines.length ? { lines: ic.crew.lines } : {}) } }] : []),
          ...(ic.stake ? [{ label: `Stake a ${ic.stake.name} (~${usd(ic.stake.usd)})`, act: { type: 'stake' as const, kind: ic.stake.kind } }] : []),
          ...ic.sinks.map(k => ({ label: `${k.name} (~${usd(k.usd)})`, act: k.act })),
          ...(ic.guards ? [{ label: ic.guards.n > 3 ? 'A hired watch: contract guards, two to a shift (Defense tab)' : 'Contract guards (Defense tab)', act: { type: 'open' as const, right: 'defense' as const, page: 'staff' } }] : []),
          ...(ic.metals > 0 ? [{ label: 'Gold and silver shelf', act: { type: 'shop' as const, tab: 'metals' } }] : []),
        ] }); } }
  // a home that lost its roof (chimney fire, storm, looters): re-roof it before anything else, the family should not winter in tents
  { const bare = homes.find(h => h.roofLost && !isFinished(h));
    if (bare && stuck?.key !== `s:${bare.id}`) {
      const lines = reroofLines(s, bare), name = sentenceName(bare.kind);
      const canHire = !(s.crews ?? []).some(c => c.target === bare.id) && !crewProblem(s, bare);
      out.push({ id: 'reroof', kind: '', title: 'Re-roof your home', urgency: 97,
        why: lines.length ? `the ${name} lost its roof and the family cannot live in it; the roof needs ${lines.map(l => materialCount(l.material, l.qty, MATERIALS[l.material].name, String(l.qty))).join(' and ')} more` : `the ${name} lost its roof; the crew is on it, and it is the first thing to finish`,
        // the one tap first: order what is missing and hire the crew in one press (a bare "Order" leaves the roof unbuilt)
        acts: [...(canHire ? [{ label: `${lines.length ? 'Order and hire a crew' : 'Hire a crew'} (~${usd(crewQuote(bare).usd + (lines.length ? orderPrice(s, lines) : 0))})`, act: { type: 'crew' as const, id: bare.id, ...(lines.length ? { lines } : {}) } }] : []),
          ...(lines.length ? [{ label: `Order the roof materials (${usd(orderPrice(s, lines))})`, act: { type: 'order' as const, lines } }] : []),
          { label: 'Show me', act: { type: 'select', id: bare.id } }] });
    } }
  // a power source the weather, fire or a wreck took back to a job: say so and offer the rebuild (sim/powerLoss.ts)
  for (const st of lostPower(s)) {
    if (stuck?.key === `s:${st.id}`) continue;
    const lines = rebuildLines(s, st), nm = sentenceName(st.kind);
    const canHire = !(s.crews ?? []).some(c => c.target === st.id) && !crewProblem(s, st);
    out.push({ id: `power_lost_${st.id}`, kind: '', title: `Rebuild the ${nm}`, urgency: 88,
      why: `The ${nm} was lost and makes no power${lines.length ? `; the rebuild needs ${lines.map(l => materialCount(l.material, l.qty, MATERIALS[l.material].name, String(l.qty))).join(' and ')}` : '; the materials are in and it is waiting on work'}.`,
      acts: [...(canHire ? [{ label: `${lines.length ? 'Order and hire a crew' : 'Hire a crew'} (~${usd(crewQuote(st).usd + (lines.length ? orderPrice(s, lines) : 0))})`, act: { type: 'crew' as const, id: st.id, ...(lines.length ? { lines } : {}) } }] : []),
        ...(lines.length ? [{ label: `Order the materials (${usd(orderPrice(s, lines))})`, act: { type: 'order' as const, lines } }] : []),
        { label: 'Show me', act: { type: 'select' as const, id: st.id } }] });
  }
  // a home that still has the old roof it came with: a blizzard can bring it down (sim/weatherThreats.ts). Said months ahead, in the cold regions.
  { const risk = winterRoofRisk(s);
    if (risk && !(s.crews ?? []).some(c => c.target === risk.st.id)) {
      const name = sentenceName(risk.st.kind), urgent = risk.days <= WINTER_ROOF_URGENT_DAYS;
      const canHire = !crewProblem(s, risk.st);
      out.push({ id: 'roof_winter', kind: '', title: 'Fix the roof before winter', urgency: risk.days === 0 ? 96 : urgent ? 90 : 64,
        why: `The ${name} roof will not take a snowload; fix it before winter. ${risk.days === 0 ? 'Blizzard season is on now.' : `Blizzards can start in about ${pluralize(Math.max(1, Math.round(risk.days / 7)), 'week')}.`} If it caves in, the family is out in tents until a crew re-roofs it${risk.lines.length ? `. The roof needs ${risk.lines.map(l => materialCount(l.material, l.qty, MATERIALS[l.material].name, String(l.qty))).join(' and ')}` : ''}.`,
        acts: [...(canHire ? [{ label: `${risk.lines.length ? 'Order and hire a crew' : 'Hire a crew'} for the roof (~${usd(risk.totalUsd)})`, act: { type: 'crew' as const, id: risk.st.id, ...(risk.lines.length ? { lines: risk.lines } : {}) } }] : []),
          ...(risk.lines.length ? [{ label: `Order the roofing (${usd(orderPrice(s, risk.lines))})`, act: { type: 'order' as const, lines: risk.lines } }] : []),
          { label: 'Show me', act: { type: 'select', id: risk.st.id } }] });
    } }
  const growing = hasKind(s, 'garden', 'field', 'greenhouse', 'orchard');
  if (!growing) add('food', 'garden', daysOfFood(s) < 90 ? 'little food stored and nothing growing' : 'nothing growing yet', daysOfFood(s) < 90 ? 70 : 45);
  if (!hasKind(s, 'outhouse', 'septic')) add('toilet', 'outhouse', 'nowhere to go', 50);
  { const ww = worstWell(s);   // a privy or a manure yard too near a well (sim/sanitation.ts)
    if (ww) out.push({ id: 'well_close', kind: '', title: 'Your well is too close to the privy', urgency: ww.risk >= 0.8 ? 38 : 30,   // a slow hazard: below the cards that need doing now (plow 56, caretaker 44-66)
      why: `${sanitationLine(ww)}. Move the ${sentenceName(ww.source!.kind)} (or drill a cased well, or keep a filter and fuel to boil)`,
      acts: [{ label: 'Show me', act: { type: 'select', id: ww.source!.id } }] }); }
  { const wr = wasteReadout(s);   // the toilet and trash plan has slipped (sim/wastePlan.ts)
    if (wr && wr.level !== 'ok') out.push({ id: 'waste_plan', kind: '', title: 'Toilets and trash are not keeping up', urgency: wr.level === 'bad' ? 46 : 34, why: `${wr.line} ${wr.fix ?? ''}`.trim(), acts: [] }); }
  { const f = foodNudge(s);   // a prompt before the warning signs, while there is cash and the trucks run
    if (f) out.push({ id: 'stock_food', kind: '', title: f.days < 1 ? 'No food stored: stock up' : 'Stock some food', urgency: foodUrgency(s, f.days), why: `${f.days < 1 ? 'No food' : Math.floor(f.days) + (Math.floor(f.days) === 1 ? ' day' : ' days') + ' of food'} on hand for ${s.people.length}${foodUrgency(s, f.days) >= 60 ? ', and the warning signs are up' : ''}. A month of staples is about ${usd(f.cost)}.`, acts: [{ label: 'Open the food shelf', act: { type: 'shop', tab: 'food' } }] }); }
  if (!hasPower(s) && !lostPower(s).length) add('power', 'solar_array', 'no power for the pump, lights and the freezer', 40);
  if (growing && !hasKind(s, 'root_cellar')) add('cellar', 'root_cellar', 'nowhere cool to keep what you grow', 30);
  if (hasMaples(s) && woodsTaps(s) >= 60 && hasKind(s, 'timber_cabin', 'log_house', 'farmhouse', 'lodge', 'lodge_plinth', 'lodge_solar', 'stone_house', 'timber_frame') && !hasKind(s, 'sugar_shack')) add('sugar', 'sugar_shack', `the woods have maples for ${woodsTaps(s)} taps: late-winter syrup`, 14);
  if (hasKind(s, 'field') && hasKind(s, 'root_cellar') && !hasKind(s, 'wood_oven')) add('oven', 'wood_oven', 'the wheat and flour need an oven: bread and roasts without heating the house', 18);

  // fields with no seed to sow: a weedy forty percent is what they get (sim/crops.ts)
  { const sw = seedWarning(s);
    if (sw) {
      const n = Math.max(1, sw.fields), hybrid: OrderLine[] = [{ material: 'seed', qty: n }], heirloom: OrderLine[] = [{ material: 'seed_heirloom', qty: n }];
      out.push({ id: 'seed', kind: '', title: sw.tone === 'bad' && /came up/.test(sw.text) ? 'Fields came up weedy' : 'Seed for the fields', urgency: sw.tone === 'bad' ? 83 : 67, why: sw.text,
        acts: [{ label: `Order ${n} hybrid (${usd(orderPrice(s, hybrid))})`, act: { type: 'order', lines: hybrid } }, { label: `${n} heirloom (${usd(orderPrice(s, heirloom))})`, act: { type: 'order', lines: heirloom } }, { label: 'Open the Farm tab', act: { type: 'open', right: 'supplies', supplies: 'farm' } }] });
    } }

  out.push(...landSuggestions(s));

  { const c = sparePartsCard(s); if (c) out.push(c); }   // the machines are a year older every year and the kits do not come back (sim/parts.ts)

  // the woodpile, the long look (warning signs up or the collapse on): green wood takes nine months and the shop closes at the hit, so the winter has to be
  // in hand or marked long before the cold is a week away (the two-month look below only sees it then)
  const lead = leadWatch(s) ? firewoodLead(s) : null;
  if (lead && lead.short >= 3) {
    const n = Math.min(40, Math.max(3, Math.ceil(lead.short)));
    const open = s.disaster.phase === 'warning', trees = Math.min(40, Math.max(5, Math.ceil(lead.short / 2)));
    const lines: OrderLine[] = [{ material: 'firewood', qty: n }];
    out.push({ id: 'firewood', kind: '', title: 'Wood for the winter ahead', urgency: firewoodOutlook(s).coldNow && s.stock.firewood < 1 ? 85 : open ? 72 : 66,
      why: `${open ? 'The shop will stop selling wood when it comes.' : 'The shop is closed.'} About ${Math.ceil(lead.need)} face cords for the cold ahead, ${Math.floor(lead.have)} on hand: green wood takes about nine months to season (it burns, half again as much), so mark trees now.`,
      acts: [...(open ? [{ label: `Order ${n} face cords ($${Math.round(orderPrice(s, lines)).toLocaleString('en-US')})`, act: { type: 'order' as const, lines } }] : []), { label: `Mark ${trees} trees`, act: { type: 'markTrees' as const, n: trees } }] });
  }
  // the woodpile: out in the cold, or too thin for the next two months
  { const w = firewoodOutlook(s);
    if (!(lead && lead.short >= 3) && w.short >= 1 && (w.coldNow || w.have < 2 || w.short >= 4)) {
      const n = Math.max(2, Math.min(10, Math.ceil(w.short)));
      const cost = orderPrice(s, [{ material: 'firewood', qty: n }]);
      const lines: OrderLine[] = [{ material: 'firewood', qty: n }];
      // out of wood on a cold night is a red problem, not a hint: a standing goal row ("A year of food put by") must not hide it (playthru 74: six people, the old couple among them, with no wood from December to March and the card silent)
      out.push({ id: 'firewood', kind: '', title: 'Firewood', urgency: w.coldNow && w.have < 1 ? 85 : 55, ...(w.coldNow && w.have < 1 ? { tone: 'alarm' as const } : {}),
        why: w.have < 1 ? (w.coldNow ? 'out of firewood on a cold night' : 'no firewood stored for the cold months') : `${Math.floor(w.have)} face cord${Math.floor(w.have) === 1 ? '' : 's'} on hand, about ${Math.ceil(w.need)} needed for the next two months`,
        acts: [{ label: `Order ${n} face cord${n > 1 ? 's' : ''} ($${Math.round(cost).toLocaleString('en-US')})`, act: { type: 'order', lines } }, { label: 'Mark 10 trees', act: { type: 'markTrees', n: 10 } }] });
    } }

  // finished is not working: wire it, plumb it, join it to the line
  { const todo = needsHookup(s);
    if (todo.length) {
      const first = todo[0], name = first.name.replace(/_/g, ' ');
      const o = hookupTone(s, todo);
      out.push({ id: 'hookup', kind: '', title: o.optional ? `Run power to the ${name} (optional)` : `Finish the ${name}`, urgency: o.optional ? 30 : first.kind === 'wire' || first.kind === 'plumb' ? 75 : 62,
        why: `${first.text.toLowerCase()}${todo.length > 1 ? `; ${pluralize(todo.length - 1, 'more building')} ${isAre(todo.length - 1)} not working yet either` : ''}`,
        acts: [{ label: 'Show me', act: { type: 'select', id: first.id } }, ...(hookupFix(s, first) ? [hookupFix(s, first)!] : [])] });
    } }
  { const tip = storageTip(s);
    if (tip && !buildOff(s, tip.kind)) add('storage', tip.kind, tip.why, 58); }
  // the weekender (sim/weekender.ts): who looks after the place on weekdays, and when to move in
  const wk = s.weekend;
  if (wk?.mode === 'split') {
    const animals = ['goat', 'pig', 'steer', 'sheep', 'rabbit'].some(a => ((s.stock as unknown as Record<string, number>)[a] ?? 0) >= 1) || hasKind(s, 'chicken_coop');
    const crops = hasKind(s, 'garden', 'field', 'greenhouse', 'greenhouse_heated', 'orchard', 'orchard_grove', 'orchard_terraced', 'pond');
    if (!wk.caretaker && (animals || crops || s.structures.some(isFinished))) {
      const acts = CARETAKER_KINDS.filter(k => !caretakerProblem(s, k)).map(k => ({ label: `${CARETAKER[k].name} (${usd(CARETAKER[k].perMonth)}/mo)`, act: { type: 'caretaker' as const, kind: k } }));
      out.push({ id: 'caretaker', kind: '', title: 'A caretaker for the weekdays', urgency: animals || crops ? 66 : 44,
        why: animals ? 'the animals go unfed five days a week, and an empty place is six times as likely to be broken into' : crops ? 'the garden and the greenhouse go untended all week, and an empty place is six times as likely to be broken into' : 'an empty place is six times as likely to be broken into as one with people in it',
        ...(acts.length ? { acts } : {}) });
    }
    out.push(...weekenderPlan(s));
    const warned = s.disaster.kind && s.disaster.phase === 'warning';
    if (warned) {
      const q = saleQuote(s), blocked = saleBlock(s);
      out.push({ id: 'move_in', kind: '', title: 'Move in now?', urgency: 96,
        why: `the warning signs are out and the family still lives in town${q && !blocked ? `; the house would sell for about ${usd(q.net)} after the mortgage, at ${Math.round(marketFactor(s) * 100)}% of its worth and falling` : blocked ? `; the house cannot be sold now (${blocked})` : ''}`,
        acts: [{ label: 'Decide now', act: { type: 'moveIn' } }] });
    } else if (s.disaster.kind && tension(s.disaster, s.clock.t) > 0 && wk.asked === 0) {
      out.push({ id: 'move_in', kind: '', title: 'Think about moving in', urgency: 50, why: 'the longer they wait the less the town house is worth, and the harder it is to get out', acts: [{ label: 'See the numbers', act: { type: 'moveIn' } }] });
    }
  }
  // medical: an illness going round (keep the sick apart?), what the sick are missing, medicines running low
  { const med = medReport(s);
    if (med.epidemic && !med.epidemic.asked && med.epidemic.cases >= 1) {
      out.push({ id: 'epidemic', kind: '', title: med.epidemic.kind === 'flu' ? 'The flu is going around' : 'Dysentery in the house', urgency: 79,
        why: `${epidemicCountText(med.sickNow, med.epidemic.cases)}. Keeping the sick apart${med.bay ? ' in the medical bay' : ' in a spare room'} slows it a lot, at the cost of the one who nurses them and a lonely few days`,
        acts: [{ label: 'Keep the sick apart', act: { type: 'quarantine', on: true } }, { label: 'Continue as we are', act: { type: 'quarantine', on: false } }] });
    }
    if (med.needs.length) {
      const lines: OrderLine[] = [];
      if (med.needs.some(x => x.includes('antibiotics')) && s.disaster.tracks.stores >= 0.5) lines.push({ material: 'antibiotics', qty: 2 });
      if (med.needs.some(x => x.includes('splint'))) lines.push({ material: 'splints', qty: 1 });
      if (med.needs.some(x => x.includes('rehydration'))) lines.push({ material: 'ors', qty: 1 });
      if (med.needs.some(x => x.includes('dressings'))) lines.push({ material: 'meds', qty: 1 });
      out.push({ id: 'sick', kind: '', title: 'The sick need care', urgency: 74, why: med.needs.slice(0, 2).join('; '),
        ...(lines.length && s.disaster.tracks.deliveries >= 0.25 ? { acts: [{ label: `Order ${lines.map(l => MATERIALS[l.material].name.toLowerCase()).join(', ')} (${usd(orderPrice(s, lines))})`, act: { type: 'order' as const, lines } }] } : {}) });
    }
    const low = s.people.filter((p, i) => p.conditions?.length && s.personState[i]?.needs.died == null && (s.body.rx[p.id] ?? 30) < 21);
    if (low.length && pharmacyOpen(s)) out.push({ id: 'rx', kind: '', title: 'Medicine running low', urgency: 56, why: `${joinNames(low.map(p => p.first))} ${low.length === 1 ? 'has' : 'have'} under three weeks of medicine and the pharmacy is still open`, acts: [{ label: 'Fill prescriptions 90 days ahead', act: { type: 'rx' } }] });
  }
  // people: someone who is not coping, or badly strained (sim/mind.ts). Rest, company and the evenings' goods are the answers.
  { const mood = moodSummary(s);
    if (mood.struggling.length) {
      const top = mood.struggling[0], ps = s.mind?.psyche[top.p.id];
      const names = joinNames(mood.struggling.slice(0, 3).map(x => x.p.first));
      const acts: NonNullable<Suggestion['acts']> = [];
      if (!resting(s)) acts.push({ label: 'Take a rest day', act: { type: 'restDay' } });
      if (!gatheringProblem(s, 'campfire')) acts.push({ label: 'Campfire tonight', act: { type: 'gather', kind: 'campfire' } });
      if (!gatheringProblem(s, 'service') && s.people.some((p, i) => s.personState[i]?.needs.died == null && faithOf(s, p))) acts.push({ label: 'Hold a service', act: { type: 'gather', kind: 'service' } });
      const lines = moodOrderLines(s, mood);
      if (lines.length && s.disaster.tracks.stores >= 0.5) acts.push({ label: `Order ${lines.map(l => MATERIALS[l.material].name.toLowerCase()).join(' and ')} (${usd(orderPrice(s, lines))})`, act: { type: 'order', lines } });
      out.push({ id: 'mood', kind: '', title: mood.breaking ? `${names}: not coping` : `${names}: under stress`, urgency: mood.breaking ? 77 : 48,
        why: `${top.why}${ps?.weighs?.length ? `; mostly ${ps.weighs.slice(0, 2).map(w => w[0]).join(' and ')}` : ''}. Rest, company and an evening off help more than pushing on`,
        ...(acts.length ? { acts } : {}) });
    } }
  // the land: a ridge that suits a keep, a gorge that is a choke, a bench for a reservoir (sim/terrainFx.ts): a card to look at, never a requirement
  for (const c of terrainCards(s)) out.push({ id: c.id, kind: '', title: c.title, urgency: c.urgency, why: c.why, acts: [{ label: 'Show me on the map', act: { type: 'terrain', mode: c.mode } }, ...(c.span ? [{ label: `Plan a tunnel-bridge across it (~${usd(costPer100m('tunnel_bridge') * c.span.lengthM / 100)})`, act: { type: 'span' as const, a: c.span.a, b: c.span.b } }] : []), ...(c.bore ? [{ label: `Plan a rock tunnel (${lengthText(c.bore.lengthM)}, ~${usd(costPer100m('rock_tunnel') * c.bore.lengthM / 100)})`, act: { type: 'span' as const, kind: 'rock_tunnel' as const, a: c.bore.a, b: c.bore.b } }] : []), ...(c.drain ? [{ label: `Plan a drainage channel (~${usd(costPer100m('drain_channel') * Math.hypot(c.drain.b[0] - c.drain.a[0], c.drain.b[1] - c.drain.a[1]) * 6 / 100)})`, act: { type: 'drain' as const, a: c.drain.a, b: c.drain.b } }] : [])] });
  // the running disaster's own decision cards and its signature goal chain (sim/disasters/<kind>.ts); while the felt goal card is up it shows the same chain (sim/felt/goals.ts), so this line waits
  for (const c of fxCards(s)) out.push({ id: c.id, kind: '', title: c.title, why: c.why, urgency: c.urgency, ...(c.tone ? { tone: c.tone } : {}), acts: c.acts.map(a => ({ label: a.label, act: { type: 'fx' as const, choice: a.choice } })) });
  { const gl = chainWindowOpen(s) ? null : fxGoal(s); if (gl && gl.steps.some(x => !x.done)) { const next = gl.steps.find(x => !x.done)!; out.push({ id: `goal_${gl.id}`, kind: '', title: gl.title, urgency: 40, why: `${gl.steps.filter(x => x.done).length} of ${gl.steps.length} done: ${gl.steps.map(x => `${x.done ? '✓' : '○'} ${x.label}`).join(', ')}. Next: ${next.label}` }); } }
  { const t = terraceSuggestion(s); if (t) out.push(t); }   // a slope that suits terraced beds: offered, never staked unasked
  { const c = courseSuggestion(s); if (c) out.push(c); }
  { const d = drillsSuggestion(s); if (d) out.push(d); }
  escalateNeeds(s, out);
  return out.filter(x => !nagIsHidden(s, x.id, x.tone)).sort((x, y) => y.urgency - x.urgency);
}

/** A course worth taking (sim/courses.ts): a skill the place lacks that an evening class would give, with a one-click start when a way is open. Never required. */
export function courseSuggestion(s: GameState): Suggestion | null {
  const idea = courseIdea(s);
  if (!idea) return null;
  const def = COURSES[idea.course], p = s.people.find(x => x.id === idea.pid)!, mode = bestMode(s, idea.course, idea.pid);
  const acts: NonNullable<Suggestion['acts']> = [];
  if (mode) acts.push({ label: `${p.first} takes it ${COURSE_MODE_NAME[mode.mode]}${mode.mode === 'online' ? ` ($${def.online})` : ''}`, act: { type: 'enroll', course: idea.course, pid: p.id, mode: mode.mode, ...(mode.teacher ? { teacher: mode.teacher } : {}) } });
  else if (s.stock[def.book] < 1 && s.disaster.tracks.deliveries >= 0.25) {
    const lines: OrderLine[] = [{ material: def.book, qty: 1 }];
    acts.push({ label: `Order the book set (${usd(orderPrice(s, lines))})`, act: { type: 'order', lines } });
  }
  return { id: 'course', kind: '', title: `A course: ${def.name.toLowerCase()}`, urgency: 36, why: `${idea.why}; ${p.first} could take the ${def.hours}-hour course in the evenings (it ends with a certificate)`, ...(acts.length ? { acts } : {}) };
}

/** Drills for the defense: the household has guns and has never run a drill. */
export function drillsSuggestion(s: GameState): Suggestion | null {
  const D = s.courses?.drills;
  if (nobodyHome(s)) return null;
  const armed = s.armory.guns.length > 0, danger = s.disaster.phase === 'warning' || s.disaster.phase === 'impact' || s.disaster.phase === 'survival';
  if (!armed || !danger || (D && (D.perWeek > 0 || D.last != null || Object.keys(D.ready).length > 0))) return null;
  return { id: 'drills', kind: '', title: 'Run drills', urgency: 38, why: 'the family has guns and has never practiced together; a weekly hour at the range steadies the aim and cuts the seconds frozen at the alarm (it spends about 15 rounds a person)',
    acts: [{ label: 'Drill weekly', act: { type: 'drills', perWeek: 1 } }, { label: 'Twice a week', act: { type: 'drills', perWeek: 2 } }] };
}

/**
 * The weekender's first weeks and every week after (docs/DECISIONS.md, "Weekender cash pacing"): money is the limit before hours are,
 * so these cards say what to order first (a stage at a time, not the whole list), how to use the long stays, when a crew is worth
 * hiring for the weekdays, and when to tighten the belt in town.
 */
export function weekenderPlan(s: GameState): Suggestion[] {
  const w = s.weekend;
  const out: Suggestion[] = [];
  if (!w || w.mode !== 'split' || s.disaster.phase === 'impact' || s.disaster.phase === 'survival') return out;
  const day = dayIndex(s.clock.t);
  const budget = weekendBudget(s);
  const stay = nextLongStay(s.clock.startDoy, s.clock.startYear, day);
  const soon = stay && stay.startDay - day <= 12 ? stay : null;
  // 1. what to order: one stage (two in the free first week and before a long stay), so the account keeps a month's bills
  const home = s.structures.find(st => isHome(st.kind));
  const ahead = day < SETTLE_DAYS + 3 || soon ? 2 : 1;
  const next = nextStageOrder(s, ahead);
  if (next) {
    const names = next.stages.map(x => x.name.toLowerCase()).join(', then ');
    const weekends = weekendsFor(s, next.hours);
    const first = day < SETTLE_DAYS + 3 ? ' The first week is yours to build in: the whole family is on the place until the second Friday.' : '';
    const can = s.money >= next.cost;
    const blocking = !!home && !isFinished(home) && next.id === home.id;   // the house is the one waiting on materials
    out.push({ id: 'wk_order', kind: '', title: `Order the ${next.name}: ${names}`, urgency: blocking || !home ? 88 : 62,
      why: `${next.hours} h of work${weekends ? `, about ${weekends} weekend${weekends === 1 ? '' : 's'} at your pace` : ''}, and it needs ${usd(next.cost)} of materials${can ? '' : ` (you have ${usd(s.money)}: a stage at a time is all the account allows)`}. Ordering a stage ahead of the weekend keeps every hour on the place for building, and keeps the rest of the cash for the next stage.${first}`,
      acts: [{ label: `Order it (${usd(next.cost)})`, act: { type: 'order', lines: next.lines } }, { label: 'Show me', act: { type: 'select', id: next.id } }] });
  }
  // 2. the long stays are the weekender's best building days
  if (soon) {
    out.push({ id: 'wk_stay', kind: '', title: `${soon.name}: ${pluralize(soon.days, 'day')} on the place`, urgency: 58,
      why: `from ${soon.label} (${soon.startDay - day <= 0 ? 'now' : `in ${pluralize(soon.startDay - day, 'day')}`}). That is more building than three ordinary weekends: have the next stage on site before then (an order takes a few days to arrive), and keep the chores light so the hours go to the walls.`,
      ...(next ? { acts: [{ label: `Order the next stage (${usd(next.cost)})`, act: { type: 'order' as const, lines: next.lines } }] } : {}) });
  }
  // 3. a crew works the weekdays while the family is at its jobs
  const crew = crewIdea(s);
  if (crew && s.money >= Math.min(crew.usd, 4 * CREW_DAY_USD) + 6000) {
    const nm = sentenceName(crew.st.kind);
    out.push({ id: 'wk_crew', kind: '', title: `Hire a crew for the weekdays: the ${nm}`, urgency: 60,
      why: `${Math.round(crew.hours)} h left, about ${usd(crew.usd)} and ${crew.weeks} week${crew.weeks === 1 ? '' : 's'} of a crew of four (${usd(CREW_DAY_USD)} a day, billed only for the hours they work). They build Monday to Friday while you are at the jobs, so the weekend crew's hours are doubled. They go home when the money does.`,
      acts: [{ label: `Hire the crew (about ${usd(crew.usd)})`, act: { type: 'crew', id: crew.st.id } }, { label: 'Show me', act: { type: 'select', id: crew.st.id } }] });
  }
  // 4. the belt: when the account barely moves
  if (budget && !budget.belt && budget.beltSaves > 600 && budget.net < 4000 && s.money < 200_000) {
    out.push({ id: 'wk_belt', kind: '', title: 'Tighten the belt in town', urgency: 64,
      why: `the jobs bring in about ${usd(budget.wages)} a month and the groceries, the bills and ${budget.rented ? 'the rent' : 'the town house'}${budget.caretaker ? ' and the caretaker' : ''} take ${usd(budget.living + budget.town + budget.caretaker)}: the account moves ${budget.net >= 0 ? 'only ' : 'down '}${usd(Math.abs(budget.net))} a month. Cutting the town upkeep and the weekday extras saves about ${usd(budget.beltSaves)} a month, at some cost to the family's mood on weekdays. It is a dial you can turn back (Family tab, Two homes).`,
      acts: [{ label: `Tighten the belt (saves ~${usd(budget.beltSaves)}/mo)`, act: { type: 'belt', on: true } }] });
  }
  return out;
}

const structDone = (st: GameState['structures'][number]): boolean => isFinished(st);

export interface Goal { id: string; title: string; steps: Array<{ label: string; done: boolean; detail: string }> }

/** The two endgame goals, always shown, never required: a closed and hardened compound, and a bunker underneath. */
export function longTerm(s: GameState, drive?: readonly Pt[]): Goal[] {
  const line = enclosure(s, s.clock.t);
  const lineRuns = s.perimeter.filter(r => runFinished(r) && line.onLine.has(r.id));
  const best = lineRuns.reduce<PerimeterKind | null>((a, r) => (!a || PERIMETER[r.kind].blocks.people > PERIMETER[a].blocks.people ? r.kind : a), null);
  const closed = line.openShare === 0 && line.creekOpen === 0;
  const rg = roadGateStatus(s, drive), ring = ringStatus(s), solid = s.perimeter.some(r => canHostWalkway(r.kind));
  const towers = s.structures.filter(st => (st.kind === 'rise_lookout' || st.kind.startsWith('watchtower')) && isFinished(st)).length;
  const enclose: Goal = { id: 'enclose', title: 'Enclose the compound', steps: [
    { label: 'Wall the property line', done: closed, detail: closed ? 'the line is closed all the way around' : line.openShare >= 1 ? 'nothing on the line yet' : `${Math.round(line.openShare * 100)}% of the line is open${line.creekOpen ? ' and the creek is unbarred' : ''}` },
    { label: 'Gate at the road', done: rg.crossing > 0 && rg.missing === 0, detail: rg.crossing === 0 ? 'a gate goes where the driveway meets the wall (laid in with Wall my property or Fortify my ring, or free in a wall you draw)' : rg.missing === 0 ? (rg.garage ? 'the drive runs in through the gate garage' : 'a gate where the driveway comes through the wall') : `${rg.missing} wall${rg.missing > 1 ? 's' : ''} across the driveway with no gate (Defense tab: cut one)` },
    { label: 'Upgrade the walls', done: !!best && PERIMETER[best].blocks.people >= 0.7, detail: best ? `${PERIMETER[best].name.toLowerCase()} now${UPGRADE_NEXT[best] ? `, next: ${PERIMETER[UPGRADE_NEXT[best]!].name.toLowerCase()}` : ', the top of the chain'}` : 'a hard wall stops people far better than wire' },
    { label: 'Watch towers', done: towers > 0, detail: towers ? `${towers} standing${towers < MAX_TOWERS ? `, up to ${MAX_TOWERS} on the corners and mid-spans` : ''}` : `a place to see them coming from: up to ${MAX_TOWERS} on the ring (Fortify my ring)` },
    { label: 'Wall-top walkway', done: ring.walkway, detail: ring.walkway ? 'guards walk the top of the wall' : solid ? 'a deck on the wall: guards see farther and fight from above (Defense tab)' : 'needs a container, steel or concrete wall under it' },
    { label: 'Gate garage', done: ring.garage, detail: ring.garage ? 'part of the closed line; the vehicles park inside it' : 'a garage built into the wall at the gate (Fortify my ring, or the Build menu)' },
  ] };
  const bunker: Goal = { id: 'bunker', title: 'A bunker underneath', steps: bunkerChecklist(s).map(c => ({ label: c.label, done: c.done, detail: c.detail })) };
  const goals = [enclose, bunker];
  if (s.weekend?.mode === 'split') goals.unshift(movingIn(s));
  // room for the family: only once there are relatives (or elders) to make room for
  const rel = s.people.some(p => p.rel || p.elder) || (s.kin?.away.length ?? 0) > 0 || (s.kin?.waiting.length ?? 0) > 0;
  if (rel) {
    const sf = housingShortfall(s);
    const own = s.structures.filter(st => SEPARATE_DWELLINGS.has(st.kind) && isFinished(st)).length;
    goals.push({ id: 'family', title: 'Room for the family', steps: [
      { label: 'A bed for everyone', done: sf.noBed === 0, detail: sf.noBed === 0 ? 'nobody on a couch or in a tent' : `${sf.noBed} without a bed` },
      { label: 'A place of their own for the old', done: own > 0, detail: own ? `${own} separate ${own === 1 ? 'dwelling' : 'dwellings'}` : 'a guest house, a cottage or Mom\u2019s house: elders and relatives sleep and live better with a front door of their own' },
    ] });
  }
  goals.push({ id: 'skills', title: 'Skills the place needs', steps: skillsGoalSteps(s) });
  goals.push(selfSufficient(s));
  return goals;
}

/** The weekender's goal (shown while the family splits its week): be ready to live here, and decide about the town house. */
export function movingIn(s: GameState): Goal {
  const w = s.weekend!;
  const homes = s.structures.filter(st => isHome(st.kind) && isFinished(st)).length;
  return { id: 'moving', title: 'Move in full time', steps: [
    { label: 'A caretaker for the weekdays', done: !!w.caretaker, detail: w.caretaker ? CARETAKER[w.caretaker.kind].name.toLowerCase() : 'the animals, the garden and the doors, five days a week' },
    { label: 'A finished home with a bed for everyone', done: homes > 0 && homeBeds(s) >= peopleHere(s), detail: homes ? `${homeBeds(s)} of ${pluralize(peopleHere(s), 'bed')}` : 'a roof you can live under all week' },
    { label: 'Food stored for 90 days', done: daysOfFood(s) >= 90, detail: `${pluralize(wholeFoodDays(s), 'day')} of food on hand` },
    { label: 'Water and power that run themselves', done: hasKind(s, 'well_drilled', 'well_hand', 'cistern', 'water_tower') && hasPower(s), detail: 'the pump and the freezers keep running while you are away' },
    { label: 'Decide about the town house', done: w.town.status === 'sold', detail: w.town.status === 'sold' ? 'sold' : `worth ${usd(w.town.value * marketFactor(s))} now, with ${usd(w.town.mortgage)} owed; it sells for less every week the signs grow` },
  ] };
}

/** The third goal, always shown, never required: feed and power the compound from its own land (the self-sufficient interior). */
export function selfSufficient(s: GameState): Goal {
  const fin = s.structures.filter(isFinished);
  const kw = fin.reduce((a, st) => a + (UTILITY[st.kind]?.solarKw ?? 0), 0), kwh = fin.reduce((a, st) => a + (UTILITY[st.kind]?.batteryKwh ?? 0), 0);
  const has = (...k: string[]) => fin.some(st => k.includes(st.kind));
  const bearing = anyBearing(s);
  const stocked = Object.values(s.farm?.ponds ?? {}).some(p => p.trout + p.crayfish > 0);
  return { id: 'self', title: 'Feed and power the compound', steps: [
    { label: '20 kW of solar', done: kw >= 20, detail: kw > 0 ? `${fmtKw(kw)} of 20 kW built` : 'a solar farm of 50 panels' },
    { label: 'Battery storage', done: kwh >= 40, detail: kwh > 0 ? `${Math.round(kwh)} kWh of 40 built` : 'a battery container beside the array' },
    { label: 'A heated greenhouse', done: has('greenhouse_heated'), detail: 'fresh greens all winter' },
    { label: 'An orchard bearing fruit', done: bearing, detail: has('orchard', 'orchard_grove', 'orchard_terraced') ? 'planted: the plums first, from the third year' : 'fruit trees take years' },
    { label: 'A stocked pond', done: stocked, detail: has('pond') ? 'dug: add trout or crayfish' : 'trout and crayfish' },
    { label: 'Barn and sheep barn', done: has('barn') && has('sheep_barn'), detail: 'a roof for the stock in winter' },
    { label: 'Workshop and equipment yard', done: has('workshop') && has('equipment_yard'), detail: 'tools last longer; a yard for the tractor' },
  ] };
}

/** Why a kit piece cannot be staked now (null = it can): the site, the bunker's entrance, the permit fee. */
export function buildOff(s: GameState, kind: string): string | null {
  const site = planProblem(s, kind);
  if (site) return site;
  { const dt = tierOfKind(kind); if (dt) { const g = wealthGate(dt, s.money); if (g) return g; } }
  if (logsNeverCome(s, kind)) return 'this lot is open ground with no pines or aspens to fell: the logs would never come (stake a cottage or a modular home)';
  // (regress160: a dry Plains lot offered a marina and a hydro plant as if a click could place them)
  if (isDock(kind) && !waterBody(s)) return 'no lake or wide river on this land to put a dock in';
  if (kind === 'micro_hydro' && !s.site.creek) return 'no creek runs through this land: a turbine needs falling water';
  if (kind === 'sugar_shack' && !hasMaples(s)) return 'no sugar maples in the woods here: the sap will not run';
  if (kind.startsWith('bunker_') && !BUNKER_ENTRANCES.includes(kind) && !bunkerKinds(s).some(st => BUNKER_ENTRANCES.includes(st.kind))) return 'needs a hatch or stairwell first: the way down';
  if (needsPermit(kind) && s.paper.permits && countyWorks(s) && s.money < permitFee(s, kind)) return `needs a ${usd(permitFee(s, kind))} county permit: you have ${usd(s.money)}`;
  return null;
}

export function buildAdvice(s: GameState, kind: string): BuildAdvice {
  const off = buildOff(s, kind);
  const sug = suggestions(s).find(x => x.kind === kind);
  const next = !off && !!sug;
  let note: string | null = null;
  if (next) note = `suggested: ${sug!.why}`;
  else if (!off && needsPermit(kind) && s.paper.permits && countyWorks(s)) note = `county permit ${usd(permitFee(s, kind))}, about ${pluralize(reviewDays(s, kind), 'day')}`;
  return { off, next, note };
}

/** Wall kinds that cannot be laid now, and why (null = fine). Soft hints (power, years) go in `perimeterNote`. */
export function perimeterOff(s: GameState, kind: PerimeterKind): string | null {
  if (kind === 'creek_bars' && !s.site.creek) return 'no creek runs through this land';
  { const t = terrainOff(s, kind); if (t) return t; }
  if (kind === 'escape_tunnel' && !bunkerKinds(s).length) return 'needs a bunker room first: the tunnel starts at its wall';
  return null;
}

export function perimeterNote(s: GameState, kind: PerimeterKind): string | null {
  if (kind === 'escape_tunnel') return 'opens only from inside';
  if (kind === 'electric_steel' && !fenceLive(s)) return 'needs power running, or it is only a steel wall';
  if (PERIMETER[kind].growYears) return `takes ${pluralize(PERIMETER[kind].growYears, 'year')} to grow into a wall`;
  const up = UPGRADE_NEXT[kind];
  const deck = canHostWalkway(kind) ? ' · takes a patrol walkway on top' : '';
  return up ? `upgrades to ${PERIMETER[up].name.toLowerCase()}${deck}` : deck ? deck.slice(3) : null;
}

// ── the Perimeter list by price ──

export interface PerimeterTier { id: string; title: string; hint: string; kinds: PerimeterKind[] }
const WALL_KINDS: readonly PerimeterKind[] = PERIMETER_ORDER.filter(k => k !== 'creek_bars');

/** Dollars per 100 m of a kind (shown per 100 ft with `perHundredFeet`) (the buyable materials; your own labor and logs cost nothing here). */
export function costPer100m(kind: PerimeterKind): number {
  const len = 100 / 6, bill = runBill(kind, len);
  return orderCost(Object.entries(bill).map(([material, qty]) => ({ material: material as MaterialId, qty: qty as number })).filter(l => MATERIALS[l.material].price !== null));
}

/** The Perimeter list in price tiers, cheapest first, with the upgrade chain hinted on each. */
export function perimeterTiers(): PerimeterTier[] {
  const cost = new Map(WALL_KINDS.map(k => [k, costPer100m(k)] as const));
  const cuts = [1000, 5000, 20000];
  const bucket = (k: PerimeterKind) => cuts.filter(c => cost.get(k)! >= c).length;
  const meta = [
    { id: 'cheap', title: 'Cheap in cash', hint: 'under $300 per 100 ft: hedges and your own labor' },
    { id: 'fence', title: 'Fences', hint: '$300 to $1,500 per 100 ft: they turn people around' },
    { id: 'hard', title: 'Hard walls', hint: '$1,500 to $6,000 per 100 ft: hard to climb or cut' },
    { id: 'premium', title: 'Premium', hint: 'over $6,000 per 100 ft' },
  ];
  const tiers: PerimeterTier[] = meta.map((m, i) => ({ ...m, kinds: WALL_KINDS.filter(k => bucket(k) === i).sort((a, b) => cost.get(a)! - cost.get(b)!) }));
  const bars: PerimeterTier = { id: 'creek', title: 'Creek', hint: 'bars where the creek crosses your line', kinds: ['creek_bars'] };
  return [...tiers.filter(t => t.kinds.length), bars];
}

/** The upgrade chain a kind sits in, from its first link: split rail → barbed wire → ... */
export function upgradeChain(kind: PerimeterKind): PerimeterKind[] {
  let start = kind;
  for (let guard = 0; guard < 20; guard++) {
    const prev = (Object.keys(UPGRADE_NEXT) as PerimeterKind[]).find(k => UPGRADE_NEXT[k] === start);
    if (!prev) break;
    start = prev;
  }
  const out: PerimeterKind[] = [start];
  for (let guard = 0; guard < 20; guard++) { const n = UPGRADE_NEXT[out[out.length - 1]]; if (!n) break; out.push(n); }
  return out;
}

/** The "spare parts running short" card, or null (sim/parts.ts). Exported for the test: the Next-step list shows only the top three. */
export function sparePartsCard(s: GameState): Suggestion | null {
  if (partsYears(s) < 0.3) return null;
  const o = partsOutlook(s, serviceRate(s));
  if (o.days === null || o.days >= 120) return null;
  return { id: 'spare_parts', kind: '', title: o.kits < 1 ? 'No spare parts for the machines' : 'Spare parts are running short',
    urgency: o.days < 30 ? 52 : 36,
    why: `${o.kits < 1 ? 'there is no service kit left' : `${Math.floor(o.kits)} service kit${Math.floor(o.kits) === 1 ? '' : 's'}, about ${pluralize(o.days, 'day')} at today's use`}, and every year the machines are older: they need service sooner. Send a team to the hardware stores and the interstate (Outside), or trade for kits`,
    acts: [] };
}


/**
 * Food, beds and medicine that stay short are stuck like a waiting project: after three days the card says "for N days", and it is
 * red and on top (sim/needsStuck.ts keeps the first day in the stalls table). A card that does not exist yet is made here.
 */
function escalateNeeds(s: GameState, out: Suggestion[]): void {
  const on = activeNeeds(s);
  const raise = (id: string, key: 'need:food' | 'need:beds' | 'need:meds', title: (d: number) => string, make: () => Suggestion) => {
    if (!on.includes(key)) return;
    const d = needDays(s, key);
    if (d < STALL_DAYS) return;   // (a young need keeps the card it already has; only a stuck one is raised)
    let c = out.find(x => x.id === id);
    if (!c) { c = make(); out.push(c); }
    c.title = title(d); c.tone = 'alarm'; c.urgency = Math.max(c.urgency, d >= ESCALATE_DAYS ? 99 : 97);
  };
  raise('stock_food', 'need:food', d => `Out of food for ${pluralize(d, 'day')}`, () => ({ id: 'stock_food', kind: '', title: 'No food stored: stock up', urgency: 70, why: `No food on hand for ${s.people.length}. Open the food shelf: a month of staples is the fastest fix.`, acts: [{ label: 'Open the food shelf', act: { type: 'shop', tab: 'food' } }] }));
  raise('beds', 'need:beds', d => `${pluralize(housingShortfall(s).outside, 'person', 'people')} without a bed for ${pluralize(d, 'day')}`, () => ({ id: 'beds', kind: homeAdvice(s)?.kind ?? 'cottage', why: `${housingShortfall(s).outside} of ${s.people.length} have no bed`, urgency: 80 }));
  if (on.includes('need:meds')) {
    const out0 = rxStatus(s).filter(x => x.days <= 0), d = needDays(s, 'need:meds'), names = joinNames(out0.map(x => x.p.first));
    const open = pharmacyOpen(s);
    out.push({ id: 'rx_out', kind: '', title: d >= STALL_DAYS ? `Out of medicine for ${pluralize(d, 'day')}: ${names}` : `${names} ${out0.length === 1 ? 'is' : 'are'} out of medicine`,
      urgency: d >= ESCALATE_DAYS ? 99 : d >= STALL_DAYS ? 97 : 72, ...(d >= STALL_DAYS ? { tone: 'alarm' as const } : {}),
      why: open ? `${names} ${out0.length === 1 ? 'has' : 'have'} no pills left, and the pharmacy is still open. Without them blood pressure, thyroid and asthma wear on a person, and insulin cannot wait.`
        : `${names} ${out0.length === 1 ? 'has' : 'have'} no pills left and the pharmacy is closed. Check the medical shelf for substitutes, or trade for some.`,
      acts: open ? [{ label: 'Fill prescriptions 90 days ahead', act: { type: 'rx' } }, { label: 'Medical shelf', act: { type: 'shop', tab: 'household' } }] : [{ label: 'Medical shelf', act: { type: 'shop', tab: 'household' } }] });
  }
}
