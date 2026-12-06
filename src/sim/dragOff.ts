/**
 * The man who would have died and lives (owner decision 2026-12-06, docs/DECISIONS.md "Carried off, not killed"). Pure; presentation only.
 *
 * The game spares a defender's death in three places (sim/battle.ts `applyCasualties`): the drag-to-cover mercy (Standard, once per person), the small-family
 * cap and Cozy. The battle sim had already written his `death` event, so the Watch cutscene played his death and the aftermath revealed he lived. Now:
 *
 *   sim      `applyCasualties` writes a `dragged` event next to that `death` event (`dragEvents`: same `t`, `by` is the nearest defender on his feet). Nothing else
 *            changes: the `death` event stays, so every count that reads it (mind, dogs, raid facts, the tests) is what it was.
 *   scene    `carryOffMercy` runs over the staged copy: the `death` becomes a fall (`lay`, a slow beat), a second defender kneels to him (`aid`), takes him up (`lift`),
 *            walks him behind the house (a routed `move`, so cutNav / cutLive take the carrier through real openings), sets him down (`lower`) and goes back to his
 *            post. With nobody near, the man crawls there himself. A caption and a line from the carrier say he is alive.
 */
import type { Battle, BattleEvent } from './battleTypes';

const r2 = (n: number) => Math.round(n * 100) / 100;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const WALK = 0.8;
/** The carrier must start this close (world units; 8 is about 160 ft). */
export const CARRIER_REACH = 8;
/** A wound this bad puts a man out of the fight (the same line as sim/fightPoses.ts). */
const OUT_SEV = 50;

/** Where a unit stands at `t`: its start, then the last move or cover before then. */
function placeAt(b: Pick<Battle, 'units' | 'events'>, id: string, t: number): { x: number; z: number } {
  const u = b.units.find(x => x.id === id);
  let p = { x: u?.x ?? 0, z: u?.z ?? 0 };
  for (const e of b.events) if (e.t <= t && (e.kind === 'move' || e.kind === 'cover') && e.unit === id && !e.near) p = { x: e.x, z: e.z };
  return p;
}

/** Whether a unit is out of the fight by `t`: down, taken, run, hands up, or hit hard. */
function outBy(b: Pick<Battle, 'events'>, id: string, t: number): boolean {
  return b.events.some(e => e.t <= t && (e as { unit?: string }).unit === id && (e.kind === 'death' || e.kind === 'taken' || e.kind === 'flee' || e.kind === 'surrender' || e.kind === 'hide' || e.kind === 'hostage'
    || (e.kind === 'wound' && !e.stopped && e.sev >= OUT_SEV) || e.kind === 'dragged'));
}

/** The defender who takes him: the nearest on his feet within reach at `t`, never a child indoors or a turret. Deterministic (ties go to the lower id); `except` are the busy. */
export function carrierFor(b: Pick<Battle, 'units' | 'events'>, unitId: string, t: number, except: ReadonlySet<string> = new Set()): string | undefined {
  const at = placeAt(b, unitId, t);
  let best: { id: string; d: number } | undefined;
  for (const u of b.units) {
    if (u.side !== 'home' || u.id === unitId || u.machine || u.bystander || u.civilian || except.has(u.id) || outBy(b, u.id, t)) continue;
    const d = dist(placeAt(b, u.id, t), at);
    if (d > CARRIER_REACH) continue;
    if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) <= 1e-9 && u.id < best.id)) best = { id: u.id, d };
  }
  return best?.id;
}

/**
 * The `dragged` events for these spared death events, to be spliced in next to them. Called by `applyCasualties` with the battle as it stood
 * (no RNG, no state): the same battle always gives the same carriers.
 */
export function dragEvents(b: Pick<Battle, 'units' | 'events'>, deaths: ReadonlyArray<Extract<BattleEvent, { kind: 'death' }>>): Array<{ after: BattleEvent; ev: Extract<BattleEvent, { kind: 'dragged' }> }> {
  const out: Array<{ after: BattleEvent; ev: Extract<BattleEvent, { kind: 'dragged' }> }> = [];
  const busy = new Set<string>();
  for (const d of deaths) {
    if (b.events.some(e => e.kind === 'dragged' && e.unit === d.unit)) continue;   // (written once, however often a battle is applied)
    const by = carrierFor(b, d.unit, d.t, busy);
    if (by) busy.add(by);
    out.push({ after: d, ev: { t: d.t, kind: 'dragged', unit: d.unit, ...(by ? { by } : {}) } });
  }
  return out;
}

export interface CarryOffOpts {
  /** What the scene calls a unit (a first name). */
  nameOf?: (unitId: string) => string | undefined;
  /** A line for the carrier ("Hold on, I've got you"), from the one director so nobody repeats; null for none. */
  say?: (carrier: string, name: string) => string | null;
}

/** How long the carrier kneels at the man before the lift. */
const KNEEL = 1.8;

/**
 * Lay the carry-off on a copy of a staged battle. Returns the same object when nobody was spared. The `death` event of a `dragged` man is replaced
 * (the fall, the kneel, the lift, the carry, the set-down), so the Watch matches the game: he is hurt and alive.
 */
export function carryOffMercy(b: Battle, house: { x: number; z: number }, o: CarryOffOpts = {}): Battle {
  const dragged = b.events.filter((e): e is Extract<BattleEvent, { kind: 'dragged' }> => e.kind === 'dragged');
  if (!dragged.length) return b;
  const nameOf = o.nameOf ?? (() => undefined);
  const drop = new Set<BattleEvent>();
  const add: BattleEvent[] = [];
  const base = b.events.filter(e => e.kind !== 'dragged');   // (positions are read from the sim's own moves, not from this scene's)
  let freeAt = 0;
  for (const d of dragged) {
    const death = b.events.find(e => e.kind === 'death' && e.unit === d.unit && Math.abs(e.t - d.t) < 0.011 && !e.executed);
    if (!death) continue;
    drop.add(death);
    const name = nameOf(d.unit) ?? 'He';
    const at = placeAt({ units: b.units, events: base }, d.unit, d.t);
    const dx = house.x - at.x, dz = house.z - at.z, dl = Math.hypot(dx, dz) || 1, stop = Math.max(0, Math.min(dl - 2.5, 4));
    const to = { x: r2(at.x + dx / dl * stop), z: r2(at.z + dz / dl * stop) };
    add.push({ t: r2(d.t), kind: 'beat', role: 'fall', unit: d.unit, rate: 0.4, secs: 1.2 });
    const by = d.by;
    if (!by) {
      // nobody near enough: he drags himself, hurt, toward the house
      add.push({ t: r2(d.t), kind: 'wound', unit: d.unit, sev: 62, part: 'leg' });
      add.push({ t: r2(d.t + 1.2), kind: 'move', unit: d.unit, x: to.x, z: to.z, walk: true });
      add.push({ t: r2(d.t + 0.3), kind: 'say', text: `${name} is hit and down. ${name} is alive, and crawling for cover.`, ctx: 'aftermath' });
      continue;
    }
    const cn = nameOf(by) ?? 'Someone';
    const from = placeAt({ units: b.units, events: base }, by, d.t);
    const t0 = Math.max(d.t + 1.0, freeAt);
    const lead = dist(from, at) / WALK;
    const liftT = t0 + lead + KNEEL, doneT = liftT + 0.2 + stop / WALK;
    add.push({ t: r2(d.t), kind: 'lay', unit: d.unit });
    add.push({ t: r2(d.t + 0.4), kind: 'say', text: `${name} is hit hard and goes down. ${cn} gets to ${name} and drags ${name} behind cover. ${name} is alive.`, ctx: 'aftermath' });
    add.push({ t: r2(t0), kind: 'aid', unit: d.unit, by, what: 'pressure' });
    const line = o.say?.(by, name);
    if (line) add.push({ t: r2(t0 + 0.5), kind: 'say', text: line, who: by, ctx: 'heroic_drag' });
    add.push({ t: r2(liftT), kind: 'lift', unit: d.unit, by });
    add.push({ t: r2(liftT + 0.2), kind: 'move', unit: by, x: to.x, z: to.z, walk: true });
    add.push({ t: r2(doneT), kind: 'lower', unit: d.unit });
    add.push({ t: r2(doneT + 0.4), kind: 'move', unit: by, x: r2(from.x), z: r2(from.z) });
    freeAt = doneT + 1;
  }
  if (!drop.size) return b;
  const events = [...b.events.filter(e => !drop.has(e)), ...add].sort((p, q) => p.t - q.t);
  return { ...b, events };
}
