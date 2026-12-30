/**
 * A deterministic card / ask policy for the harness bots (scripts/playtest.test.ts, scripts/balance.test.ts), so the systems a long game turns on
 * are exercised and not left to lapse: the famine and small-family cards, the weekly ask and chore calendar, the chain asks (plague, lean
 * years, hard winter, warlord, a trade partner who turned), neighbor debts and grudges (repay, parley, swap, favors), the trade chains (recipes,
 * standing orders, buying), the seasonal cards and standing orders (autopilot).
 *
 * It calls the same pure functions the UI buttons call (`takeLever`, `answerAsk`, `repay`, `parley`, `run`, `addRoute`, ...), checking each one's
 * own `...Problem` first, so it cannot bypass a rule. No randomness: every choice is a function of the state and the style.
 *
 * Styles (the bot strategies map onto them in `styleOf`):
 *   careful    (prepper, fortress, expert)  answers everything, to a budget; repays and parleys; runs the chains; standing orders on Steward.
 *   competent  (homestead)          answers most things, a smaller budget; caretaker standing orders.
 *   careless   (careless)           takes each ask's default or lets it lapse; stretches nothing; never repays; sells what it has.
 *   passive    (passive)            presses the first button each card offers if it can pay; nothing else.
 * `idle` has no card policy (it is the do-nothing baseline).
 */
import type { GameState } from '../state';
import { dayIndex } from '../state';
import { log } from '../economy';
import { chronicle } from '../lineage';
import { askOf as chainAsk, answerAsk as answerChain, answerProblem as chainProblem, type AskView } from '../threatChains';
import { answerAsk as answerWeek, answerProblem as weekProblem, choreRows, doChore, optionUsd, safeAnswer, weeklyOf } from '../weekAsk';
import { cardKind, closeCard, famineFacts, survivalOf } from '../survivalCards';
import { famineLevers, takeLever } from '../survivalLevers';
import type { FamineLever } from '../survivalFx';
import { callInFavor, favorProblem, houseOf } from '../neighborLedger';
import { parley, parleyProblem, stageOf } from '../neighborGrudge';
import { repay, swap, swapProblem } from '../neighborTrade';
import { addRoute, APPETITE, buy, buyProblem, chainsOf, holding, MAX_ROUTES, problem as recipeProblem, RECIPE_ORDER, routeProblem, run as runRecipe, type Sellable } from '../tradeChains';
import { setAutopilot, type AutoPolicy } from '../autopilot';
import { seasonalOf } from '../seasonalEncounters';
import type { Stance } from '../encounters';
import { atVoteStage, formProblem, setForm, type FormId } from '../rules';
import { airIt, airProblem, govOf, LINE_IDS, talkItOver, talkProblem, GOV } from '../governance';
import { stageNow } from '../settlement';
import { variedFamily } from '../family';
import { admitNewcomers } from '../newcomers';

export type CardStyle = 'careful' | 'competent' | 'careless' | 'passive';
/** The harness strategies by name; `idle` has no policy. */
export const styleOf = (strat: string): CardStyle | null =>
  strat === 'prepper' || strat === 'fortress' || strat === 'expert' ? 'careful' : strat === 'homestead' ? 'competent' : strat === 'careless' ? 'careless' : strat === 'passive' ? 'passive' : null;

/** What the bot did and what it saw (the harness prints these; every field is a plain count). */
export interface CardLog {
  weekAnswered: number; weekLapsedByBot: number; chores: number;
  chainSeen: number; chainAnswered: number; chainByKind: Record<string, number>;
  famineSeen: number; famineLevers: number; smallSeen: number;
  repays: number; parleys: number; parleyWon: number; swaps: number; favors: number;
  recipes: number; routes: number; buys: number;
  seasonalPicked: number; autopilot: AutoPolicy;
  /** Highest grudge stage any household reached, and days with a hostile household. */
  grudgeMax: number; hostileDays: number;
  /** Governance (sim/governance.ts): meetings held, talks had, forms set, the worst tension seen, and how many left or were restless. */
  govAired: number; govTalks: number; govForms: number; govTensionMax: number; govRestlessMax: number; govSplitDays: number;
  /** Cards that were open for more than their own deadline (should be 0). */
  stuck: number;
  /** Invariant failures found (de-duplicated). */
  bugs: string[];
  /** Cash the bot's answers moved, by group (negative: spent). Diagnostic only. */
  cash: Record<string, number>;
  /** Last day each card id was counted, so one card is counted once. */
  _seen: Record<string, number>;
}
export const newCardLog = (): CardLog => ({ weekAnswered: 0, weekLapsedByBot: 0, chores: 0, chainSeen: 0, chainAnswered: 0, chainByKind: {}, famineSeen: 0, famineLevers: 0, smallSeen: 0, repays: 0, parleys: 0, parleyWon: 0, swaps: 0, favors: 0, recipes: 0, routes: 0, buys: 0, seasonalPicked: 0, govAired: 0, govTalks: 0, govForms: 0, govTensionMax: 0, govRestlessMax: 0, govSplitDays: 0, autopilot: 'off', grudgeMax: 0, hostileDays: 0, stuck: 0, bugs: [], cash: {}, _seen: {} });

const budgetShare: Record<CardStyle, number> = { careful: 0.2, competent: 0.1, careless: 0, passive: 1 };

/** Chain asks: preferred option ids per kind and stage, per style (first one on offer and inside the budget wins; else the card's own default). */
const CHAIN_PREFS: Record<'careful' | 'competent', Record<string, string[]>> = {
  careful: { plague: ['stock', 'turn_away'], famine: ['buy_seed', 'hire_hands'], hard_winter: ['repair', 'winterize'], warlord: ['parley', 'stop', 'muster'], trade_turn: ['swap', 'collect', 'mend'] },
  competent: { plague: ['close', 'take_in'], famine: ['share', 'hire_hands'], hard_winter: ['patch', 'winterize'], warlord: ['pay', 'standing', 'pay_once'], trade_turn: ['lend', 'collect', 'mend'] },
};

/** The option the style picks on a chain ask (pure; null: answer nothing and let it default at the deadline). */
export function pickChainOption(s: GameState, v: AskView, style: CardStyle): string | null {
  const money = Math.max(0, s.money);
  if (style === 'careless') return null;
  if (style === 'passive') { const o = v.options[0]; return o && o.usd <= money ? o.id : null; }
  const cap = money * budgetShare[style];
  for (const id of CHAIN_PREFS[style][v.chain.kind] ?? []) {
    const o = v.options.find(x => x.id === id);
    if (o && o.usd <= cap) return id;
  }
  return null;
}

/** The stance a seasonal or chain card gets (null: the harness's own pick). Careful says yes to the first kind answer; the careless and passive decline. */
export function seasonalStance(style: CardStyle | null, e: { kind: string; stances: readonly Stance[]; seasonal?: { opts: Array<[string, string]> } }, picked: () => void): Stance | null {
  if (!style || e.kind !== 'seasonal' || !e.seasonal) return null;
  const n = e.seasonal.opts.length;
  const pick = (i: number): Stance => { picked(); return i >= n - 1 || i < 0 ? 'turn_away' : (['opt_a', 'opt_b', 'opt_c', 'opt_d'] as const)[i]; };
  if (style === 'careful') return pick(0);
  if (style === 'competent') return pick(n >= 3 ? 1 : 0);
  return 'turn_away';
}

const once = (L: CardLog, key: string, since: number): boolean => { if (L._seen[key] === since) return false; L._seen[key] = since; return true; };

/** Count what is on screen (no action): runs for every style, idle included, so the tables read the same for all bots. */
export function cardWatch(s: GameState, L: CardLog): void {
  const sv = survivalOf(s);
  if (sv?.card && once(L, 'surv:' + sv.card.kind, sv.card.since)) { if (sv.card.kind === 'famine') L.famineSeen++; else L.smallSeen++; }
  const v = chainAsk(s);
  if (v && once(L, 'chain:' + v.chain.kind, v.chain.ask!.due)) { L.chainSeen++; L.chainByKind[v.chain.kind] = (L.chainByKind[v.chain.kind] ?? 0) + 1; }
  let top = 0, hostile = false;
  for (const h of Object.values(s.ledger?.houses ?? {})) { top = Math.max(top, h.grudge ?? 0); if ((h.grudge ?? 0) >= 3) hostile = true; }
  L.grudgeMax = Math.max(L.grudgeMax, top);
  if (hostile) L.hostileDays++;
}

/** Things that must never be: the harness turns each into a bug line. Cheap enough to run daily. */
export function cardInvariants(s: GameState, L: CardLog): void {
  const bad = (m: string) => { if (!L.bugs.includes(m) && L.bugs.length < 12) L.bugs.push(m); };
  const day = dayIndex(s.clock.t), fin = Number.isFinite;
  const w = s.weekly;
  if (w) {
    if (!fin(w.owed) || w.owed < 0) bad(`weekly.owed is ${w.owed}`);
    if (w.ask && Math.floor(day / 7) - w.ask.week > 2) { L.stuck++; bad('a weekly ask stayed open past its week'); }
  }
  const sv = survivalOf(s);
  if (sv?.card && s.clock.t - sv.card.since > 10) { L.stuck++; bad(`a survival card (${sv.card.kind}) stayed open ${Math.round(s.clock.t - sv.card.since)} days`); }
  const ch = s.lineage.chain;
  if (ch?.ask && day - ch.ask.due > 3) { L.stuck++; bad(`a chain ask (${ch.kind}) stayed open ${day - ch.ask.due} days past its deadline`); }
  for (const [id, h] of Object.entries(s.ledger?.houses ?? {})) {
    if (!fin(h.credit)) bad(`ledger credit for ${id} is ${h.credit}`);
    if ((h.grudge ?? 0) < 0 || (h.grudge ?? 0) > 3) bad(`grudge stage ${h.grudge} for ${id}`);
  }
  for (const n of s.neighbors) if (!fin(n.disposition) || n.disposition < -100 || n.disposition > 100) bad(`neighbor ${n.id} disposition ${n.disposition}`);
  const c = s.chains;
  if (c) {
    for (const [g, q] of Object.entries(c.inv)) if (!fin(q as number) || (q as number) < -1e-6) bad(`trade chain inventory ${g} is ${q}`);
    if (c.routes.length > MAX_ROUTES) bad(`${c.routes.length} standing orders (max ${MAX_ROUTES})`);
    for (const r of c.routes) if (!(r.qty >= 1) || !fin(r.due)) bad(`standing order ${r.id} has qty ${r.qty}, due ${r.due}`);
    if (!fin(c.sold)) bad(`trade chains sold is ${c.sold}`);
  }
  const sz = s.gate.seasonal;
  if (sz && sz.chains.length > 40) bad(`${sz.chains.length} seasonal chain returns queued`);
  const gv = s.governance;
  if (gv) {
    for (const [id, l] of Object.entries(gv.lines)) if (!fin(l.tension) || l.tension < 0 || l.tension > 100 || ![0, 1, 2].includes(l.stage)) bad(`governance line ${id} tension ${l.tension} stage ${l.stage}`);
    if (Object.keys(gv.restless).length > GOV.maxRestless) bad(`${Object.keys(gv.restless).length} restless at once`);
    for (const [id, r] of Object.entries(gv.restless)) {
      const i = s.people.findIndex(p => p.id === id), n = s.personState[i]?.needs;
      if (i < 0 || !n || n.died != null || n.left) bad(`restless entry for ${id} who is not at home`);
      else if (day - r.since > 200) { L.stuck++; bad(`${s.people[i].first} has been restless for ${day - r.since} days`); }
    }
    const grown = s.people.filter((p, i) => !p.kid && p.age >= 16 && s.personState[i]?.needs.died == null).length;
    if (stageNow(s) !== 'homestead' && gv.departed.length && grown < 1) bad('governance left nobody grown');
  }
  const a = s.autopilot;
  if (a && (!fin(a.spent) || a.spent < 0 || !fin(a.windowSpent))) bad(`autopilot spent ${a.spent} / window ${a.windowSpent}`);
}

/** The governance policy: careful and competent keep the table talking (meetings, a word with the restless), careful moves to a council, careless decrees by one head, passive does nothing. */
function govTurn(s: GameState, style: CardStyle, L: CardLog, day: number): void {
  const G = s.governance;
  if (G) {
    for (const l of Object.values(G.lines)) L.govTensionMax = Math.max(L.govTensionMax, Math.round(l.tension));
    L.govRestlessMax = Math.max(L.govRestlessMax, Object.keys(G.restless).length);
    if (Object.values(G.lines).some(l => l.stage === 2)) L.govSplitDays++;
  }
  if (!atVoteStage(stageNow(s))) return;
  const want: FormId | null = style === 'careful' ? 'council' : style === 'careless' ? 'head' : null;
  if (want && !formProblem(s, want)) { if (setForm(s, want)) L.govForms++; }
  if (style === 'careless' || style === 'passive') return;
  for (const line of LINE_IDS) if (!airProblem(s, line) && govOf(s).lines[line].stage >= 1) { if (airIt(s, line)) L.govAired++; }
  for (const id of Object.keys(s.governance?.restless ?? {})) if (!talkProblem(s, id) && (style === 'careful' || day % 3 === 0)) { if (talkItOver(s, id)) L.govTalks++; }
}

/** One visit to the cards, once a day. Mutates `s`. */
export function cardTurn(s: GameState, style: CardStyle, L: CardLog): void {
  const day = dayIndex(s.clock.t);
  const money = Math.max(0, s.money);
  // standing orders: set once the family is settled (the default policy for the style)
  const want: AutoPolicy = style === 'careful' ? 'steward' : style === 'competent' ? 'caretaker' : 'off';
  if (want !== 'off' && !s.autopilot && s.clock.t >= s.disaster.hitAt - 30) { if (!setAutopilot(s, want)) L.autopilot = want; }
  else if (s.autopilot) L.autopilot = s.autopilot.policy;

  // the survival cards
  const kind = cardKind(s);
  if (kind === 'small') closeCard(s);
  else if (kind === 'famine') {
    const order: FamineLever[] = style === 'careful' ? ['buy', 'stretch', 'help'] : style === 'competent' ? ['stretch', 'buy'] : style === 'passive' ? ['stretch'] : [];
    for (const id of order) {
      const row = famineLevers(s).find(l => l.id === id);
      if (!row || row.why) continue;
      const r = takeLever(s, id);
      if ('line' in r) L.famineLevers++;
    }
    closeCard(s);
  }

  govTurn(s, style, L, day);

  let m0 = s.money;
  const book = (k: string) => { L.cash[k] = (L.cash[k] ?? 0) + (s.money - m0); m0 = s.money; };
  book('other');
  // the weekly ask
  const ask = weeklyOf(s).ask;
  if (ask && style !== 'careless') {
    let pick: string | null = null;
    if (style === 'passive') pick = ask.options[0]?.id ?? null;
    else {
      pick = safeAnswer(s, money * (style === 'careful' ? 0.05 : 0.02));
      if (!pick) pick = ask.options.find(o => optionUsd(s, ask.kind, o.id) === 0 && !weekProblem(s, o.id))?.id ?? null;
    }
    if (pick && !weekProblem(s, pick)) { const line = answerWeek(s, pick); if (line) log(s, line); L.weekAnswered++; }
  } else if (ask) L.weekLapsedByBot++;
  book('weekly');
  // chores by hand (the careful and competent pay a few dollars to meet a deadline)
  if (style === 'careful' || style === 'competent') {
    for (const c of choreRows(s)) if (!c.met && !c.missed && c.doUsd > 0 && c.canDo && c.daysLeft <= 14 && c.doUsd <= money * 0.05) { if (doChore(s, c.id) === null) L.chores++; }
  }

  book('chores');
  // a chain ask (the 12-day card)
  const v = chainAsk(s);
  if (v) {
    const id = pickChainOption(s, v, style);
    if (id && !chainProblem(s, id)) { const line = answerChain(s, id, (k, text) => chronicle(s, k, text)); if (line) log(s, line); L.chainAnswered++; }
  }

  book('chain');
  // neighbors: debts, grudges, swaps, favors
  if (style === 'careful' || style === 'competent') {
    const eager = style === 'careful';
    for (const n of s.neighbors) {
      if (n.status !== 'home' || n.members <= 0) continue;
      const h = s.ledger?.houses[n.id], owes = h ? Math.max(0, -h.credit) : 0, stage = h?.grudge ?? 0;
      if (owes >= 20 && (eager || stage >= 1) && (day + n.id.length) % 3 === 0) { const m = repay(s, n.id); if (!m.startsWith('Nobody') && !m.startsWith('You owe')) L.repays++; }
      if (stage >= 1 && !parleyProblem(s, n.id)) { const m = parley(s, n.id); L.parleys++; if (m.includes('heard you out')) L.parleyWon++; }
    }
    if (day % 7 === 2) {
      for (const n of s.neighbors) {
        if (!swapProblem(s, n.id) && stageOf(s, n.id) === 'cool') { const m = swap(s, n.id); if (m.endsWith('Done.')) L.swaps++; }
        if (eager && !favorProblem(s, n.id) && s.food.daysLeft < 20 && callInFavor(s, n.id)) L.favors++;
      }
    }
  }

  book('neighbors');
  // the trade chains: make what can be made, keep up to three standing orders, buy a spare good when cash is easy
  if (style !== 'passive') {
    if (style !== 'careless') for (const id of RECIPE_ORDER) if (!recipeProblem(s, id) && runRecipe(s, id) === null) L.recipes++;
    if (chainsOf(s).routes.length < MAX_ROUTES && day % 7 === 4) {
      outer: for (const n of s.neighbors) for (const g of APPETITE[n.kind] as readonly Sellable[]) {
        if (holding(s, g) < 2) continue;
        for (const q of [3, 2, 1]) if (holding(s, g) >= q && !routeProblem(s, n.id, g, q, 14)) { const before = chainsOf(s).routes.length; addRoute(s, n.id, g, q, 14); if (chainsOf(s).routes.length > before) L.routes++; if (chainsOf(s).routes.length >= MAX_ROUTES) break outer; break; }
      }
    }
    if (style === 'careful' && day % 14 === 6 && s.money > 5000) for (const n of s.neighbors) if (!buyProblem(s, n.id)) { buy(s, n.id); L.buys++; break; }
  }
  book('trade');
}

/** Totals for the report (read from the state where the game keeps them). */
export function cardSummary(s: GameState, L: CardLog): string {
  const sz = Object.values(seasonalOf(s).seen).reduce((a, b) => a + (b ?? 0), 0);
  const w = s.weekly, led = s.ledger, ch = s.chains, ap = s.autopilot;
  const f = famineFacts(s);
  return [
    `week ${w?.answered ?? 0}/${w?.lapsed ?? 0}`, `chores ${L.chores}`, `chain asks ${L.chainAnswered}/${L.chainSeen}`, `famine ${L.famineSeen}c/${L.famineLevers}l`, `small ${L.smallSeen}`,
    `grudge max ${L.grudgeMax} (${L.hostileDays} hostile d)`, `repay ${L.repays}/${led?.debtsRepaid ?? 0}`, `parley ${L.parleyWon}/${L.parleys}`, `swaps ${L.swaps}`, `favors ${led?.favorsCalled ?? 0}`,
    `recipes ${L.recipes}`, `routes ${L.routes}/${ch?.dropped ?? 0}d`, `sold $${Math.round(ch?.sold ?? 0)}`, `seasonal ${sz}`, `gov ${L.govAired} meetings ${L.govTalks} talks ${L.govForms} forms, tension max ${L.govTensionMax}, split ${L.govSplitDays} days, restless max ${L.govRestlessMax}, left ${s.governance?.departed.reduce((a, d) => a + d.names.length, 0) ?? 0}`, `autopilot ${L.autopilot} ${ap?.orders ?? 0}o/${ap?.fixes ?? 0}f`, `cash ${Object.entries(L.cash).map(([k, v]) => k + ' ' + Math.round(v / 1000) + 'k').join(' ')}`, f ? 'famine-now' : '',
  ].filter(Boolean).join(', ');
}

/**
 * Stress setup (CARDS_STRESS=1): the harness games almost never run up a neighbor debt (it takes $250 owed for 120 days), so the grudge stages stay
 * untouched. This writes a large old debt to the two nearest households, the state a long run of unrepaid neighbor help leaves behind; the bots then
 * answer it (or not) through the real actions. A setup, not an answer: nothing here resolves a grudge.
 */
export function stressDebt(s: GameState, dollars = 400): number {
  const day = dayIndex(s.clock.t);
  const home = s.neighbors.filter(n => n.status === 'home' && n.members > 0).slice(0, 2);
  for (const n of home) { const h = houseOf(s, n.id); h.credit = -dollars; h.since = day - 200; }
  return home.length;
}
/**
 * Governance stress setup (GOV_STRESS=1): a bot family rarely grows to a hamlet (15 people) inside a game, so the factions and the people who
 * leave would never run. This takes in strangers through the real gate path (`admitNewcomers`, with food for the table) until the place is a
 * hamlet, each household in its own arrival: the state a long run of welcomed arrivals leaves behind. A setup, not an answer: nothing here
 * calms anyone. Returns how many were added.
 */
export function stressHamlet(s: GameState, want = 15): number {
  const day = dayIndex(s.clock.t);
  let added = 0, k = 0;
  while (s.people.length < want && k < 12) {
    const { people } = variedFamily(s.seed + 900 + k, day, []);
    const fresh = people.map((p, j) => ({ ...p, id: `gs${k}_${j}`, kin: false, partner: undefined, parents: undefined }));
    admitNewcomers(s, fresh, { kind: 'stranger', known: true, brings: { canned: 12, staples: 6 } });
    added += fresh.length; k++;
  }
  return added;
}
