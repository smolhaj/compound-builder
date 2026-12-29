/**
 * Aging (docs/depth/aging.md): the slow wear of years 5 to 20, and who carries the place when the founders are old. Pure and seeded.
 *
 *  Wear      roofs, well pumps, the generator, wood and wire fences and the trucks each have a life in years (a roof 20 to 30, a pump 10 to
 *            15, a truck 8 to 12). Wear runs 0 (new) to 1 (end of life). Nothing fails below 0.85, and two warning lines come first.
 *  Choice    each spring the walk-around lists what is at 0.6 or more. Patch it, replace it, or defer (the default): a deferral costs
 *            nothing now and adds to the failure risk the readout prints.
 *  Failure   a tired item fails in a specific way, through the repair machinery that already exists: a leaking roof (a repair job), a
 *            broken pump, a generator that will not start, a rotted gap in the fence, a breakdown.
 *  Heirs     `carryLine` says who carries each trade in ten years; the heir apprentices to the best old hand.
 *
 * Standard difficulty only; Cozy and Hardcore never wear out and never fail. State: optional `GameState.aging` (save v159).
 */
import { sentenceName } from './kindName';
import { dayIndex, type GameState, type Structure } from './state';
import { isFinished } from './construction';
import { isHome } from './blueprints';
import { structureSince } from './paths';
import { addFix } from './improvements';
import { fleetOf, VEHICLES, type Vehicle } from './vehicles';
import { PERIMETER, runFinished, type PerimeterRun } from './perimeter';
import { pushDamage, openDamage } from './raidDamage';
import { mulberry32 } from './rng';
import { log } from './economy';
import { listCapped } from './words';
import { PRACTICED, SKILL_NAME, levelFor, teach, mentorSkill, type Practiced } from './skills';
import type { Person } from './family';
import type { Stock } from './materials';

export type AgeKind = 'roof' | 'pump' | 'generator' | 'fence' | 'vehicle';
export type AgeState = 'sound' | 'worn' | 'tired';

/** Nothing wears out into failure in the first two years. */
export const ACTIVE_FROM = 730;
export const REVIEW_DOY = 75;
export const WORN = 0.6, WARN = 0.7, TIRED = 0.85;
export const HAZARD_BASE = 0.0012, HAZARD_CAP = 0.01, DEFER_K = 0.5;
export const PATCH_GAIN = 0.25, PATCH_DECAY = 0.7;

export interface Aging {
  /** Day each item's wear counts from (patches move it forward; replacing resets it). */
  base: Record<string, number>;
  patches: Record<string, number>;
  /** Spring walk-arounds an item went through at 0.6 or more without being patched or replaced. */
  deferred: Record<string, number>;
  /** Highest warning line already said (1 = worn, 2 = tired). */
  warned: Record<string, number>;
  /** Items now failed, and the day; some remember the repair job that stands for them. */
  down: Record<string, { day: number; ref?: string }>;
  /** Last year the walk-around ran, and whether an item was maintained since. */
  reviewYear: number;
  touched: Record<string, number>;
  /** The chosen heir (a person id); absent: the youngest grown kin. */
  heir?: string;
}
export const newAging = (): Aging => ({ base: {}, patches: {}, deferred: {}, warned: {}, down: {}, reviewYear: -1, touched: {} });
export const agingOf = (s: GameState): Aging => (s.aging ??= newAging());
export const agingOn = (s: GameState): boolean => s.disaster.difficulty === 'standard';

/** Nominal life in years by kind (the seeded factor gives each item 0.8 to 1.2 of it). */
const FENCE_LIFE: Partial<Record<string, number>> = { split_rail: 15, log_palisade: 15, barbed_wire: 20, woven_wire: 20, chain_link: 25 };
const FENCE_PRICE: Partial<Record<string, number>> = { chain_link: 14 };
export const LIFE = { roof: 25, pump: 12.5, generator: 15, vehicle: 10 } as const;
const ROOF_LIFE: Partial<Record<string, number>> = { log_house: 30, timber_cabin: 30, stone_house: 30, timber_frame: 28, trailer: 18, travel_trailer: 15, rv_camper: 15, modular_home: 22, container_house: 35, metal_garage: 35, chicken_coop: 18 };
const ROOFED = new Set(['barn', 'sheep_barn', 'workshop', 'metal_garage', 'chicken_coop', 'guest_house', 'moms_house', 'cottage']);

/** Parts and prices of the two jobs. Shops open: money. Shops closed: the stockpile. */
interface Job { usd: number; goods: Partial<Stock> }
interface Jobs { patch: Job; replace: Job }
const FT_PER_UNIT = 20;

export interface AgeItem {
  id: string; kind: AgeKind; name: string;
  /** 0 new, 1 end of life. */
  wear: number;
  /** Years of life the item has left at its own pace (0 when past it). */
  yearsLeft: number;
  state: AgeState;
  /** Percent chance it fails in the next twelve months, as things stand. */
  risk: number;
  jobs: Jobs;
  down: boolean;
  deferred: number;
}

const hash = (seed: number, id: string): number => { let h = seed >>> 0; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x45d9f3b) >>> 0; return h; };
/** The item's own pace: 0.8 to 1.2 of the nominal life, fixed by the seed and its id. */
export const lifeFactor = (seed: number, id: string): number => 0.8 + 0.4 * mulberry32(hash(seed, id))();

const kindName = (kind: string): string => sentenceName(kind);   // (called, never copied: scripts/importOrder.test.ts)

/** The daily chance an item fails (zero below the tired line). */
export function hazard(wear: number, deferred: number): number {
  if (wear < TIRED) return 0;
  return Math.min(HAZARD_CAP, HAZARD_BASE * ((wear - TIRED) / (1 - TIRED))) * (1 + DEFER_K * deferred) * (wear >= TIRED ? 1 : 0);
}
/** A year from now, as a percent. */
export function yearRisk(wear: number, lifeDays: number, deferred: number): number {
  let keep = 1;
  for (let d = 0; d < 365; d += 5) keep *= (1 - hazard(wear + d / lifeDays, deferred)) ** 5;
  return Math.round((1 - keep) * 100);
}
export const stateOf = (w: number): AgeState => w >= TIRED ? 'tired' : w >= WORN ? 'worn' : 'sound';

interface Raw { id: string; kind: AgeKind; name: string; since: number; lifeYears: number; jobs: Jobs; ref: string }

function roofJobs(st: Structure): Jobs {
  const big = isHome(st.kind) ? 9000 : st.kind === 'barn' || st.kind === 'sheep_barn' ? 6500 : 3500;
  return { patch: { usd: 700, goods: { hardware: 1, roofing: 2 } }, replace: { usd: big, goods: { roofing: Math.round(big / 700), lumber: 3, hardware: 2 } } };
}
const runFt = (r: PerimeterRun): number => { let l = 0; for (let i = 1; i < r.pts.length; i++) l += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return Math.round(l * FT_PER_UNIT); };

/** Everything that wears, with where its clock started. (Pure read; the start days of used things are set the first time they are seen.) */
function rawItems(s: GameState): Raw[] {
  const out: Raw[] = [];
  const day = dayIndex(s.clock.t);
  for (const st of s.structures) {
    if (!isFinished(st)) continue;
    const since = structureSince(s, st);
    if (since === null) continue;
    if (isHome(st.kind) || ROOFED.has(st.kind)) out.push({ id: `roof:${st.id}`, kind: 'roof', name: `${kindName(st.kind)} roof`, since, lifeYears: ROOF_LIFE[st.kind] ?? LIFE.roof, jobs: roofJobs(st), ref: st.id });
    if (st.kind.startsWith('well_')) out.push({ id: `pump:${st.id}`, kind: 'pump', name: st.kind === 'well_hand' ? 'hand pump' : 'well pump', since, lifeYears: LIFE.pump, ref: st.id, jobs: st.kind === 'well_hand' ? { patch: { usd: 90, goods: { hardware: 1 } }, replace: { usd: 320, goods: { hardware: 2, pipe: 1 } } } : { patch: { usd: 180, goods: { hardware: 1 } }, replace: { usd: 850, goods: { hardware: 3, pipe: 2 } } } });
    if (st.kind === 'generator_shed') out.push({ id: `gen:${st.id}`, kind: 'generator', name: 'generator', since, lifeYears: LIFE.generator, ref: st.id, jobs: { patch: { usd: 650, goods: { hardware: 1, vehicle_parts: 1 } }, replace: { usd: 4200, goods: { hardware: 4, vehicle_parts: 3 } } } });
  }
  for (const r of s.perimeter) {
    const life = FENCE_LIFE[r.kind];
    if (!life || !runFinished(r) || r.finishedAt === null) continue;
    const ft = Math.max(20, runFt(r)), per = FENCE_PRICE[r.kind] ?? 9;
    out.push({ id: `fence:${r.id}`, kind: 'fence', name: `${PERIMETER[r.kind].name.toLowerCase()} (${ft} ft)`, since: dayIndex(r.finishedAt), lifeYears: life, ref: r.id, jobs: { patch: { usd: Math.round(ft * per * 0.33), goods: { hardware: 1, lumber: 1 } }, replace: { usd: ft * per, goods: { lumber: Math.ceil(ft / 40), wire: Math.ceil(ft / 80), hardware: 2 } } } });
  }
  for (const v of fleetOf(s)) {
    if (v.kind === 'trailer') continue;
    out.push({ id: `veh:${v.id}`, kind: 'vehicle', name: VEHICLES[v.kind].name.toLowerCase(), since: day - 3 * 365, lifeYears: LIFE.vehicle, ref: v.id, jobs: { patch: { usd: 450, goods: { vehicle_parts: 1 } }, replace: { usd: 3200, goods: { vehicle_parts: 4, hardware: 2 } } } });
  }
  return out;
}

function toItem(s: GameState, A: Aging, r: Raw): AgeItem {
  const day = dayIndex(s.clock.t);
  const base = A.base[r.id] ?? r.since;
  const lifeDays = r.lifeYears * 365 * lifeFactor(s.seed, r.id);
  const wear = Math.max(0, (day - base) / lifeDays);
  const def = A.deferred[r.id] ?? 0;
  return { id: r.id, kind: r.kind, name: r.name, wear, yearsLeft: Math.max(0, (1 - wear) * lifeDays / 365), state: stateOf(wear), risk: yearRisk(wear, lifeDays, def), jobs: r.jobs, down: !!A.down[r.id], deferred: def };
}

/** Everything that wears, worst first. */
export function agingItems(s: GameState): AgeItem[] {
  const A = agingOf(s);
  return rawItems(s).map(r => toItem(s, A, r)).sort((a, b) => b.wear - a.wear);
}
/** What the readout lists: worn or tired, or failed. */
export const wearingOut = (s: GameState): AgeItem[] => agingItems(s).filter(i => i.state !== 'sound' || i.down);

const shopsOpen = (s: GameState): boolean => s.disaster.tracks.stores >= 0.5 && s.disaster.tracks.banks >= 0.25;
const lacking = (s: GameState, g: Partial<Stock>): string | null => { for (const [k, n] of Object.entries(g)) if ((s.stock[k as keyof Stock] ?? 0) < (n as number)) return `${kindName(k)} (${n})`; return null; };

/** Why a job cannot be done now, or null. */
export function maintainProblem(s: GameState, id: string, job: 'patch' | 'replace'): string | null {
  if (!agingOn(s)) return 'nothing wears out on this difficulty';
  const it = agingItems(s).find(i => i.id === id);
  if (!it) return 'no such thing';
  if (it.down) return 'it has already failed: mend it first';
  const j = it.jobs[job];
  if (shopsOpen(s)) return s.money >= j.usd ? null : `needs $${j.usd.toLocaleString('en-US')}`;
  const miss = lacking(s, j.goods);
  return miss ? `the shops are closed: needs ${miss} from the stockpile` : null;
}

/** Patch or replace one item. Returns why not, or null when done. */
export function maintain(s: GameState, id: string, job: 'patch' | 'replace'): string | null {
  const why = maintainProblem(s, id, job);
  if (why) return why;
  const A = agingOf(s), it = agingItems(s).find(i => i.id === id)!, j = it.jobs[job];
  if (shopsOpen(s)) s.money -= j.usd; else for (const [k, n] of Object.entries(j.goods)) s.stock[k as keyof Stock] -= n as number;
  const day = dayIndex(s.clock.t), raw = rawItems(s).find(r => r.id === id)!;
  const lifeDays = raw.lifeYears * 365 * lifeFactor(s.seed, id);
  if (job === 'replace') { A.base[id] = day; A.patches[id] = 0; }
  else { const n = A.patches[id] ?? 0; A.base[id] = (A.base[id] ?? raw.since) + PATCH_GAIN * PATCH_DECAY ** n * lifeDays; A.base[id] = Math.min(A.base[id], day); A.patches[id] = n + 1; }
  A.deferred[id] = 0; A.warned[id] = 0; A.touched[id] = calYear(s);
  log(s, job === 'patch' ? `Patched the ${it.name}.` : `Replaced the ${it.name}.`);
  return null;
}

const calYear = (s: GameState): number => Math.floor(dayIndex(s.clock.t) / 365);

// ── failures ──

function failItem(s: GameState, A: Aging, it: AgeItem, raw: Raw, r: () => number): string | null {
  const day = dayIndex(s.clock.t);
  switch (it.kind) {
    case 'roof': {
      const st = s.structures.find(x => x.id === raw.ref);
      if (!st) return null;
      const poor = it.wear > 1.1;
      if (!addFix(st, { part: 'roof', cond: poor ? 'poor' : 'fair', done: 0, hours: poor ? 160 : 30, supplied: false })) return null;
      A.down[it.id] = { day };
      return `The ${it.name} is leaking: water is coming through. It needs ${poor ? 'stripping and a new roof' : 'patching'} before the next rain.`;
    }
    case 'pump': {
      const u = s.utilities;
      if (u.broken.includes(raw.ref)) return null;
      u.broken.push(raw.ref); A.down[it.id] = { day };
      return `The ${it.name} has worn out and quit. It is ${Math.round(it.wear * 100 / 1)} percent through its life: a hardware kit and a mechanic, or the well company.`;
    }
    case 'generator': {
      A.down[it.id] = { day };
      return 'The generator will not start: it is worn out. A hardware kit, spare parts and a mechanic get it going, or a new one.';
    }
    case 'fence': {
      const run = s.perimeter.find(x => x.id === raw.ref);
      if (!run || run.pts.length < 2) return null;
      const i = 1 + Math.floor(r() * (run.pts.length - 1)), [ax, az] = run.pts[i - 1], [bx, bz] = run.pts[i], t = 0.2 + 0.6 * r();
      const d = pushDamage(s, { kind: 'breach', x: ax + (bx - ax) * t, z: az + (bz - az) * t, runId: run.id, hours: 10, bill: { lumber: 1, hardware: 1 }, what: 'a rotted section of fence' });
      if (!d) return null;
      A.down[it.id] = { day, ref: d.id };
      return `A rotted section of the ${it.name} has given way: there is a gap in the line until it is mended.`;
    }
    case 'vehicle': {
      const v = fleetOf(s).find(x => x.id === raw.ref);
      if (!v || v.down || v.away || v.condition <= 0) return null;
      const part = (['engine', 'transmission', 'axle', 'alternator'] as const)[Math.floor(r() * 4)];
      v.down = { since: day, part }; A.down[it.id] = { day };
      return `The ${it.name} has broken down: worn out, its ${part} gave out.`;
    }
  }
}

/** Has the failed item been mended (by the family or the shop)? */
function mended(s: GameState, id: string, d: { day: number; ref?: string }): boolean {
  const [k, ref] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  if (k === 'roof') { const st = s.structures.find(x => x.id === ref); return !st || !(st.fixes ?? []).some(f => f.part === 'roof' && f.done < f.hours); }
  if (k === 'pump') return !s.utilities.broken.includes(ref);
  if (k === 'fence') return !openDamage(s).some(x => x.id === d.ref);
  if (k === 'veh') { const v = fleetOf(s).find(x => x.id === ref); return !v || !v.down; }
  return false;
}

/** The generator is mended by hand: a hardware kit and parts, with someone who knows engines, in three days. */
export const generatorDown = (s: GameState, structId: string): boolean => !!s.aging?.down[`gen:${structId}`];
export function mendGenerator(s: GameState, id: string): string | null {
  const A = agingOf(s);
  if (!A.down[id]) return 'it is running';
  const mech = Math.max(0, ...s.people.map(p => p.skills.mechanic ?? 0));
  if (shopsOpen(s) && s.money >= 1200) { s.money -= 1200; delete A.down[id]; A.base[id] = (A.base[id] ?? dayIndex(s.clock.t)) + 0; renew(s, A, id, 0.3); log(s, 'The generator was repaired by a shop ($1,200).'); return null; }
  if (mech < 1) return 'nobody here knows engines (mechanic 1)';
  if ((s.stock.hardware ?? 0) < 1 || (s.stock.vehicle_parts ?? 0) < 1) return 'needs a hardware kit and spare parts';
  s.stock.hardware -= 1; s.stock.vehicle_parts -= 1; delete A.down[id]; renew(s, A, id, 0.15); log(s, 'The generator is running again.');
  return null;
}

/** An item is mended after failing: it is not new, but it is given back this much of its life. */
function renew(s: GameState, A: Aging, id: string, back: number): void {
  const raw = rawItems(s).find(r => r.id === id);
  if (!raw) return;
  const day = dayIndex(s.clock.t), lifeDays = raw.lifeYears * 365 * lifeFactor(s.seed, id);
  A.base[id] = Math.min(day, day - Math.max(0, (1 - back)) * lifeDays * 0.9);
  A.deferred[id] = 0; A.warned[id] = 1;
}

/** Spring walk-around line and the deferral count; returns the log lines. */
function review(s: GameState, A: Aging, items: AgeItem[]): string[] {
  const year = calYear(s);
  if (A.reviewYear === year) return [];
  A.reviewYear = year;
  const listed = items.filter(i => i.state !== 'sound' && !i.down);
  // (two pumps read "well pump, well pump...": a name once, with its count)
  const namesOnce = (names: string[]): string => listCapped([...new Set(names)].map(n => { const k = names.filter(x => x === n).length; return k > 1 ? `${n} ×${k}` : n; }));
  const out: string[] = [];
  for (const i of listed) {
    if (A.touched[i.id] !== year - 1 && A.touched[i.id] !== year) A.deferred[i.id] = (A.deferred[i.id] ?? 0) + 1;
  }
  if (listed.length) {
    const patch = listed.reduce((a, i) => a + i.jobs.patch.usd, 0), all = listed.reduce((a, i) => a + i.jobs.replace.usd, 0);
    out.push(`Spring walk-around: ${listed.length} thing${listed.length > 1 ? 's' : ''} wearing out (${namesOnce(listed.map(i => i.name))}). About $${patch.toLocaleString('en-US')} to patch them all, $${all.toLocaleString('en-US')} to replace. The Board shows each one's risk if you wait.`);
  }
  return out;
}

/** The day's wear: warnings, failures, mending, the spring walk-around and the heir's lessons. Returns log lines. */
export function agingDay(s: GameState): string[] {
  if (!agingOn(s)) return [];
  const day = dayIndex(s.clock.t);
  const A = agingOf(s), out: string[] = [];
  // a vehicle is first seen already three years in (a used truck); fix its start day so it keeps wearing
  for (const v of fleetOf(s)) if (v.kind !== 'trailer' && A.base[`veh:${v.id}`] === undefined) A.base[`veh:${v.id}`] = day - 3 * 365;
  if (day < 365) return [];
  const raws = rawItems(s), byId = new Map(raws.map(r => [r.id, r]));
  const items = raws.map(r => toItem(s, A, r));
  for (const [id, d] of Object.entries(A.down)) {
    if (!byId.has(id)) { delete A.down[id]; continue; }
    if (id.startsWith('gen:')) continue;
    if (mended(s, id, d)) { delete A.down[id]; renew(s, A, id, 0.35); }
  }
  for (const it of items) {
    if (A.down[it.id]) continue;
    const w = A.warned[it.id] ?? 0;
    if (it.wear >= TIRED && w < 2) { A.warned[it.id] = 2; out.push(`The ${it.name} is tired: ${it.risk} percent it fails this year. Patch or replace it before it does.`); }
    else if (it.wear >= WARN && w < 1) { A.warned[it.id] = 1; out.push(`The ${it.name} is showing its age (about ${Math.max(1, Math.round(it.yearsLeft))} years left at this rate).`); }
    if (day >= ACTIVE_FROM && it.wear >= TIRED) {
      const r = mulberry32(hash(s.seed ^ day, it.id));
      if (r() < hazard(it.wear, it.deferred)) { const line = failItem(s, A, it, byId.get(it.id)!, r); if (line) out.push(line); }
    }
  }
  const doy = (day + s.clock.startDoy - 1) % 365 + 1;
  if (doy === REVIEW_DOY && day >= ACTIVE_FROM - 365) out.push(...review(s, A, items));
  out.push(...apprenticeDay(s));
  for (const l of out) log(s, l);
  return [];
}

// ── who carries this place ──

export const TASKS: ReadonlyArray<{ skill: Practiced; label: string }> = [
  { skill: 'builder', label: 'building' }, { skill: 'gardener', label: 'the garden' }, { skill: 'medic', label: 'doctoring' },
  { skill: 'mechanic', label: 'engines' }, { skill: 'husbandry', label: 'the animals' }, { skill: 'leadership', label: 'running things' },
];
/** A person is still working this many years from now at or below this age today. */
export const WORKING_UNTIL = 72, HORIZON = 10;

const livingHere = (s: GameState): Person[] => s.people.filter(p => { const n = s.personState.find(x => x.id === p.id)?.needs; return !!n && n.died == null && !n.taken && !n.left; });
const workingIn10 = (p: Person): boolean => p.age + HORIZON <= WORKING_UNTIL;

export interface Carry { skill: Practiced; label: string; now: { name: string; level: number; age: number } | null; later: { name: string; level: number; age: number } | null; gap: boolean }
export function carriers(s: GameState): Carry[] {
  const people = livingHere(s).filter(p => !(p.kid && p.age < 8));
  return TASKS.map(t => {
    const rank = (list: Person[]) => list.map(p => ({ p, lv: levelFor(s, p, t.skill) })).sort((a, b) => b.lv - a.lv || a.p.age - b.p.age)[0];
    const pack = (x?: { p: Person; lv: number }) => x && x.lv >= 1 ? { name: x.p.first, level: Math.floor(x.lv), age: x.p.age } : null;
    const now = pack(rank(people)), later = pack(rank(people.filter(workingIn10)));
    return { skill: t.skill, label: t.label, now, later, gap: !later || later.level < 3 };
  });
}

/** One plain line: who carries this place in ten years. */
export function carryLine(s: GameState): string {
  const people = livingHere(s), keep = people.filter(workingIn10);
  const c = carriers(s), gaps = c.filter(x => x.gap && x.now && x.now.level >= 3);
  const head = `In ${HORIZON} years ${keep.length} of the ${people.length} here are still working${keep.length ? ` (${keep.slice(0, 4).map(p => p.first).join(', ')}${keep.length > 4 ? '...' : ''})` : ''}.`;
  if (!keep.length) return `${head} Nobody who is here now will still be working: take someone in or raise children.`;
  if (!gaps.length) return `${head} Every trade the place leans on has someone to carry it.`;
  return `${head} Nobody young enough knows ${gaps.map(g => `${g.label} (only ${g.now!.name}, ${g.now!.age})`).join(', ')}.`;
}

/** The heir: the player's pick, else the youngest grown or nearly grown kin. */
export function heirOf(s: GameState): Person | null {
  const A = s.aging, people = livingHere(s);
  const chosen = A?.heir && people.find(p => p.id === A.heir);
  if (chosen) return chosen;
  const cand = people.filter(p => p.age >= 12 && p.age <= 40 && (p.kin || p.bornHere || p.parents?.length));
  return cand.sort((a, b) => a.age - b.age)[0] ?? null;
}
export function chooseHeir(s: GameState, id: string | undefined): void { const A = agingOf(s); if (id) A.heir = id; else delete A.heir; }

export const APPRENTICE_HOURS = 1 / 3;
/** Each day the heir learns a little from the best old hand; returns log lines (once a year it says who is learning what). */
function apprenticeDay(s: GameState): string[] {
  const heir = heirOf(s);
  if (!heir) return [];
  const people = livingHere(s).filter(p => p.id !== heir.id && p.age >= heir.age + 15);
  let best: { m: Person; k: Practiced; g: number } | null = null;
  for (const m of people) {
    const k = mentorSkill(s, m.id, heir.id);
    if (!k) continue;
    const g = levelFor(s, m, k) - levelFor(s, heir, k) + (m.age >= 55 ? 1 : 0);
    if (!best || g > best.g) best = { m, k, g };
  }
  if (!best) return [];
  teach(s, best.m.id, heir.id, best.k, APPRENTICE_HOURS);
  const A = agingOf(s);
  if (A.warned[`heir:${heir.id}:${best.k}`] === undefined) { A.warned[`heir:${heir.id}:${best.k}`] = 1; return [`${heir.first} is apprenticing with ${best.m.first} in ${SKILL_NAME[best.k].toLowerCase()}.`]; }
  return [];
}

export const PRACTICE_LIST = PRACTICED;
export type { Vehicle };
