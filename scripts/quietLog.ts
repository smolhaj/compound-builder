/**
 * The choice log of `scripts/longCard.test.ts` (measurement only): what the game put to the player, day by day, and what else happened, so that
 * `node scripts/quietSpells.mjs` can say how long a player goes without anything to decide and which rule kept the gate shut.
 * Weights: a "real choice" is a gate card, a decision card, or a goal or project the player starts; the weekly ask is counted on its own
 * (it comes every week and a steward answers it), and so is a chore of the season.
 */
import { calendarOf, dayIndex, type GameState } from '../src/sim/state';
import type { Stance } from '../src/sim/encounters';
import { fightOdds } from '../src/sim/encounters';
import { raidStance, welcomeStance } from '../src/sim/fuzz/expertBot';
import { optIndex, peaceRoadOpen, quietBetweenEras } from '../src/sim/seasonalEncounters';
import { choreRows } from '../src/sim/weekAsk';
import { cardKind } from '../src/sim/survivalCards';
import { answerDilemma, dilemmaOf } from '../src/sim/dilemmas';
import { answerCard, fallbackOf, pendingCard } from '../src/sim/felt/cards';
import { cardsFor as physicalCards, resolveCard } from '../src/sim/physicalFelt';
import { resolveAftermath } from '../src/sim/aftermath';
import { answerSale } from '../src/sim/neighborSale';
import { daysOfFood } from '../src/sim/needs';

export type ChoiceKind = 'gate' | 'raid' | 'card' | 'ask' | 'chore' | 'press' | 'life' | 'era' | 'told';
const RAID = new Set(['looters', 'gang', 'militia', 'patrol', 'requisition', 'tunnelers', 'burglars', 'ransom']);

/** A decent household's answer at the gate: friendly road visitors get the first answer that is not a refusal, arrivals come in when the shelves are deep, raids by the odds. */
export function fairStance(s: GameState): Stance {
  const e = s.gate.pending!;
  if (e.seasonal) return e.stances.find(x => { const i = optIndex(e, x); return i >= 0 && i < (e.seasonal!.opts.length - 1); }) ?? 'turn_away';
  if (e.stances.includes('defend')) return raidStance(s, e, (() => { const o = fightOdds(s, e); return { win: o.win, loseSomeone: o.loseSomeone }; })());
  return welcomeStance(e, daysOfFood(s) > 200 && s.people.length < 16);
}

/** The buttons a player presses that are not at the gate: close result cards, keep playing, answer the decision cards. */
export function fairCards(s: GameState): void {
  s.gate.card = null;
  if (s.gate.aftermath) resolveAftermath(s, 'treat_release');
  if (s.ending && s.ending.kind !== 'wipe') s.ending.continued = true;
  const f = pendingCard(s); if (f) answerCard(s, f.id, fallbackOf(s, f).id);
  for (const c of physicalCards(s)) resolveCard(s, c.id, c.choices[0].id);
  if (s.neighborSale?.card) answerSale(s, answerSale(s, 'buy') === null ? 'buy' : 'decline');
  const d = dilemmaOf(s); if (d?.card) for (const id of ['give', 'help', 'take_in']) if (d.card) answerDilemma(s, id);
}

export function choiceLog() {
  const ev: Array<[number, ChoiceKind, string]> = [], shut: Array<[number, string]> = [], cash: Record<string, number> = {}, people: Record<string, number> = {}, food: Record<string, number> = {}, mood: Record<string, number> = {}, dead: Record<string, number> = {};
  const seen = new Set<string>();
  const fair = { went: 0, blue: 0, ribbons: 0, net: 0, day: -1, best: 0, burgled: 0 };
  let asks = 0, living = -1;
  const put = (day: number, k: ChoiceKind, id: string, key: string) => { if (!seen.has(key)) { seen.add(key); ev.push([day, k, id]); } };
  return {
    press(day: number) { ev.push([day, 'press', 'card']); },
    day(s: GameState) {
      const day = dayIndex(s.clock.t), g = s.gate, d = s.disaster, { year } = calendarOf(s.clock);
      if (g.pending) { const e = g.pending; put(day, RAID.has(e.kind) || e.wave ? 'raid' : 'gate', e.seasonal ? `road:${e.seasonal.id}` : e.kind, `g${e.id}`); }
      const w = s.weekly, n = w ? w.answered + w.lapsed + (w.ask ? 1 : 0) : 0;
      if (n > asks) { asks = n; ev.push([day, 'ask', w!.recent[w!.recent.length - 1] ?? '?']); }
      const sk = cardKind(s); if (sk) put(day, 'card', `survival:${sk}`, `s${sk}${Math.floor(day / 100)}`);
      const dl = dilemmaOf(s)?.card; if (dl) put(day, 'card', `dilemma:${dl.id}`, `d${dl.id}${Math.floor(dl.since)}`);
      const fc = pendingCard(s); if (fc) put(day, 'card', `felt:${fc.id}`, `f${fc.id}${s.lineage.era}`);
      for (const c of physicalCards(s)) put(day, 'card', `felt:${c.id}`, `p${c.id}${s.lineage.era}`);
      const ns = s.neighborSale?.card; if (ns) put(day, 'card', 'neighbor_sale', `n${ns.nid}${Math.floor(day / 30)}`);
      const fa = s.fair; if (fa?.card) put(day, 'card', `fair:${fa.card.stage}`, `fair${fa.card.stage}${year}`);
      if (fa?.last && fa.last.day !== fair.day) {
        const l = fa.last; fair.day = l.day; fair.went++; fair.net += l.won + l.sold - l.paid; if (l.lines.some(x => /back door/.test(x))) fair.burgled++;
        for (const j of l.entries) { if (j.place) fair.ribbons++; if (j.place === 1) fair.blue++; if (j.best) fair.best++; }
      }
      if (g.aftermath) put(day, 'raid', 'aftermath', `a${g.aftermath.day}`);
      for (const c of choreRows(s)) if (!c.met && !c.missed && c.daysLeft >= 0) put(day, 'chore', c.id, `c${c.id}${year}`);
      const alive = s.personState.filter(p => p.needs.died == null).length;
      if (living >= 0 && alive !== living) ev.push([day, 'life', alive > living ? `+${alive - living}` : `${alive - living}`]);
      living = alive;
      put(day, 'era', `era ${s.lineage.era}`, `e${s.lineage.era}`);
      const why = s.ending && !s.ending.continued ? 'ending card up' : quietBetweenEras(s) ? 'between eras' : peaceRoadOpen(s) ? 'peace road' : d.phase === 'peace' ? 'peace, road shut' : d.phase === 'warning' ? 'warning' : `after the hit${d.tracks.law >= 0.5 ? ', law back' : ''}`;
      if (shut[shut.length - 1]?.[1] !== why) shut.push([day, why]);
      if (day % 365 === 0) { cash[day / 365] = Math.round(s.money); people[day / 365] = alive; food[day / 365] = Math.round(Math.min(9999, daysOfFood(s)));
        const up = s.personState.filter(p => p.needs.died == null && !p.needs.left && !p.needs.taken); mood[day / 365] = up.length ? Math.round(up.reduce((a, p) => a + p.needs.morale, 0) / up.length * 10) / 10 : 0; dead[day / 365] = s.personState.length - s.personState.filter(p => p.needs.died == null).length; }
    },
    out: () => ({ ev, shut, cash, people, food, mood, dead, fair }),
  };
}
