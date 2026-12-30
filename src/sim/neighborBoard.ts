/** Compound Board lines from the neighbor ledger (sim/neighborLedger.ts): a debt that is due, a favor that could feed a thin table. Pure. */
import { familyLabel } from './words';
import { grudgeLine } from './neighborGrudge';
import { DEBT_DAYS, EVEN, favorProblem } from './neighborLedger';
import { dayIndex, type GameState } from './state';

export interface NeighborBoardItem { id: string; text: string; tone: 'warn' | 'good' }

const word = (name: string) => familyLabel(name).replace(/^the/, 'The');

export function neighborBoardItems(s: GameState): NeighborBoardItem[] {
  const L = s.ledger;
  if (!L) return [];
  const out: NeighborBoardItem[] = [];
  const day = dayIndex(s.clock.t);
  const home = s.neighbors.filter(n => n.status === 'home' && n.members > 0);
  const due = home.map(n => ({ n, h: L.houses[n.id] })).filter(x => x.h && x.h.credit <= -EVEN && day - x.h.since >= DEBT_DAYS - 14).sort((a, b) => a.h.credit - b.h.credit)[0];
  if (due) out.push({ id: 'nb:debt', text: `You owe ${familyLabel(due.n.name)} about $${Math.round(-due.h.credit)}: settle it before they stop trusting you`, tone: 'warn' });
  const sore = home.map(n => ({ n, st: L.houses[n.id]?.grudge ?? 0 })).filter(x => x.st >= 1).sort((a, b) => b.st - a.st)[0];
  if (sore) out.push({ id: 'nb:grudge', text: grudgeLine(s, sore.n.id) ?? `${word(sore.n.name)} are sore over a debt`, tone: 'warn' });
  if (s.food.daysLeft < 7) {
    const f = home.find(n => !favorProblem(s, n.id));
    if (f) out.push({ id: 'nb:favor', text: `${word(f.name)} owe you favors: call one in for food`, tone: 'good' });
  }
  return out;
}
