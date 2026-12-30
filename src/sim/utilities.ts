/**
 * Utilities: running water and electricity, only through real
 * infrastructure (docs/DECISIONS.md). Buildings that make or store water
 * and power (wells, cistern, water tower, solar array, battery shed,
 * generator, septic) are joined to houses by drawn pipe / cable runs; a
 * building on a network can then be plumbed or wired (a fitting job:
 * fixtures or a wiring kit plus labour, faster with a mechanic).
 *
 * Every day the networks are balanced: solar output by season and sky,
 * what the wired buildings draw, the battery's charge, generator fuel;
 * well and cistern water against what the family uses (more once
 * plumbed), rain into the cisterns. Batteries fade, pumps fail and need
 * repair. Shortages are logged. Pure (tested).
 */
import { woodgasOn, burnWood } from './woodgas';
import { solarDerate } from './physicalSolar';
import { lakeIntakeL } from './waterfront';
import { pumpDrawFactor, sunFactor } from './terrainFx';
import { orchardWaterL } from './orchard';
import { solarFogK } from './fogFx';
import { SPRING_LPD } from './site';
import { handPumpHours, handPumpLph, handPumpReady, toteStorage, waterPrice } from './water';
import { sound } from './improvements';

import { log } from './economy';
import { calendarOf, dayIndex, type GameState, type Structure } from './state';
import { isFinished } from './construction';
import { runFinished, type PerimeterRun } from './perimeter';
import { hasAll, type MaterialId, type Stock } from './materials';
import { wellYield } from './effects';
import { springK } from './landGives';
import { stockWater } from './farmPond';
import { stormOutage } from './weatherThreats';
import { greenhouseKwh } from './greenhouse';
import { AQUA, aquaKwh, aquas } from './aquaponics';
import { tunnelWaterL } from './tunnels';
import { arrayStripped, GROUND_ARRAYS, solarCoolK } from './microclimate';
import { intakeCare, renewablesDay, type RenewDay } from './renewables';
import { bestLevel } from './skills';
import { generatorDay, repairGenerator, type GenCare } from './powerCare';
import { regionFor } from './climate';
import { gallonsText } from './units';
import { domeKwhDay, domeLoadPriority, domeWaterFlows, domeWellHousehold } from './dome/live';
import { tierOfKind } from './dome/tiers';
import { coldBatteryK, dieselGelK, iceColdF } from './slowClimate';
import { nightOf } from './housing';
import { sentenceName } from './kindName';

/** What utility buildings provide. */
export interface UtilityDef {
  /** Water: liters a day it can deliver; pressurized (piped) or carried. */
  water?: { lpd: number; pressure: boolean; needsPower?: number };
  /** Water storage (liters) and roof catchment it collects (m² of the connected roofs count). */
  store?: number;
  /** Water for the garden, the fields and the fire only (a pond's: it is not drinking water, fish or no fish). */
  irrigation?: number;
  /** Stored water that is drinkable only with filtering (a fish-free reservoir needs the filtration shed or a filter). */
  filtered?: boolean;
  /** Power: solar kW (peak), generator kW, battery kWh. */
  solarKw?: number; genKw?: number; batteryKwh?: number;
  /** A renewable source with its own daily output (sim/renewables.ts): falling water or wind. */
  renew?: 'hydro' | 'wind';
  /** Makes pressure for the network from storage (gravity tower). */
  gravity?: boolean;
  /** Waste: septic (lets toilets flush). */
  septic?: boolean;
}

export const UTILITY: Record<string, UtilityDef> = {
  well_hand: { water: { lpd: 900, pressure: false } },
  well_drilled: { water: { lpd: 6000, pressure: true, needsPower: 1.2 } },
  cistern: { store: 10000 },
  water_tower: { store: 4000, gravity: true },
  solar_array: { solarKw: 4.8 },
  /** 50 × 400 W panels in five rows: the 20 kW benchmark array. */
  solar_farm: { solarKw: 20 },
  garage_solar: { solarKw: 8 },
  lodge_solar: { solarKw: 10 },
  battery_shed: { batteryKwh: 20 },
  /** A battery container: twelve 5 kWh racks. */
  battery_bank: { batteryKwh: 60 },
  /** A dug pond and a lined reservoir store water (a reservoir has no fish, so its water is clean). */
  pond: { irrigation: 300_000 },
  reservoir: { store: 400_000, filtered: true },
  generator_shed: { genKw: 7 },
  septic: { septic: true },
  /** Turbine house on the creek bank: up to 3 kW around the clock (sim/renewables.ts). */
  micro_hydro: { renew: 'hydro' },
  /** 5 kW small wind turbine on an 18 m tower. */
  wind_turbine: { renew: 'wind' },
};

/** Daily power draw (kWh) of a wired building by kind, and water use (L/person/day) carried vs plumbed. */
export const DRAW_KWH: Record<string, number> = { dome_earthen: 0.2, dome_geodesic: 1, dome_glass: 1, dome_arcology: 1, lodge: 16, lodge_plinth: 15, lodge_solar: 16, stone_house: 8, timber_frame: 6, container_house: 5, adobe_house: 5, timber_cabin: 5, log_house: 8, farmhouse: 9, trailer: 6, travel_trailer: 2, rv_camper: 3, modular_home: 4, cottage: 4, guest_house: 3, moms_house: 5, barn: 1, workshop: 4, metal_garage: 1, garage_solar: 1, filtration_shed: 0.3, root_cellar: 0.2, chicken_coop: 0.3, outhouse: 0, garden: 0, field: 0, greenhouse: 1, greenhouse_heated: 4, aquaponics: 4, high_tunnel: 0.5,marina: 2, boat_dock: 0.1,stilted_house: 4, cabin_village: 3, helipad: 0.3, tower_pod: 0.4, orchard: 0, orchard_grove: 0, pond: 1.5, reservoir: 1, sheep_barn: 0.3, equipment_yard: 0.2, solar_farm: 0, battery_bank: 0 };
export const WATER_CARRIED = 25, WATER_PLUMBED = 130;
/** Fitting jobs: hours and materials (per building). */
export const FIT = {
  plumb: { hours: 40, materials: { pipe: 2, fixtures: 1 } as Partial<Stock> },
  wire: { hours: 30, materials: { cable: 3, hardware: 1 } as Partial<Stock> },
};
/** Generator fuel: liters per kWh (a small gas generator). */
export const FUEL_L_PER_KWH = 0.45;
/**
 * A good hand at wiring and engines (sim/skills.ts: the wiring and solar course, the small engines course, an
 * electrician in the family) keeps the pump controller and the inverter from tripping and the generator tuned:
 * 7 % fewer pump faults a level above 3, a generator that burns 1.5 % less fuel a level above 3. Never worse than before.
 */
const handAt = (s: GameState): number => Math.max(bestLevel(s, 'electrical'), bestLevel(s, 'mechanic') * 0.7);
export const faultFactor = (s: GameState): number => Math.max(0.6, 1 - 0.07 * Math.max(0, handAt(s) - 3));
export const genTune = (s: GameState): number => Math.max(0.88, 1 - 0.015 * Math.max(0, handAt(s) - 3));
/** Liters in one stock unit of fuel (a 20 L jerry can). */
export const FUEL_UNIT_L = 20;

/** County grid: price per kWh and the daily service charge (rural co-op, 2020s). */
export const GRID_USD_PER_KWH = 0.14, GRID_USD_PER_DAY = 0.9;
/** What the co-op pays a member for surplus solar sent back to the grid (net metering at the avoided-cost rate), per kWh, while the grid is up. */
export const NET_METER_USD_PER_KWH = 0.05;
/**
 * Who gets power first when there isn't enough (lower first): pumps, the
 * root cellar (freezer), homes, then the coop and the workshop.
 */
export const LOAD_PRIORITY: Record<string, number> = { dome_earthen: 2, dome_geodesic: 2, dome_glass: 2, dome_arcology: 2, well_drilled: 0, root_cellar: 1, timber_cabin: 2, log_house: 2, lodge: 2, lodge_plinth: 2, lodge_solar: 2, stone_house: 2, timber_frame: 2, container_house: 2, adobe_house: 2, farmhouse: 2, trailer: 2, travel_trailer: 2, rv_camper: 2, modular_home: 2, cottage: 2, guest_house: 2, moms_house: 2, filtration_shed: 0, barn: 4, chicken_coop: 3, workshop: 4, metal_garage: 4, garage_solar: 4, greenhouse: 3, greenhouse_heated: 3, aquaponics: 1,marina: 5,stilted_house: 2, cabin_village: 3, pond: 1, reservoir: 3, sheep_barn: 4, equipment_yard: 5 };

export interface Fitting { building: string; kind: 'plumb' | 'wire'; done: number; hours: number; supplied: boolean; finishedAt: number | null }

export interface Utilities {
  fittings: Fitting[];
  /** Battery state of charge (kWh) and capacity fade (0–1 of nameplate lost). */
  batteryKwh: number;
  batteryFade: number;
  /** Water in storage (liters). */
  storedL: number;
  /** Water in the ponds (and an unfiltered reservoir): irrigation and fire only, not drinking (made lazily). */
  pondL?: number;
  /** Fuel burned toward the next can. */
  fuelL: number;
  /** A wood-gas unit is fitted to the generator (sim/woodgas.ts); the kWh left in the cord now burning. */
  woodgas?: boolean;
  woodKwh?: number;
  /** Generator wear: run hours since the last service (sim/powerCare.ts). Save v138; made lazily. */
  gen?: GenCare;
  /** Broken pumps (well ids) awaiting repair. */
  broken: string[];
  /** On the county grid (the account is open; whether it has power is the disaster clock's grid track). */
  grid: boolean;
  /** Electronics killed by an EMP (solar inverter, battery charger, generator, pump controller) until a spare goes in. */
  fried: string[];
  /** Yesterday the water came in buckets from the creek (the pump or the tank failed). */
  hauling?: boolean;
  /** …and the creek is a quarter mile off, on a neighbor's land (a long haul). */
  haulFar?: boolean;
  /** Buildings switched off at their breaker. */
  off: string[];
  /** Buildings that had power yesterday (lights on, fridge running). */
  lit: string[];
  /** Day index of the last balance, and the last day's report (HUD). */
  lastDay: number;
  report: UtilityReport;
}

export interface UtilityReport {
  /** Solar made yesterday that nobody used and no battery took (no cable to a load or battery, or the bank was full); the nameplate kW on the place; battery energy and capacity (kWh). */
  wastedKwh?: number; hydroKwh?: number; windKwh?: number; exportKwh?: number; creditUsd?: number; solarKw?: number; storedKwh?: number; capKwh?: number;
  solarKwh: number; drawKwh: number; genKwh: number; shortKwh: number; batteryPct: number;
  /** From the grid, and what it cost; loads cut for want of power (building ids). */
  gridKwh: number; billUsd: number; shed: string[];
  waterL: number; useL: number; shortL: number; storedL: number;
  /** Pumped by hand from the drilled well today (L), and the hours it took (sim/water.ts). */
  handL?: number; handH?: number;
}

export function emptyUtilities(): Utilities {
  return { fittings: [], batteryKwh: 0, batteryFade: 0, storedL: 0, fuelL: 0, broken: [], fried: [], grid: false, off: [], lit: [], lastDay: -1, report: { solarKwh: 0, drawKwh: 0, genKwh: 0, shortKwh: 0, batteryPct: 0, gridKwh: 0, billUsd: 0, shed: [], waterL: 0, useL: 0, shortL: 0, storedL: 0, handL: 0, handH: 0 } };
}

// ─────────────────────────────────────────────────────────────────────────
// Networks
// ─────────────────────────────────────────────────────────────────────────

/** A building's footprint center and half-size (for "does this line reach it"). */
export interface Node { id: string; kind: string; x: number; z: number; r: number }

const segDist = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
};

/** Does a finished line touch a node (passes within its reach)? */
function touches(run: PerimeterRun, n: Node): boolean {
  for (let i = 1; i < run.pts.length; i++) if (segDist(n.x, n.z, run.pts[i - 1][0], run.pts[i - 1][1], run.pts[i][0], run.pts[i][1]) < n.r + 0.15) return true;
  return false;
}

/** Group nodes joined by finished lines of a kind (union–find). Returns node id → network id. */
export function networks(nodes: readonly Node[], lines: readonly PerimeterRun[]): Map<string, number> {
  const parent = new Map<string, string>();
  const find = (a: string): string => { let p = parent.get(a) ?? a; while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p; parent.set(a, p); return p; };
  const join = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  for (const l of lines) {
    if (!runFinished(l)) continue;
    const key = `line:${l.id}`;
    for (const n of nodes) if (touches(l, n)) join(key, n.id);
    // lines that cross or touch end to end join too
    for (const m of lines) if (m !== l && runFinished(m) && m.kind === l.kind && linesTouch(l, m)) join(key, `line:${m.id}`);
  }
  const ids = new Map<string, number>(), out = new Map<string, number>();
  for (const n of nodes) { const r = find(n.id); if (!ids.has(r)) ids.set(r, ids.size); out.set(n.id, ids.get(r)!); }
  return out;
}

function linesTouch(a: PerimeterRun, b: PerimeterRun): boolean {
  for (const [x, z] of [a.pts[0], a.pts[a.pts.length - 1]]) for (let i = 1; i < b.pts.length; i++) if (segDist(x, z, b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1]) < 0.2) return true;
  for (const [x, z] of [b.pts[0], b.pts[b.pts.length - 1]]) for (let i = 1; i < a.pts.length; i++) if (segDist(x, z, a.pts[i - 1][0], a.pts[i - 1][1], a.pts[i][0], a.pts[i][1]) < 0.2) return true;
  return false;
}

/** What a building has: its water and power networks' capabilities. */
export interface Service {
  /** Water: a pressurized source (or gravity tower) on its network. */
  water: boolean;
  /** Power: the county grid account, or a source (solar / generator / battery) on its network. */
  power: boolean;
  /** Septic on the water network (toilets can flush). */
  septic: boolean;
  plumbed: boolean;
  wired: boolean;
}

export interface Plant {
  /** Finished buildings as network nodes. */
  nodes: Node[];
  water: Map<string, number>;
  power: Map<string, number>;
}

/**
 * Pipes and cable run themselves: any two buildings within about 70 m (edge to edge) share the
 * water and power networks without a drawn line, so a player never has to lay utility lines
 * (the trenching is in the price of the equipment). Drawn runs still join far-off outposts.
 */
export const AUTO_REACH = 12;

export function autoJoin(nodes: readonly Node[], net: Map<string, number>): Map<string, number> {
  const parent = new Map<number, number>();
  const find = (a: number): number => { let p = parent.get(a) ?? a; while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p; parent.set(a, p); return p; };
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    if (Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r > AUTO_REACH) continue;
    const ra = find(net.get(a.id)!), rb = find(net.get(b.id)!);
    if (ra !== rb) parent.set(ra, rb);
  }
  const out = new Map<string, number>();
  for (const [id, n] of net) out.set(id, find(n));
  return out;
}

/** Network membership for the current compound (half-size from footprints passed in). */
export function plant(s: GameState, halfSize: (kind: string) => number = k => NODE_R[k] ?? 0.4): Plant {
  const nodes = s.structures.filter(isFinished).map(st => ({ id: st.id, kind: st.kind, x: st.x, z: st.z, r: halfSize(st.kind) }));
  return {
    nodes,
    water: autoJoin(nodes, networks(nodes, s.perimeter.filter(r => r.kind === 'water_pipe'))),
    power: joinBank(nodes, autoJoin(nodes, networks(nodes, s.perimeter.filter(r => r.kind === 'power_cable')))),
  };
}

/** Whether this kind's wiring / plumbing orders itself at midnight (homes, pumps, the cellar); every other building is fitted by hand. */
export function autoFits(kind: string, fit: Fitting['kind']): boolean {
  if (!(DRAW_KWH[kind] > 0) || (LOAD_PRIORITY[kind] ?? 9) > 2) return false;
  return fit === 'wire' || LOAD_PRIORITY[kind] === 2;
}

/**
 * Plumbing and wiring order themselves: a finished home, pump or cellar gets its wiring job
 * (and a home its plumbing) as soon as service reaches it, the kit included in the price. Only
 * the labor remains. Returns the log lines.
 */
export function autoFit(s: GameState, p: Plant): string[] {
  const out: string[] = [];
  for (const st of s.structures) {
    if (!isFinished(st)) continue;
    for (const kind of ['wire', 'plumb'] as const) {
      if (!autoFits(st.kind, kind)) continue;
      if (fitProblem(s, p, st, kind)) continue;
      const f = orderFit(s, st.id, kind);
      f.supplied = true; f.done = f.hours; f.finishedAt = s.clock.t;
      out.push(`The ${sentenceName(st.kind)} is ${kind === 'plumb' ? 'plumbed: water on tap' : 'wired: lights on'}.`);
    }
  }
  return out;
}

/** What a power bank is made of: panels, batteries, a generator. Equipment standing together is one bank (the bus bars and conduit are part of the kit). */
export const BANK_KINDS = ['solar_array', 'solar_farm', 'garage_solar', 'lodge_solar', 'battery_shed', 'battery_bank', 'generator_shed', 'micro_hydro', 'wind_turbine'];
/** How close (world units, edge to edge, by reach) bank equipment must stand to share a bus: about 6 m of conduit. */
export const BANK_GAP = 1.0;

/**
 * A solar array and the battery shed beside it are one bank without a drawn cable: the playtest's
 * "batteries at 0 % for 1,900 days with solar made" was an array and a shed standing apart, each its
 * own island (the array's sun went nowhere; the shed had nothing to charge it). Equipment within
 * `BANK_GAP` of each other joins one network; a cable still joins a bank to the houses.
 */
export function joinBank(nodes: readonly Node[], power: Map<string, number>): Map<string, number> {
  const bank = nodes.filter(n => BANK_KINDS.includes(n.kind));
  const parent = new Map<number, number>();
  const find = (a: number): number => { let p = parent.get(a) ?? a; while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p; parent.set(a, p); return p; };
  let any = false;
  for (let i = 0; i < bank.length; i++) for (let j = i + 1; j < bank.length; j++) {
    const a = bank[i], b = bank[j];
    if (Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r > BANK_GAP) continue;
    const ra = find(power.get(a.id)!), rb = find(power.get(b.id)!);
    if (ra !== rb) { parent.set(ra, rb); any = true; }
  }
  if (!any) return power;
  const out = new Map<string, number>();
  for (const [id, n] of power) out.set(id, find(n));
  return out;
}

export function fitted(s: GameState, id: string, kind: Fitting['kind']): boolean {
  return s.utilities.fittings.some(f => f.building === id && f.kind === kind && f.finishedAt !== null);
}

export function serviceOf(s: GameState, p: Plant, id: string): Service {
  const net = (m: Map<string, number>, f: (k: string, id: string) => boolean) => { const n = m.get(id); return n !== undefined && p.nodes.some(o => m.get(o.id) === n && f(o.kind, o.id)); };
  const water = net(p.water, k => !!UTILITY[k]?.water?.pressure || !!UTILITY[k]?.gravity);
  const power = s.utilities.grid || net(p.power, k => !!(UTILITY[k]?.solarKw || UTILITY[k]?.genKw || UTILITY[k]?.batteryKwh || UTILITY[k]?.renew));
  // a failed leach field (an old system that came with the land) doesn't count until it's fixed
  const septic = net(p.water, (k, sid) => !!UTILITY[k]?.septic && sound(s.structures.find(x => x.id === sid), 'septic'));
  return { water, power, septic, plumbed: water && fitted(s, id, 'plumb'), wired: power && fitted(s, id, 'wire') };
}

// ─────────────────────────────────────────────────────────────────────────
// Fitting jobs (plumb / wire a building)
// ─────────────────────────────────────────────────────────────────────────

/** Why a building can't be plumbed / wired now (null = it can be ordered). */
export function fitProblem(s: GameState, p: Plant, st: Structure, kind: Fitting['kind']): string | null {
  if (!isFinished(st)) return 'not built yet';
  if (s.utilities.fittings.some(f => f.building === st.id && f.kind === kind)) return kind === 'plumb' ? 'already plumbed' : 'already wired';
  // old, unsafe wiring or plumbing that came with the land: redo it first (Projects: the repair)
  if (!sound(st, kind === 'wire' ? 'wiring' : 'plumbing')) return kind === 'wire' ? 'the old wiring is unsafe: rewire the house first' : 'the old plumbing is shot: replumb it first';
  const sv = serviceOf(s, p, st.id);
  if (kind === 'plumb' && !sv.water) return 'no pressurized water reaches it (a drilled well or water tower within about 230 ft joins by itself; from farther off, draw a pipe)';
  if (kind === 'wire' && !sv.power) return 'no power reaches it (the county grid, or a solar array, battery or generator within about 230 ft, joins by itself; from farther off, draw a cable)';
  return null;
}

export function orderFit(s: GameState, building: string, kind: Fitting['kind']): Fitting {
  const f: Fitting = { building, kind, done: 0, hours: FIT[kind].hours, supplied: false, finishedAt: null };
  s.utilities.fittings.push(f);
  return f;
}

export function nextFit(s: GameState): Fitting | null {
  for (const f of s.utilities.fittings) if (f.finishedAt === null && (f.supplied || hasAll(s.stock, FIT[f.kind].materials))) return f;
  return null;
}

/** Work on a fitting; a mechanic's skill speeds it (rate = 0.5 + 0.1 × mechanic skill). */
export function addFitWork(s: GameState, f: Fitting, hours: number, mechanic: number): void {
  if (f.finishedAt !== null) return;
  if (!f.supplied) {
    if (!hasAll(s.stock, FIT[f.kind].materials)) return;
    for (const [k, n] of Object.entries(FIT[f.kind].materials) as Array<[keyof Stock, number]>) s.stock[k] -= n;
    f.supplied = true;
  }
  f.done += hours * (0.5 + 0.1 * mechanic);
  if (f.done >= f.hours) {
    f.finishedAt = s.clock.t;
    const st = s.structures.find(x => x.id === f.building);
    log(s, `The ${st ? sentenceName(st.kind) : 'building'} is ${f.kind === 'plumb' ? 'plumbed: water on tap' : 'wired: lights on'}.`);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Daily balance
// ─────────────────────────────────────────────────────────────────────────

/** Peak sun hours a day (Mountain West, 2,000 m): about 2.5 in December to 6.5 in June. */
export function sunHours(doy: number): number {
  return 4.5 + 2 * Math.cos(2 * Math.PI * (doy - 172) / 365);
}

/** Half-size (world units) a line must reach to touch a building, and its roof area (m²) for rain catchment, by kind. */
export const NODE_R: Record<string, number> = { dome_earthen: 0.6, dome_geodesic: 1.6, dome_glass: 3.8, dome_arcology: 9, orchard_terraced: 2, stilted_house: 0.6, cabin_village: 2, helipad: 0.8, tower_pod: 0.3, aquaponics: 2, high_tunnel: 2, polytunnel: 1.2, micro_hydro: 0.7, wind_turbine: 0.4, solar_farm: 1.5, battery_bank: 0.5, greenhouse_heated: 1.5, orchard_grove: 2, pond: 1.5, reservoir: 1.2, sheep_barn: 1, equipment_yard: 1, timber_cabin: 0.5, lodge: 1.3, lodge_plinth: 1.3, lodge_solar: 1.3, stone_house: 0.8, timber_frame: 0.8, container_house: 0.6, adobe_house: 0.8, log_house: 0.75, farmhouse: 0.75, trailer: 0.6, travel_trailer: 0.5, rv_camper: 0.5, modular_home: 0.55, cottage: 0.55, guest_house: 0.45, moms_house: 0.75, barn: 1.0, workshop: 0.75, metal_garage: 0.8, garage_solar: 0.8, filtration_shed: 0.2, root_cellar: 0.4, chicken_coop: 0.4, garden: 0.7, field: 2.2, outhouse: 0.2, well_hand: 0.25, well_drilled: 0.3, cistern: 0.3, water_tower: 0.35, solar_array: 0.6, battery_shed: 0.3, generator_shed: 0.3, septic: 0.4, greenhouse: 0.6, orchard: 1.3 };
export const ROOF_M2: Record<string, number> = { stilted_house: 70, cabin_village: 120, timber_cabin: 70, lodge: 330, lodge_plinth: 330, lodge_solar: 330, stone_house: 140, timber_frame: 150, container_house: 90, adobe_house: 120, log_house: 160, farmhouse: 140, trailer: 90, travel_trailer: 25, rv_camper: 30, modular_home: 45, cottage: 60, guest_house: 40, moms_house: 80, barn: 220, workshop: 120, metal_garage: 120, garage_solar: 120, filtration_shed: 5, chicken_coop: 6, outhouse: 2, battery_shed: 8, generator_shed: 8, well_drilled: 6, well_hand: 3, greenhouse: 26, greenhouse_heated: 216, sheep_barn: 110, battery_bank: 18 };

/** Rain and snowmelt (mm a day, averaged by month): wet spring, dry late summer. */
export function rainMm(doy: number): number {
  return 1.1 + 0.6 * Math.sin(2 * Math.PI * (doy - 60) / 365);
}

/** Balance one day. `rnd` is the day's random (pump failures). */
export function balanceDay(s: GameState, p: Plant, rnd: number, roofM2: (kind: string) => number = k => ROOF_M2[k] ?? 0): void {
  const u = s.utilities, doy = calendarOf(s.clock).doy;
  const townOpen = s.disaster.tracks.deliveries > 0.5 && s.disaster.tracks.banks > 0.5;
  u.hauling = false;
  u.haulFar = false;
  const fin = s.structures.filter(isFinished);
  const kinds = new Map(fin.map(st => [st.id, st.kind]));
  const built = new Map(fin.map(st => [st.id, st]));
  // ── power: each network's own sources (solar → battery → grid → generator), loads served by priority ──
  // the county grid, unless it's gone (the disaster) or a storm has the lines down
  const gridUp = u.grid && s.disaster.tracks.grid > 0.5 && !stormOutage(s);
  // the day's cloud and morning fog (sim/fog.ts): overcast keeps about a third of the sun
  const fogK = solarFogK(s);
  let genHours = 0, solar = 0, draw = 0, gen = 0, short = 0, capKwh = 0, gridKwh = 0, wasted = 0, exported = 0, newBat = 0;
  // surplus the batteries cannot take: sold to the co-op while the grid is up, otherwise wasted
  const spill = (kwh: number) => { if (kwh <= 0) return; if (gridUp) exported += kwh; else wasted += kwh; };

  // the turbines' day (rolls wear, floods and gales into `broken`)
  const renew: RenewDay = renewablesDay(s, rnd, intakeCare(s.daily?.chores.levels.plant ?? 0), faultFactor(s));
  for (const n of renew.notes) log(s, n);
  const lit = new Set<string>(), shed: string[] = [];
  // a reservoir 7 m or more above the houses feeds them by gravity: the well pump only tops it up (sim/terrainFx.ts)
  const pumpFactor = pumpDrawFactor(s);
  const loadOf = (o: Node) => u.off.includes(o.id) ? 0
    : UTILITY[o.kind]?.water?.needsPower ? (u.broken.includes(o.id) || u.fried.includes(o.id) ? 0 : UTILITY[o.kind]!.water!.needsPower! * pumpFactor)
    : fitted(s, o.id, 'wire') ? (o.kind === 'greenhouse_heated' ? greenhouseKwh(s, built.get(o.id)!) : o.kind === 'aquaponics' ? aquaKwh(s, built.get(o.id)) : tierOfKind(o.kind) ? domeKwhDay(s, built.get(o.id)!) : DRAW_KWH[o.kind] ?? 0) : 0;
  const isSource = (o: Node) => !!(UTILITY[o.kind]?.solarKw || UTILITY[o.kind]?.genKw || UTILITY[o.kind]?.batteryKwh || UTILITY[o.kind]?.renew);
  // a gale strips an exposed ground array (sim/microclimate.ts): it makes nothing until a hardware kit and two panels put the panels back
  for (const st of fin) if (arrayStripped(s, st) && !u.broken.includes(st.id)) { u.broken.push(st.id); log(s, `The gale tore panels off the ${sentenceName(st.kind)}. A hardware kit and two solar panels will put them back.`); }
  const live = (o: Node) => !u.fried.includes(o.id) && !(UTILITY[o.kind]?.genKw && s.aging?.down[`gen:${o.id}`]) && !((GROUND_ARRAYS.includes(o.kind) || o.kind === 'generator_shed') && u.broken.includes(o.id));
  const groups = new Map<number | string, Node[]>();
  for (const o of p.nodes) {
    const n = p.power.get(o.id);
    const sourced = n !== undefined && p.nodes.some(x => p.power.get(x.id) === n && isSource(x));
    const key = sourced ? n! : `solo:${o.id}`;
    let l = groups.get(key); if (!l) groups.set(key, l = []); l.push(o);
  }
  // the battery's energy is one number for the place; split it among the banks by capacity so two banks never draw on the same charge
  // the long cold (an ice age, sim/slowClimate.ts): batteries give up about half their charge near zero, and untreated diesel gels in the generator's tank
  const iceCold = s.disaster.kind === 'ice_age' ? iceColdF(s) : 0;
  const coldBat = iceCold > 0 ? coldBatteryK(iceCold) : 1;
  const gelK = iceCold > 0 ? dieselGelK(nightOf(s, undefined, true).lowF, (s.stock.stabilizer ?? 0) >= 1) : 1;
  const capOf = (members: Node[]) => members.filter(o => !u.fried.includes(o.id)).reduce((a, o) => a + (UTILITY[o.kind]?.batteryKwh ?? 0), 0) * (1 - u.batteryFade) * coldBat;
  let capAll = 0;
  for (const members of groups.values()) capAll += capOf(members);
  const bat0 = u.batteryKwh;
  for (const [key, members] of groups) {
    // a building on no network of its own: the grid or nothing (dark, no shortage to report)
    if (typeof key === 'string' && !gridUp) continue;
    const loads = members.filter(o => loadOf(o) > 0).sort((a, b) => (domeLoadPriority(s, a.kind, a.id) ?? LOAD_PRIORITY[a.kind] ?? 2) - (domeLoadPriority(s, b.kind, b.id) ?? LOAD_PRIORITY[b.kind] ?? 2));
    const d = loads.reduce((a, o) => a + loadOf(o), 0);
    const cap = members.filter(live).reduce((a, o) => a + (UTILITY[o.kind]?.batteryKwh ?? 0), 0) * (1 - u.batteryFade) * coldBat;
    const genKw = members.filter(live).reduce((a, o) => a + (UTILITY[o.kind]?.genKw ?? 0), 0) * gelK;
    // grid-tied solar shuts off in a blackout unless a battery (hybrid inverter) is on the network
    const solarOk = gridUp || cap > 0 || !u.grid;
    // each array's ground faces the sun a little more or less (sim/terrainFx.ts: south-facing slope up to +25 %, north-facing down to -25 %)
    const sol = solarOk ? members.filter(live).reduce((a, o) => a + (UTILITY[o.kind]?.solarKw ?? 0) * sunFactor(s, o) * (GROUND_ARRAYS.includes(o.kind) ? solarCoolK(s, o) : 1), 0) * sunHours(doy) * fogK * solarDerate(s) * 0.8 : 0;
    // falling water and wind (sim/renewables.ts): their own day's energy, not the sun's; grid-tied they trip with the grid like the panels
    const ren = solarOk ? members.filter(live).reduce((a, o) => a + (renew.hydro.get(o.id)?.kwh ?? 0) + (renew.wind.get(o.id)?.kwh ?? 0), 0) : 0;
    draw += d; solar += sol + ren; capKwh += cap;
    let have = sol + ren;
    // battery: bank the surplus, cover the shortfall
    let bat = capAll > 0 ? bat0 * cap / capAll : 0;
    if (cap > 0) {
      if (have > d) { const room = Math.max(0, cap - bat), put = Math.min(have - d, room / 0.92); bat += put * 0.92; spill(have - d - put); have = d; }
      else { const take = Math.min(d - have, bat); bat -= take; have += take; }
    } else if (have > d && sol + ren > 0) spill(have - d);
    newBat += bat;
    // the county grid, while it's up
    if (have < d && gridUp) { gridKwh += d - have; have = d; }
    // the generator for the rest, while there's fuel
    if (have < d - 0.05 && genKw > 0) {
      let need = Math.min(d - have, genKw * 8);
      // a wood-gas unit first, while a mechanic tends it (sim/woodgas.ts)
      if (woodgasOn(s)) { const w = burnWood(s, need); gen += w; have += w; need -= w; genHours += w / genKw; }
      if (need > 0.05) {
        const fuel = s.stock.fuel * FUEL_UNIT_L - u.fuelL;
        const run = Math.min(need * FUEL_L_PER_KWH * genTune(s), Math.max(0, fuel));
        u.fuelL += run;
        while (u.fuelL >= FUEL_UNIT_L) { u.fuelL -= FUEL_UNIT_L; s.stock.fuel--; }
        const made = run / (FUEL_L_PER_KWH * genTune(s));
        gen += made; have += made; genHours += made / genKw;
        if (fuel <= 0.01) log(s, 'The generator is out of fuel.');
      }
    }
    // serve the loads in order of priority; the rest go without
    for (const o of loads) {
      if (have + 0.05 >= loadOf(o)) { have -= loadOf(o); lit.add(o.id); }
      else shed.push(o.id);
    }
    short += loads.filter(o => shed.includes(o.id)).reduce((a, o) => a + loadOf(o), 0);
  }
  generatorDay(s, genHours, (rnd * 7919) % 1);
  if (short > 0.5) log(s, `Power ran short by ${short.toFixed(1)} kWh: lamps tonight.`);
  u.batteryKwh = Math.min(newBat, capKwh);
  u.lit = [...lit];
  const bill = u.grid && gridUp ? gridKwh * GRID_USD_PER_KWH + GRID_USD_PER_DAY : 0;
  const credit = exported * NET_METER_USD_PER_KWH;
  s.money += credit - bill;
  // batteries fade ~2.5 % a year with use
  if (capKwh > 0) u.batteryFade = Math.min(0.4, u.batteryFade + 0.025 / 365);

  // ── water: well delivery (powered pumps need power), rain into storage, use ──
  let supply = 0, store = 0, irrigCap = 0;
  // a reservoir is drinkable once the water is filtered (the filtration shed, or a filter in the stockpile)
  const drinkOk = fin.some(st => st.kind === 'filtration_shed') || s.stock.water_filter >= 1 || s.stock.ro_system >= 1;
  for (const st of fin) {
    const def = UTILITY[st.kind];
    if (!def) continue;
    if (def.water) {
      const powered = !def.water.needsPower || lit.has(st.id);
      if (!u.broken.includes(st.id) && powered) supply += def.water.lpd * wellYield(s, st.kind);
      // pumps wear out: ~1 failure in 2 years of use
      if (def.water.needsPower && !u.broken.includes(st.id) && rnd < faultFactor(s) / 700) { u.broken.push(st.id); log(s, townOpen ? 'The well pump has failed. The well company is coming out ($850).' : 'The well pump has failed: a mechanic and a hardware kit to fix it.'); }
      // while the town works, the well company comes out and fixes it (playtest: an unrepaired pump in peacetime killed families)
      else if (u.broken.includes(st.id) && townOpen && rnd < 0.5) { u.broken = u.broken.filter(x => x !== st.id); s.money -= 850; log(s, 'The well company replaced the pump: $850.'); }
    }
    if (def.store && !(def.filtered && !drinkOk)) store += def.store;
    if (def.irrigation) irrigCap += def.irrigation;
    if (def.filtered && !drinkOk && def.store) irrigCap += def.store;
  }
  store += toteStorage(s);
  // a spring on the place runs year round (less in a drought), carried in buckets unless pumped
  if (s.site.spring) supply += SPRING_LPD * springK(s) * (s.disaster.kind === 'drought' && s.clock.t >= s.disaster.hitAt ? 0.4 : 1);
  // roofs on the water network with a cistern catch rain (gutters)
  let roof = 0;
  for (const st of fin) if (p.water.has(st.id) && p.nodes.some(o => p.water.get(o.id) === p.water.get(st.id) && UTILITY[o.kind]?.store)) roof += roofM2(kinds.get(st.id)!);
  // a dug pond or reservoir takes the rain on its own surface and a seep (or the creek) all year, and loses water in the summer heat
  const ponds = fin.filter(st => st.kind === 'pond').length, reservoirs = fin.filter(st => st.kind === 'reservoir').length;
  const perBasin = (rainMm(doy) * 330 * regionFor(s.site).rainMm / 400 * 0.8 + (s.site.creek ? 2200 : 600)) * (s.disaster.kind === 'drought' && s.clock.t >= s.disaster.hitAt ? 0.3 : 1) - (doy > 150 && doy < 250 ? 800 : 150);
  // the ponds (and a reservoir nobody filters) fill their own pool; a filtered reservoir fills the drinking store
  const toPool = (ponds + (drinkOk ? 0 : reservoirs)) * perBasin, toStore = (drinkOk ? reservoirs : 0) * perBasin;
  u.pondL = Math.max(0, Math.min(irrigCap, (u.pondL ?? 0) + toPool));
  // a dome's shell is a roof too (sim/dome/waterLoop.ts): rain and melt to the cistern; a greywater or recycle loop and the beds' condensate give water back, the cooling pads drink some
  const domeMm = rainMm(doy) * regionFor(s.site).rainMm / 400;
  const domeW = domeWaterFlows(s, domeMm, WATER_PLUMBED, id => p.water.has(id) && p.nodes.some(o => p.water.get(o.id) === p.water.get(id) && !!UTILITY[o.kind]?.store));
  // a dome's deep well gives the household what its cooling plant does not draw (sim/dome/live.ts domeWellHousehold)
  supply += domeWellHousehold(s).litersPerDay;
  const rainL = roof * rainMm(doy) * regionFor(s.site).rainMm / 400 * 0.8 + toStore + domeW.rainL;
  // the living drink and wash (playtest round 3: the dead and the taken were still counted, doubling a long game's water use)
  const people = s.personState.filter(ps => ps.needs?.died == null).length;
  const homePlumbed = fin.some(st => fitted(s, st.id, 'plumb') && (DRAW_KWH[st.kind] ?? 0) >= 5);
  const gardenUse = fin.some(st => st.kind === 'garden') && doy > 120 && doy < 270 ? (s.stock.greywater >= 1 && homePlumbed ? 200 : 400) : 0;
  // the orchard's drip line (sim/orchard.ts: young trees 7 L a day each, the dry months) is irrigation too
  const orchardUse = orchardWaterL(s) + tunnelWaterL(s) + aquas(s).length * AQUA.WATER_L;   // (the tunnels' drip lines and the aquaponics sump top-ups are irrigation too)
  // the garden and the orchard drink from the pond first: irrigation is what it is for
  const fromPond = Math.min(u.pondL ?? 0, gardenUse + orchardUse);
  u.pondL = (u.pondL ?? 0) - fromPond;
  // a dock's intake line pumps the lake for what the pond did not cover (sim/waterfront.ts)
  const fromLake = Math.min(lakeIntakeL(s), gardenUse + orchardUse - fromPond);
  const use = Math.max(0, people * (homePlumbed ? WATER_PLUMBED : WATER_CARRIED) + (gardenUse + orchardUse - fromPond - fromLake) + (fin.some(st => st.kind === 'chicken_coop') && !stockWater(s) ? 10 : 0) + domeW.coolL - domeW.reuseL - domeW.condL);
  // no power for the well pump (or it's dead): the hand pump down the same casing, as much as the day needs and arms allow
  let handL = 0, handH = 0;
  if (supply < use && handPumpReady(s)) {
    const lph = handPumpLph(s.site.gwDepth) * wellYield(s, 'well_drilled');
    handL = Math.min(use - supply, lph * handPumpHours(s));
    handH = lph > 0 ? handL / lph : 0;
    supply += handL;
  }
  u.storedL = Math.max(0, Math.min(store, u.storedL + rainL));
  let left = supply - use, shortL = 0;
  if (left < 0) { const take = Math.min(-left, u.storedL); u.storedL -= take; left += take; }
  else u.storedL = Math.min(store, u.storedL + left);
  // no supply at all: water is hauled from the creek (that's the default before any well)
  // in a drought the creek stops running: nothing to haul from either
  const creekDry = s.disaster.kind === 'drought' && s.clock.t >= s.disaster.hitAt;
  if (left < 0 && (supply + store > 0 || creekDry)) {
    // while the town works, what's short is bought (bottled water, the county water truck) instead of going without
    if (townOpen) { const cost = Math.round(-left * waterPrice(s)); s.money -= cost; if (cost > 30) log(s, `Bought ${gallonsText(-left)} of water in town ($${cost}).`); }
    // the pump's dead or the tank's dry: back to buckets from the creek (playtest: families died of thirst beside a running creek)
    else if (!creekDry) { u.hauling = true; if (!s.site.creek) u.haulFar = true; }
    else { shortL = -left; log(s, `Water ran short by ${gallonsText(shortL)}.`); }
  }
  const nameplate = fin.reduce((a, st) => a + (u.fried.includes(st.id) ? 0 : UTILITY[st.kind]?.solarKw ?? 0), 0);
  u.report = { hydroKwh: renew.hydroKwh, windKwh: renew.windKwh, exportKwh: exported, creditUsd: credit, wastedKwh: wasted, solarKw: nameplate, storedKwh: u.batteryKwh, capKwh, solarKwh: solar, drawKwh: draw, genKwh: gen, shortKwh: short, batteryPct: capKwh > 0 ? u.batteryKwh / capKwh : 0, gridKwh, billUsd: bill, shed, waterL: supply + Math.max(0, rainL), useL: use, shortL, storedL: u.storedL, handL, handH };
  u.lastDay = dayIndex(s.clock.t);
}

/** Drinking-water storage on the place (cisterns, the tower, totes, a filtered reservoir), liters. */
export function storageCapacity(s: GameState): number {
  const fin = s.structures.filter(isFinished);
  const drinkOk = fin.some(st => st.kind === 'filtration_shed') || s.stock.water_filter >= 1 || s.stock.ro_system >= 1;
  return fin.reduce((a, st) => { const d = UTILITY[st.kind]; return a + (d?.store && !(d.filtered && !drinkOk) ? d.store : 0); }, 0) + toteStorage(s);
}

/** Water in the ponds and an unfiltered reservoir (irrigation and fire only) and what they hold, liters. */
export function irrigationStore(s: GameState): { have: number; cap: number } {
  const fin = s.structures.filter(isFinished);
  const drinkOk = fin.some(st => st.kind === 'filtration_shed') || s.stock.water_filter >= 1 || s.stock.ro_system >= 1;
  const cap = fin.reduce((a, st) => { const d = UTILITY[st.kind]; return a + (d?.irrigation ?? 0) + (d?.filtered && !drinkOk && d.store ? d.store : 0); }, 0);
  return { have: Math.min(cap, s.utilities.pondL ?? 0), cap };
}

/** Repair a broken pump (hardware kit; a mechanic does it in an hour or two). */
export function repairPump(s: GameState, id: string): boolean {
  const kind = s.structures.find(x => x.id === id)?.kind;
  if (kind === 'generator_shed') return repairGenerator(s, id);
  const panels = kind && GROUND_ARRAYS.includes(kind) ? 2 : 0;
  if (!s.utilities.broken.includes(id) || s.stock.hardware < 1 || s.stock.solar_panel < panels) return false;
  s.stock.hardware--; s.stock.solar_panel -= panels;
  s.utilities.broken = s.utilities.broken.filter(x => x !== id);
  const k = s.structures.find(x => x.id === id)?.kind;
  log(s, k === 'micro_hydro' ? 'Intake weir and runner repaired: the turbine is back on line.' : k === 'wind_turbine' ? 'The turbine is repaired and turning again.' : panels ? 'New panels on the racks: the array is back.' : 'Pump repaired.');
  return true;
}

/** The spare an EMP-fried building needs (inverter, generator, pump). */
export const SPARE_FOR: Record<string, MaterialId> = { solar_array: 'inverter', garage_solar: 'inverter', lodge_solar: 'inverter', battery_shed: 'inverter', generator_shed: 'generator', well_drilled: 'pump' };

/** Put a spare into what the EMP fried (the spare and a hardware kit). */
export function replaceFried(s: GameState, id: string): string | null {
  const st = s.structures.find(x => x.id === id);
  if (!st || !s.utilities.fried.includes(id)) return 'nothing to fix';
  const spare = SPARE_FOR[st.kind];
  if (!spare || s.stock[spare] < 1) return `needs a spare ${spare ?? 'part'}`;
  if (s.stock.hardware < 1) return 'needs a hardware kit';
  s.stock[spare]--; s.stock.hardware--;
  s.utilities.fried = s.utilities.fried.filter(x => x !== id);
  log(s, `New ${spare} in: the ${sentenceName(st.kind)} runs again.`);
  return null;
}
