/**
 * "Clear stuck projects": one action for the projects that have waited a long time for materials and are not going to get them.
 * No new rule: it is the knock-back salvage rule (`construction.knockBack`) applied to the whole structure. What the later stages put in comes
 * back to the stockpile, the first stage (the footing) is lost, then the staked structure is taken off the list. Only unfinished, player-made
 * structures that wait on materials qualify (not land repairs, upgrades, a joiner's home, or a home someone lives in). Pure; tested.
 */
import { blueprintOf, isFinished } from './construction';
import { shortText, MATERIAL_IDS, MATERIALS, type Stock } from './materials';
import { prices, orderCost, DELIVERY_FEE } from './economy';
import { stuckRows, STUCK_DAYS_SHOWN } from './stalls';
import { log } from './economy';
import type { GameState, Structure } from './state';
import { pluralize } from './words';

export interface ClearPlan { ids: string[]; names: string[]; refund: Partial<Stock>; text: string; usd: number }

const stagedBack = (st: Structure): Partial<Stock> => {
  const stages = blueprintOf(st).stages, out: Partial<Stock> = {};
  const add = (b: Partial<Stock>) => { for (const [k, n] of Object.entries(b) as Array<[keyof Stock, number]>) out[k] = (out[k] ?? 0) + n; };
  for (let i = 1; i < Math.min(st.stage, stages.length); i++) add(stages[i].materials);
  if (st.supplied && st.stage >= 1 && st.stage < stages.length) add(stages[st.stage].materials);
  return out;
};

/** The structures a "Clear stuck projects" would take down, with what comes back. */
export function clearPlan(s: GameState, minDays = STUCK_DAYS_SHOWN): ClearPlan {
  const ids: string[] = [], names: string[] = [], refund: Partial<Stock> = {};
  for (const r of stuckRows(s)) {
    if (!r.key.startsWith('s:') || !r.at || r.days < minDays) continue;
    const st = s.structures.find(x => x.id === r.at);
    if (!st || isFinished(st) || st.pre || st.replaces || st.joiner || st.underDome || st.domeFoot || s.people.some(p => p.home === st.id)) continue;
    if (ids.includes(st.id)) continue;
    ids.push(st.id); names.push(r.label);
    for (const [k, n] of Object.entries(stagedBack(st)) as Array<[keyof Stock, number]>) refund[k] = (refund[k] ?? 0) + n;
  }
  const lines = MATERIAL_IDS.filter(k => (refund[k] ?? 0) > 0 && MATERIALS[k].price !== null).map(k => ({ material: k, qty: refund[k]! }));
  const usd = lines.length ? Math.max(0, orderCost(lines, prices(s)) - DELIVERY_FEE) : 0;
  return { ids, names, refund, text: shortText(refund), usd };
}

/** Take the plan down (mutates the draft); returns the log line, or null when nothing qualified. */
export function clearStuck(s: GameState, minDays = STUCK_DAYS_SHOWN): string | null {
  const plan = clearPlan(s, minDays);
  if (!plan.ids.length) return null;
  for (const [k, n] of Object.entries(plan.refund) as Array<[keyof Stock, number]>) s.stock[k] += n;
  const gone = new Set(plan.ids);
  s.structures = s.structures.filter(x => !gone.has(x.id));
  s.crews = (s.crews ?? []).filter(c => !gone.has(c.target));
  s.utilities.fittings = s.utilities.fittings.filter(f => !gone.has(f.building));
  s.hardenJobs = s.hardenJobs.filter(j => !gone.has(j.building));
  if (s.stalls) for (const k of Object.keys(s.stalls)) if (/^[sfuh]:/.test(k) && [...gone].some(id => k.includes(id))) delete s.stalls[k];
  const msg = `Cleared ${pluralize(plan.ids.length, 'stuck project')}${plan.text ? `; ${plan.text} went back to the stockpile` : ''}.`;
  log(s, msg);
  return msg;
}
