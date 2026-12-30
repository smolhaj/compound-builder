/**
 * Engine-level gate queue checks (strategy-sweep QA: "a refugee gate card every 14 days that never clears").
 * A rich, idle, walled family is stepped day by day for years past the hit; every card is read and answered
 * through the real `resolve`. Findings these pin down: one card at a time (never a second while one is up, and
 * none while a raid is on its way to the gate), every card kind has an answer that clears the gate, a card
 * always has a kind and at least one stance, and group sizes stay small.
 */
import { newGame, type GameState } from './state';
import { resolve, type Stance } from './encounters';
import { planRun } from './perimeter';
import { step } from './engine';
import type { DisasterKind } from './disaster';

export function rich(seed: number, kind: DisasterKind): GameState {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind, difficulty: 'cozy' });
  g.money = 1_200_000;
  const r = planRun(g, 'container_wall', [[0, 0], [20, 0], [20, 20], [0, 20], [0, 0]]);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
  return g;
}

export interface Tally { cards: number; kinds: Record<string, number>; maxSize: Record<string, number>; replaced: number; noKind: number; noStance: number; stuck: number; uncleared: string[] }

/** Run `days` past the start; leave each card up `wait` days (unanswered) before answering with `pick`. */
export function play(g0: GameState, days: number, wait: number, pick: (stances: Stance[], n: number) => Stance): Tally {
  let g = g0, n = 0;
  const t: Tally = { cards: 0, kinds: {}, maxSize: {}, replaced: 0, noKind: 0, noStance: 0, stuck: 0, uncleared: [] };
  let seenId: string | null = null, upSince = 0;
  for (let d = 0; d < days; d++) {
    g = step(g, 1);
    const e = g.gate.pending;
    if (!e) { seenId = null; continue; }
    if (seenId !== e.id) {
      if (seenId) t.replaced++;   // a card was swapped for another before it was answered
      seenId = e.id; upSince = d; t.cards++;
      t.kinds[e.kind] = (t.kinds[e.kind] ?? 0) + 1;
      t.maxSize[e.kind] = Math.max(t.maxSize[e.kind] ?? 0, e.size);
      if (!e.kind) t.noKind++;
      if (!e.stances?.length) t.noStance++;
    }
    if (d - upSince < wait) continue;
    const st = pick(e.stances, n++);
    if (!e.stances.includes(st)) { t.stuck++; continue; }
    resolve(g, st);
    if (g.gate.pending?.id === e.id) t.uncleared.push(`${e.kind}:${st}`);
    g.gate.card = null; seenId = null;
  }
  return t;
}

export const first = (s: Stance[]): Stance => s[0];
