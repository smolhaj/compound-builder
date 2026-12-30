/**
 * Simulation step: advance the game clock and run the systems on a fixed
 * quarter-hour sub-step (deterministic regardless of frame rate or speed).
 * Systems mutate a draft; `step` returns a fresh state object.
 */
import { fastClone } from './fastClone';
import { tickRaidFires } from './raidFire';
import { topUp } from './godMode';
import { sharedHarvestDay } from './sharedHarvest';
import { hasBasement } from './housingStyles';
import { wildlifeDay, wildlifeNight } from './wildlife';
import { LIFESTYLE } from './site';
import { crewStep } from './crews';
import { guardDay } from './guards';
import { insiderDay } from './insider';
import { addWork, canGoOn, isFinished } from './construction';
import { addCarryWork, atTheRoad, deliverOrders } from './economy';
import { takeErrand } from './deliveryTrips';
import { noteGoalAges } from './goalAge';
import { CARD_NOTE_EVERY, hudReports, noteCard } from './cardAge';
import { whatToDo } from './whatToDo';
import { firstHour } from './firstHour';
import { autoOrderParts, stallsDay, wantedNow } from './stalls';
import { addFixWork, nextFix, siteJobsDay } from './improvements';
import { addDamageWork, nextDamage } from './raidDamage';
import { paperworkDay } from './paperwork';
import { foodNagDay, pruneSnoozes } from './nagSnooze';
import { rentalDay } from './shelterBridge';
import { estateDay } from './estate';
import { sinksDay } from './moneySinks';
import { wealthDay } from './lastResort';
import { addFellWork, nextFellJob } from './forestry';
import { burnFirewood, demandNow } from './heating';
import { upkeepDay } from './upkeep';
import { agingDay } from './aging';
import { wallTopsDay } from './wallTops';
import { armedResponseDay } from './armedResponse';
import { watchDay } from './watch';
import { roofEmergencyDay } from './roofSafety';
import { rainStormOn, snowedIn, weatherDay } from './weatherThreats';
import { fogLog } from './fogFx';
import { slumpDay } from './retaining';
import { hazardDay } from './terrainHazards';
import { aftermathDay } from './fireAftermath';
import { shelfDay } from './shelf';
import { bodyDay } from './body';
import { peopleDay } from './people';
import { lastOneDay } from './lastOne';
import { medicalDay } from './medical';
import { levelFor, practice } from './skills';
import { financeDay } from './finance';
import { armoryDay } from './armory';
import { armsDay } from './armsKeeping';
import { watchcraftDay } from './watchcraft';
import { wasteDay } from './wastePlan';
import { petsDay } from './pets';
import { catsDay, ailDay } from './catCare';
import { toolsDay } from './tools';
import { greenhouseDay, orchardDay } from './greenhouse';
import { pondDay } from './pond';
import { aquaDay } from './aquaponics';
import { freezeDayBoats } from './waterfront';
import { tunnelDay } from './tunnels';
import { cropsDay } from './crops';
import { beesDay } from './bees';
import { mapleDay } from './maple';
import { hayingDay } from './haying';
import { poultryDay } from './poultry';
import { cellarDay, crowdDay } from './storage';
import { vehiclesDay } from './vehicles';
import { plowDay } from './slope';
import { kinDay } from './kin';
import { newcomersDay } from './newcomers';
import { radioDay, radioSet } from './radio';
import { netDay } from './radioNet';
import { scoutDay } from './rumors';
import { sweepDay } from './recon';
import { waterDay } from './water';
import { purifyDay } from './purify';
import { addRunWork, nextRun } from './perimeter';
import { pickWork } from './priority';
import { autopilotDay } from './autopilot';
import { addFitWork, autoFit, balanceDay, nextFit, plant } from './utilities';
import { addHardenWork, nextHardenJob } from './hardening';
import { updateDisaster } from './disaster';
import { isSeasonStart, seasonReviewLine } from './newsPool';
import { reviewFacts } from './yearReview';
import { liveDay, workFactor } from './needs';
import { gateDay, neighborGossip, postureOf } from './encounters';
import { digDay } from './tunnelers';
import { winterDay } from './adaptive';
import { mutualAidDay } from './barter';
import { chainsDay } from './tradeChains';
import { ledgerDay } from './neighborLedger';
import { tradeDay } from './tradeDepth';
import { reliefDay } from './neighborRelief';
import { grudgeDay, successionDay } from './neighborGrudge';
import { arrivalCheck, hasCutscene, scheduleArrival } from './siege';
import { scheduleLead } from './roadLead';
import { passStep, postDay, roadDay } from './roadPassers';
import { prepLine, roadWarnStep } from './roadWarn';
import { scavengeDay } from './scavenge';
import { marketDay } from './market';
import { neighborLifeDay } from './neighborLife';
import { reputationDay } from './reputation';
import { zoningDay } from './zoning';
import { minesDay } from './battle';
import { legalDay } from './breakins';
import { prisonersDay } from './aftermath';
import { storyDay } from './raiderStory';
import { isAway, rescueDay } from './rescue';
import { commsDay } from './commsPlan';
import { hostileDue } from './recon';
import { stepDome, domeDay } from './dome/live';
import { linkDay } from './dome/links';
import { falloutDay, isNuclear, SHELTER_DAYS } from './nuclear';
import { fxApplyServiceMods, fxOnHit, fxOnWarning } from './disasterFx';
import { tallyDay, reportCard } from './report';
import { establishedDay, foundedDay } from './founded';
import { legacyDay } from './legacyDepth';
import { familyDay } from './familyChoices';
import { declareWipe, isWiped, wipeEnded } from './wipe';
import { lineageDay } from './lineage';
import { generationsDay } from './generations';
import { peaceDay } from './peaceProjects';
import { elderDay } from './elderYears';
import { legacyWorksDay } from './legacyWorks';
import { erasDay } from './eras';
import { landMarketDay } from './land';
import { landClosingDay } from './landDeals';
import { neighborSaleDay } from './neighborSale';
import { effectsDay } from './effects';
import { mulberry32 } from './rng';
import { weeklyDay } from './weekAsk';
import { log } from './economy';
import { calendarOf, dayIndex } from './state';
import { buildRate } from './family';
import { taskFor } from './schedule';
import { nightWork } from './blackout';
import { heatWorkRate } from './heatWork';
import { weatherWorkRate } from './dailyWeather';
import { weatherDepthDay } from './weatherDepth';
import { choresDay, choresStep, dailyTick, DUTY, DUTY_TASK, restFactor, tire, dutyWork, choreRate } from './daily';
import { fairDay, fairStep } from './countyFair';
import { gatheringStep, gatheringsDay } from './gatherings';
import { awayRates, caretakerWork, heatShare, presenceStep, weekenderDay, workDay, livingShare } from './weekender';
import './felt/goalLib';
import type { GameState, Structure } from './state';
import { ritualDay, ritualHour } from './rituals';
import { reading } from './readOnce';

/** Household running costs a day in peacetime (rural Mountain West, 2020s): the truck, insurance, phone and property tax for the household, plus groceries a head ($160 for a family of four). Stops once the stores and banks are gone. */
export const LIVING_BASE = 100, GROCERIES_PER_HEAD = 15;
export const LIVING_PER_DAY = LIVING_BASE + 4 * GROCERIES_PER_HEAD;
export const livingPerDay = (s: GameState) => LIVING_BASE + GROCERIES_PER_HEAD * s.personState.filter(ps => ps.needs.died == null).length;

/** Sub-step in days (15 game minutes). */
export const SUBSTEP = 0.25 / 24;

/** Structure the family works on next: the oldest one that can go on. */
export function nextBuildTarget(s: GameState): Structure | null {
  for (const st of s.structures) if (canGoOn(s, st)) return st;
  return null;
}

function subStep(s: GameState): void {
  deliverOrders(s);
  // animals walking past the motion lights at night (sim/wildlife.ts)
  for (const line of wildlifeNight(s)) log(s, line);
  // a raid rolled this morning reaches the gate at its hour of the night or day
  { const arrived = arrivalCheck(s); if (arrived) { log(s, `${arrived.title}.`); const pl = prepLine(s, arrived.id); if (pl) arrived.dossier.push(pl); } }
  // the road: a held visitor comes into view; the day's passers-by come abreast of the gate (sim/roadWarn.ts, sim/roadPassers.ts)
  roadWarnStep(s);
  passStep(s);
  const h = (s.clock.ticks * 0.25 + 6) % 24;   // exact: the tick count is an integer (hourOf(t) can land a hair under the hour)
  const { target, run } = pickWork(s, { building: () => nextBuildTarget(s), line: () => nextRun(s) });
  const fit = target || run ? null : nextFit(s);
  const harden = target || run || fit ? null : nextHardenJob(s);
  const fix = target || run || fit || harden ? null : nextFix(s);
  const dmg = target || run || fit || harden || fix ? null : nextDamage(s);
  // deliveries at the road come in before anything else gets built
  // (carrying comes first only while something waits on what is at the road, or there is nothing else to build: a pile of
  // spare lumber must not hold up the outhouse that only needs a little stone, QA early playtest)
  const wanted = s.roadside?.length > 0 ? wantedNow(s) : undefined;
  const carry = s.roadside?.length > 0 && ([...(wanted ?? [])].some(m => atTheRoad(s, m)) || (!target && !run && !fit && !harden && !fix && !dmg));
  const job = nextFellJob(s);
  // with both building and felling to do, the family splits: every other person to the woods
  // the weekender (sim/weekender.ts): the family drives up Friday night and back Sunday afternoon; relatives and anyone taken in stay
  const wk = s.weekend, split = wk?.mode === 'split';
  if (split) for (const line of presenceStep(s)) log(s, line);
  const weekday = split ? workDay(s.clock.startDoy, dayIndex(s.clock.t)) : dayIndex(s.clock.t) % 7 < 5;
  const canBuild = carry || target !== null || run !== null || fit !== null || harden !== null || fix !== null || dmg !== null;
  // daily life (sim/daily.ts): the roster, refilled each day on Auto (and when the threat changes, checked hourly)
  // (fatigue and chores are counted once a game hour; building work every sub-step)
  const tk = dailyTick(s, { build: canBuild, fell: job !== null }), rates = tk.rates, hrs = SUBSTEP * 24, hourly = s.clock.ticks % 4 === 0;
  const party = gatheringStep(s);
  if (s.fair?.out) for (const line of fairStep(s)) log(s, line);
  // fires a raid set grow, spread and are fought by the hour (sim/raidFire.ts)
  if (hourly && s.raidFires?.length) for (const l of tickRaidFires(s)) log(s, l);
  // family rituals (sim/rituals.ts): the calm, and credit for the hour that just ended (the tasks are still last hour's)
  if (hourly) ritualHour(s, h);
  s.people.forEach((p, i) => {
    const ps = s.personState.find(x => x.id === p.id)!;
    if (ps.needs.died != null) { ps.task = 'gone'; ps.target = null; return; }
    // gone after a taken child: off the place until they're back
    if (isAway(s, p.id)) { ps.task = 'away'; ps.target = null; return; }
    // in town: at the town house, at the job (paid by the hour), or on the road home
    if (split && !wk!.here && wk!.travelers.includes(p.id)) {
      const atWork = !!ps.employed && !!p.job && !p.kid && weekday && h >= 7 && h < 16 && !wk!.stranded && !snowedIn(s);
      ps.task = atWork ? 'job' : 'town'; ps.target = null;
      if (hourly) tire(ps, 'leisure', h, 1);
      if (atWork) s.money += p.job!.wage / 8 * SUBSTEP * 24;
      return;
    }
    const duty = tk.duties[i];
    // between the hour marks nothing changes for someone already on a plain duty (building and felling are worked every sub-step)
    if (!hourly && !party && duty !== 'build' && duty !== 'wood' && ps.task === DUTY_TASK[duty]) return;
    // the first two weeks after the strikes: everyone in the shelter
    if (isNuclear(s) && s.clock.t < s.disaster.hitAt + SHELTER_DAYS) { ps.task = duty === 'sleep' ? 'sleep' : 'shelter'; ps.target = null; if (hourly) tire(ps, duty === 'sleep' ? 'sleep' : 'leisure', h, 1); return; }
    // a gathering: everyone not on watch comes (the little ones until nine)
    if (party && duty !== 'watch' && (duty !== 'sleep' || (h >= 17 && h < (p.kid && p.age < 12 ? 21 : 23)))) { ps.task = 'party'; ps.target = null; if (hourly) tire(ps, 'leisure', h, 1); return; }
    // the day job: weekdays in town during work hours, paid by the hour
    if (DUTY[duty].work && duty !== 'watch' && h >= 7 && h < 16 && weekday && ps.employed && p.job && !snowedIn(s)) {
      ps.task = 'job'; ps.target = null; if (hourly) tire(ps, 'kitchen', h, 1);
      s.money += p.job.wage / 8 * SUBSTEP * 24;
      return;
    }
    if (hourly) tire(ps, duty, h, 1);
    if (duty === 'build' || (duty === 'wood' && job !== null && (rates.woodpile <= 0 || i % 2 === 0))) {
      // hours the family owes a run to town (sim/deliveryTrips.ts) come off the work as it is done
      const away = hrs > 0 ? takeErrand(s, hrs) / hrs : 0;
      const rate = buildRate(p) * workFactor(ps.needs) * restFactor(ps) * nightWork(s, h) * heatWorkRate(s, duty) * weatherWorkRate(s, duty, h) * (1 - away);
      const task = duty === 'wood' ? 'forestry' : taskFor('work', canBuild, job !== null, i % 2 === 1);
      ps.task = task;
      ps.target = task === 'build' && !carry ? (target?.id ?? run?.id ?? fit?.building ?? harden?.building ?? fix?.st.id ?? null) : task === 'forestry' && job ? job.id : null;
      // the hours are practice: building and felling are carpentry, wiring is electrical work, pipes and pumps mechanics (sim/skills.ts)
      // (once an hour: a whole hour's worth at the hour mark)
      if (hourly) {
        if (task === 'build' && fit) {
          const wire = fit.kind === 'wire', skill = wire ? 'electrical' : 'mechanic';
          practice(s, p.id, skill, 1);
          if (wire) practice(s, p.id, 'mechanic', 0.3);
        } else practice(s, p.id, 'builder', task === 'forestry' ? 0.6 : task === 'build' && carry ? 0.2 : 1);
      }
      if (task === 'build' && carry) addCarryWork(s, hrs * rate, wanted);
      else if (task === 'build' && target) addWork(s, target, hrs * rate, true);
      else if (task === 'build' && run) addRunWork(s, run, hrs * rate);
      else if (task === 'build' && fit) addFitWork(s, fit, hrs, fit.kind === 'wire' ? Math.max(p.skills.mechanic, levelFor(s, p, 'electrical')) : p.skills.mechanic);
      else if (task === 'build' && harden) addHardenWork(s, harden, hrs * rate);
      else if (task === 'build' && fix) addFixWork(s, fix.st, fix.f, hrs * rate);
      else if (task === 'build' && dmg) addDamageWork(s, dmg, hrs * rate);
      else if (task === 'forestry' && job) addFellWork(s, job, hrs * rate);
      return;
    }
    ps.task = DUTY_TASK[duty];
    ps.target = null;
    if (hourly) dutyWork(s, p, ps, duty, choreRate(p) * workFactor(ps.needs) * restFactor(ps) * nightWork(s, h) * heatWorkRate(s, duty) * weatherWorkRate(s, duty, h) * (1 - (DUTY[duty].work && duty !== 'watch' ? takeErrand(s, 1) : 0)), h);
  });
  if (hourly) choresStep(s, 1 / 24, split ? awayRates(s, rates) : rates);
  if (split && hourly && h === 10) caretakerWork(s, rates);
  // (broke: the bills stop at nothing; food stamps and the food bank keep the table going)
  if (s.disaster.tracks.banks > 0.5 && s.disaster.tracks.stores > 0.5 && s.money > 0) s.money -= livingPerDay(s) * livingShare(s) * SUBSTEP;
  // investment income comes in while the banks work
  if (s.disaster.tracks.banks > 0.5) s.money += (s.startFunds ? s.startFunds.passive : LIFESTYLE[s.lifestyle].passive) / 365 * SUBSTEP;
  crewStep(s, SUBSTEP);
  burnFirewood(s, SUBSTEP * (split ? heatShare(s) : 1));
  for (const line of stepDome(s, SUBSTEP)) log(s, line);   // the dome's air and climate gauges (sim/dome/live.ts)
  // the collapse clock, once a day: warning signs, the hit, the outside world's services
  if (dayIndex(s.clock.t) !== s.disaster.day) {
    const before = s.disaster.phase;
    const dayStartCard = s.gate.pending?.id ?? null;
    for (const line of updateDisaster(s.disaster, s.clock.t, s.seed, { region: s.site.region, doy: calendarOf(s.clock).doy })) log(s, line);
    fxApplyServiceMods(s);   // the kind's multipliers on the eight tracks (sim/disasters/<kind>.ts)
    if (before !== 'warning' && s.disaster.phase === 'warning') for (const line of fxOnWarning(s)) log(s, line);
    for (const line of familyDay(s)) log(s, line);   // an apprentice year: the day's lesson, and home from a season away the day the world turns (sim/familyChoices.ts)
    // two homes: the town house's bills, the caretaker, an empty place's troubles, the move-in card, the hit while away
    for (const line of weekenderDay(s, before)) log(s, line);
    // the start of a season: a line of "years in review" in the log
    { const sea = isSeasonStart(calendarOf(s.clock).doy); if (sea) log(s, seasonReviewLine(reviewFacts(s, sea))); }
    if (s.disaster.phase === 'warning') {
      const gossip = neighborGossip(s, mulberry32(s.seed * 17 + dayIndex(s.clock.t)));
      if (gossip) { s.disaster.news.push({ t: s.clock.t, text: gossip, tone: 1 }); log(s, gossip); }
    }
    landMarketDay(s, dayIndex(s.clock.t));
    landClosingDay(s);
    for (const line of neighborSaleDay(s)) log(s, line);   // a struggling neighbor offers to sell their place: one card (sim/neighborSale.ts)
    siteJobsDay(s);
    for (const line of paperworkDay(s)) log(s, line);
    rentalDay(s);
    pruneSnoozes(s);
    foodNagDay(s);
    estateDay(s);
    for (const line of wealthDay(s)) log(s, line);   // idle-cash carrying cost, guard overhead, freight arriving (sim/lastResort.ts)
    agingDay(s);   // wear, warnings, failures, the spring walk-around, the heir's lessons (sim/aging.ts; Standard only)
    sinksDay(s);   // the season's repair bill and the fall toll (writes its own log lines)
    for (const line of shelfDay(s)) log(s, line);
    // the goals and the card, one reading of the place for both (sim/readOnce.ts): the two only write how long each row has led (`stalls`, keys of their own that no readout reads)
    reading(s, () => {
      noteGoalAges(s, firstHour(s));
      if (dayIndex(s.clock.t) % CARD_NOTE_EVERY === 0 && s.people.length && !hudReports(s)) { const w = whatToDo(s); noteCard(s, w.rows, w.offered ?? []); }   // how long each calm row has sat on the card (sim/cardAge.ts; the card on screen reports its own)
    });
    for (const line of [...stallsDay(s), ...autoOrderParts(s)]) { log(s, line); s.disaster.news.push({ t: s.clock.t, text: line, tone: 2 }); }   // a project stuck for want of materials we could buy (sim/stalls.ts)
    for (const line of financeDay(s)) log(s, line);
    for (const line of armoryDay(s)) log(s, line);
    for (const line of armsDay(s)) log(s, line);
    for (const line of watchcraftDay(s)) log(s, line);
    for (const line of wasteDay(s)) log(s, line);   // the toilet and trash plan when the pipes or the county stop (sim/wastePlan.ts)
    for (const line of petsDay(s)) log(s, line);
    for (const line of catsDay(s)) log(s, line);
    ailDay(s);
    for (const line of toolsDay(s)) log(s, line);
    for (const line of vehiclesDay(s)) log(s, line);
    for (const line of plowDay(s)) log(s, line);   // the blade goes out after a heavy snow: fuel and wear from the truck that carries it (sim/plowing.ts)
    for (const line of radioDay(s)) log(s, line);
    for (const line of netDay(s, radioSet(s) === 'ham')) log(s, line);
    for (const line of guardDay(s)) log(s, line);
    for (const line of insiderDay(s)) log(s, line);
    for (const line of scoutDay(s)) log(s, line);
    for (const line of sweepDay(s)) log(s, line);
    // (the stove is going unless the woodpile is bare: burnFirewood leaves `burned` at 1 then)
    for (const line of upkeepDay(s, demandNow(s), s.heat.burned < 1)) log(s, line);
    for (const line of wallTopsDay(s)) log(s, line);
    for (const line of armedResponseDay(s)) log(s, line);
    for (const line of watchDay(s)) log(s, line);
    for (const line of mutualAidDay(s)) log(s, line);
    for (const line of chainsDay(s)) log(s, line);   // standing trade routes (sim/tradeChains.ts; nothing with no routes)
    for (const line of tradeDay(s)) log(s, line);   // price shocks from events and rumors that may be wrong (sim/tradeDepth.ts; Standard only)
    for (const line of reliefDay(s)) log(s, line);   // neighbors answer a bad raid or a burned barn (sim/neighborRelief.ts)
    for (const line of successionDay(s)) log(s, line);   // the head of the family died: favors and debts halve (sim/neighborGrudge.ts)
    for (const line of ledgerDay(s)) log(s, line);   // who owes whom fades, cools and is talked about (sim/neighborLedger.ts)    for (const line of grudgeDay(s, () => postureOf(s).detection)) log(s, line);   // a large old debt turns a household bitter, slowly (sim/neighborGrudge.ts)
    for (const line of grudgeDay(s, () => postureOf(s).detection)) log(s, line);   // a large old debt turns a household bitter, slowly (sim/neighborGrudge.ts)
    // the world around the place: the neighbors' lives, the market, scavenging runs coming home
    for (const line of neighborLifeDay(s)) log(s, line);
    // monthly, thirty days a step: the look costs a posture pass (sim/reputation.ts)
    if (dayIndex(s.clock.t) % 30 === 0) for (const line of reputationDay(s, () => (s.perimeter.length ? postureOf(s) : { fortress: 0 }), 30)   /* no wall laid: no fortress look, and no posture pass to learn it */) log(s, line);
    if (dayIndex(s.clock.t) % 30 === 15) for (const line of zoningDay(s, 30)) log(s, line);   // the county code and the covenants cool or warm the neighbors (sim/zoning.ts)
    for (const line of sharedHarvestDay(s)) log(s, line);
    for (const line of marketDay(s)) log(s, line);
    for (const line of scavengeDay(s)) log(s, line);
    for (const line of minesDay(s)) log(s, line);
    for (const line of legalDay(s)) log(s, line);
    prisonersDay(s);   // (it logs its own lines)
    storyDay(s);   // the raider with a story comes back (sim/raiderStory.ts; it logs its own lines)
    for (const line of weatherDay(s)) log(s, line);
    for (const line of weatherDepthDay(s)) log(s, line);   // ordinary weather: the outlook, frost nights, dry spells, mud (sim/weatherDepth.ts; Standard only)
    for (const line of roofEmergencyDay(s)) log(s, line);   // a roofless home with nobody under a roof: the family hires the re-roof itself (sim/roofSafety.ts)
    for (const line of fogLog(s)) log(s, line);   // valley fog and cloud: this morning, and the forecast for the next (sim/fog.ts)
    for (const line of slumpDay(s, rainStormOn(s))) log(s, line);   // a tall retaining wall with no drainage behind it can let go (sim/retaining.ts)
    aftermathDay(s);   // the fire aftermath: the claim pays, the smoke, the rent (Standard only; sim/fireAftermath.ts)
    for (const line of hazardDay(s)) log(s, line);   // slow terrain hazards by region and lot (Standard only; sim/terrainHazards.ts)
    for (const line of winterDay(s, dayIndex(s.clock.t))) log(s, line);   // (Hardcore) the first hard winter
    for (const line of digDay(s)) log(s, line);
    for (const line of wildlifeDay(s, s.structures.some(st => (st.kind === 'root_cellar' || hasBasement(st.kind)) && isFinished(st) && s.utilities.lit.includes(st.id)))) log(s, line);
    // the self-sufficient interior: greenhouse heat, orchard pruning and pests, the pond's fish (sim/greenhouse.ts, sim/pond.ts)
    for (const line of greenhouseDay(s)) log(s, line);
    for (const line of orchardDay(s, s.daily?.chores.levels.orchard ?? 0)) log(s, line);
    for (const line of pondDay(s)) log(s, line);
    for (const line of aquaDay(s)) log(s, line);
    for (const line of freezeDayBoats(s, mulberry32(s.seed * 211 + dayIndex(s.clock.t))(), s.daily?.chores.levels.plant ?? 0)) log(s, line);
    for (const line of tunnelDay(s)) log(s, line);
    // the fields and the soil: sowing, the seed store, the season's close; the cellar bins and the crowded shelves (sim/crops.ts, sim/storage.ts)
    for (const line of cropsDay(s)) log(s, line);
    for (const line of beesDay(s)) log(s, line);
    for (const line of mapleDay(s)) log(s, line);
    for (const line of hayingDay(s)) log(s, line);
    for (const line of poultryDay(s)) log(s, line);
    for (const line of cellarDay(s)) log(s, line);
    for (const line of crowdDay(s)) log(s, line);
    roadDay(s);
    postDay(s);
    const e = gateDay(s);
    for (const line of kinDay(s)) log(s, line);
    for (const line of newcomersDay(s)) log(s, line);   // neighbors and strangers who joined; neighbors asking for shelter (after the gate: a card waits its turn)
    // a raid has an hour of arrival (a gang at 2:15 AM); it waits for it and the game runs on until then
    if (e && !(hasCutscene(e) && scheduleArrival(s, e)) && !scheduleLead(s, e)) log(s, `${e.title}.`);
    // kin, a neighbor asking to stay and the rest that set a card themselves walk up the road too
    if (!e && s.gate.pending && s.gate.pending.id !== dayStartCard) scheduleLead(s, s.gate.pending);
    for (const line of commsDay(s, hostileDue(s, dayIndex(s.clock.t)))) log(s, line);   // the family plan calls in anyone out on foot (sim/commsPlan.ts)
    rescueDay(s);   // the taken: their fate, leads, word from the crew, a rescue out (logs its own lines)
    if (before !== 'impact' && s.disaster.phase === 'impact') for (const line of fxOnHit(s)) log(s, line);   // (nuclear's strike lives in sim/disasters/nuclear.ts)
    for (const line of falloutDay(s)) log(s, line);
    for (const line of domeDay(s)) log(s, line);
    linkDay(s);
    for (const line of effectsDay(s)) log(s, line);
    for (const line of weeklyDay(s)) log(s, line);   // the week's ask and the chore deadlines (sim/weekAsk.ts)
    for (const line of choresDay(s, mulberry32(s.seed * 6151 + dayIndex(s.clock.t) * 3))) log(s, line);
    for (const line of autopilotDay(s)) log(s, line);   // standing orders: restock, seed, repairs, a hired hand (sim/autopilot.ts)
    for (const line of gatheringsDay(s)) log(s, line);
    for (const line of fairDay(s)) log(s, line);   // the county fair: the notice in late August, the day itself (sim/countyFair.ts)
    if (before !== 'impact' && s.disaster.phase === 'impact') {
      for (const ps of s.personState) if (ps.employed) {
        ps.employed = false; ps.laidOff = true;
        const p = s.people.find(x => x.id === ps.id);
        if (p?.job) log(s, `${p.first}'s job is gone: nobody is going to work now.`);
      }
    }
  }
  topUp(s);   // God Mode: unlimited money (sim/godMode.ts)
  // once a day (at midnight): balance water and power
  const day = dayIndex(s.clock.t);
  if (day !== s.utilities.lastDay && h < 0.3) {
    const x = Math.sin(day * 78.233 + s.seed) * 43758.5453;
    for (const line of autoFit(s, plant(s))) log(s, line);
    balanceDay(s, plant(s), x - Math.floor(x));
    const y = Math.sin(day * 12.9898 + s.seed * 3.1) * 43758.5453;
    for (const line of purifyDay(s)) log(s, line);
    for (const line of waterDay(s)) log(s, line);
    s.food = liveDay(s, y - Math.floor(y));
    for (const line of bodyDay(s)) log(s, line);
    for (const line of medicalDay(s)) log(s, line);
    for (const line of ritualDay(s)) log(s, line);
    for (const line of peopleDay(s)) log(s, line);
    for (const line of lastOneDay(s)) log(s, line);
    const end = tallyDay(s);
    if (end && end.kind !== 'wipe') log(s, end.kind === 'recovered' ? 'The outside world is coming back.' : end.kind === 'new_normal' ? 'The outside world has come back as far as it will.' : 'A full year the place has fed itself.');
    for (const line of lineageDay(s)) log(s, line);
    for (const line of generationsDay(s)) log(s, line);
    for (const line of peaceDay(s)) log(s, line);
    for (const line of elderDay(s)) log(s, line);
    for (const line of legacyWorksDay(s)) log(s, line);
    for (const line of erasDay(s)) log(s, line);
    { const est = establishedDay(s); if (est) log(s, est); }
    for (const line of legacyDay(s)) log(s, line);
    if (foundedDay(s, reportCard)) log(s, 'The place is founded: two generations, twenty years, and it feeds itself.');
  }
}

/** Advance `days` of game time. Returns a new state (the input is not mutated). */
/** A fitting whose building is gone (blast, fire, collapse, an upgrade's old tier) goes with it. */
function dropOrphanFittings(s: GameState): void {
  const f = s.utilities.fittings;
  if (!f.length) return;
  const ids = new Set(s.structures.map(x => x.id));
  if (f.some(x => !ids.has(x.building))) s.utilities.fittings = f.filter(x => ids.has(x.building));
}

export function step(state: GameState, days: number): GameState {
  if (days <= 0) return state;
  // nobody alive on the property: the run is over and the clock does not move (sim/wipe.ts). A state that had its last person die outside a step (a load, a test) is ended here.
  if (wipeEnded(state)) return state;
  if (isWiped(state)) { const w = structuredClone(state); declareWipe(w); dropOrphanFittings(w); return w; }
  // whole sub-steps on an integer counter, so chopping time up differently gives the same result
  const end = state.clock.t + days;
  const target = Math.floor(end / SUBSTEP + 1e-6);
  // the common frame (a render frame is far shorter than a sub-step): no sub-step runs, only the clock moves, so
  // share the rest of the state instead of deep-copying all of it sixty times a second
  if (state.clock.ticks >= target) return { ...state, clock: { ...state.clock, t: end } };
  const s: GameState = fastClone(state);   // plain save-shaped data: about half the cost of structuredClone (sim/fastClone.ts; scripts/stepDeterminism.test.ts checks the hazards and the hash)
  while (s.clock.ticks < target) {
    s.clock.ticks++;
    s.clock.t = s.clock.ticks * SUBSTEP;
    subStep(s);
    // a structure lost this tick (blast, fire, collapse) takes its wiring and plumbing with it, so no fitting points at nothing
    if (s.clock.ticks % 4 === 0) dropOrphanFittings(s);
    // the last person on the place died in this sub-step: end it now, on this tick, and stop the clock here
    declareWipe(s);
    if (wipeEnded(s)) { dropOrphanFittings(s); return s; }
    // a raid has reached the gate: stop on the very quarter-hour (the cutscene reads the hour off the clock)
    if (hasCutscene(s.gate.pending) && !hasCutscene(state.gate.pending)) { dropOrphanFittings(s); return s; }
  }
  s.clock.t = end;
  return s;
}
