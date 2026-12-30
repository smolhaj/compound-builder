/**
 * The last act of an invasion: the crew that came through the wall fights its way into the house, room by room (cinematic; sim/breach.ts has
 * the legend of what is real). Pure and seeded.
 *
 * REAL: the sim decides who is hurt or killed and when (its `wound` / `death` events stay exactly where they were), that the crew got through
 * the line, and how the fight ends (`end.result`, kept). CINEMATIC: where everybody stands once the defenders are back in the house, the door
 * the crew comes through, the exchange of fire room to room (shots drawn as misses, never counted as rounds spent: the report reads the sim's
 * own battle), the callouts, who drags a wounded defender to the back room, and the crew pulling out with what it took when the family still
 * holds. The sim's battle is short after the break (about twenty seconds), so the scene is stretched by `ASSAULT_EXTRA` seconds at staging.
 *
 * The rooms come from the walk-mode colliders the house is really built with (`blocked`), so nobody walks through a wall: a grid over the
 * footprint, a flood from the yard to find the door, and breadth-first paths from the door to the rooms.
 */
import type { Battle, BattleEvent, BattleUnit } from './battleTypes';
import { mulberry32 } from './rng';
import { LineDirector, type Ctx } from './raidDialogue';
import { analyzeHouse } from './houseRooms';
import { planInterior, type InteriorOut } from './interiorTactics';
import { styleMercy } from './mercy';

/** Seconds added to a scene that breaks the line (the staging adds them to the plan; this planner fills them). */
export const ASSAULT_EXTRA = 80;
export interface Box2 { x0: number; z0: number; x1: number; z1: number }
export interface AssaultCtx {
  box: Box2;
  /** Can a body (radius ~0.04) not stand at (x, z)? The walk-mode collision of the world. */
  blocked: (x: number, z: number) => boolean;
  seed: number;
  /** The scene's line picker (one for the whole cutscene, so no line is said twice): the invasion's own if absent. */
  dir?: LineDirector;
  /** A person's first name for a unit id (names in the callouts); absent = nameless lines. */
  nameOf?: (unitId: string) => string | undefined;
  /** The ids of the people too young to fight (the sim shelters them: `canFight` in sim/battle.ts). In the house they hide, never hold the door with a rifle; absent = only units already marked `civilian` hide. */
  childIds?: ReadonlySet<string>;
}

/** What a man calls a kind of goods he carries out. */
const LOOT_WORD: Record<string, string> = { canned: 'food', staples: 'food', frozen: 'food', fresh: 'food', fuel: 'fuel', meds: 'medicine', ifak: 'medicine', ammo: 'ammo', guns: 'guns', animals: 'food' };

export const CELL = 0.06, RUN = 1.1, PAD = 0.7;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Grid { x0: number; z0: number; nx: number; nz: number; free: Uint8Array; inside: Uint8Array; reach: Uint8Array }
const cx = (g: Grid, i: number) => g.x0 + (i + 0.5) * CELL, cz = (g: Grid, j: number) => g.z0 + (j + 0.5) * CELL;
const N4: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * The lines the quiet stretches of a house fight are filled with (nobody speaks for 4 s): only ones that are true whatever is happening. A call that
 * reports a state of the fight is never filler: "the room is clear" is said only by interiorTactics when the room really is empty of the family,
 * and "covering fire" only by a defender whose shots are in the plan (src/sim/interiorTactics.ts).
 */
export const FILL_RAIDER: Ctx[] = ['clear_room', 'search', 'pie_corner', 'rally'];
/** What they say before the door gives (nobody calls a room empty from the yard). */
const AT_DOOR: Ctx[] = ['stack_door'], IN_YARD: Ctx[] = ['breach'];
export const FILL_DEFENDER: Ctx[] = ['hold_room', 'rally', 'pie_corner'];

export function buildGrid(ctx: AssaultCtx): Grid | null {
  const { box } = ctx;
  const x0 = box.x0 - PAD, z0 = box.z0 - PAD, nx = Math.ceil((box.x1 - box.x0 + 2 * PAD) / CELL), nz = Math.ceil((box.z1 - box.z0 + 2 * PAD) / CELL);
  if (nx * nz > 90000) return null;
  const g: Grid = { x0, z0, nx, nz, free: new Uint8Array(nx * nz), inside: new Uint8Array(nx * nz), reach: new Uint8Array(nx * nz) };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = cx(g, i), z = cz(g, j);
    g.free[j * nx + i] = ctx.blocked(x, z) ? 0 : 1;
    g.inside[j * nx + i] = x > box.x0 + 0.03 && x < box.x1 - 0.03 && z > box.z0 + 0.03 && z < box.z1 - 0.03 ? 1 : 0;
  }
  // flood from a free border cell
  let start = -1;
  for (let i = 0; i < nx && start < 0; i++) if (g.free[i]) start = i;
  if (start < 0) return null;
  const q = [start]; g.reach[start] = 1;
  for (let h = 0; h < q.length; h++) {
    const c = q[h], ci = c % nx, cj = (c - ci) / nx;
    for (const [dx, dz] of N4) {
      const ni = ci + dx, nj = cj + dz;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const n = nj * nx + ni;
      if (g.free[n] && !g.reach[n]) { g.reach[n] = 1; q.push(n); }
    }
  }
  return g;
}

interface Layout { door: { x: number; z: number }; out: { x: number; z: number }; inside: { x: number; z: number }; path: (to: number) => Array<{ x: number; z: number }>; cells: Array<{ idx: number; d: number }>; hall: number; rooms: number[]; back: number; at: (idx: number) => { x: number; z: number } }

function layoutOf(g: Grid, toward: { x: number; z: number }): Layout | null {
  const { nx, nz } = g;
  const interior: number[] = [];
  for (let k = 0; k < nx * nz; k++) if (g.inside[k] && g.reach[k]) interior.push(k);
  if (interior.length < 25) return null;
  // door cells: interior cells with a free reachable non-interior neighbour; take the one nearest the side the crew comes from
  let door = -1, best = Infinity, outCell = -1;
  for (const k of interior) {
    const i = k % nx, j = (k - i) / nx;
    for (const [dx, dz] of N4) {
      const ni = i + dx, nj = j + dz;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const n = nj * nx + ni;
      if (!g.inside[n] && g.free[n] && g.reach[n]) {
        const d = Math.hypot(cx(g, i) - toward.x, cz(g, j) - toward.z);
        if (d < best) { best = d; door = k; outCell = n; }
      }
    }
  }
  if (door < 0) return null;
  // breadth-first from the door through the interior
  const dist = new Int32Array(nx * nz).fill(-1), par = new Int32Array(nx * nz).fill(-1);
  const q = [door]; dist[door] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h], ci = c % nx, cj = (c - ci) / nx;
    for (const [dx, dz] of N4) {
      const ni = ci + dx, nj = cj + dz;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const n = nj * nx + ni;
      if (g.inside[n] && g.reach[n] && dist[n] < 0) { dist[n] = dist[c] + 1; par[n] = c; q.push(n); }
    }
  }
  const cells = q.map(idx => ({ idx, d: dist[idx] }));
  const far = cells[cells.length - 1].d || 1;
  const at = (idx: number) => ({ x: cx(g, idx % nx), z: cz(g, Math.floor(idx / nx)) });
  const spread = (target: number, taken: number[]) => {
    let pick = -1, bestE = Infinity;
    for (const c of cells) {
      const p = at(c.idx);
      if (taken.some(t => Math.hypot(at(t).x - p.x, at(t).z - p.z) < 0.34)) continue;
      const e = Math.abs(c.d - target * far);
      if (e < bestE) { bestE = e; pick = c.idx; }
    }
    return pick >= 0 ? pick : cells[Math.min(cells.length - 1, Math.floor(target * cells.length))].idx;
  };
  const taken: number[] = [];
  const back = spread(1, taken); taken.push(back);
  const roomA = spread(0.6, taken); taken.push(roomA);
  const roomB = spread(0.38, taken); taken.push(roomB);
  const hall = spread(0.18, taken);
  const path = (to: number) => {
    const raw: number[] = [];
    for (let c = to; c >= 0; c = par[c]) raw.push(c);
    raw.reverse();
    const pts: Array<{ x: number; z: number }> = [];
    let last = at(raw[0]);
    for (let k = 1; k < raw.length; k++) { const p = at(raw[k]); if (Math.hypot(p.x - last.x, p.z - last.z) >= 0.26 || k === raw.length - 1) { pts.push(p); last = p; } }
    return pts;
  };
  const oi = outCell % nx, oj = (outCell - oi) / nx;
  return { door: at(door), out: { x: cx(g, oi), z: cz(g, oj) }, inside: at(hall), path, cells, hall, rooms: [roomA, roomB], back, at };
}

type Pos = Map<string, { x: number; z: number }>;
function positionsAt(b: Battle, t: number): Pos {
  const pos: Pos = new Map(b.units.map(u => [u.id, { x: u.x, z: u.z }]));
  for (const e of b.events) if (e.t <= t && (e.kind === 'move' || e.kind === 'cover')) pos.set(e.unit, { x: e.x, z: e.z });
  return pos;
}

/** Seconds after somebody ran indoors in which a round that lands on them was fired while they were still in the yard (the sim lands a shot up to a second after it is fired, a burst a little later). Nobody is shot at in the rooms before the door is down, six seconds at the least. */
const IN_THE_AIR = 2.5;
/**
 * Did the sim's crew get INTO the house? `overrun` says so itself. A `breached` fight with `raid.reached === 'house'` only says that they came to the door (`reachedStage`: a man
 * within 1.8 of the house); whether it gave is in what became of the people hiding in the rooms: `hidingFate` leaves every one of them `hid` while the door holds, and only a crew that
 * has had the house longer than its door (`doorSeconds`) finds anybody. So: somebody in the rooms was found (or shot at) = they were in; all of them `hid` = the door held.
 * `home` is the house (people sheltering in it are sent to exactly that spot), `childIds` the people ids of the children, who never stand a post. Read on the sim's own battle, before
 * the scene moves anybody. Pure.
 */
export function houseEntered(b: Battle, home: { x: number; z: number }, childIds: ReadonlySet<string>): boolean {
  const end = b.events.find(e => e.kind === 'end') as Extract<BattleEvent, { kind: 'end' }> | undefined, br = b.events.find(e => e.kind === 'breach');
  if (!end || !br || (end.result !== 'overrun' && end.result !== 'breached')) return false;
  if (end.result === 'overrun') return true;
  if (!b.raid) return houseAssaultWanted(b);   // (an older save's battle: as it was read then)
  if (b.raid.reached !== 'house') return false;
  const last = new Map<string, { x: number; z: number; t: number }>(), ran = new Set((b.fates ?? []).filter(f => f.fate === 'fled').map(f => f.unit));   // (one who ran for the house at the very end was shot at in the yard)
  for (const e of b.events) if (e.kind === 'move' || e.kind === 'cover') last.set(e.unit, e);
  const side = new Map(b.units.map(u => [u.id, u.side]));
  const inRooms = new Set(b.units.filter(u => u.side === 'home' && !u.machine && ((u.personId !== undefined && childIds.has(u.personId)) || (Math.abs((last.get(u.id)?.x ?? Infinity) - home.x) < 0.02 && Math.abs((last.get(u.id)?.z ?? Infinity) - home.z) < 0.02))).map(u => u.id));
  return (b.fates ?? []).some(f => inRooms.has(f.unit) && f.fate !== 'hid' && f.fate !== 'fled')
    || b.events.some(e => e.kind === 'shot' && e.t > br.t && side.get(e.from) === 'raider' && !!e.to && inRooms.has(e.to) && !ran.has(e.to) && (last.get(e.to)?.t ?? Infinity) + IN_THE_AIR < e.t);
}

/**
 * Does the fight reach the house? Only an `overrun` (the houses fell) or a crew that really got to the house door (`raid.reached === 'house'`) gets the
 * house assault. A line broken but held (`repelled` / `fled`: the crew beaten back) or a crew that only holds the yard (`breached`, houses standing) never
 * plays it: the family goes straight to its aftermath (grave, cleanup, repair). A staged battle carries the answer (`inHouse`, from `houseEntered`). A battle with no raid facts (an older save's) keeps `breached` as it was.
 */
export function houseAssaultWanted(b: Battle): boolean {
  const end = b.events.find(e => e.kind === 'end') as Extract<BattleEvent, { kind: 'end' }> | undefined;
  if (!end || !b.events.some(e => e.kind === 'breach')) return false;
  if (end.result === 'overrun') return true;
  if (end.result === 'breached' && b.inHouse !== undefined) return b.inHouse;
  if (end.result === 'breached') return !b.raid || b.raid.reached === 'house';
  return false;
}

/** A man at the wall of a house stands this far off its footprint (world units). */
const OFF_WALL = 0.35;
/**
 * The line is broken but the house door held (`inHouse` false): the crew stays out of the house. The sim walks every man of it to within a step of the house's middle; in the picture he
 * stops outside the walls on the side he came from, spread along them, and where the crew came to the door two men try it and it holds. Nothing else is touched.
 */
export function holdDoor(b: Battle, ctx: AssaultCtx, br: { t: number; x: number; z: number }): Battle {
  const { box } = ctx, cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2, hw = (box.x1 - box.x0) / 2, hd = (box.z1 - box.z0) / 2;
  const men = b.units.filter(u => u.side === 'raider' && !u.machine).map(u => u.id), from = Math.atan2(br.z - cz, br.x - cx);
  const inside = (p: { x: number; z: number }, m = 0): boolean => Math.abs(p.x - cx) < hw + m && Math.abs(p.z - cz) < hd + m;
  /** A place outside the walls for man `i`: round the side they came from, off the wall, on open ground. */
  const place = (i: number): { x: number; z: number } => {
    const a = from + (((i * 5) % 9) - 4) * 0.22, c = Math.cos(a), s = Math.sin(a), edge = Math.min(hw / Math.max(1e-6, Math.abs(c)), hd / Math.max(1e-6, Math.abs(s)));
    for (let d = edge + OFF_WALL + (i % 3) * 0.25; d < edge + 3; d += 0.15) { const p = { x: cx + c * d, z: cz + s * d }; if (!ctx.blocked(p.x, p.z) && !inside(p, 0.15)) return p; }
    return { x: cx + c * (edge + 1), z: cz + s * (edge + 1) };
  };
  let changed = false;
  let events: BattleEvent[] = b.events.map(e => {
    if ((e.kind !== 'move' && e.kind !== 'cover') || e.t < br.t || !inside(e, 0.15)) return e;
    const i = men.indexOf(e.unit); if (i < 0) return e;
    changed = true; const p = place(i);
    return { ...e, x: r2(p.x), z: r2(p.z) };
  });
  // the door: tried twice, and it holds (only where the sim's crew came to it, and nobody of the family runs in by it at the end)
  const over = Math.min(...events.filter(e => e.kind === 'move' && e.walk && men.includes(e.unit) && e.t > br.t).map(e => e.t), Infinity);
  const alive = men.filter(id => !b.events.some(e => (e.kind === 'death' || e.kind === 'flee' || e.kind === 'surrender' || e.kind === 'lay' || (e.kind === 'wound' && !e.stopped)) && e.unit === id));
  const lateIn = b.events.some(e => e.kind === 'move' && !men.includes(e.unit) && e.t > over - 12 && inside(e));
  const grid = b.raid?.reached === 'house' && Number.isFinite(over) && over - br.t > 14 && alive.length && !lateIn ? buildGrid(ctx) : null, lay = grid ? layoutOf(grid, br) : null;
  if (lay) {
    const dir = ctx.dir ?? new LineDirector(ctx.seed); dir.noteUnits(b.units); dir.noteAll(b);
    const n = { x: lay.out.x - lay.door.x, z: lay.out.z - lay.door.z }, l = Math.hypot(n.x, n.z) || 1, nx = n.x / l, nz = n.z / l, mid = { x: r2((lay.out.x + lay.door.x) / 2), z: r2((lay.out.z + lay.door.z) / 2) };
    const who = alive.slice(-2), t0 = over - 11;
    events = events.filter(e => !((e.kind === 'move' || e.kind === 'cover') && who.includes(e.unit) && e.t > t0 && e.t < over));
    const line = (t: number, role: 'raider' | 'defender', c: Ctx, id: string) => { const text = dir.pick(role, c, { speaker: id }); if (text) events.push({ t: r2(t), kind: 'say', text, ctx: c, who: id }); };
    who.forEach((id, i) => events.push({ t: r2(t0 + i * 0.4), kind: 'move', unit: id, x: r2(lay.out.x + nx * 0.06 - nz * (i ? 0.16 : 0)), z: r2(lay.out.z + nz * 0.06 + nx * (i ? 0.16 : 0)) }));
    line(over - 6.6, 'raider', 'kick_door', who[0]);
    for (const t of [over - 6, over - 4.4]) events.push({ t: r2(t), kind: 'house_door', x: mid.x, z: mid.z, nx: r2(nx), nz: r2(nz), action: 'kick', ok: false, by: who[0] });
    line(over - 2.6, 'raider', 'door_holds', who[who.length - 1]);
    changed = true;
  }
  return changed ? { ...b, events: events.sort((p, q) => p.t - q.t) } : b;
}

/** Plan the house fight onto a battle that has a break (b.invasion). Returns the battle unchanged when there is no break or no breach. */
export function planHouseAssault(b: Battle, ctx: AssaultCtx): Battle {
  const br = b.events.find(e => e.kind === 'breach') as Extract<BattleEvent, { kind: 'breach' }> | undefined;
  const end = b.events.find(e => e.kind === 'end') as Extract<BattleEvent, { kind: 'end' }> | undefined;
  const inv0 = b.invasion ?? (b.raid && (end?.result === 'breached' || end?.result === 'overrun') ? { method: 'climb' as const } : undefined);
  if (br && end?.result === 'breached' && b.inHouse === false) return holdDoor(b, ctx, br);
  if (!br || !end || !inv0 || inv0.interior || !houseAssaultWanted(b)) return b;
  const r = mulberry32(ctx.seed * 6007 + 19), dir = ctx.dir ?? new LineDirector(ctx.seed);
  dir.noteUnits(b.units);
  dir.noteAll(b);   // (what the scene already said counts as said)
  const tb = br.t, tI = tb + 9;
  const D = Math.max(32, ASSAULT_EXTRA - 6 + (end.t - (tb + 9)));
  const newEnd = tI + D + 6;
  const grid = buildGrid(ctx);
  const gapEv = b.events.find(e => e.kind === 'gap') as Extract<BattleEvent, { kind: 'gap' }> | undefined;
  const toward = gapEv ? { x: gapEv.x, z: gapEv.z } : { x: br.x, z: br.z };
  const lay = grid ? layoutOf(grid, toward) : null;
  const pos = positionsAt(b, tI);
  const dead = new Set<string>(), hurtT = new Map<string, number>();
  for (const e of b.events) { if (e.kind === 'death' && e.t <= tI) dead.add(e.unit); if (e.kind === 'wound' && !e.stopped && e.t <= tI + 40 && !hurtT.has(e.unit)) hurtT.set(e.unit, e.t); }
  const homeAll = b.units.filter(u => u.side === 'home' && !u.machine && !dead.has(u.id));
  const raiders = b.units.filter(u => u.side === 'raider' && !u.machine && !dead.has(u.id) && !b.events.some(e => e.kind === 'flee' && e.unit === u.id && e.t <= tI));
  /** The sim says that nobody found them: they hide in the scene too, and nobody finds them there. */
  const hid = new Set((b.fates ?? []).filter(f => f.fate === 'hid').map(f => f.unit));
  const isKid = (u: BattleUnit) => !!u.civilian || hid.has(u.id) || (!!u.personId && !!ctx.childIds?.has(u.personId));
  const adults = homeAll.filter(u => !isKid(u)), kids = homeAll.filter(isKid);
  if (!raiders.length) return b;
  const ev: BattleEvent[] = [];
  const style = raiders.find(u => u.look)?.look?.style;
  const say = (t: number, role: 'raider' | 'defender', c: Ctx, who?: BattleUnit, vars?: Record<string, string>) => {
    if (role === 'defender' && !who) return;   // (nobody of the family is left to say it)
    const text = dir.pick(role, c, { speaker: who?.id, variants: role === 'raider' && style ? [style, ...(c === 'found' || c === 'kill' || c === 'captive' || c === 'arson' ? [b.mercy?.temper ?? styleMercy(style).temper] : []), ...((style === 'crew' || style === 'scouts') ? ['disciplined'] : ['rush'])] : [], vars: { ...(who && ctx.nameOf?.(who.id) ? { c: ctx.nameOf(who.id)! } : {}), ...vars } }); if (text) ev.push({ t: r2(t), kind: 'say', text, ctx: c, ...(who ? { who: who.id } : {}) }); };
  const move = (t: number, u: BattleUnit, p: { x: number; z: number }) => ev.push({ t: r2(t), kind: 'move', unit: u.id, x: r2(p.x), z: r2(p.z) });
  const walk = (t0: number, u: BattleUnit, pts: Array<{ x: number; z: number }>, from: { x: number; z: number }): number => {
    let t = t0, cur = from;
    for (const p of pts) { move(t, u, p); t += Math.hypot(p.x - cur.x, p.z - cur.z) / RUN; cur = p; }
    return t;
  };
  const near = (p: { x: number; z: number }, list: readonly BattleUnit[]) => [...list].sort((a, c) => Math.hypot(pos.get(a.id)!.x - p.x, pos.get(a.id)!.z - p.z) - Math.hypot(pos.get(c.id)!.x - p.x, pos.get(c.id)!.z - p.z));
  const packed = new Set<BattleEvent>();   // the sim's loot events, handed out again by `routOut`
  const strip = new Set<string>();   // units whose sim moves after tI are replaced
  let meta = { ...inv0 };

  /**
   * How the invasion ends (the same reading as sim/raidEnding.ts: the crew won the line): the raiders the sim wounded lie where they fell, the defenders still
   * on their feet are held with their hands up while the crew takes what it can carry, and then the crew goes out through the gap, the way it came.
   * Nobody is left standing in a cluster.
   */
  const temper = b.mercy?.temper ?? b.raid?.disposition ?? styleMercy(style).temper;
  /** The sim wrote the ending beats itself (loot, fires, hostages, the parley: save v87): the scene only places people for them and never adds its own. */
  const real = !!b.raid;
  const after: typeof b.aftermath = real ? { captives: b.raid!.hostages.map(h => h.unit), ...(b.raid!.ending && (b.raid!.ending.kind === 'tribute' || b.raid!.ending.kind === 'passage') ? { terms: { kind: b.raid!.ending.kind, ...(b.raid!.ending.what ? { item: b.raid!.ending.what } : {}) } } : {}) } : b.aftermath;
  const captiveIds = new Set<string>();
  function routOut(t0: number, l: Layout | null, crew: readonly BattleUnit[]): void {
    const live = raiders.filter(u => !dead.has(u.id));
    const hurtUnits = live.filter(u => hurtT.has(u.id)), rest = live.filter(u => !hurtUnits.includes(u));
    const gap = gapEv ?? { x: br!.x, z: br!.z };
    const mid = { x: (ctx.box.x0 + ctx.box.x1) / 2, z: (ctx.box.z0 + ctx.box.z1) / 2 };
    const outward = { x: gap.x + (gap.x - mid.x) * 2.2, z: gap.z + (gap.z - mid.z) * 2.2 };
    const talker = rest[0], held = adults.find(u => !hurtT.has(u.id) && !captiveIds.has(u.id));
    const terms = after?.terms;
    hurtUnits.forEach((u, i) => {
      // the wounded are not left lying: a buddy drags each one out with the crew (a gang abandons them), or they lie where they fell
      const buddy = rest[(i + 1) % Math.max(1, rest.length)];
      if (temper === 'merciful' && buddy && !captiveIds.has(u.id)) {
        ev.push({ t: r2(t0 + 1 + i * 0.7), kind: 'aid', unit: u.id, by: buddy.id, what: 'pressure' });
        say(t0 + 1.4 + i * 0.7, 'raider', 'wounded_fallback', buddy);
        ev.push({ t: r2(t0 + 2.4 + i * 0.7), kind: 'lift', unit: u.id, by: buddy.id });
      } else ev.push({ t: r2(t0 - 1 + i * 0.7), kind: 'lay', unit: u.id });
      strip.add(u.id);
    });
    if (terms) {
      // a deal instead of a fight to the finish: the family hands the tribute over (or the crew is let through), nobody is laid out or held
      const payer = adults.find(u => !captiveIds.has(u.id)) ?? adults[0], taker = rest[0] ?? crew[0];
      if (payer && taker) {
        const item = terms.item ?? 'food';
        ev.push({ t: r2(t0 - 1), kind: 'move', unit: payer.id, x: r2(l ? l.out.x : gap.x), z: r2(l ? l.out.z : gap.z) });
        if (!real) ev.push({ t: r2(t0 + 1), kind: 'parley', offer: terms.kind, accepted: true, what: item });
        say(t0 + 1.2, 'defender', terms.kind, payer, { item });
        say(t0 + 2.6, 'raider', terms.kind, taker, { item });
        
      }
    } else {
      adults.filter(u => !hurtT.has(u.id) && !captiveIds.has(u.id)).forEach((u, i) => { ev.push({ t: r2(t0 - 2 + i * 0.5), kind: 'surrender', unit: u.id }); strip.add(u.id); });
      if (talker) say(t0 - 1.5, 'raider', 'search', talker);
      if (held) say(t0 + 0.6, 'defender', 'held', held);
      // what the crew carries off (the sim's list, a named thing each), and the fire a hostile crew leaves
      (after?.loot ?? []).slice(0, 6).forEach((item, i) => {
        const who = rest[i % Math.max(1, rest.length)]; if (!who) return;
        if (!real) ev.push({ t: r2(t0 + 1.2 + i * 0.5), kind: 'loot', by: who.id, what: item, n: 1, from: 'house' });
        if (i < 3) { say(t0 + 1.4 + i * 0.5, 'raider', 'loot_item', who, { item }); if (held && i === 0) say(t0 + 2.0, 'defender', 'loot_item', held, { item }); }
      });
      // the sim's own list (`real`): each thing goes out on another man's back, as the crew leaves (it was all on one man, from the moment the line broke)
      if (real) b.events.filter((e): e is Extract<BattleEvent, { kind: 'loot' }> => e.kind === 'loot').slice(0, 6).forEach((e, i) => {
        const who = rest[i % Math.max(1, rest.length)]; if (!who) return;
        ev.push({ ...e, t: r2(t0 + 1.2 + i * 0.4), by: who.id }); packed.add(e);
        if (i === 0) say(t0 + 1.6, 'raider', 'loot_item', who, { item: LOOT_WORD[e.what] ?? 'food' });
      });
      if (after?.arson) {
        const hx = (ctx.box.x0 + ctx.box.x1) / 2, hz = (ctx.box.z0 + ctx.box.z1) / 2;
        const spots: Array<{ x: number; z: number; big: boolean }> = [];
        if (after.arson === 'house' || after.arson === 'both') spots.push({ x: ctx.box.x0 + (ctx.box.x1 - ctx.box.x0) * 0.3, z: ctx.box.z1 + 0.05, big: true });
        if (after.arson === 'barn' || after.arson === 'both') spots.push({ x: hx + (ctx.box.x1 - ctx.box.x0) * 1.4, z: hz, big: true });
        if (!real) spots.forEach((p, i) => ev.push({ t: r2(t0 + 2.6 + i * 0.8), kind: 'fire', structure: i ? 'barn' : 'house', x: r2(p.x), z: r2(p.z) }));
        if (rest[1]) say(t0 + 2.4, 'raider', 'arson', rest[1]);
        if (held) say(t0 + 4.2, 'defender', 'arson', held);
      }
    }
    if (crew[0]) say(t0 + 3, 'raider', 'leaving', crew[0]);
    rest.forEach((u, i) => {
      strip.add(u.id);
      const inside = l && crew.includes(u);
      walk(t0 + 3.4 + i * 0.6, u, inside ? [l!.door, l!.out, gap, outward] : [gap, outward], inside ? l!.at(l!.rooms[0]) : (pos.get(u.id) ?? u));
    });
  }
  let planned: InteriorOut | null = null;
  const simHostage = new Set<string>(b.events.filter(e => e.kind === 'hostage').map(e => (e as { unit: string }).unit));
  const takenIds = new Set<string>([...b.events.filter(e => e.kind === 'taken').map(e => (e as { unit: string }).unit), ...(b.fates ?? []).filter(f => f.fate === 'taken').map(f => f.unit), ...(after?.captives ?? []), ...simHostage]);
  if (lay && grid && (adults.length || kids.length)) {
    const H = analyzeHouse(grid);
    if (H && H.rooms.length >= 2) {
      const deaths = new Map<string, number>();
      for (const e of b.events) if (e.kind === 'death' && e.t >= tI - 3.6) deaths.set(e.unit, e.t);
      const bs = near(lay.out, raiders).slice(0, Math.min(6, raiders.length));
      meta = { ...meta, house: { ...ctx.box, door: lay.out, inside: lay.inside }, interior: { from: r2(tI + 1.5), to: r2(tI + D - 1) } };
      planned = planInterior({ H, out: lay.out, door: lay.door, tI, D, adults, kids, crew: bs, pos, hurtT, wounds: b.events.filter((e): e is Extract<BattleEvent, { kind: 'wound' }> => e.kind === 'wound'), deaths, takenIds, style, mercy: b.mercy ?? (b.raid ? { temper: b.raid.disposition } : styleMercy(style)), explicitMercy: !!b.mercy, realHostage: simHostage, hid, seed: ctx.seed, rng: r, say, nameOf: id => ctx.nameOf?.(id), ev });
      if (planned) {
        // (the crew may have the whole yard to cross: what the camera does with that time, `InvasionMeta.interior.away`, once the first moments inside and the deaths the sim has there are shown)
        const from = Math.max(tI + 1.5 + 9, ...[...deaths].filter(([id, t]) => homeAll.some(u => u.id === id) && t < planned!.inAt).map(([, t]) => t + 4)), to = planned.inAt - 8;
        if (to - from > 6) meta = { ...meta, interior: { ...meta.interior!, away: { from: r2(from), to: r2(to) } } };
      }
      if (planned) { for (const id of planned.strip) strip.add(id); for (const id of planned.captives) captiveIds.add(id); for (const id of simHostage) captiveIds.add(id); for (const u of homeAll) strip.add(u.id); }
    }
  }
  if (planned) {
    routOut(tI + D - 11, lay, planned.insideCrew);
  } else if (lay && adults.length) {
    meta = { ...meta, house: { ...ctx.box, door: lay.out, inside: lay.inside }, interior: { from: r2(tI + 1.5), to: r2(tI + D - 1) } };
    const breachers = near(lay.out, raiders).slice(0, Math.min(4, raiders.length));
    for (const u of [...homeAll, ...breachers]) strip.add(u.id);
    // 1. the family falls back inside (the sim's own "fall back to the house")
    const lead = adults[0];
    say(tI - 3.2, 'defender', 'breach', lead);
    const slots = [lay.rooms[0], lay.hall, lay.rooms[1], lay.back];
    adults.forEach((u, i) => {
      const slot = slots[i % 3];
      const t = walk(tI - 3 + i * 0.5, u, [lay.out, lay.door, ...lay.path(slot)], pos.get(u.id)!);
      void t;
    });
    kids.forEach((u, i) => { walk(tI - 3.4 + i * 0.4, u, [lay.out, lay.door, ...lay.path(lay.back)], pos.get(u.id)!); });
    // 2. the crew stacks on the door and goes in
    breachers.forEach((u, i) => { const side = i % 2 ? 1 : -1; move(tI - 0.5 + i * 0.3, u, { x: lay.out.x + side * 0.12 + (lay.out.x - lay.door.x) * 0.9, z: lay.out.z + (lay.out.z - lay.door.z) * 0.9 }); });
    say(tI + 0.8, 'raider', 'stack_door', breachers[0]);
    say(tI + 3.4, 'raider', 'clear_room', breachers[1] ?? breachers[0]);
    breachers.forEach((u, i) => {
      const room = lay.rooms[i % 2];
      walk(tI + 2.6 + i * 0.7, u, [lay.door, ...lay.path(i < 2 ? lay.hall : room).slice(0, 4)], pos.get(u.id)!);
    });
    // 3. the exchange of fire, room to room (drawn as misses; the report reads the sim's own battle)
    const nHome = adults.length;
    for (let t = tI + 4.2, k = 0; t < tI + D - 8; t += 0.7 + r() * 0.9, k++) {
      const a = breachers[k % breachers.length], h = adults[Math.floor(r() * nHome)];
      if (!a || !h) continue;
      ev.push({ t: r2(t), kind: 'shot', from: a.id, to: h.id, hit: false, ...(r() < 0.18 ? { auto: true } : {}) });
      if (r() < 0.5) ev.push({ t: r2(t + 0.35 + r() * 0.4), kind: 'shot', from: h.id, to: a.id, hit: false });
    }
    // 4. the callouts
    // a new line every two or three seconds, never one repeated: the rooms are cleared, the doorways held, the house searched
    for (let t = tI + 6, k = 0; t < tI + D - 13; t += 2.4 + r() * 0.6, k++) {
      const RC: Ctx[] = FILL_RAIDER, DC: Ctx[] = FILL_DEFENDER;
      const alive0 = adults.filter(u => !b.events.some(e => e.kind === 'death' && e.unit === u.id && e.t <= t));
      if (k % 3 === 1 && alive0.length) say(t, 'defender', DC[Math.floor(k / 3) % DC.length], alive0[k % alive0.length]);
      else say(t, 'raider', RC[Math.floor(k / 3 + (k % 3)) % RC.length], breachers[k % breachers.length]);
    }
    // 5. a wounded defender (the sim's wound, kept at its time) is dragged to the back room
    const casualty = adults.find(u => hurtT.has(u.id) && !b.events.some(e => e.kind === 'death' && e.unit === u.id));
    const carrier = casualty ? adults.find(u => u !== casualty) : undefined;
    if (casualty && carrier) {
      const tc = tI + D * 0.5;
      const cp = lay.at(lay.rooms[0]);
      move(tc, carrier, cp);
      ev.push({ t: r2(tc + 0.5), kind: 'aid', unit: casualty.id, by: carrier.id, what: 'pressure' });
      say(tc + 0.8, 'defender', 'tend', carrier);
      const route = lay.path(lay.back);
      let t = tc + 4.2;
      say(t - 0.2, 'defender', 'drag', carrier);
      for (const p of route.slice(-3)) { move(t, carrier, { x: p.x - 0.07, z: p.z }); move(t + 0.1, casualty, p); t += 1.1; }
    } else {
      // a defender the sim kills in the house is attended by the next nearest
      const dv = b.events.find(e => e.kind === 'death' && e.t >= tI && e.t <= newEnd && adults.some(u => u.id === e.unit)) as Extract<BattleEvent, { kind: 'death' }> | undefined;
      if (dv) { const bodyOf = adults.find(u => u.id === dv.unit)!; const helper = adults.find(u => u !== bodyOf); if (helper) { move(dv.t + 1.2, helper, pos.get(bodyOf.id)!); ev.push({ t: r2(dv.t + 2), kind: 'aid', unit: bodyOf.id, by: helper.id, what: 'pressure' }); say(dv.t + 2.3, 'defender', 'tend', helper); } }
    }
    // 6. the end: the crew has the house; the family is held, the crew takes what it can carry and goes
    routOut(tI + D - 11, lay, breachers);
  } else {
    // no way into the house (it is not built, or its door is not found): the fight goes on at the windows for the extra seconds
    const defenders = homeAll.filter(u => !u.civilian);
    for (let t = tI + 1, k = 0; t < tI + D - 4 && defenders.length; t += 0.8 + r() * 1.0, k++) {
      const a = raiders[k % raiders.length], h = defenders[Math.floor(r() * defenders.length)];
      ev.push({ t: r2(t), kind: 'shot', from: a.id, to: h.id, hit: false });
      if (r() < 0.55) ev.push({ t: r2(t + 0.3 + r() * 0.4), kind: 'shot', from: h.id, to: a.id, hit: false });
    }
    routOut(tI + D - 11, null, raiders);
  }
  // the sim's own moves for the choreographed units stop at tI - 3.4
  // the staging's own ending (sim/raidEnding.ts) plays in the sim's last seconds, which are now mid-fight: this act replaces it (hands up, looting, leaving)
  const mine = (e: BattleEvent) => e.t > tI - 3.6 && (e.kind === 'surrender' || e.kind === 'lay' || (e.kind === 'say' && !!e.ctx && /aftermath|looting|held|prisoner|leaving/.test(e.ctx)) || (e.kind === 'move' && e.walk === true) || (e.kind === 'move' && Math.hypot(e.x - (ctx.box.x0 + ctx.box.x1) / 2, e.z - (ctx.box.z0 + ctx.box.z1) / 2) > 25));
  const kept = b.events.filter(e => !mine(e) && !packed.has(e) && e.kind !== 'end' && !(e.kind === 'taken' && captiveIds.has(e.unit)) && !(strip.size && (e.kind === 'move' || e.kind === 'cover') && strip.has(e.unit) && e.t > tI - 3.6) && !(e.kind === 'flee' && strip.has(e.unit) && e.t > tI - 3.6));
  // no quiet stretch in the fight: a callout whenever four and a half seconds pass without one (the crew clearing and searching, the family holding)
  if (planned) {
    // (a line by someone already dead is not a line: deadSilent will hand it on or drop it, so it does not count as one that was said, and no filler is given to the dead)
    const diedAt = new Map<string, number>();
    for (const e of [...b.events, ...ev]) if ((e.kind === 'death' || e.kind === 'taken') && !diedAt.has(e.unit)) diedAt.set(e.unit, e.t);
    const liveAt = (id: string | undefined, t: number) => !id || !(diedAt.has(id) && diedAt.get(id)! <= t);
    const said = [...kept, ...ev].filter(e => e.kind === 'say' && e.t >= tI - 3 && liveAt(e.who, e.t)).map(e => e.t).sort((x, y) => x - y);
    const crewNow = planned.insideCrew, from = tI - 3, to = newEnd - 1.5, outroAt = tI + D - 11;
    let prev = from, k = 0;
    for (const t of [...said, to]) {
      while (t - prev > 4.5) {
        prev += 3.2;
        const pick = k++ % 3;
        const RC: Ctx[] = prev < planned.inAt - 6 ? IN_YARD : prev < planned.inAt ? AT_DOOR : FILL_RAIDER, DC: Ctx[] = FILL_DEFENDER;
        const liveAdults = adults.filter(u => liveAt(u.id, prev));
        if (prev > outroAt + 3) { if (pick === 1 && liveAdults.length) say(prev, 'defender', 'aftermath', liveAdults[k % liveAdults.length]); else say(prev, 'raider', 'leaving', crewNow[k % crewNow.length]); }
        else if (pick === 1 && liveAdults.length) say(prev, 'defender', DC[Math.floor(k / 3) % DC.length], liveAdults[k % liveAdults.length]);
        else { const who = crewNow[(k + pick) % crewNow.length]; say(prev, 'raider', prev >= planned.inAt && planned.watch.includes(who.id) ? 'porch' : RC[Math.floor(k / 3 + pick) % RC.length], who); }
      }
      prev = Math.max(prev, t);
    }
  }
  const oldTail = Math.max(0, b.duration - end.t);
  const events = [...kept, ...ev, { t: r2(newEnd), kind: 'end', result: end.result } as BattleEvent].sort((a, c) => a.t - c.t);
  return { ...b, events, duration: r2(newEnd + oldTail), invasion: meta };
}
