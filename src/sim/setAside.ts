/**
 * Goods set aside (words175: a rain cistern asked for the same cubic yard of concrete from day 506 on, because whatever else was being built
 * spent it first). An order placed while a project is stalled belongs to that project until the project takes it: nobody else may spend the
 * goods, nor count on the ones still on the road. The projects are served in the order they were bought for.
 *
 * Only an order marks a project (`stalls.claimOrder` writes `bought` on its entry in `GameState.stalls`), and a mark holds nothing by itself:
 * the claim is worked out from the shelf and the road each time, and lapses when they no longer cover the project (a load was lost, the
 * stage was knocked back), so the row comes back instead of goods lying idle. A home that lost its roof comes before every claim: nobody
 * freezes beside roofing bought for a shed. Pure, but for `takeBill`.
 */
import { shortfall, hasAll, waitingFor, MATERIALS, type MaterialId, type Stock } from './materials';
import { onOrder } from './economy';
import { blueprintOf, isFinished } from './construction';
import { runBill, runFinished, wallLength } from './perimeter';
import { fixBill, pendingFixes } from './improvements';
import { FIT } from './utilities';
import { hardenCost } from './hardening';
import { isHome } from './blueprints';
import { KIT } from '../game/buildkit/kit';
import type { GameState } from './state';
import { damageNoun, openDamage } from './raidDamage';
import { sentenceName } from './kindName';
import { legacyIdle } from './legacyDefs';

type Bill = Partial<Stock>;
const nameOf = (kind: string) => (KIT[kind]?.name ?? sentenceName(kind));
const EPS = 1e-9;

/** A project whose current step has not had its materials yet. */
export interface OpenProject { key: string; label: string; home: boolean; bill: Bill; /** The building to select (null: a wall run). */ at: string | null; /** Nobody can work on it yet (a patch for a roof that is gone): goods are not held for it. */ idle?: true }

/** Every project that has still to be given the materials of its current step, whether or not they are on the shelf. */
export function openProjects(s: GameState): OpenProject[] {
  const out: OpenProject[] = [];
  const push = (key: string, label: string, home: boolean, bill: Bill, at: string | null, idle = false) => { out.push({ key, label, home, bill, at, ...(idle ? { idle: true as const } : {}) }); };
  for (const st of s.structures) {
    if (!isFinished(st) && !st.supplied && !legacyIdle(s, st)) {   // (a legacy work whose next stage is unpaid wants nothing yet)
      const stage = blueprintOf(st).stages[st.stage];
      if (stage) push(`s:${st.id}`, nameOf(st.kind), isHome(st.kind), stage.materials, st.id);
    }
    for (const f of pendingFixes(st)) if (!f.supplied) push(`f:${st.id}:${f.part}`, `${nameOf(st.kind)} (${f.part} repair)`, isHome(st.kind), fixBill(f), st.id, !isFinished(st));
  }
  for (const d of openDamage(s)) if (!d.supplied) push(`d:${d.id}`, damageNoun(d), false, d.bill, null);
  for (const r of s.perimeter) if (!runFinished(r) && !r.supplied) push(`r:${r.id}`, 'the wall', false, runBill(r.kind, wallLength(r)), null);
  for (const j of s.hardenJobs) {
    const st = s.structures.find(x => x.id === j.building);
    if (j.finishedAt === null && !j.supplied && st) push(`h:${j.id}`, `${nameOf(st.kind)} hardening`, false, hardenCost(st.kind, j.upgrade, j.tier).materials, st.id);
  }
  for (const f of s.utilities.fittings) if (f.finishedAt === null && !f.supplied) {
    const st = s.structures.find(x => x.id === f.building);
    push(`u:${f.building}:${f.kind}`, `${st ? nameOf(st.kind) : 'the building'} ${f.kind === 'plumb' ? 'plumbing' : 'wiring'}`, !!st && isHome(st.kind), FIT[f.kind].materials, st?.id ?? null);
  }
  return out;
}

export interface Claim { key: string; label: string; /** Off the shelf, and off what is on the way. */ shelf: Bill; due: Bill }
/** A home that lost its roof and is not under one again. */
export const roofless = (s: GameState, key: string): boolean => key.startsWith('s:') && s.structures.some(st => st.roofLost && !isFinished(st) && isHome(st.kind) && `s:${st.id}` === key);
const NONE: readonly Claim[] = [];
const anyBought = (s: GameState): boolean => { for (const k in s.stalls) if (s.stalls[k].bought !== undefined) return true; return false; };

/** What is set aside, first bought first. A project the shelf and the road no longer cover has no claim (goods nobody sells, logs, are not waited for). */
export function claims(s: GameState): readonly Claim[] {
  if (!anyBought(s)) return NONE;
  const marks = s.stalls!, shelf = { ...s.stock }, road = onOrder(s), out: Claim[] = [];
  const ps = openProjects(s).filter(p => !p.idle && marks[p.key]?.bought !== undefined).sort((a, b) => Number(roofless(s, b.key)) - Number(roofless(s, a.key)) || marks[a.key].bought! - marks[b.key].bought! || marks[a.key].since - marks[b.key].since);
  for (const p of ps) {
    const c: Claim = { key: p.key, label: p.label, shelf: {}, due: {} };
    let covered = true;
    for (const [k, n] of Object.entries(p.bill) as Array<[MaterialId, number]>) {
      const a = Math.min(n, Math.max(0, shelf[k])), b = Math.min(n - a, Math.max(0, road[k] ?? 0));
      if (n - a - b > EPS && MATERIALS[k].price !== null) { covered = false; break; }
      if (a > 0) c.shelf[k] = a;
      if (b > 0) c.due[k] = b;
    }
    if (!covered) continue;
    for (const [k, n] of Object.entries(c.shelf) as Array<[MaterialId, number]>) shelf[k] -= n;
    for (const [k, n] of Object.entries(c.due) as Array<[MaterialId, number]>) road[k] = (road[k] ?? 0) - n;
    out.push(c);
  }
  return out;
}

/** Take off `from` what is set aside for projects other than `key` (for a project with a claim of its own: only the claims bought before it). */
function less(s: GameState, from: Bill, key: string, cs: readonly Claim[], part: 'shelf' | 'due'): Bill {
  if (roofless(s, key)) return from;
  const out = { ...from };
  for (const c of cs) {
    if (c.key === key) break;
    for (const [k, n] of Object.entries(c[part]) as Array<[MaterialId, number]>) out[k] = Math.max(0, (out[k] ?? 0) - n);
  }
  return out;
}
/** The stockpile as this project may use it ('' for a use that is no project). */
export const freeStock = (s: GameState, key: string, cs = claims(s)): Stock => (cs.length ? less(s, s.stock, key, cs, 'shelf') as Stock : s.stock);
/** What is on the way for this project, or for anybody. */
export const freeDue = (s: GameState, key: string, cs = claims(s), due: Bill = onOrder(s)): Bill => (cs.length ? less(s, due, key, cs, 'due') : due);

/** May this project take its materials off the shelf now? (The engine asks every quarter-hour: the plain check first.) */
export const canTake = (s: GameState, key: string, bill: Bill): boolean => hasAll(s.stock, bill) && (!anyBought(s) || hasAll(freeStock(s, key), bill));

/** Give a project its materials off the shelf, if it may have them; its wait is over. */
export function takeBill(s: GameState, key: string, bill: Bill): boolean {
  if (!canTake(s, key, bill)) return false;
  for (const [k, n] of Object.entries(bill) as Array<[MaterialId, number]>) s.stock[k] -= n;
  if (s.stalls?.[key]) delete s.stalls[key];
  return true;
}

/** "Waiting for 1 cubic yard of concrete (what is here was bought for the rain cistern)", or null when the project can have its materials. */
export function waitText(s: GameState, key: string, bill: Bill): { text: string; miss: Bill } | null {
  if (canTake(s, key, bill)) return null;
  const cs = claims(s), miss = shortfall(freeStock(s, key, cs), bill);
  const held = cs.find(c => c.key !== key && Object.keys(miss).some(k => (c.shelf[k as MaterialId] ?? 0) > 0));
  const own = held && openProjects(s).find(p => p.key === key)?.label === held.label;   // (two cisterns: not "bought for the rain cistern" on the rain cistern's own page)
  return { miss, text: waitingFor(miss) + (held ? ` (what is here was bought for ${own ? 'another' : 'the'} ${held.label.replace(/^the /i, '').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())})` : '') };
}
