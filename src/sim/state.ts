/**
 * GameState — everything the simulation owns and the save file stores.
 * Plain JSON (no classes, no Maps) so it saves / loads / migrates as is.
 * Bump SAVE_VERSION and add a migration in save/migrations.ts whenever a
 * field changes (CLAUDE.md rule 5).
 */
import type { PhotoMeta } from './photos';
import type { WaterCare } from './waterTreat';
import { foundLineage, newLineage, type Lineage } from './lineage';
import type { RadioState } from './radio';
import { emptyStock, type Stock, type MaterialId } from './materials';
import { generateFamily, type Person } from './family';
import type { StageId } from './blueprints';
import type { PerimeterRun } from './perimeter';
import { emptyUtilities, type Utilities } from './utilities';

import type { HardenId, HardenJob, Tier } from './hardening';
import { newLand, type LandState } from './land';
import { CLASSIC, type Lifestyle, type Site } from './site';
import { startFunds, type StartFunds } from './startFunds';
import { REGIONS } from './regions';
import type { Crew } from './crews';
import { newGuards, type Guards } from './guards';
import { improvementStructures, type Fix, type SiteJobs } from './improvements';
import { newPaper, type Paper } from './paperwork';
import { startCash } from './landCash';
import { newUpkeep, type Upkeep } from './upkeep';
import { newShelf, type Shelf } from './shelf';
import { pantryFromAggregates, type FoodItemId, type Pantry } from './pantry';
import { conditionsFor, newBody, type Body } from './body';
import { newFin, type Fin } from './finance';
import { newArmory, type Armory } from './armory';
import { newWild, type Wild } from './wildfood';
import { newWildlife, type Wildlife } from './wildlife';
import type { Livestock } from './livestock';
import type { Farm } from './farm';
import type { Vehicle } from './vehicles';
import { emptyStats, type Ending, type RunStats } from './report';
import { generateNeighbors, newGate, type GateState, type Neighbor } from './encounters';
import { freshNeeds, type FoodReport, type Needs } from './needs';
import type { WeatherState } from './weatherThreats';
import { DIFFICULTY } from './difficulty';
import { newDisaster, type Difficulty, type DisasterKind, type Mode, type PeaceLength, type DisasterState } from './disaster';
import type { LightsState } from './lights';
import type { Learning } from './skills';
import type { MindState } from './mind';
import type { Medical } from './medical';
import type { QuartersState } from './quarters';
import type { Evenings } from './evenings';
import type { Courses } from './courses';
import { starterKit, type ToolKit } from './tools';
import { richFunds } from './richStart';
import { applyArchetype, archetypeCash, archetypeFunds } from './archetype';
export const SAVE_VERSION = 166;
import type { BlackMarket } from './blackMarket';
import { newRescue, type RescueState } from './rescue';
import { newBreakins, type Breakins } from './breakins';
import { newScavenge, type ScavengeState } from './scavenge';
import { newMarketState, type MarketState } from './tradeGoods';
import { newLocals, type LocalsState } from './neighborLife';
import { newDigs, type DigState } from './tunnelers';
import type { Dog, PetLife } from './pets';
import { newDaily, type Daily } from './daily';
import { linkKin, newKin, type Kin } from './kin';
import type { Loss } from './grief';
import { newPaths, type PathsState } from './paths';
import { newNewcomers, type NewcomerState } from './newcomers';
import { newJoiners, type JoinerState } from './joinerHome';
import { newWeekend, type TownPlan, type Weekend } from './weekender';
import { giveFirstAidKit } from './medicalDepth';

/** What the family packs to sleep in: a bag each and, past the wall tent's four, a dome tent for the rest (sim/housing.ts). */
export const startingBedding = (n: number): { sleeping_bag: number; tent: number } => ({ sleeping_bag: n, tent: Math.max(0, Math.ceil((n - 4) / 3)) });

/** Starting savings (GDS §1 peacetime money constraint). */
export const STARTING_MONEY = 30000;

/** Ricks of firewood brought along (a couple of weeks of spring nights). */
export const STARTING_FIREWOOD = 2;

/** A delivery dropped at the road, and the person-hours to carry it in. */
export interface Roadside { lines: OrderLine[]; hours: number; done: number }

/** The bridge on the way in (sim/roadFx.ts): brought down on purpose, and the day its rebuilding is done (null: none under way). */
export interface RoadBridgeState { down: boolean; due: number | null }

export type Speed = 0 | 1 | 2 | 3 | 4;
/** Real seconds per in-game day at each speed (docs/DECISIONS.md: 1× = 60 s … 1.5 s). */
export const SECONDS_PER_DAY: Record<Exclude<Speed, 0>, number> = { 1: 60, 2: 20, 3: 6, 4: 1.5 };

export interface Clock {
  /** Days since the start of the game (fractional; 0 = start, 06:00 on the start date). */
  t: number;
  /** Quarter-hour sub-steps already simulated (integer; the systems run on these). */
  ticks: number;
  /** Day of the year the game started on (1–365). */
  startDoy: number;
  startYear: number;
  speed: Speed;
}

/**
 * One line of an order. A named food (`food`, sim/pantry.ts) is `n` real
 * units (bags, buckets, cases); its `material` is the food category and
 * `qty` the same food in that category's units, so everything that counts
 * stock by material keeps working.
 */
export interface OrderLine { material: MaterialId; qty: number; food?: FoodItemId; n?: number }

export interface Order {
  id: string;
  lines: OrderLine[];
  cost: number;
  /** Game time placed / due (days). */
  placedAt: number;
  dueAt: number;
  status: 'ordered' | 'delivered';
  /** The truck was already held at a roadblock once (sim/roadPost.ts `truckHold`; save v94). */
  held?: boolean;
  /** The family fetches this one from town (sim/deliveryTrips.ts): no delivery fee, a run to town at `dueAt`. Optional; absent: a truck delivery. */
  fetch?: boolean;
}

export interface Structure {
  id: string;
  kind: string;
  x: number;
  z: number;
  rot: number;
  /** Index of the stage being worked (stages.length = finished). */
  stage: number;
  /** Person-hours done on the current stage. */
  done: number;
  /** Materials for the current stage taken from the stockpile. */
  supplied: boolean;
  /** Game time it was finished (days), or null. */
  finishedAt: number | null;
  /** Bunker hardening fitted (tier per upgrade; absent = none). */
  hardening?: Partial<Record<HardenId, Tier>>;
  /** Came with the land (sim/improvements.ts); `unplaced` until the world finds it a spot. */
  pre?: boolean;
  unplaced?: boolean;
  /** Repairs it needs (old roof, wiring, plumbing, septic field). */
  fixes?: Fix[];
  /** A tunnel's poly was last put on at this time (sim/tunnels.ts; the build time if never re-covered). */
  filmAt?: number;
  /** County permit (sim/paperwork.ts): under review, approved, built without one, or stopped by the inspector; when review / the stop ends. */
  permit?: 'review' | 'ok' | 'none' | 'stopped';
  /** The earthwork paid for a graded dome pad (sim/dome/grading.ts): cubic yards cut and filled, retaining wall face in square feet, and what it cost. */
  /** A bunker piece standing inside a dome's skirt ring (sim/dome/bunker.ts): which dome, whether it was staked with the dome's crater open, and the deep footing it pays for (optional, so no save bump). */
  underDome?: import('./dome/bunker').UnderDome;
  /** A dome staked over a bunker that was already there: the deep footing its foundation pays for (cu yd of concrete; optional, so no save bump). */
  domeFoot?: { ft: number; yd: number; goods?: Record<string, number>; usd?: number };
  /** A dome's vehicle sally port: the angle on the shell (radians from +z toward +x) it was staked at, facing the approach road (sim/dome/vehiclePort.ts; optional, so no save bump; absent: the free angle nearest the east). */
  portAngle?: number;
  siteWork?: { cutCy: number; fillCy: number; wallSf: number; usd: number };
  permitAt?: number;
  /** The permit was rushed (sim/shelterBridge.ts): paid through the expedite desk, or the runner was caught and the review started over (optional; save v101). */
  rushed?: 'ok' | 'caught';
  /** The look of its walls and roof (sim/finishes.ts: a finish is only a look; optional, so no save bump). */
  finish?: import('./finishes').Finish;
  /** Furnishing sets the family put into this home (sim/furnishSets.ts; optional, so no save bump). */
  furnish?: Array<import('./furnishSets').FurnishSet>;
  /** A fire, storm or looters took its roof off after it stood: the guidance suggests re-roofing it until it is finished again (optional, so no save bump). */
  roofLost?: boolean;
  /** The game time the roof came off (sim/roofSafety.ts: the family hires a crew on its own a day after, if nobody has; optional, so no save bump). */
  roofLostAt?: number;
  /** The snow took only the roof; the walls and the rooms came through, so putting a roof back finishes the home again (sim/weatherThreats.ts, construction.ts; optional, so no save bump). */
  kept?: boolean;
  /** It stood finished once and was knocked back (a storm, a fire): finishing it again is a rebuild, one line in the chronicle (absent on older saves). */
  lost?: boolean;
  /** An upgrade of this finished structure (sim/towers.ts): the old tier keeps working until this one is done, then goes (half its materials back). */
  replaces?: string;
  /** Towers: how far the ground at the site stands above the land around it (world units, ≥ 0; sim/towers.ts `stampHighGround`). */
  high?: number;
  /** Gatehouse garage (sim/garage.ts): the vehicle id in each parking slot (null = free). */
  parked?: Array<string | null>;
  /** Rise over run across its footprint when it was staked, on a lot with relief (sim/slope.ts): the pad takes longer and the foundation more stone. Absent: level. */
  grade?: number;
  /** Housing styles (sim/housingStyles.ts): how local the walls' material is where it was staked (stone gathered off the land, hauled in, a wet climate for earth walls); absent: the plain bill. Optional, so no save bump. */
  mat?: 'local' | 'hauled' | 'wet';
  /** Day a tall retaining wall behind its pad let go in a storm or the thaw (sim/retaining.ts); cleared when the family has restacked it (optional, so no save bump). */
  slumpedAt?: number;
  /** Joiners (sim/joinerHome.ts): a home staked or parked for people who came to live here. `spotted: false`: the sim picked the spot; the world re-checks it against the terrain once. */
  joiner?: { ids: string[]; kind: 'bed' | 'rig' | 'modular' | 'own_build' | 'player_build' | 'tent'; spotted: boolean };
  /** A travel trailer or RV that belongs to its owners and drives off with them. */
  rig?: { owners: string[]; kind: 'travel_trailer' | 'rv_camper'; since: number };
}

export type TaskKind = 'idle' | 'build' | 'forestry' | 'sleep' | 'chores' | 'school' | 'leisure' | 'job' | 'gone' | 'shelter' | 'away'
  // the weekender (sim/weekender.ts): at the town house, or at work in town, while the family is not on the place
  | 'town'
  // daily life (sim/daily.ts): the duty on the roster, and a gathering
  | 'garden' | 'fields' | 'livestock' | 'pets' | 'cleaning' | 'wood' | 'water' | 'kitchen' | 'laundry' | 'repairs' | 'hunt' | 'medic' | 'teach' | 'radio' | 'watch' | 'meal' | 'party' | 'study' | 'drill';

export interface PersonState {
  id: string;
  task: TaskKind;
  /** Structure id when building, felling job id when in the woods. */
  target: string | null;
  /** Still going to the day job (adults; ends when the disaster hits, or when they quit). */
  employed?: boolean;
  /** Lost the job when it hit (gets it back if the town comes back). */
  laidOff?: boolean;
  /** Health, morale, hunger, dose, wounds. */
  needs: Needs;
  /** 0–100: long days and night watch (sim/daily.ts). Save v43. */
  fatigue?: number;
}

/** A tree marked for felling (GDS §2.1 "fell own timber"; docs/DECISIONS.md). */
export interface FellJob {
  id: string;
  /** Stable parcel tree id (planParcelTrees cell index). */
  treeId: number;
  x: number;
  z: number;
  kind: 'conifer' | 'oval' | 'broad' | 'juniper' | 'mesquite' | 'paloverde';
  scale: number;
  /** marked → felled (on the ground) → bucked (cut to length) → hauled (done). */
  stage: 'marked' | 'felled' | 'bucked';
  /** Person-hours done on the current stage. */
  done: number;
  /** Hours to skid the logs to the yard (from the distance, set when marked). */
  haulHours: number;
}

export interface Forestry {
  jobs: FellJob[];
  /** Trees felled and hauled (stumps). */
  cleared: number[];
}

export interface Heat {
  /** Firewood burned toward the next whole rick. */
  burned: number;
  /** Day index of the last "out of firewood" warning. */
  warned: number;
  /** Day a cold spell in the house began (no heat, under 10 °C), or −1 (sim/cold.ts). */
  cold?: number;
}

export interface LogEntry { t: number; text: string; /** a run of repeats folded into this line (sim/logDigest.ts) */ fold?: { key: string; n: number; first: number; base: string } }

export interface GameState {
  version: number;
  seed: number;
  clock: Clock;
  money: number;
  stock: Stock;
  orders: Order[];
  /** Runs to town for fetched orders: hours still owed and the tallies (sim/deliveryTrips.ts, save v136). Absent until the first run. */
  errand?: import('./deliveryTrips').ErrandState;
  /** Projects waiting on materials: key (sim/stalls.ts) -> the day first seen waiting, and whether the stuck line was already said. Absent on a save from before v83. */
  stalls?: Record<string, { since: number; said?: boolean; /** Last day it was seen waiting (a wait that breaks for a day because a unit arrived and was used is the same wait). Optional: no migration. */ seen?: number; /** When goods were ordered for it: they are its own until it takes them (sim/setAside.ts). Optional: no migration. */ bought?: number; /** The food nag only: the Log has said that its line folded away. Optional: no migration. */ folded?: true }>;
  people: Person[];
  personState: PersonState[];
  structures: Structure[];
  forestry: Forestry;
  heat: Heat;
  /** Fences, hedges, walls, berms, ditches. */
  perimeter: PerimeterRun[];
  /** Water and power: fittings, battery, storage, the last day's balance. */
  utilities: Utilities;
  /** The family's vehicles (lazily created: `s.vehicles ??= startingVehicles()`). */
  vehicles?: Vehicle[];
  /** Bunker hardening retrofits, ordered and in progress. */
  hardenJobs: HardenJob[];
  /** The neighbor parcels on the survey grid (who owns them, for sale, what they are). */
  land: LandState;
  /** The place itself: the listing the family bought (size, creek, groundwater, timber, soil). */
  site: Site;
  /** How the family lives in peacetime (budget, jobs, passive income). */
  lifestyle: Lifestyle;
  /** Where the starting money came from (null: old saves and the dev scene). */
  startFunds: StartFunds | null;
  /** Hired crews at work on the place. */
  crews: Crew[];
  /** Hired security staff at the gate (sim/guards.ts). */
  guards: Guards;
  /** "Work on this first": the id of the building or wall the family does before the rest of the queue (sim/priority.ts). */
  focus: string | null;
  /** The co-op's line extension and the drive contractor, when due (null = not ordered). */
  siteJobs: SiteJobs;
  /** Deliveries left at the road (no drive yet): carried in by hand, oldest first. */
  roadside: Roadside[];
  /** The bridge on the planned way in, if it has one: standing, or brought down (a crew's trucks stop at the creek, and so do yours). */
  roadBridge: RoadBridgeState;
  /** Permits, property tax, insurance. */
  paper: Paper;
  /** Seasoning firewood, creosote in the flue. */
  upkeep: Upkeep;
  /** Severe weather: the storm on or warned of (sim/weatherThreats.ts; lazily set, absent in old saves). */
  weather?: WeatherState;
  /** Slow ground hazards by region and lot: works bought, warnings pending, the ground rider (sim/terrainHazards.ts; Standard only; absent until needed; save v148). */
  hazards?: import('./terrainHazards').HazardState;
  /** The dome: lockdown, air filtering, closed ecology and the gauges (sim/dome/live.ts; absent until the player touches it; save v99). */
  /** A rich start (sim/richStart.ts, save v105): sandbox-like, not graded, outside the dynasty score and milestones. Absent: an ordinary start. */
  richStart?: import('./richStart').RichStart;
  /** The family's outlook chosen at setup (sim/archetype.ts, save v134): what it moved at creation, for the chronicle and the recap. Absent: none chosen. */
  archetype?: import('./archetype').ArchetypeRecord;
  dome?: import('./dome/live').DomeState;
  /** Every finished dome's own state by structure id (each runs its own air, climate and water loop; save v100). `dome` mirrors the biggest one's. */
  domes?: Record<string, import('./dome/live').DomeState>;
  /** Marks a raid left on a dome's shell (sim/dome/scars.ts): scorch, chips, dents. They wear off with the days. Optional (save v105). */
  shellScars?: import('./dome/scars').ShellScar[];
  /** A rented place to sleep while the house goes up: motel, extended stay, RV or modular unit (sim/shelterBridge.ts; absent until rented; save v101). */
  rental?: import('./shelterBridge').Rental;
  /** How old the stores are, rotation, traps. */
  shelf: Shelf;
  /** Toilet and trash plan (Standard only, sim/wastePlan.ts; save v159); made lazily. */
  waste?: import('./wastePlan').Waste;
  /** What the food stores are made of, item by item, and the diet's running averages (sim/pantry.ts; save v39). */
  pantry: Pantry;
  /** Medicine on hand per person. */
  body: Body;
  /** Savings, the brokerage account, cash in the safe, gold and silver. */
  fin: Fin;
  /** Guns, ammo by caliber, who can shoot. */
  armory: Armory;
  /** OPSEC choices (sim/opsec.ts); made lazily. */
  opsec?: { quietDeliveries: boolean; blackout: boolean; auto?: 'off' | 'warned' | 'dusk' };
  /** Hammers, saws, shovels and drills: condition, sharpness, what is missing (sim/tools.ts). Save v45; made lazily from the family's trades. */
  tools?: ToolKit;
  /** Floodlight modes: the default and per-light overrides (sim/lights.ts). Save v44; made lazily. */
  lights?: LightsState;
  /** The game in the woods and the creek, licenses. */
  wild: Wild;
  /** Native wildlife on the land: predators taken, sightings, raids (sim/wildlife.ts). Save v49; made lazily. */
  wildlife?: Wildlife;
  /** The album: records of the photos the family took (sim/photos.ts); the pixels are in the photo vault, not here. Save v93. */
  photos?: PhotoMeta[];
  /** The long game: eras, the chronicle, milestones, the dynasty score. */
  lineage: Lineage;
  /** Goats, pigs, the steer, rabbits (lazily made: `s.livestock ??= newLivestock()`). */
  livestock?: Livestock;
  /** Heated greenhouses, orchards, ponds and equipment yards (sim/farm.ts; lazily made: `farmOf(s)`). */
  farm?: Farm;
  /** How the drinking water is treated and what was done today (sim/waterTreat.ts, purify.ts; lazily made, save v138). */
  waterCare?: WaterCare;
  /** The black market contact, deals and heat (lazily created by sim/blackMarket.ts; optional, no save bump). */
  blackMarket?: BlackMarket;
  /** Peacetime break-ins and their legal aftermath (sim/breakins.ts): the evidence locker, a felony record, the news. Save v34; `??=` for safety. */
  breakins?: Breakins;
  /** The households around the place. */
  neighbors: Neighbor[];
  /** Who comes to the gate: the pending encounter, the last result, humanity and tallies. */
  gate: GateState;
  /** The children taken by raiders, the leads, the rescue raid out (sim/rescue.ts). Save v38; `??=` for safety. */
  rescue?: RescueState;
  /** Scavenging runs: the places, what's left in each, the run out (sim/scavenge.ts). Save v42; `??=` for safety. */
  scavenge?: ScavengeState;
  /** The crossroads market: the trade-goods bag, the family's name, today's stalls (sim/market.ts). Save v42. */
  market?: MarketState;
  /** The neighbors' lives: ages, history, news on its way, the co-op or militia, the pact (sim/neighborLife.ts). Save v42. */
  locals?: LocalsState;
  /** Who owes whom among the neighbors, relief and word of mouth (sim/neighborLedger.ts). Save v108; made lazily. */
  ledger?: import('./neighborLedger').NeighborLedger;
  /** A struggling neighbor offering to sell their place (sim/neighborSale.ts; save v135). Absent: no offer yet. */
  neighborSale?: import('./neighborSale').NeighborSale;
  /** The county fair: this year's notice and plan, the ribbons, the last result (sim/countyFair.ts, fairState.ts; save v165). Absent: none yet. */
  fair?: import('./fairState').FairState;
  /** Production chains and standing trade routes (sim/tradeChains.ts). Save v118; made on first use. */
  chains?: import('./tradeChains').ChainsState;
  /** Price shocks from events, rumors with each source's record, specialist services (sim/tradeShocks.ts, tradeDepth.ts; Standard only; save v138). Absent: none yet. */
  tradeDepth?: import('./tradeShocks').TradeDepth;
  /** The season's repair parts, hired work and standing tolls (sim/moneySinks.ts; save v113). Absent: nothing billed yet. */
  sinks?: import('./moneySinks').SinksState;
  /** The legacy works: a chapel, a library, an observatory, under way or done (sim/legacyWorks.ts; save v166, optional). Absent: none begun. */
  legacy?: { works: import('./legacyDefs').LegacyWork[] };
  /** Wear on roofs, pumps, the generator, fences and trucks, and the heir (sim/aging.ts; save v139). Absent: nothing tracked yet; Standard only. */
  aging?: import('./aging').Aging;
  /** The weight of wealth and the last resorts (sim/lastResort.ts; save v116). Absent: nothing taken or bought. */
  wealth?: import('./lastResort').WealthState;
  /** An armed-response subscription and a neighborhood watch (sim/armedResponse.ts, sim/watch.ts). Absent: neither. */
  security?: import('./securityState').Security;
  /** Tunnelers: the dig in progress, the party sent to a breakout, tallies (sim/tunnelers.ts). Save v47; `??=` for safety. */
  digs?: DigState;
  /** The family's dogs, each a named pet with its own health, bonds and moods (sim/pets.ts; save v43). Replaces the old `stock.dog` count. */
  dogs: Dog[];
  /** The family's cats and the let-go ledger (sim/catCare.ts; save v151). Absent until a cat is owned: a run without cats is unchanged. */
  catLife?: import('./catCare').CatLife;
  /** Breaks a raid left that are still to be mended: fence gaps, a broken gate, burned wrecks (sim/raidDamage.ts; save v85). Absent: none. */
  raidDamage?: import('./raidDamage').RaidDamage[];
  /** Tunnels and enclosed walkways that join domes (sim/dome/links.ts; save v104). Absent: none. */
  domeLinks?: import('./dome/linkGraph').DomeLink[];
  /** Fires a raid set that are still burning (sim/raidFire.ts; save v87). Absent: none. */
  raidFires?: import('./raidFire').RaidFire[];
  /** Raiders who will be back with a story (sim/raiderStory.ts; save v88). Absent: none. */
  raiderStories?: import('./raiderStory').RaiderStory[];
  /** Extended family: relatives in town, asking to join, waiting for a place, turned away (sim/kin.ts). Save v53; `kinOf` makes it lazily. */
  kin?: Kin;
  /** Neighbors and strangers who joined: loyalty, hidden character, guests sheltering, who left (sim/newcomers.ts). Save v60; `newcomersOf` makes it lazily. */
  newcomers?: NewcomerState;
  /** House rules the grown residents voted on, from the hamlet stage (sim/rules.ts; save v90; `rulesOf` makes it lazily). */
  rules?: import('./rules').RulesState;
  /** Nag lines the player put off: nag id -> the game day it wakes again (sim/nagSnooze.ts; save v129; absent means none). */
  nagSnooze?: Record<string, number>;
  /** Factions along two lines, restless people and those who left (sim/governance.ts; save v127; `govOf` makes it lazily). */
  governance?: import('./governance').GovState;
  /** Joiners' own homes: rigs, modular homes and cabins being built for them, rigs waiting for a pad (sim/joinerHome.ts). Save v77; `joinersOf` makes it lazily. */
  joiners?: JoinerState;
  /** Pet care settings, the family's grief for lost pets, yesterday's care (sim/pets.ts; save v43; `??=` for safety). */
  petLife?: PetLife;
  /** Daily life (sim/daily.ts): the roster, chores, gatherings. Save v49; `dailyOf` makes it lazily. */
  daily?: Daily;
  /** This week's ask and the yearly chore marks (sim/weekAsk.ts; save v110). Absent: none yet. */
  weekly?: import('./weekAsk').WeeklyState;
  /** Skills from practice: hours toward the next level, when each was last used, the four skills kept here (sim/skills.ts). Save v63; `learningOf` makes it lazily. */
  learning?: Learning;
  /** Mental health: strain, trauma, low mood, breakdowns, the fight a household remembers (sim/mind.ts). Save v63; `mindOf` makes it lazily. */
  mind?: MindState;
  /** Children, elders and the old dog (sim/generations.ts; save v138): fears, who is near an elder, told endings. Absent until first used. */
  generations?: import("./generations").Generations;
  /** Family rituals: the household's calm, today's dinners and firesides, the faded scores, the stories told (sim/rituals.ts). Save v97; `ritualsOf` makes it lazily. */
  rituals?: import('./rituals').RitualState;
  /** Standing orders (sim/autopilot.ts): the partial-autopilot policy per household. Absent: off. */
  autopilot?: import('./autopilot').AutopilotState;
  /** Practice runs: last results, the fading confidence edge, the generator test (sim/drills.ts; Standard only; save v155). Absent: none. */
  dryRuns?: import('./drills').DryRuns;
  /** Friends, rivals and mentors, from time shared and dangers lived through (sim/bonds.ts). Optional, made lazily: an old save has none and plays as before (no save bump). */
  bonds?: import('./bonds').Bonds;
  /** Household stories: sitting up with the shaken, anniversaries, table talks, who-knows-what warnings (sim/hearth.ts). Optional, made lazily. Save v138. */
  hearth?: import('./hearth').Hearth;
  /** Medical depth: lasting effects, pregnancies, the epidemic, the antibiotics policy (sim/medical.ts). Save v64; `medicalOf` makes it lazily. */
  medical?: Medical;
  /** Assigned quarters: the sick bay and guards' quarters roles (sim/quarters.ts). Save v76; `quartersOf` makes it lazily. */
  quarters?: QuartersState;
  /** The evenings' goods and how worn they are: the cards, the guitar, the paperbacks, the kids' toys (sim/evenings.ts). Save v65; `eveningsOf` makes it lazily. */
  evenings?: Evenings;
  /** Classes and courses taken, the certificates, the defense drills and how drilled everyone is (sim/courses.ts). Save v65; `coursesOf` makes it lazily. */
  courses?: Courses;
  /** Deaths in the household and whether they were mourned (sim/grief.ts). Save v49; `lossesOf` makes it lazily. */
  losses?: Loss[];
  /** The weekender (sim/weekender.ts): the town house, the caretaker, the trips, the way home. Present while the family splits its week between town and the place, and after the move (the town house may be kept). Save v59. */
  weekend?: Weekend;
  /** The family's communication and reunion plan (sim/commsPlan.ts). Absent: none agreed. Save v156. Standard only. */
  commsPlan?: import('./commsPlan').CommsPlan;
  /** Walks the family has laid (gravel, stepping stones, duckboards, concrete) between the stops on the place (sim/paths.ts). Save v56; `pathsOf` makes it lazily. Worn tracks are not saved: they follow from who lives here and for how long. */
  paths?: PathsState;
  /** Radio and rumors after the collapse (radio.ts); made on first use. */
  radio?: RadioState;
  /** Life on the county road: the day's passers-by, a hail at the line, a roadblock, a mark on the place (sim/roadPassers.ts; save v92). */
  road?: import('./roadPassers').RoadLife;
  /** Tallies since the hit (the report card), and how the run ended (null while it goes on). */
  stats: RunStats;
  ending: Ending | null;
  /** Yesterday's eating (HUD). */
  food: FoodReport;
  /** The collapse clock: mode, the disaster to come, the outside world's services, the news ticker. */
  disaster: DisasterState;
  /** Recent events for the HUD log (newest last, capped). */
  log: LogEntry[];
  /** When a repeating warning last went to the log, by subject (`logGate` in nag.ts; made lazily, so no save bump). */
  nagged?: Record<string, number>;
  /** Next id counter. */
  nextId: number;
}

/** New-game choices (the setup screen). Defaults (tests, the dev scene): Free build, no day jobs. */
export interface RunSetup { /** A rich start (Founder or Magnate): replaces the family's savings with a fixed sum and marks the run unscored. */ rich?: import('./richStart').RichStart; site?: Site; lifestyle?: Lifestyle; /** The weekender's town home: keep the house (default) or sell it before day one and rent. */ townPlan?: TownPlan; difficulty?: Difficulty; mode?: Mode; peace?: PeaceLength; kind?: DisasterKind | null; variant?: string; dayJobs?: boolean; grid?: boolean; family?: Person[]; funds?: StartFunds; /** Relatives left in town at setup (they may ask to come), and whether they may. */ kinAway?: Person[]; kinOpen?: boolean; /** The family's outlook (sim/archetype.ts): applied once, here. The funds passed in already carry its cash line; when newGame works the funds out itself it adds it. */ archetype?: import('./archetype').Archetype }

/**
 * Where a game started from the setup screen begins: Monday 12 April 2027. The weekender's week (sim/weekender.ts) and the market,
 * crews and day jobs count day 0 as a Monday, so the real calendar has to say Monday there too (the old 15 April was a Thursday,
 * and the panel announced "Fri 19:10" on a Friday that the HUD date called a different weekday).
 */
export const NEW_GAME_START = { doy: 102, year: 2027 } as const;

export function newGame(seed: number, startDoy = 105, startYear = 2027, setup: RunSetup = {}): GameState {
  const people = setup.family ? structuredClone(setup.family) : generateFamily(seed);
  for (const p of people) p.conditions ??= conditionsFor(p, seed);
  linkKin(people);
  foundLineage(people, seed);
  // A copy, never the shared object: the default site (and a caller's site) must not change when a game builds on it or a test edits `g.site.improvements`.
  const site = structuredClone(setup.site ?? CLASSIC);
  const funds: StartFunds | null = setup.site ? setup.funds ?? (setup.rich ? richFunds(setup.rich) : archetypeFunds(startFunds(people, setup.lifestyle ?? 'fulltime', seed, 0, setup.townPlan), setup.archetype)) : null;
  const g: GameState = {
    version: SAVE_VERSION,
    seed,
    clock: { t: 0, ticks: 0, startDoy, startYear, speed: 1 },
    money: funds ? startCash(funds.budget, setup.site!.price, DIFFICULTY[setup.difficulty ?? 'standard'].money) : Math.round(STARTING_MONEY * DIFFICULTY[setup.difficulty ?? 'standard'].money),
    lifestyle: setup.lifestyle ?? 'fulltime',
    startFunds: funds,
    crews: [],
    guards: newGuards(),
    focus: null,
    siteJobs: { power: null, drive: null },
    roadside: [],
    roadBridge: { down: false, due: null },
    paper: newPaper(),
    upkeep: newUpkeep(),
    shelf: newShelf(),
    pantry: pantryFromAggregates({ canned: 2 }),
    body: newBody(),
    fin: newFin(),
    armory: newArmory(),
    wild: newWild(),
    wildlife: newWildlife(),
    lineage: { ...newLineage(people[0].last), ...(setup.rich && setup.site ? { unscored: true } : {}) },
    ...(setup.rich && setup.site ? { richStart: setup.rich } : {}),
    site,
    stock: { ...emptyStock(), firewood: STARTING_FIREWOOD, canned: 2, canner: 1, ...startingBedding(people.length) },
    neighbors: generateNeighbors(seed),
    land: newLand(seed, generateNeighbors(seed).map(n => n.id), (setup.site ?? CLASSIC).home, setup.site ?? CLASSIC),
    gate: newGate(seed),
    breakins: newBreakins(),
    tools: starterKit(people, seed),
    rescue: newRescue(),
    dogs: [],
    scavenge: newScavenge(),
    market: newMarketState(),
    locals: newLocals(),
    digs: newDigs(),
    kin: newKin(structuredClone(setup.kinAway ?? []), setup.kinOpen ?? true),
    newcomers: newNewcomers(),
    joiners: newJoiners(),
    daily: newDaily(),
    paths: newPaths(),
    ...(setup.lifestyle === 'weekend' && setup.site ? { weekend: newWeekend(people, seed, setup.site.miles, setup.townPlan) } : {}),
    stats: emptyStats(),
    ending: null,
    food: { needKcal: 0, ateKcal: 0, producedKcal: 0, spoiledKcal: 0, fromStores: true, kinds: [], daysLeft: 0 },
    orders: [],
    stalls: {},
    people,
    personState: people.map(p => ({ id: p.id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0, ...(setup.dayJobs && p.job ? { employed: true } : {}) })),
    structures: [],
    forestry: { jobs: [], cleared: [] },
    heat: { burned: 0, warned: -1, cold: -1 },
    perimeter: [],
    utilities: { ...emptyUtilities(), grid: (setup.grid ?? false) && site.improvements.power },
    hardenJobs: [],
    disaster: newDisaster(seed, setup.mode ?? 'sandbox', setup.peace ?? 'random', setup.kind ?? null, setup.variant, setup.difficulty ?? 'standard', REGIONS[(setup.site ?? CLASSIC).region].odds),
    log: [{ t: 0, text: `The ${people[0].last} family arrives on the land.` }],
    nextId: 1,
  };
  if (setup.archetype && !setup.rich) applyArchetype(g, setup.archetype, archetypeCash(funds));
  giveFirstAidKit(g);
  g.structures.push(...improvementStructures(g));
  g.lineage.startedOnGrid = g.utilities.grid;
  return g;
}

/** Hour of day 0–24 (the clock starts at 06:00). */
export function hourOf(t: number): number {
  const f = ((t % 1) + 1) % 1;
  return (f * 24 + 6) % 24;
}

/** Whole days since the start (a day turns at midnight). */
export function dayIndex(t: number): number {
  return Math.floor(t + 0.25);
}

/** Day of year (1–365) and year for a game time. */
export function calendarOf(c: Clock, t = c.t): { doy: number; year: number } {
  const days = c.startDoy - 1 + dayIndex(t);
  return { doy: (days % 365) + 1, year: c.startYear + Math.floor(days / 365) };
}

export type { StageId };
