/**
 * Stalled projects (QA run 4: a family lived in tents for years, with $697k in the bank, because one metal
 * roofing was never ordered). Everything a project can be "waiting for materials" on is listed here, the
 * days it has waited are counted, and once it has waited long enough with the cash to fix it the game says
 * so loudly: a Next-steps card at the top, a board line, a log/ticker line, each with a one-click order.
 *
 * Pure. `waiters` is also the test oracle for `guidance.plansNeedLines` (the order button must cover every
 * material any waiting project lacks). The only saved state is `GameState.stalls` (project key -> first day
 * seen waiting, and when goods were bought for it: sim/setAside.ts).
 */
import { shortfall, MATERIALS, MATERIAL_IDS, shortText, type MaterialId } from './materials';
import { onOrder, orderProblem, placeOrder, orderPrice } from './economy';
import { FOOD_NAG_KEY } from './foodNagKey';
import { roadWaiting } from './construction';
import { claims, freeDue, freeStock, openProjects, roofless } from './setAside';
import type { GameState, OrderLine } from './state';
import { pluralize } from './words';
import { queuedLogs } from './forestry';
import { NEED_KEYS, activeNeeds, needDays, type NeedKey } from './needsStuck';

/** Days a project waits for materials, with the cash to buy them, before the game makes noise about it. */
export const STALL_DAYS = 3;
/** A stall this old, with the cash in hand, is escalated: red card at the top, red board line, a second log line. */
export const ESCALATE_DAYS = 7;

/** "the Timber cabin" for a building, "the wall" for a wall run (its label already starts with "the"): never "the the wall". */
export const theLabel = (label: string, capital = false): string => { const t = /^the\s/i.test(label) ? label : `the ${/^Mom/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)}`;   /* (a building's name in a sentence: "the root cellar") */ return capital ? t.charAt(0).toUpperCase() + t.slice(1) : t.charAt(0).toLowerCase() + t.slice(1); };
type Miss = Partial<Record<MaterialId, number>>;
/** A project that cannot go on for want of materials. */
export interface Waiter { key: string; label: string; home: boolean; /** What it lacks: the stockpile less what was bought for another project. */ miss: Miss; /** What is on the way and not bought for another project. */ due: Miss; /** The building to select (null: a wall run). */ at: string | null }

/** Every project that cannot go on for want of materials, with what it lacks right now (the stockpile only; orders on the way are not counted). */
export function waiters(s: GameState): Waiter[] {
  const cs = claims(s), due = onOrder(s);
  return openProjects(s).flatMap(({ key, label, home, bill, at }) => {
    const miss = shortfall(freeStock(s, key, cs), bill);
    return Object.keys(miss).length ? [{ key, label, home, miss, due: freeDue(s, key, cs, due), at }] : [];
  });
}

/** The materials some waiting project lacks right now (the family carries those loads in from the road first). */
export function wantedNow(s: GameState): Set<MaterialId> {
  const out = new Set<MaterialId>();
  for (const w of waiters(s)) for (const k of Object.keys(w.miss) as MaterialId[]) out.add(k);
  return out;
}

/** The buyable part of a shortfall as order lines, less what is already on the way (whole units: any sliver still blocks the crew). */
export function missLines(s: GameState, miss: Miss, pending: Miss = onOrder(s)): OrderLine[] {
  const lines: OrderLine[] = [];
  const left: Miss = { ...pending };
  for (const k of MATERIAL_IDS) {
    const m = miss[k] ?? 0;
    if (m <= 0 || MATERIALS[k].price === null) continue;
    const covered = Math.min(m, left[k] ?? 0); left[k] = (left[k] ?? 0) - covered;
    const qty = Math.ceil(m - covered);
    if (qty > 0) lines.push({ material: k, qty });
  }
  return lines;
}

/** Keep `s.stalls` (key -> first day seen waiting) in step with who waits now; returns the keys that are newly past the limit and not yet announced. */
export function noteStalls(s: GameState): Array<{ w: Waiter; days: number }> {
  const now = s.clock.t, cur = waiters(s), old = s.stalls ?? {}, next: NonNullable<GameState['stalls']> = {};
  const fresh: Array<{ w: Waiter; days: number }> = [];
  for (const w of cur) {
    const was = old[w.key];
    next[w.key] = { ...(was ?? { since: now }), seen: now };
    const days = now - next[w.key].since;
    if (days >= STALL_DAYS && !next[w.key].said) fresh.push({ w, days });
  }
  // a wait that broke for a moment (a unit came in from the road and went straight into a neighbor project) is the same wait: keep it two days
  for (const [k, m] of Object.entries(old)) if (!next[k] && !(NEED_KEYS as readonly string[]).includes(k) && now - (m.seen ?? m.since) < 2 && m.seen !== undefined) next[k] = m;
  // goods were bought for it and nobody has had time for it yet: they stay set aside (sim/setAside.ts)
  for (const p of openProjects(s)) if (!next[p.key] && old[p.key]?.bought !== undefined) next[p.key] = old[p.key];
  // food, beds and medicine are tracked in the same table once they are short (sim/needsStuck.ts)
  for (const k of activeNeeds(s)) next[k] = old[k] ?? { since: now };
  // the calm "only N days of food put by" line keeps its own entry (written daily by sim/nagSnooze.ts foodNagDay)
  if (old[FOOD_NAG_KEY]) next[FOOD_NAG_KEY] = old[FOOD_NAG_KEY];
  for (const k of Object.keys(old)) if (k.startsWith('goal:') || k.startsWith('card:')) next[k] = old[k];   // when a goal or a next-step row first showed on the card (sim/goalAge.ts, cardAge.ts)
  s.stalls = next;
  return fresh;
}

/** The longest wait the nag lines state ("Stuck for 60 days"): older than that is a stale count, not news. */
export const STUCK_DAYS_SHOWN = 60;
/** A repair (`f:` key) on a building that came with the land: the player never created that project. */
/** "5 days", or "over 60 days" once the count is capped. */
export const stuckDaysText = (days: number): string => (days >= STUCK_DAYS_SHOWN ? `over ${STUCK_DAYS_SHOWN} days` : pluralize(days, 'day'));
export const cameWithLand = (s: GameState, w: Waiter): boolean => w.key.startsWith('f:') && !!w.at && !!s.structures.find(x => x.id === w.at)?.pre;

/**
 * The first weeks are calm: a project that has waited less than this many days with NOTHING on order for it is "waiting on you to order",
 * a gentle amber row with one button, not a red "stuck" alarm. An order placed (and still short) or a wait this long makes it a real stall.
 */
export const GENTLE_DAYS = 45;
/** Staked, never ordered for, and still inside the calm window. */
const isGentle = (w: Waiter, days: number, pending: Miss): boolean => days < GENTLE_DAYS && (Object.keys(w.miss) as MaterialId[]).every(k => (pending[k] ?? 0) <= 0);

const mergeLines = (all: OrderLine[][]): OrderLine[] => { const m = new Map<MaterialId, number>(); for (const ls of all) for (const l of ls) m.set(l.material, (m.get(l.material) ?? 0) + l.qty); return [...m].map(([material, qty]) => ({ material, qty })); };
/** One order for several waiting projects: what they want together, less what is free on the shelf and on the road (each project alone would count the same shelf again). */
export function jointLines(s: GameState, keys: readonly string[]): OrderLine[] {
  const cs = claims(s), want: Miss = {}, held = new Set(cs.map(c => c.key));
  for (const p of openProjects(s)) if (keys.includes(p.key) && !held.has(p.key)) for (const [k, n] of Object.entries(p.bill) as Array<[MaterialId, number]>) want[k] = (want[k] ?? 0) + n;
  return missLines(s, shortfall(freeStock(s, '', cs), want), freeDue(s, '', cs));
}

export interface Stuck { /** Staked but not ordered, inside the calm window: `gentleCount` projects wait on `lines` (all of them merged); never escalated. */ gentle?: boolean; gentleCount?: number; /** Waited ESCALATE_DAYS or more with the cash to fix it. */ escalated: boolean; key: string; at: string | null; label: string; days: number; lines: OrderLine[]; cost: number; others: number }

/** The one stalled project to nag about: a home first, then the longest wait. Null when none is past the limit, nothing is buyable, or the cash is not there. */
export function stuckProject(s: GameState): Stuck | null {
  const marks = s.stalls ?? {};
  const cands = waiters(s)
    .map(w => ({ w, days: s.clock.t - (marks[w.key]?.since ?? s.clock.t) }))
    .filter(x => x.days >= STALL_DAYS)
    .sort((a, b) => Number(b.w.home) - Number(a.w.home) || b.days - a.days);
  const calm: Array<{ c: typeof cands[number]; lines: OrderLine[] }> = [];
  for (const c of cands) {
    if (cameWithLand(s, c.w)) continue;   // a repair on a building that came with the land is not a project the player made: no nag (the Projects tab still lists it)
    const lines = missLines(s, c.w.miss, c.w.due);
    if (!lines.length || orderProblem(s, lines)) continue;
    if (isGentle(c.w, c.days, c.w.due)) { calm.push({ c, lines }); continue; }
    return { escalated: c.days >= ESCALATE_DAYS, key: c.w.key, at: c.w.at, label: c.w.label, days: Math.min(Math.floor(c.days), STUCK_DAYS_SHOWN), lines, cost: orderPrice(s, lines), others: cands.length - 1 };
  }
  if (!calm.length) return null;
  const merged = jointLines(s, calm.map(x => x.c.w.key));
  if (orderProblem(s, merged)) return null;   // (the one button must work: the cash does not cover all of them at once)
  const f = calm[0].c;
  return { gentle: true, gentleCount: calm.length, escalated: false, key: f.w.key, at: f.w.at, label: f.w.label, days: Math.floor(f.days), lines: merged, cost: orderPrice(s, merged), others: calm.length - 1 };
}

/**
 * The projects this order would end the wait of, asked before it is placed: the ones it was pressed for and a home without its roof, then the one it matches exactly
 * (these however short their wait), then the stalled ones in the card's order.
 */
export function stalledFor(s: GameState, lines: readonly OrderLine[], pressed: readonly string[] = []): string[] {
  const marks = s.stalls ?? {};
  const rows = waiters(s).map(w => ({ w, since: marks[w.key]?.since ?? s.clock.t })).map(x => ({ ...x, lines: missLines(s, x.w.miss, x.w.due) }))
    .filter(x => x.lines.some(l => lines.some(o => o.material === l.material)));
  const same = (a: readonly OrderLine[]): boolean => a.length === lines.length && a.every(l => lines.some(o => o.material === l.material && o.qty === l.qty));
  const rank = (x: typeof rows[number]): number => (pressed.includes(x.w.key) ? 0 : roofless(s, x.w.key) ? 0.5 : same(x.lines) ? 1 : cameWithLand(s, x.w) ? 3 : 2);
  return rows.filter(x => rank(x) <= 1 || s.clock.t - x.since >= STALL_DAYS).sort((a, b) => rank(a) - rank(b) || Number(b.w.home) - Number(a.w.home) || a.since - b.since).map(x => x.w.key);
}

/** The order is placed: set its goods aside for the stalled projects it covers (sim/setAside.ts). A project it does not cover keeps its row. */
export function claimOrder(s: GameState, keys: readonly string[]): void {
  for (const k of keys) {
    const table = s.stalls ??= {}, fresh = !table[k], m = table[k] ??= { since: s.clock.t, seen: s.clock.t };
    const was = m.bought, held = claims(s).map(c => c.key);
    m.bought = s.clock.t;
    const now = new Set(claims(s).map(c => c.key));
    if (!now.has(k) || held.some(x => !now.has(x))) {   // (never at the cost of a project that has its goods)
      if (fresh) delete table[k]; else if (was === undefined) delete m.bought; else m.bought = was; }
  }
}

/** "3 projects are waiting on you to order materials". */
export const gentleText = (n: number): string => `${pluralize(n, 'project')} ${n === 1 ? 'is' : 'are'} waiting on you to order materials`;

export interface StuckRow { key: string; at: string | null; label: string; days: number; /** What is missing right now (the stockpile only). */ what: string; /** The order that fixes it, and its cost (null: nothing buyable, or the order cannot be placed now). */ lines: OrderLine[] | null; cost: number }

/**
 * Every project that has waited STALL_DAYS or more for materials, longest first, homes first (the Projects tab lists them so it never
 * says "Nothing under way" beside a Next-steps card about a stuck repair; UX playtest). Unlike `stuckProject` it keeps the ones that
 * cannot be fixed with an order (the logs are not for sale, the cash is short).
 */
export function stuckRows(s: GameState): StuckRow[] {
  const marks = s.stalls ?? {};
  return waiters(s)
    .map(w => ({ w, days: Math.floor(s.clock.t - (marks[w.key]?.since ?? s.clock.t)) }))
    .filter(x => x.days >= STALL_DAYS)
    .sort((a, b) => Number(b.w.home) - Number(a.w.home) || b.days - a.days)
    .map(({ w, days }) => {
      const lines = missLines(s, w.miss, w.due), ok = lines.length > 0 && !orderProblem(s, lines);
      return { key: w.key, at: w.at, label: w.label, days, what: shortText(w.miss), lines: ok ? lines : null, cost: ok ? orderPrice(s, lines) : 0 };
    });
}

/** Identical stalled rows folded into one: the same project label waiting for the same thing. */
export interface StuckGroup extends StuckRow {
  /** How many rows it stands for (1 = a lone row). */
  count: number;
  /** The shortest wait in the group (days); `days` is the longest. */
  minDays: number;
  /** Where each one is (the first is the longest wait). */
  ats: string[];
}

/** The projects a folded row stands for (its order is set aside for them). */
export const groupKeys = (x: StuckGroup, rows: readonly StuckRow[]): string[] => rows.filter(r => r.label === x.label && r.what === x.what).map(r => r.key);

/**
 * Folds identical stalled rows ("Timber cabin (plumbing repair) has waited N days for 1 coil of PEX pipe" six times) into one row with a count and one
 * order for all of them. Rows keep their first-seen order (homes first, longest wait first); a group's order is what they want together, offered only
 * while the whole sum can be paid (else the longest wait's own order, if that can). Pure (tested).
 */
export function groupStuckRows(s: GameState, rows: readonly StuckRow[]): StuckGroup[] {
  const groups = new Map<string, StuckRow[]>();
  for (const r of rows) {
    const k = `${r.label}|${r.what}`;
    const g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  }
  const out: StuckGroup[] = [];
  for (const g of groups.values()) {
    const first = g[0];
    if (g.length === 1) { out.push({ ...first, count: 1, minDays: first.days, ats: first.at ? [first.at] : [] }); continue; }
    let lines: OrderLine[] | null = null, cost = 0;
    if (g.every(r => r.lines)) {
      const joint = jointLines(s, g.map(r => r.key)), all = joint.length ? joint : mergeLines(g.map(r => r.lines!));
      if (!orderProblem(s, all)) { lines = all; cost = orderPrice(s, all); }
    }
    if (!lines && first.lines) { lines = first.lines; cost = first.cost; }
    out.push({ ...first, lines, cost, count: g.length, minDays: Math.min(...g.map(r => r.days)), ats: g.flatMap(r => (r.at ? [r.at] : [])) });
  }
  return out;
}

/** A project that waits on logs: they cannot be bought, only felled from the family's own trees (sim/forestry.ts). */
export interface LogWait {
  key: string; at: string | null; label: string; home: boolean; days: number;
  /** Logs the project lacks, the logs already coming from marked trees, and the logs still to be marked. */
  short: number; queued: number; need: number;
  /** A hired crew is on this project (it stands idle until the logs are in). */
  crewed: boolean;
}

/** The project to nag about for want of logs: a home first, then the longest wait. Null when nothing waits on logs. */
export function logWait(s: GameState): LogWait | null {
  const marks = s.stalls ?? {}, queued = queuedLogs(s);
  const cands = waiters(s).filter(w => (w.miss.logs ?? 0) > 0)
    .map(w => ({ w, days: Math.max(0, s.clock.t - (marks[w.key]?.since ?? s.clock.t)) }))
    .sort((a, b) => Number(b.w.home) - Number(a.w.home) || b.days - a.days);
  const c = cands[0];
  if (!c) return null;
  const short = Math.ceil(c.w.miss.logs ?? 0);
  return { key: c.w.key, at: c.w.at, label: c.w.label, home: c.w.home, days: Math.floor(c.days), short, queued, need: Math.max(0, Math.ceil(short - queued)),
    crewed: !!c.w.at && (s.crews ?? []).some(x => x.target === c.w.at) };
}

/**
 * A project whose materials were delivered but sit at the road (no drive in): nothing is missing from the order, the family has
 * to carry the load in by hand. Without this the stuck card stays silent (the pile counts as "on order") and the player sees
 * "Waiting for 9 fieldstone" for weeks with a full bank. A home first, then the longest wait.
 */
export function roadWait(s: GameState): { label: string; at: string | null; days: number; what: string } | null {
  if (!(s.roadside ?? []).length) return null;
  const marks = s.stalls ?? {};
  const c = waiters(s).filter(w => roadWaiting(s, w.miss))
    .map(w => ({ w, days: Math.max(0, s.clock.t - (marks[w.key]?.since ?? s.clock.t)) }))
    .sort((a, b) => Number(b.w.home) - Number(a.w.home) || b.days - a.days)[0];
  return c ? { label: c.w.label, at: c.w.at, days: Math.floor(c.days), what: shortText(c.w.miss) } : null;
}

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
/** "1 metal roofing" for order lines. */
export const linesText = (lines: readonly OrderLine[]): string => shortText(Object.fromEntries(lines.map(l => [l.material, l.qty])));
/** "Order 1 metal roofing, $525". */
export const stuckAction = (x: Stuck): string => `Order ${linesText(x.lines)}, ${usd(x.cost)}`;
/** The same on a narrow button: "Order it, $525". */
export const stuckShort = (x: Stuck): string => `Order it, ${usd(x.cost)}`;

/** Once a day: log (and ticker) a line the first time a project has waited past the limit while the order is affordable. Returns the lines. */
export function stallsDay(s: GameState): string[] {
  const fresh = noteStalls(s), out: string[] = [];
  for (const { w, days } of fresh) {
    const lines = missLines(s, w.miss, w.due);
    if (!lines.length || orderProblem(s, lines)) continue;
    if (isGentle(w, days, w.due)) continue;   // the calm window: one gentle row on the card, no loud log line (said stays unset, so the line comes if it turns real)
    s.stalls![w.key].said = true;
    out.push(`${theLabel(w.label, true)} has been stuck for ${pluralize(Math.floor(days), 'day')} waiting on ${linesText(lines)}. Order it (${usd(orderPrice(s, lines))}) so work can continue.`);
  }
  // food, beds and medicine that stay short get the same loud line when they cross the limit
  const NEED_LINE: Record<NeedKey, (d: number) => string> = {
    'need:food': d => `Out of food for ${pluralize(d, 'day')}. Open the food shelf and order staples or add everything missing.`,
    'need:beds': d => `Somebody has had no bed for ${pluralize(d, 'day')}. Stake a home or buy tents (Build tab).`,
    'need:meds': d => `Somebody has been out of their medicine for ${pluralize(d, 'day')}. Fill the prescriptions or open the medical shelf.`,
  };
  for (const k of NEED_KEYS) {
    const m = s.stalls![k];
    if (!m || m.said) continue;
    const d = needDays(s, k);
    if (d >= STALL_DAYS) { m.said = true; out.push(NEED_LINE[k](d)); }
  }
  // waiting on logs (not for sale): say what to do once, with the crew named if one stands idle
  const lw = logWait(s);
  if (lw && lw.days >= 1 && !s.stalls![lw.key].said) {
    s.stalls![lw.key].said = true;
    out.push(lw.need > 0
      ? `The ${lw.label.toLowerCase()} is waiting for ${pluralize(lw.short, 'log')}, and logs are not for sale. Mark trees to fell (Build tab, Next steps): pines and aspens give logs, cottonwoods only firewood.${lw.crewed ? ' The hired crew stands idle until the logs are in.' : ''}`
      : `The ${lw.label.toLowerCase()} is waiting for ${pluralize(lw.short, 'log')}. The marked trees will cover it once the family has felled them.${lw.crewed ? ' The hired crew stands idle until then.' : ''}`);
  }
  // still there two weeks on, with the cash in hand: a louder second line (nothing stored; it fires on the day it crosses)
  for (const w of waiters(s)) {
    const days = Math.floor(s.clock.t - (s.stalls?.[w.key]?.since ?? s.clock.t));
    if (days !== ESCALATE_DAYS) continue;
    const lines = missLines(s, w.miss, w.due);
    if (!lines.length || orderProblem(s, lines) || isGentle(w, days, w.due)) continue;
    out.push(`STILL STUCK: ${theLabel(w.label)} has waited ${pluralize(days, 'day')} and you have ${usd(s.money)}. Order ${linesText(lines)} (${usd(orderPrice(s, lines))}) or the work cannot go on.`);
  }
  return out;
}

/** Small repair parts the household orders for itself: at most this many dollars, and at most this share of the cash on hand. */
export const AUTO_PARTS_USD = 3000, AUTO_PARTS_SHARE = 0.05;
/** A repair waits this many days before the order is placed for the player (the first few days are theirs to do it). */
export const AUTO_PARTS_DAYS = 2;

/**
 * Cozy dead stretch (playtest: a stuck "1 door and window kit, 1 cable" card sat for 700 days beside $500k). Once a repair, a raid mend or a
 * wiring or plumbing job has waited AUTO_PARTS_DAYS for parts that cost little against the cash, the order is placed for the player. Never a
 * new building stage, a wall or a hardening job (those are the player's to decide). Mutates the draft; returns one log line, or none.
 */
export function autoOrderParts(s: GameState): string[] {
  const marks = s.stalls ?? {}, want = new Map<OrderLine['material'], number>();
  for (const w of waiters(s)) {
    if (!/^(f|d|u):/.test(w.key)) continue;
    if (s.clock.t - (marks[w.key]?.since ?? s.clock.t) < AUTO_PARTS_DAYS) continue;
    for (const l of missLines(s, w.miss, w.due)) want.set(l.material, Math.max(want.get(l.material) ?? 0, l.qty));
  }
  const lines = [...want].map(([material, qty]) => ({ material, qty }));
  if (!lines.length || orderProblem(s, lines)) return [];
  const cost = orderPrice(s, lines);
  if (cost > AUTO_PARTS_USD || cost > s.money * AUTO_PARTS_SHARE) return [];
  if (!placeOrder(s, lines)) return [];
  return [`Ordered for you: ${linesText(lines)} (${usd(cost)}) for the repairs that were waiting on parts.`];
}

/** One line for a stuck card when deliveries pile up at the road (no drive in), or null. */
export function roadNote(s: GameState): string | null {
  if (!(s.roadside ?? []).length || s.site.improvements.drive) return null;
  return 'Parts already delivered sit at the road because there is no drive in; the family carries them in by hand, and a drive ends that.';
}

/** The Projects drawer's heading for the stuck-and-crews section: "stuck" only when a job is truly stuck; a crew alone is "Crew jobs". */
export function stuckSectionTitle(stuck: number, crews: number): string {
  return stuck > 0 && crews > 0 ? 'Stuck and crew jobs' : stuck > 0 ? 'Stuck jobs' : 'Crew jobs';
}
