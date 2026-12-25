/**
 * Threat chains (owner-approved 2026-11-30: "yearly threats repeat; make them escalating chains with consequence choices"). A yearly threat
 * (sim/threats.ts) no longer ends when its window does. The county answers back: a few days after it ends the family is asked what it does about
 * it, the answer is remembered, and about a year later the threat returns changed by that answer. Two asks a chain, then it ends. Pure and seeded.
 *
 *  warlord      the envoy and the toll (pay / refuse / parley) -> back with a ledger (standing fee), with the creek riders, or after an insult
 *  plague       the second fever (stock the shelf / close the gate / do nothing) -> back with the first frost (take a sick child in / turn them away)
 *  famine       seed corn (buy / share / plant thin) -> a second lean year (hire hands for the late crop / tighten belts)
 *  hard_winter  the thaw (repair now / patch / ignore) -> the next autumn (winterize / make do)
 *  trade_turn   the neighbor you swap with asks for credit (lend / decline / swap straight) -> he did not pay, or he took his trade down the road
 *
 * Cozy rolls only `trade_turn` (money and goodwill, nothing lethal). A world that has come back, or a dome that stands over the home against a
 * warlord, ends a chain quietly. An ask nobody answers is answered by its default after 12 days (silence is a choice). State: `Lineage.chain` (save v113).
 */
import type { GameState } from './state';
import { dayIndex } from './state';
import { mulberry32 } from './rng';
import { domeImmune } from './domeShelter';
import { freightDrift } from './priceDrift';
import { dailyOf, CLEAR_HOURS, type ChoreId } from './daily';
import { sinksOf } from './moneySinks';
import { winterWindow } from './threats';
import type { Threat, ThreatKind } from './threatState';

export type ChainKind = ThreatKind | 'trade_turn';
export const CHAIN_NAME: Record<ChainKind, string> = { plague: 'The second fever', famine: 'The lean years', hard_winter: 'The thaw and the next winter', warlord: 'The warlord and his toll', trade_turn: 'A trade partner who turned' };
export type ChainPath = string;

export interface Chain {
  kind: ChainKind;
  /** Which ask is next: 1 after the first window, 2 when it returns. */
  stage: 1 | 2;
  /** The named man (warlord) or the neighbor's name (trade); `other` is a neighbor id when one is in it. */
  who: string;
  other: string | null;
  /** What the family did at the first ask. */
  path: ChainPath;
  /** Strength of the threat this chain started with (the returning window is scaled from it). */
  k: number;
  /** The day the next ask is made, and the ask now waiting. */
  askDay: number;
  ask: { stage: 1 | 2; due: number } | null;
  /** The dollars at stake (a toll, a loan) fixed when the chain began. */
  stake: number;
}

export const ASK_DAYS = 12;
/** Days from the first answer to the return. */
export const RETURN_DAYS = 320;
export const TRADE_RETURN_DAYS = 150;
/** Days after a threat window ends before the family is asked. */
export const ASK_AFTER_WINDOW = 4;
const WARLORDS = ['Dutch Maddox', 'Cal Ruiz', 'Reverend Teague', 'Big Ed Pruitt', 'Lyle Hart, who calls himself the sheriff', 'Marlene Voss'] as const;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const round50 = (n: number) => Math.round(n / 50) * 50;

export interface Opt { id: string; label: string; hint: string; usd: number }
export interface AskView { chain: Chain; title: string; text: string; options: Opt[]; def: string; daysLeft: number }

const neighbor = (s: GameState, c: Chain) => s.neighbors.find(n => n.id === c.other);
const nname = (s: GameState, c: Chain) => { const n = neighbor(s, c); return n ? cap(n.name) : 'A neighbor'; };
const drift = (s: GameState) => freightDrift(s.seed, s.clock.t);
/** The toll the first envoy asks: a few percent of the savings, between $800 and $6,000. */
export const tollFor = (s: GameState): number => Math.round(Math.min(6000, Math.max(800, Math.max(0, s.money) * 0.03)) / 100) * 100;

/** What a chain can be called today. */
export const chainOf = (s: GameState): Chain | null => s.lineage.chain ?? null;

/** The ask in front of the family: its text, the choices with their prices, and what happens if nobody answers. Null when none waits. */
export function askOf(s: GameState): AskView | null {
  const c = chainOf(s);
  if (!c?.ask) return null;
  const day = dayIndex(s.clock.t), d = drift(s);
  const left = Math.max(0, c.ask.due - day);
  const o = (id: string, label: string, hint: string, price = 0): Opt => ({ id, label, hint, usd: Math.round(price) });
  const done = (text: string, options: Opt[], def: string): AskView => ({ chain: c, title: CHAIN_NAME[c.kind], text, options, def, daysLeft: left });
  const N = nname(s, c);
  const stake = c.stake;
  if (c.kind === 'warlord') {
    if (c.stage === 1) return done(
      `${c.who}'s riders have been through the county road by road, and ${N}'s boy has come up your drive with the message: the road is "under his protection" now, ${usd(stake)} a year, and a man will be by for it. Their trucks sit at the crossroads with the engines running.`,
      [o('pay', `Pay the toll (${usd(stake)})`, 'The scouts stop. He will be back, and he will know what you can pay.', stake), o('refuse', 'Send the boy back with nothing', 'He comes back harder. The neighbors see who stood.'), o('parley', 'Go down and talk to him', 'About even odds. If it fails he takes it as an insult.')], 'refuse');
    if (c.path === 'paid') return done(
      `${c.who} is back, and he has changed: no more riders at the crossroads, a ledger and two men with clipboards. Your toll is now ${usd(stake * 2)} a year "for the roads and the peace," billed every fall, and it does not stop.`,
      [o('standing', `Agree to the standing fee (${usd(stake * 2)} a year)`, 'No raids from him while it is paid. Billed each fall for good.'), o('stop', 'Stop paying', 'His pressure on the county comes back at full strength.')], 'stop');
    return done(
      `${c.who} is back with the riders from the creek and a flatbed with a plow blade welded on the front. He did not send a boy this time: he sent his brother, with a list of what he knows you have.${c.path === 'insulted' ? ' He has not forgotten that you sent a man down the road to laugh at him.' : ''}`,
      [o('pay_once', `Pay once, to be done (${usd(stake * (c.path === 'insulted' ? 2.5 : 1.5))})`, 'One payment and he moves on.', stake * (c.path === 'insulted' ? 2.5 : 1.5)), o('stand', 'Stand', `A hard sixty days at the road. Pressure ${c.path === 'insulted' ? 'is the worst of it' : 'is up half again'}.`), o('muster', 'Send word to the neighbors to stand together', 'They come with their rifles. Goodwill up; pressure only a little over normal.')], 'stand');
  }
  if (c.kind === 'plague') {
    if (c.stage === 1) return done(
      `The fever went through ${N}'s house first; by the time it left, two people in the county were buried. The county nurse says it comes back with the first frost, harder on children.`,
      [o('stock', `Stock the medicine shelf (${usd(640 * d)})`, 'Four kits of dressings, antibiotics and painkillers.', 640 * d), o('close', 'Close the gate to visitors for the winter', 'Hours of chores and neighbors who take it badly.'), o('nothing', 'Do nothing', 'Save the money. Hope.')], 'nothing');
    const tx = c.path === 'stock' ? 'The fever is back with the first frost: the same one, and the cupboard is stocked.' : c.path === 'close' ? 'The fever is back with the first frost, and a closed gate has kept it from your door so far. ' + N + "'s youngest is the sickest child in the county." : 'The fever is back with the first frost, a worse strain, and children first. ' + N + "'s youngest is the sickest child in the county.";
    return done(`${tx} ${N} is at the end of the drive with the child wrapped in a quilt, asking.`,
      [o('take_in', `Take ${N}'s sick child in`, 'Humanity and goodwill up. A real chance of fever in the house.'), o('turn_away', 'Turn them away at the gate', 'The fever stays out, mostly. Humanity and goodwill down.')], 'turn_away');
  }
  if (c.kind === 'famine') {
    if (c.stage === 1) return done(
      `The harvest failed from the county line to the river, and the feed store at the crossroads is selling seed at ${usd(160 * d * 3)} for what used to be a season's worth. ${N} says half the county will plant thin or not at all.`,
      [o('buy_seed', `Buy seed for next year (${usd(480 * d)})`, 'Three seasons of certified seed, in the barn before the price climbs.', 480 * d), o('share', `Trade seed with the neighbors (${usd(250 * d)})`, 'Cheaper, and the county remembers who shared.', 250 * d), o('thin', 'Plant what you saved', 'The fields go in thin.')], 'thin');
    return done(
      `The rains are late again, and it is the second lean year. ${c.path === 'buy_seed' ? 'The seed is in the barn, ' : c.path === 'share' ? 'The neighbors have shared seed, ' : 'The fields went in thin last year, '}and now the late crop needs hands it does not have.`,
      [o('hire_hands', `Hire two hands for the season (${usd(1800 * d)})`, 'The spring chores come off the roster; the crop does better.', 1800 * d), o('tighten', 'Tighten belts', 'No cost. A harder year on the fields.')], 'tighten');
  }
  if (c.kind === 'hard_winter') {
    if (c.stage === 1) return done(
      'The thaw came all at once. The ice dams let go on the north roofs and meltwater is standing in the back rooms and the wall cavities. A roofer from town says he can have a man up there by Thursday.',
      [o('repair', `Have it fixed right (${usd(1400 * d)})`, 'Valleys and flashing done properly.', 1400 * d), o('patch', 'Patch it yourselves', 'Tar, tin and a weekend. Chores pile up and it may not hold.'), o('ignore', 'Ignore it', 'Dry it out and hope.')], 'ignore');
    return done(
      `The old-timers say it will be another long one. ${c.path === 'repair' ? 'The roof you had fixed is sound.' : c.path === 'patch' ? 'The patch you made is holding, mostly.' : 'The leak you ignored has gone to rot in the north valley board.'}`,
      [o('winterize', `Winterize now (${usd(900 * d)})`, 'Insulation, weatherstripping and a second stove pipe. The freeze is gentler.', 900 * d), o('make_do', 'Make do', c.path === 'ignore' ? 'The rotted board is going to cost you in the thaw.' : 'The freeze comes as it comes.')], 'make_do');
  }
  // trade_turn
  if (c.stage === 1) return done(
    `${N}, who you have been swapping with since the road closed, has come up the drive with a proposal: a fuel and flour run on your credit now, paid back double after the first cutting. "Good for it, you know I am."`,
    [o('lend', `Lend ${usd(stake)} in goods`, 'If he is good for it you are ahead. If not, it is gone.', stake), o('swap', 'Offer a straight swap this week', 'Nothing on credit. He takes it as it is meant, or he does not.'), o('decline', 'Decline politely', 'Goodwill down a little.')], 'swap');
  return done(
    c.path === 'lend'
      ? `${N} did not come with the payment. Word at the crossroads is that he has been trading your fuel to the next place down for a favor, and short-weighing the flour he sold on. Your ${usd(stake)} is out there somewhere.`
      : `${N} has taken his business down the road, and what you used to get from him costs a quarter more. He has not been up the drive since you turned him away.`,
    c.path === 'lend'
      ? [o('collect', 'Go and collect it', 'About even odds of most of it back. If it goes wrong, goodwill takes a beating.'), o('write_off', 'Write it off', 'Goodwill up a little. The money is gone.'), o('cut_off', 'Cut him off', 'Goodwill down. The word gets around.')]
      : [o('mend', `Take a basket down and mend it (${usd(150 * d)})`, 'Goodwill up.', 150 * d), o('let_lie', 'Let it lie', 'Prices stay up.')], c.path === 'lend' ? 'write_off' : 'let_lie');
}

const bumpHome = (s: GameState, id: string | null, by: number) => {
  if (id === null) { for (const n of s.neighbors) if (n.status === 'home') n.disposition = Math.max(-100, Math.min(100, n.disposition + by)); return; }
  const n = s.neighbors.find(x => x.id === id);
  if (n) n.disposition = Math.max(-100, Math.min(100, n.disposition + by));
};
const chore = (s: GameState, c: ChoreId, hours: number) => { const lv = dailyOf(s).chores.levels; lv[c] = Math.min(100, Math.max(0, lv[c] + hours * 100 / CLEAR_HOURS[c])); };
const humanity = (s: GameState, by: number) => { s.gate.humanity = Math.max(0, Math.min(100, s.gate.humanity + by)); };

export function answerProblem(s: GameState, optId: string): string | null {
  const v = askOf(s);
  if (!v) return 'nothing is waiting';
  const o = v.options.find(x => x.id === optId);
  if (!o) return 'not one of the choices';
  // (a free answer is always open: a checking balance a few cents under zero used to lock the free options and leave the ask on screen forever)
  if (o.usd > 0 && o.usd > s.money) return 'not enough money';
  return null;
}

/** Start a threat window for a returning chain. */
function openWindow(s: GameState, c: Chain, kind: ThreatKind, mult: number, days: number, r: () => number): Threat {
  const day = dayIndex(s.clock.t);
  const k = Math.max(0.05, c.k * mult);
  if (kind === 'hard_winter') { const w = winterWindow(s.clock, day, r); return { kind, from: w.from, to: w.to, k }; }
  return { kind, from: day, to: day + days - 1, k };
}

/** Answer the waiting ask (the player's pick, or the default after the deadline). Returns the line written. */
export function answerAsk(s: GameState, optId: string, say: (kind: 'threat', text: string) => void): string | null {
  const v = askOf(s);
  if (!v || answerProblem(s, optId)) return null;
  const c = v.chain, o = v.options.find(x => x.id === optId)!, day = dayIndex(s.clock.t);
  const r = mulberry32(s.seed * 4093 + day * 7 + 29);
  s.money -= o.usd;
  const N = nname(s, c);
  const stage = c.ask!.stage;
  let line = '', end = false;
  const back = (path: ChainPath, days = RETURN_DAYS) => { c.stage = 2; c.path = path; c.askDay = day + days; c.ask = null; };
  const finish = (text: string) => { line = text; end = true; };
  const win = (kind: ThreatKind, mult: number, days: number) => { if (!s.lineage.threat) s.lineage.threat = openWindow(s, c, kind, mult, days, r); };
  const say2 = (t: string) => { line = t; };

  if (c.kind === 'warlord') {
    if (stage === 1) {
      if (o.id === 'pay') { say2(`You paid ${c.who}'s man ${usd(o.usd)} at the end of the drive. He did not count it. The scouts stopped coming, and ${N} would not look at you at the feed store.`); back('paid'); bumpHome(s, c.other, -4); }
      else if (o.id === 'refuse') { say2(`The boy went back down the road with your answer. ${N} saw him go, and thought the better of you for it. The riders will have heard by evening.`); back('refused'); bumpHome(s, c.other, 4); }
      else if (r() < 0.45) finish(`You drove down and stood at the tailgate and talked for an hour. ${c.who} looked at your fence and your people and decided the next county has softer houses. The trucks left before dark.`);
      else { say2(`You drove down to talk and he laughed in your face in front of his men. You will hear about this again.`); back('insulted'); }
    } else if (c.path === 'paid') {
      if (o.id === 'standing') { sinksOf(s).toll = stake2(c); finish(`You agreed to the ledger. The toll rider will come each fall for ${usd(stake2(c))} and the road stays quiet; ${c.who} has become a kind of county government.`); }
      else { win('warlord', 1.4, 60); finish(`You told the clipboard men no. ${c.who}'s riders were on the county road within the week, and they have not been polite about it.`); }
    } else {
      const insult = c.path === 'insulted';
      if (o.id === 'pay_once') finish(`You paid ${usd(o.usd)} to the brother with the list, and the flatbed turned around. ${c.who} moves on to somebody else's county.`);
      else if (o.id === 'stand') { win('warlord', insult ? 1.8 : 1.5, 60); finish(`You gave the brother nothing and a look at the wall. The riders are on the road for a hard sixty days. This is where it is settled.`); }
      else { win('warlord', 1.15, 40); bumpHome(s, null, 6); finish(`Word went down the road and the neighbors came up it with their rifles. ${c.who} found ${nname(s, c)} and four other houses waiting, and the pressure on the road is up only a little. They will remember who called them.`); }
    }
  } else if (c.kind === 'plague') {
    if (stage === 1) {
      if (o.id === 'stock') { s.stock.meds += 4; say2(`Four kits of medicine are on the shelf, bought at the going price. The nurse nodded when she saw them.`); back('stock'); }
      else if (o.id === 'close') { chore(s, 'house', 14); bumpHome(s, c.other, -6); say2(`You closed the gate to visitors until the thaw. ${N} took it badly. The house is scrubbed down twice a day and the roster is the worse for it.`); back('close'); }
      else { say2('You let the fever be the county nurse\'s business. Nothing on the shelf has changed.'); back('open'); }
    } else {
      const mult = c.path === 'stock' ? 0.6 : c.path === 'close' ? 0.8 : 1.4;
      if (o.id === 'take_in') { humanity(s, 6); bumpHome(s, c.other, 12); win('plague', mult * 1.25, 60); finish(`You carried the child into the back room. ${N} sat up three nights. The child lived, and the fever is in the house now too.`); }
      else { humanity(s, -6); bumpHome(s, c.other, -10); win('plague', mult * 0.8, 60); finish(`You told ${N} to take the child home. You did not watch them go down the drive. The fever stays mostly out, and the county knows what you did.`); }
    }
  } else if (c.kind === 'famine') {
    if (stage === 1) {
      if (o.id === 'buy_seed') { s.stock.seed += 3; say2('Three seasons of certified seed are in the barn, at the going price.'); back('buy_seed'); }
      else if (o.id === 'share') { s.stock.seed += 2; bumpHome(s, null, 8); say2('You traded seed with four households at the going rate. Nobody went home empty-handed and the county remembers it.'); back('share'); }
      else { say2('You planted what you saved, and thinly.'); back('thin'); }
    } else {
      const mult = c.path === 'buy_seed' ? 0.7 : c.path === 'share' ? 0.8 : 1.3;
      if (o.id === 'hire_hands') { chore(s, 'sowing', -16); win('famine', mult * 0.75, 240); finish(`Two hands from the county came on shares and a wage, and the late crop went in properly. It is still a lean year, but less lean.`); }
      else { win('famine', mult * 1.15, 300); finish(`You tightened your belts. The fields got what the family could give them, which is less than the year needed.`); }
    }
  } else if (c.kind === 'hard_winter') {
    if (stage === 1) {
      if (o.id === 'repair') { say2('A roofer and his nephew had the valleys redone in two days. The wall cavities dried out by the weekend.'); back('repair'); }
      else if (o.id === 'patch') { chore(s, 'fences', 6); chore(s, 'house', 3); say2('You patched the valleys with tin and tar over a weekend. It holds, so far.'); back('patch'); }
      else { say2('You dried out the back rooms with fans and left the roof alone.'); back('ignore'); }
    } else {
      const mult = c.path === 'repair' ? 0.9 : c.path === 'patch' ? 1.05 : 1.2;
      if (o.id === 'winterize') { win('hard_winter', mult * 0.7, 1); finish(`The stove pipes are doubled and every draft is stopped. The freeze, when it comes, will be easier to live in.`); }
      else { if (c.path === 'ignore') { const cost = Math.min(Math.max(0, s.money), Math.round(2200 * d0(s))); s.money -= cost; finish(`You made do. The rotted valley board gave way in the thaw and a roofer took ${usd(cost)} to put it right.`); } else finish('You made do. The winter will be as it will be.'); win('hard_winter', mult, 1); }
    }
  } else {
    if (stage === 1) {
      if (o.id === 'lend') { bumpHome(s, c.other, 3); say2(`You loaded ${usd(o.usd)} in fuel and flour into ${N}'s truck. "Good for it," he said again.`); back('lend', TRADE_RETURN_DAYS); }
      else if (o.id === 'swap') { bumpHome(s, c.other, 6); finish(`You offered a straight swap and ${N} took it with a grin. He turned out square, or you would have found out what he was. Goodwill up.`); }
      else { bumpHome(s, c.other, -4); say2(`You said no, politely. ${N} shrugged and went back down the drive.`); back('decline', TRADE_RETURN_DAYS); }
    } else if (c.path === 'lend') {
      if (o.id === 'collect') {
        if (r() < 0.5) { const back2 = Math.round(c.stake * 0.8); s.money += back2; bumpHome(s, c.other, -10); finish(`You drove over with two of yours and sat at his table until ${usd(back2)} came out of a coffee can. He has not spoken to you since.`); }
        else { bumpHome(s, c.other, -25); finish(`You drove over and found the truck gone and ${N}'s wife at the door. Nobody was paid and everyone in the county has heard how it went.`); }
      } else if (o.id === 'write_off') { bumpHome(s, c.other, 5); finish(`You wrote off the ${usd(c.stake)}. ${N}'s wife brought a pie up the drive the next week and did not mention it.`); }
      else { bumpHome(s, c.other, -8); finish(`You told the crossroads that ${N}'s credit is no good with you. It gets around, and now you buy where you can.`); }
    } else if (o.id === 'mend') { bumpHome(s, c.other, 12); finish(`You took a basket of eggs and a jar of honey down to ${N}'s. It took two cups of coffee, and now the road runs both ways again.`); }
    else finish(`You let it lie. What you used to get from ${N} now costs a quarter more at the crossroads.`);
  }
  if (line) say('threat', line);
  if (end) { s.lineage.chain = null; } else c.ask = null;
  return line;
}
const stake2 = (c: Chain) => c.stake * 2;
const d0 = (s: GameState) => drift(s);

/** Start the chain for a threat that was just rolled (or for the gentle trade chain). Returns the chain, or null when none fits. */
export function startChain(s: GameState, kind: ChainKind, k: number, windowEnd: number, r: () => number): Chain | null {
  const day = dayIndex(s.clock.t);
  if (s.lineage.chain) return null;
  const homes = s.neighbors.filter(n => n.status === 'home');
  if (kind === 'warlord' && domeImmune(s, 'raid')) return null;
  let other: string | null = null, who = '';
  if (kind === 'warlord') { who = WARLORDS[Math.floor(r() * WARLORDS.length)]; other = homes.length ? homes[Math.floor(r() * homes.length)].id : null; }
  else if (kind === 'trade_turn') {
    const pool = homes.filter(n => n.disposition >= 20);
    if (!pool.length) return null;
    const n = pool[Math.floor(r() * pool.length)]; other = n.id; who = cap(n.name);
  } else if (homes.length) other = homes[Math.floor(r() * homes.length)].id;
  const stake = kind === 'warlord' ? tollFor(s) : kind === 'trade_turn' ? round50(Math.min(1500, Math.max(300, Math.max(0, s.money) * 0.02))) : 0;
  const c: Chain = { kind, stage: 1, who, other, path: '', k, askDay: Math.max(day, windowEnd) + (kind === 'trade_turn' ? 10 : ASK_AFTER_WINDOW), ask: null, stake };
  s.lineage.chain = c;
  return c;
}

/**
 * Once a day: make a due ask, answer an overdue one by its default, end a chain the world has outgrown. `settled` says the world has come back
 * (threats.brokenWorld). Returns lines for the log.
 */
export function chainsDay(s: GameState, settled: boolean, say: (kind: 'threat', text: string) => void): string[] {
  const c = s.lineage.chain, out: string[] = [];
  if (!c) return out;
  const day = dayIndex(s.clock.t);
  if (!c.ask) {
    if (day < c.askDay) return out;
    if (c.kind === 'warlord' && domeImmune(s, 'raid')) { s.lineage.chain = null; return out; }
    if (c.stage === 2 && settled) {
      const t = c.kind === 'warlord' ? `${c.who} was never heard from again: the county got on its feet and he found easier country.` : c.kind === 'trade_turn' ? `${cap(neighbor(s, c)?.name ?? 'The neighbor')} came around on his own after the road opened up again.` : `${CHAIN_NAME[c.kind]} did not come back: the county has found its feet.`;
      say('threat', t); out.push(t); s.lineage.chain = null; return out;
    }
    c.ask = { stage: c.stage, due: day + ASK_DAYS };
    const v = askOf(s)!;
    const t = `${CHAIN_NAME[c.kind]}: ${v.text}`;
    say('threat', t); out.push(t);
    return out;
  }
  if (day > c.ask.due) {
    const v = askOf(s);
    if (!v) return out;
    const pick = v.options.find(o => o.id === v.def && o.usd <= s.money) ?? v.options.find(o => o.usd === 0) ?? v.options[0];
    const line = answerAsk(s, pick.id, say);
    if (line) out.push(line);
  }
  return out;
}
