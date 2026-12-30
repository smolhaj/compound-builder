/**
 * The county fair (owner decision 2026-12-29; docs/depth/county_fair.md). Once each fall, in peace only, on a fixed date: the Saturday on or after
 * September 19. Notice comes 24 days ahead, so there is something to plan for.
 *
 *   notice   one card: go or stay home, up to three entries from what the place really has (sim/fairEntries.ts), and how many grown people stay
 *            behind. It can be changed until the day.
 *   the day  the truck leaves at six; whoever goes is off the watch and off the work until evening. About eleven one small choice: sell a table of
 *            food, hear the county's news, let the young ones meet others, or walk around.
 *   evening  the ribbons: blue, red, white, or none, in front of named households. The ribbon belongs to the person who made the thing and hangs in the
 *            house. Prizes are small on purpose (`PRIZE`): a fair costs about what it pays.
 *
 * Collapse, a raid, an epidemic, a storm or a death in the house calls it off, with one line that says why. The first fair after a collapse is told as what it
 * is. No second scheduler: the date is fixed, and a quiet-year card system can ask `fairAhead` to keep clear of it. Pure and seeded; every roll is made from
 * (seed, year, a tag), so no other dice move.
 */
import { awayFrom, seatsFor } from './fairParty';
import { chronicle } from './lineage';
import { coverOf } from './autopilot';
import { domeImmune } from './domeShelter';
import { dogCount } from './pets';
import { driveTrip, tripLiters, VEHICLES, type Vehicle } from './vehicles';
import { ENTRIES, entryRow, entryRows, JUDGE, rivals, roll, spendEntry } from './fairEntries';
import { fairOf, HOME_BY, type EntryId, type FairPlan, type FairResult, type FairState, type Judged, type Place, type Ribbon, type Stop } from './fairState';
import { calendarOf, dayIndex, type GameState } from './state';
import { feltCardPending } from './felt/state';
import { keepBirths } from './breedingLines';
import { leaveRumor } from './seasonalEncounters';
import { queueFolk } from './folkChains';
import { responseActive } from './armedResponse';
import { listText, pluralize, possessive } from './words';
import type { Person } from './family';

export * from './fairState';
export { partyOf } from './fairParty';
import { partyOf } from './fairParty';

/** September 19; the fair is the first Saturday on or after it. */
export const FAIR_DOY = 262, NOTICE_DAYS = 24, NOTICE_LAST = 6;
export const MAX_ENTRIES = 3;
/** Clock days a card waits in a game nobody is answering (the real clock holds while a card is up). */
export const NOTICE_WAIT = 1, RESULT_WAIT = 2;
/** The hour of the fair (day fraction from 6 a.m.) the afternoon's choice comes. */
export const STOP_AT = 0.2;
export const GATE_USD = 8, FEE = { small: 5, stock: 10 } as const;
/** Premiums by place, dollars: [none, blue, red, white]. */
export const PRIZE = { small: [0, 25, 15, 8], stock: [0, 60, 35, 20], best: 75 } as const;
/** The afternoon's table: what it takes and what it brings (less than the food costs at the store). */
export const TABLE = { fresh: 6, canned: 2, usd: 70 } as const;
export const MOOD = { went: 3, back: 5, backHome: 2, young: 3, look: 1, ribbon: [0, 8, 5, 3] } as const;
/** Chance somebody goes through a house with nobody in it that day. */
export const EMPTY_RISK = { cozy: 0, standard: 0.03, hardcore: 0.06 } as const;
/** Days a death in the house or a raid keeps a family home. */
export const MOURN_DAYS = 30, RAID_DAYS = 14;
const RIBBONS_KEPT = 80;
const RAIDERS: ReadonlySet<string> = new Set(['looters', 'gang', 'militia', 'patrol', 'requisition', 'horde', 'break_in', 'tunnelers']);
const EPIDEMIC: ReadonlySet<string> = new Set(['pandemic', 'bioweapon']);

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const isStock = (id: EntryId) => ENTRIES[id].cls === 'stock';
const cash = (s: GameState) => s.disaster.tracks.banks >= 0.5;
const well = (s: GameState, i: number) => { const n = s.personState[i]?.needs; return !!n && n.died == null && !n.taken && !n.left; };
export const RIBBON_WORD: Record<Place, string> = { 0: 'no ribbon', 1: 'blue ribbon', 2: 'red ribbon', 3: 'white ribbon' };

/** The day index of the fair in the year that `day` is in. */
export function fairDayOf(day: number, doy: number): number {
  const d = day + FAIR_DOY - doy;
  return d + ((5 - d % 7) + 7) % 7;
}
/** Hook for anything that puts cards on quiet years: a fair is coming within `within` days (or its card is up), so keep clear. */
export const fairAhead = (s: GameState, within = 7): boolean => { const f = s.fair; return !!f && (!!f.card || !!f.out || (f.at !== undefined && f.at - dayIndex(s.clock.t) <= within)); };

export type BarKind = 'county' | 'home';
/** Why there is no fair for this family now (null: there is one). `county`: none is held; `home`: it goes on without them. */
export function fairBar(s: GameState): { kind: BarKind; why: string; /** A collapse, not a bad week. */ fell?: boolean } | null {
  const d = s.disaster, day = dayIndex(s.clock.t);
  if (d.phase !== 'peace') {
    const county = (why: string) => ({ kind: 'county' as const, why, ...(d.phase !== 'warning' ? { fell: true } : {}) });
    if (d.kind && EPIDEMIC.has(d.kind)) return county('nobody is to gather while the sickness is going round');
    if (d.phase === 'warning') return county('the news is bad and the board will not ask people to leave their places');
    return county(d.tracks.law < 0.5 ? 'the fairgrounds are shut and nobody would leave a place unwatched' : 'the county has not found its feet yet');
  }
  if (d.tracks.law < 0.5) return { kind: 'county', why: 'there is no county board left to hold one', fell: true };
  const loss = (s.losses ?? []).filter(l => s.clock.t - l.at <= MOURN_DAYS).pop();
  if (loss) return { kind: 'home', why: `the family is in mourning for ${s.people.find(p => p.id === loss.id)?.first ?? 'one of its own'}` };
  if ((s.gate.incoming && RAIDERS.has(s.gate.incoming.e.kind)) || s.raidFires?.length || s.gate.history.some(h => RAIDERS.has(h.kind) && day - h.day <= RAID_DAYS)) return { kind: 'home', why: 'nobody is leaving the place with trouble this close behind' };
  if (s.people.some((_, i) => well(s, i) && s.personState[i].needs.hurt.some(h => h.med?.kind === 'flu' || h.what.startsWith('fever')))) return { kind: 'home', why: 'there is fever in the house, and the board asks the sick to stay home' };
  const w = s.weather?.active;
  if (w && day >= Math.floor(w.at) && day <= w.until) return { kind: 'county', why: 'the weather has the grounds under it' };
  if (s.structures.some(st => st.roofLost && st.finishedAt === null)) return { kind: 'home', why: 'there is a roof to put back on first' };
  return null;
}

// ── the plan ────────────────────────────────────────────────────────────

/** What a plan costs to carry out: gate, entry fees and the drive. */
export function planCost(s: GameState, p: FairPlan): { usd: number; liters: number; heads: number } {
  const party = partyOf(s, p.stay, p.entries), cars = seatsFor(s, party.going.length).cars;
  const fees = p.entries.reduce((a, id) => a + (isStock(id) ? FEE.stock : FEE.small), 0);
  return { usd: cash(s) ? party.going.length * GATE_USD + fees : 0, liters: cars.reduce((a, v) => a + tripLiters(v, km(s)), 0), heads: party.going.length };
}
const km = (s: GameState) => Math.max(8, s.site.miles) * 1.609;

/** Why the family cannot go on this plan (null: it can). */
export function planProblem(s: GameState, p: FairPlan): string | null {
  if (p.entries.length > MAX_ENTRIES) return `the entry sheet has ${MAX_ENTRIES} lines`;
  const party = partyOf(s, p.stay, p.entries);
  if (!party.going.some(x => !x.kid)) return 'no grown person is free to drive';
  if (planCost(s, p).usd > s.money) return 'not enough money for the gate and the entry fees';
  return null;
}
/** The chance somebody goes through the house that day on this plan (0 while one grown person is home). */
export function emptyHouseRisk(s: GameState, stay: number): number {
  if (partyOf(s, stay).home.some(p => !p.kid) || domeImmune(s, 'raid')) return 0;
  return EMPTY_RISK[s.disaster.difficulty ?? 'standard'] * (dogCount(s) ? 0.5 : 1) * (responseActive(s) ? 0.5 : 1);
}
/** A plain line for who is left: said on the card before the click. */
export function watchLine(s: GameState, stay: number, entries: readonly EntryId[] = []): string {
  const { home } = partyOf(s, stay, entries), all = s.people.filter((p, i) => !p.kid && well(s, i)).length, up = home.filter(p => !p.kid);
  if (up.length) return `${listText(up.slice(0, 4).map(p => p.first))}${up.length > 4 ? ` and ${up.length - 4} more` : ''} ${up.length === 1 ? 'keeps' : 'keep'} the place: ${pluralize(up.length, 'pair')} of eyes from 6 to 6, where there ${all === 1 ? 'is' : 'are'} usually ${all}.`;
  const r = emptyHouseRisk(s, stay);
  return `Nobody is home from 6 to 6: no watch and no chores${r > 0 ? `, and about ${Math.max(1, Math.round(r * 100))} chance in 100 that somebody goes through the house` : ''}.`;
}
/** Who takes in the entries of a maker who stays behind (empty: every maker goes along). */
export function carryLine(s: GameState, stay: number, entries: readonly EntryId[]): string {
  const { going, home } = partyOf(s, stay, entries), by = going.find(p => !p.kid);
  const stays = home.filter(p => entries.some(id => entryRow(s, id)?.maker.id === p.id));
  return by && stays.length ? `${by.first} takes in what ${listText(stays.map(p => p.first))} made; the ribbon is the maker's.` : '';
}
/** The answer a sensible steward gives: the three best chances, one grown person at home when there are two. */
export function bestPlan(s: GameState): FairPlan {
  const entries = entryRows(s).filter(r => r.guess !== 'long').slice(0, MAX_ENTRIES).map(r => r.id);
  const p: FairPlan = { go: true, entries, stay: awayFrom(s).filter(x => !x.kid).length >= 2 ? 1 : 0 };
  while (p.entries.length && planCost(s, p).usd > s.money * 0.05) p.entries.pop();
  return { ...p, go: planProblem(s, p) === null && planCost(s, p).usd <= s.money * 0.05 };
}

/** Answer the notice (or change the sheet). Returns why not, or null. */
export function answerNotice(s: GameState, p: FairPlan): string | null {
  const f = s.fair;
  if (!f || f.at === undefined || f.out) return 'there is no fair to answer for';
  if (p.go) {
    const why = planProblem(s, p) ?? p.entries.map(id => (entryRow(s, id) ? null : `there is no ${ENTRIES[id].name.replace(/^An? /, '').toLowerCase()} to enter`)).find(Boolean) ?? null;
    if (why) return why;
  }
  f.plan = { go: p.go, entries: p.go ? [...new Set(p.entries)] : [], stay: p.stay };
  if (f.card?.stage === 'notice') delete f.card;
  return null;
}
/** Take the entry sheet out again before the day. */
export function reopenNotice(s: GameState): string | null {
  const f = s.fair;
  if (!f || f.at === undefined || f.out) return 'there is no fair ahead';
  f.card = { stage: 'notice', since: s.clock.t };
  return null;
}

// ── the day ─────────────────────────────────────────────────────────────

/** Send them off. Returns log lines. */
function depart(s: GameState, f: FairState): string[] {
  const p = f.plan!, out: string[] = [], day = dayIndex(s.clock.t);
  p.entries = p.entries.filter(id => { if (entryRow(s, id)) return true; out.push(`${ENTRIES[id].name} is off the fair sheet: there is none fit to show.`); return false; });
  while (p.entries.length && planCost(s, p).usd > s.money) p.entries.pop();
  if (planProblem(s, p)) { delete f.at; delete f.plan; delete f.back; return [...out, `The family stayed home from the fair: ${planProblem(s, p)}.`]; }
  const party = partyOf(s, p.stay, p.entries), ride = seatsFor(s, party.going.length), cost = planCost(s, p), left = [watchLine(s, p.stay, p.entries), carryLine(s, p.stay, p.entries)].filter(Boolean).join(' ');   // (read before they are gone)
  s.money -= cost.usd;
  const judged = p.entries.map(id => judge(s, id)).filter((j): j is Judged => !!j);
  for (const id of p.entries) spendEntry(s, id);
  for (const v of ride.cars) { driveTrip(s, v, km(s), tripLiters(v, km(s)), 0.001); v.away = true; }
  f.out = { day, ids: party.going.map(x => x.id), cars: ride.cars.map(v => v.id), judged, paid: cost.usd };
  for (const id of f.out.ids) { const ps = s.personState.find(x => x.id === id); if (ps) { ps.task = 'away'; ps.target = null; } }
  const load = p.entries.map(id => ENTRIES[id].name.toLowerCase());
  out.push(`${ride.cars.length ? `The ${VEHICLES[ride.cars[0].kind].name.replace(/^Used /, '').toLowerCase()} was loaded and gone by six` : 'A neighbor picked them up at six'}: ${pluralize(party.going.length, 'person')} to the county fair${load.length ? ` with ${listText(load)}` : ''}. ${left}`);
  return out;
}

/** Young people a morning at the fair is for: old enough to walk off alone, not yet settled. */
export const youngAt = (s: GameState): Person[] => s.people.filter(p => !!s.fair?.out?.ids.includes(p.id) && p.age >= 6 && p.age <= 30 && !p.partner);
export interface StopOption { id: Stop; label: string; detail: string; why: string | null }
/** The afternoon's choices, with the cost and the gain on each. */
export function stopOptions(s: GameState): StopOption[] {
  const young = youngAt(s), money = cash(s);
  return [
    { id: 'stalls', label: 'Set up a table and sell', detail: `Costs ${TABLE.fresh} baskets of fresh food and ${TABLE.canned} cases of canned food. Gets ${money ? usd(TABLE.usd) : 'a kit of hardware'} and a good word.`, why: s.stock.fresh < TABLE.fresh || s.stock.canned < TABLE.canned ? `you do not have ${TABLE.fresh} baskets of fresh food and ${TABLE.canned} cases of canned food to spare` : null },
    { id: 'news', label: 'Hear the county\'s news', detail: 'Costs nothing. Gets a word worth checking (more often true than what comes to the gate), and the neighbors warm to you a little.', why: null },
    { id: 'young', label: 'Let the young ones meet others', detail: `Costs nothing. ${young.length ? `${listText(young.slice(0, 4).map(p => p.first))}${young.length > 4 ? ' and the rest' : ''} ${young.length === 1 ? 'comes' : 'come'} home in better spirits, and ${young.length === 1 ? 'knows' : 'know'} a few faces.` : ''}`.trim(), why: young.length ? null : 'nobody young came along' },
    { id: 'look', label: 'Walk around together', detail: 'Costs nothing. Everybody who came is a little lighter for it.', why: null },
  ];
}
export function answerStop(s: GameState, id: Stop): string | null {
  const f = s.fair;
  if (!f?.out) return 'the family is not at the fair';
  const o = stopOptions(s).find(x => x.id === id);
  if (!o) return 'no such choice';
  if (o.why) return o.why;
  f.out.stop = id;
  if (f.card?.stage === 'stop') delete f.card;
  return null;
}

/** One class judged: the family's entry against the table. Pure. */
export function judge(s: GameState, id: EntryId, year = calendarOf(s.clock).year): Judged | null {
  const row = entryRow(s, id);
  if (!row) return null;
  const luck = (who: string, w: number) => (roll(s, `${who}:${id}:${year}:day`) * 2 - 1) * w;
  const score = clamp(Math.round(row.score + luck('us', JUDGE.DAY)), 0, 100);
  const field = rivals(s, id, year).map(r => ({ name: r.name, score: clamp(Math.round(r.level + luck(r.nid ?? r.name, JUDGE.RIVAL_DAY)), 0, 100) })).sort((a, b) => b.score - a.score);
  const above = field.filter(r => r.score > score).length;
  const place = (score >= JUDGE.FLOOR && above < 3 ? above + 1 : 0) as Place;
  return { id, pid: row.maker.id, name: row.maker.first, score, place, field: field.slice(0, 4) };
}

const lift = (s: GameState, ids: readonly string[], d: number) => { for (const ps of s.personState) if (ids.includes(ps.id) && ps.needs.died == null) ps.needs.morale = clamp(ps.needs.morale + d, 0, 100); };
const warmAll = (s: GameState, d: number) => { for (const n of s.neighbors) if (n.status === 'home' && n.members > 0) n.disposition = clamp(n.disposition + d, -100, 100); };

/** Evening: the ribbons, the money, and the ride home. Returns log lines. */
function comeHome(s: GameState, f: FairState): string[] {
  const o = f.out!, judged = o.judged, year = calendarOf(s.clock).year, day = o.day, money = cash(s), lines: string[] = [], log: string[] = [];
  for (const id of o.cars) { const v = (s.vehicles ?? []).find(x => x.id === id); if (v) delete (v as Vehicle).away; }
  for (const id of o.ids) { const ps = s.personState.find(x => x.id === id); if (ps?.task === 'away') ps.task = 'idle'; }
  const back = f.back, home = s.people.filter((p, i) => well(s, i) && !o.ids.includes(p.id)).map(p => p.id);
  delete f.out; delete f.at; delete f.plan; delete f.back;
  if (f.card?.stage === 'stop') delete f.card;
  // trouble found them there: straight home, nothing judged
  if (s.disaster.phase !== 'peace') return ['The fair broke up in the middle of the day. The family drove straight home.'];

  let won = 0, sold = 0;
  const blues = judged.filter(j => j.place === 1), top = blues.filter(j => j.score >= JUDGE.BEST).sort((a, b) => b.score - a.score)[0];
  if (top) { top.best = true; if (money) won += PRIZE.best; }
  for (const j of judged) {
    if (!j.place) continue;
    f.ribbons.push({ year, entry: j.id, place: j.place as 1 | 2 | 3, pid: j.pid, name: j.name, ...(j.best ? { best: true } : {}) } satisfies Ribbon);
    if (money) won += PRIZE[isStock(j.id) ? 'stock' : 'small'][j.place];
    lift(s, [j.pid], MOOD.ribbon[j.place]);
  }
  if (f.ribbons.length > RIBBONS_KEPT) f.ribbons.splice(0, f.ribbons.length - RIBBONS_KEPT);
  if (won) lines.push(`Premiums: ${usd(won)}.`);
  // a champion's blood for the herd, and a paper of seed for the kitchen garden
  for (const j of blues.filter(x => isStock(x.id))) {
    f.blood[j.id] = Math.min(3, (f.blood[j.id] ?? 0) + 1);
    if (j.id === 'goat' || j.id === 'cow') { const up = keepBirths(s, j.id, 2); if (up) lines.push(up); }
    lines.push(`A breeding service from the champion pen for ${j.id === 'hen' ? 'the flock' : 'your own stock'}: next year's animals show better.`);
  }
  if (blues.some(j => !isStock(j.id))) { s.stock.seed_heirloom = (s.stock.seed_heirloom ?? 0) + 1; lines.push('A sack of heirloom seed, the grange\'s prize for a blue.'); }
  else if (!money && judged.some(j => j.place)) { s.stock.seed += 1; lines.push('No cash prizes this year: a sack of seed instead.'); }

  // the afternoon
  const stop: Stop = o.stop && !stopProblem(s, o) ? o.stop : 'look';
  if (stop === 'stalls') {
    s.stock.fresh -= TABLE.fresh; s.stock.canned -= TABLE.canned;
    if (money) { sold = TABLE.usd; lines.push(`The table sold out: ${usd(sold)} for ${TABLE.fresh} baskets of fresh food and ${TABLE.canned} cases of canned food.`); } else { s.stock.hardware += 1; lines.push('The table went for a kit of hardware.'); }
  } else if (stop === 'news') lines.push(leaveRumor(s, 'A deputy at the lemonade stand', 0.85, 61));
  else if (stop === 'young') { const y = s.people.filter(p => o.ids.includes(p.id) && p.age >= 6 && p.age <= 30 && !p.partner); lift(s, y.map(p => p.id), MOOD.young); for (const p of y) f.met[p.id] = day; lines.push(`${listText(y.slice(0, 4).map(p => p.first))} came back with names, and one address written on a wrist.`); }
  else lift(s, o.ids, MOOD.look);
  s.money += won + sold;
  warmAll(s, 1 + (blues.length ? 1 : 0) + (stop === 'news' ? 2 : stop === 'stalls' ? 1 : 0) + (back ? 3 : 0));

  // the first fair in years is more than a fair
  if (back) {
    lift(s, o.ids, MOOD.back); lift(s, home, MOOD.backHome);
    const gone = s.people.filter(p => (p.kin || p.kid) && s.personState.some(ps => ps.id === p.id && ps.needs.died != null)).slice(-3).map(p => p.first);
    lines.unshift(`The first fair in ${pluralize(back, 'year')}. Half the stalls were empty and nobody minded. Before the pie auction the board read out the names of the people who were not there${gone.length ? `, ${listText(gone)} among them` : ''}.`);
    chronicle(s, 'milestone', `The county held a fair again, the first in ${pluralize(back, 'year')}.`);
  } else lift(s, o.ids, MOOD.went);

  // nobody was home
  if (!home.some(id => !s.people.find(p => p.id === id)!.kid) && !domeImmune(s, 'raid')) {
    const p = EMPTY_RISK[s.disaster.difficulty ?? 'standard'] * (dogCount(s) ? 0.5 : 1) * (responseActive(s) ? 0.5 : 1);
    if (roll(s, `empty:${year}`) < p) {
      const took = Math.min(s.fin.cash, 40 + Math.round(roll(s, `took:${year}`) * 110)), cans = Math.min(1, Math.floor(s.stock.canned));
      s.fin.cash -= took; s.stock.canned -= cans;
      lines.push(`The back door was open when they got home. ${took || cans ? `Gone: ${listText([...(took ? [`${usd(took)} in cash`] : []), ...(cans ? ['a case of canned food'] : [])])}.` : 'Nothing worth much was gone.'}`);
    }
  }
  // people remember a good table (sim/folkChains.ts, the cards of the old fair): one of them, some weeks on
  const talk = roll(s, `talk:${year}`), food = blues.some(j => ENTRIES[j.id].cls === 'pantry');
  if (food && talk < 0.25) queueFolk(s, 'fair_gossip', day + 20 + Math.floor(talk * 80));
  else if ((food || stop === 'stalls') && talk < 0.6) queueFolk(s, 'fair_after', day + 12 + Math.floor(talk * 20));

  const rs = judged.filter(j => j.place);
  f.went++;
  f.last = { year, day, entries: judged, won, sold, paid: o.paid, went: [...o.ids], home, stop, lines, ...(back ? { back } : {}) } satisfies FairResult;
  f.card = { stage: 'result', since: s.clock.t };
  const firstBlue = blues.length > 0 && !f.ribbons.some(r => r.place === 1 && r.year < year);
  if (top) chronicle(s, 'milestone', `Best of show at the county fair: ${possessive(top.name)} ${ENTRIES[top.id].noun.replace(/^the /, '')}.`);
  else if (firstBlue) chronicle(s, 'milestone', `${possessive(blues[0].name)} blue ribbon for ${ENTRIES[blues[0].id].noun} at the county fair, the family's first.`);
  log.push(`Home from the county fair by dark. ${rs.length ? cap(listText(rs.map(j => `a ${RIBBON_WORD[j.place]} for ${possessive(j.name)} ${ENTRIES[j.id].noun.replace(/^the /, '')}`))) + '.' : judged.length ? 'No ribbons this year.' : 'They went to look, and looked at everything.'}${won + sold ? ` ${usd(won + sold)} in prizes and sales.` : ''}`);
  return log;
}
const stopProblem = (s: GameState, o: NonNullable<FairState['out']>): boolean => o.stop === 'stalls' && (s.stock.fresh < TABLE.fresh || s.stock.canned < TABLE.canned);

/** Every sub-step while the family is out (cheap: the engine asks only then). Returns log lines. */
export function fairStep(s: GameState): string[] {
  const f = s.fair, o = f?.out;
  if (!f || !o) return [];
  const at = s.clock.t - o.day;
  if (at < HOME_BY - 1e-9 && s.disaster.phase === 'peace') {
    if (at >= STOP_AT - 1e-9 && !o.stop && !f.card) f.card = { stage: 'stop', since: s.clock.t };
    return [];
  }
  return comeHome(s, f);
}

const OFF_COUNTY = ['There is no county fair this year:', 'The fair board sent word round. No fair this fall:', 'September came and went with the fairgrounds empty:'] as const;

/** Close the result card. */
export function closeResult(s: GameState): void { if (s.fair?.card?.stage === 'result') delete s.fair.card; }

/** Once a day (the engine, at 6 a.m.). Returns log lines. */
export function fairDay(s: GameState): string[] {
  const day = dayIndex(s.clock.t), { doy, year } = calendarOf(s.clock);
  let f = s.fair;
  // cards nobody answered
  if (f?.card?.stage === 'result' && s.clock.t - f.card.since >= RESULT_WAIT) delete f.card;
  if (f?.card?.stage === 'notice' && s.clock.t - f.card.since >= NOTICE_WAIT) {
    if (!f.plan) f.plan = coverOf(s).steward > 0 ? bestPlan(s) : { go: false, entries: [], stay: 0 };
    delete f.card;
    if (f.plan.go) return [`The steward put the family down for the county fair${f.plan.entries.length ? ` with ${listText(f.plan.entries.map(id => ENTRIES[id].name.toLowerCase()))}` : ''}.`];
  }
  if (f?.at !== undefined && !f.out) {
    if (day > f.at) { delete f.at; delete f.plan; delete f.back; delete f.card; return []; }
    const bar = fairBar(s);
    if (bar) {
      const going = !!f.plan?.go || !!f.card;
      delete f.at; delete f.plan; delete f.card;
      if (bar.kind === 'county') { f.off++; if (bar.fell) f.fell = true; } else { f.held = year; f.off = 0; delete f.fell; }
      delete f.back;
      return going || bar.kind === 'county' ? [bar.kind === 'county' ? `The county fair is called off: ${bar.why}.` : `The family will miss the county fair: ${bar.why}.`] : [];
    }
    if (day === f.at) { f.held = year; f.off = 0; delete f.fell; if (f.plan?.go) return depart(s, f); delete f.at; delete f.plan; delete f.back; delete f.card; }
    return [];
  }
  // this year's notice
  const at = fairDayOf(day, doy);
  if (f?.year === year || day < at - NOTICE_DAYS || day > at - NOTICE_LAST || !s.people.some((_, i) => well(s, i))) return [];
  if (s.ending && !s.ending.continued) return [];
  const bar = fairBar(s);
  if (bar) {
    f = fairOf(s); f.year = year;
    if (bar.kind === 'home') { f.held = year; f.off = 0; delete f.fell; return [`The county fair will go on without the family this fall: ${bar.why}.`]; }
    if (bar.fell) f.fell = true;
    return [`${OFF_COUNTY[f.off++ % OFF_COUNTY.length]} ${bar.why}.`];
  }
  if (s.gate.pending || s.gate.card || s.gate.aftermath || feltCardPending(s)) return [];   // another card is up: the notice comes tomorrow
  f = fairOf(s); f.year = year;
  if (f.off > 0 && f.fell) f.back = year - (f.held ?? year - f.off - 1);
  f.at = at;
  f.card = { stage: 'notice', since: s.clock.t };
  return [`Notice of the county fair: Saturday, in ${pluralize(at - day, 'day')}, at the fairgrounds.${f.back ? ` It is the first in ${pluralize(f.back, 'year')}.` : ''}`];
}
