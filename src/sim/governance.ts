/**
 * Governance, part two (GDS 5.4): factions and people who leave. Part one (sim/rules.ts) holds the house rules and the standing
 * form of government (the whole table votes, one head decides, a small council decides). Pure, seeded, tested; no THREE, no DOM.
 *
 * Factions are not stored groups; they are two lines read from who people are, every day from the hamlet stage:
 *   kin_new         relatives (the family, born or married in) vs newcomers (taken in from outside)
 *   soldier_farmer  fighters (a guard, a soldier / officer / warden by trade, a hunter of skill 5) vs farmers (a farmer or nursery hand
 *                   by trade, a gardener of skill 5)
 * A line only exists while each side has two grown people. Its tension (0 to 100) drifts toward a target built from
 *   the gap in mood between the sides (which already holds the house rules), cross-line rivals (sim/bonds.ts), a side with no
 *   seat at the table under the form in force, and a short table; friends across the line pull it down.
 * Stage 1 "uneasy" (35 and up) and stage 2 "split" (65 and up, with a 5-point hysteresis) cost the smaller side a little morale,
 * and a split costs newcomers on it some loyalty. Each stage change is said in the log. Nothing here touches the defense.
 * The player can air it (a table meeting) or change the form.
 *
 * People who leave: a grown resident (never the head, never someone who would leave fewer than three grown) with a high leave risk
 * (low mood, the smaller side of an uneasy line, a newcomer's thin loyalty, a worrier's nerves; a cheerful nature and friends
 * at home hold them) is first "restless" and the household is told, and stays so for a week (WARN_DAYS) in which a talk
 * (`talkItOver`) or a meeting can turn it. If the risk is still high after the week they go, with their partner and children, taking a share of
 * the stores (canned food, staples, fuel, medicine) and saying why. GDS open question 6 answered yes.
 * Bounds: one party leaves per LEAVE_GAP_DAYS; at most MAX_RESTLESS at a time; the history keeps ten.
 */
import { calendarOf, dayIndex, type GameState } from './state';
import { log } from './economy';
import { chronicle } from './lineage';
import { moveOut, leftNeighbor, newcomersOf } from './newcomers';
import { bondsOf } from './bonds';
import { traitsFor } from './temperament';
import { atVoteStage, casters, formOf, headOf, isFarmer, isFighter, rulesOf, voters } from './rules';
import { stageNow } from './settlement';
import type { Person } from './family';

export type LineId = 'kin_new' | 'soldier_farmer';
export const LINE_IDS: LineId[] = ['kin_new', 'soldier_farmer'];
export const LINES: Record<LineId, { name: string; a: string; b: string }> = {
  kin_new: { name: 'Relatives and newcomers', a: 'relatives', b: 'newcomers' },
  soldier_farmer: { name: 'Fighters and farmers', a: 'fighters', b: 'farmers' },
};
export const GOV = {
  /** Smallest each side can be for a line to exist. */
  minSide: 2,
  /** Tension eases this fraction of the way to its target each day. */
  ease: 0.06,
  uneasyAt: 35, splitAt: 65, hyst: 5,
  /** Morale points (strain scale) a side loses at each stage: the smaller side, then everyone on a split line. */
  moraleSmall: [0, 0.8, 2], moraleBig: [0, 0, 0.6],
  /** Newcomer loyalty lost a day on the smaller side of a split. */
  splitLoyalty: 0.25,
  /** Leaving. */
  riskRestless: 55, riskCalm: 35, warnDays: 7, leaveGap: 12, maxRestless: 3, minGrown: 4, talkDays: 10,
  /** What a leaving party takes: this share of the stores per head, at most `shareCap`. */
  shareEach: 0.04, shareCap: 0.2,
  /** A table meeting. */
  airDays: 10, airRelief: 18,
} as const;
export const WARN_DAYS = GOV.warnDays, LEAVE_GAP_DAYS = GOV.leaveGap;

export interface LineState { tension: number; stage: 0 | 1 | 2; /** Day of the last table meeting. */ aired?: number }
export interface Restless { since: number; why: string; /** Risk is held down until this day by a talk. */ eased?: number }
export interface Departure { day: number; names: string[]; why: string; took: string }
export interface GovState {
  lines: Record<LineId, LineState>;
  restless: Record<string, Restless>;
  departed: Departure[];
  lastLeave: number;
  day: number;
}
export const newGov = (): GovState => ({ lines: { kin_new: { tension: 0, stage: 0 }, soldier_farmer: { tension: 0, stage: 0 } }, restless: {}, departed: [], lastLeave: -999, day: -1 });
export const govOf = (s: GameState): GovState => (s.governance ??= newGov());

const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const idxOf = (s: GameState, id: string) => s.people.findIndex(p => p.id === id);
const moodOf = (s: GameState, id: string) => s.personState[idxOf(s, id)]?.needs.morale ?? 60;

/** Which side of a line a person is on (null: neither, or a guest or a child). */
export function sideOf(line: LineId, p: Person): 'a' | 'b' | null {
  if (p.kid || p.age < 16 || p.origin?.kind === 'guest') return null;
  if (line === 'kin_new') return p.origin && !p.kin ? 'b' : 'a';
  const f = isFighter(p), fa = isFarmer(p);
  if (f && fa) return (p.skills.hunter ?? 0) >= (p.skills.gardener ?? 0) ? 'a' : 'b';
  return f ? 'a' : fa ? 'b' : null;
}

export interface LineView { id: LineId; name: string; a: string; b: string; aN: number; bN: number; smaller: 'a' | 'b'; tension: number; stage: 0 | 1 | 2; aired?: number; sides: { a: string[]; b: string[] } }
/** The sides of a line from the living household (members' ids), or null while one side has fewer than two. */
export function sidesOf(s: GameState, line: LineId): { a: Person[]; b: Person[] } | null {
  const a: Person[] = [], b: Person[] = [];
  for (const p of voters(s)) { const x = sideOf(line, p); if (x === 'a') a.push(p); else if (x === 'b') b.push(p); }
  return a.length >= GOV.minSide && b.length >= GOV.minSide ? { a, b } : null;
}
/** The side that loses mood: the smaller (a tie is the newcomers, or the farmers). */
const smallerOf = (sd: { a: Person[]; b: Person[] }): 'a' | 'b' => (sd.a.length < sd.b.length ? 'a' : 'b');

export function linesView(s: GameState): LineView[] {
  if (!atVoteStage(stageNow(s))) return [];
  const out: LineView[] = [];
  for (const id of LINE_IDS) {
    const sd = sidesOf(s, id); if (!sd) continue;
    const L = govOf(s).lines[id];
    out.push({ id, ...LINES[id], aN: sd.a.length, bN: sd.b.length, smaller: smallerOf(sd), tension: Math.round(L.tension), stage: L.stage, aired: L.aired, sides: { a: sd.a.map(p => p.first), b: sd.b.map(p => p.first) } });
  }
  return out;
}

/** Where a line's tension is heading today (0 to 100), and the parts, for the readout. */
export function lineTarget(s: GameState, line: LineId): { target: number; parts: Array<[string, number]> } | null {
  const sd = sidesOf(s, line);
  if (!sd) return null;
  const mean = (ps: Person[]) => ps.reduce((t, p) => t + moodOf(s, p.id), 0) / ps.length;
  const gap = clamp((Math.abs(mean(sd.a) - mean(sd.b))) / 25, 0, 1);
  const sideIn = new Map<string, 'a' | 'b'>(); sd.a.forEach(p => sideIn.set(p.id, 'a')); sd.b.forEach(p => sideIn.set(p.id, 'b'));
  let rivals = 0, friends = 0;
  const B = s.bonds;
  if (B) for (const k in B.pairs) {
    const t = B.pairs[k].tag; if (!t) continue;
    const [x, y] = k.split('|');
    if (sideIn.get(x) && sideIn.get(y) && sideIn.get(x) !== sideIn.get(y)) { if (t === 'rival') rivals++; else friends++; }
  }
  for (const p of sd.a) if (p.partner && sideIn.get(p.partner) === 'b') friends++;
  const small = Math.min(sd.a.length, sd.b.length);
  const rivalPart = clamp(rivals / small, 0, 1), friendPart = clamp(friends / small, 0, 1);
  // a side with nobody holding a seat
  const seats = casters(s).map(p => sideIn.get(p.id));
  const voiceless = formOf(s) === 'vote' ? 0 : (!seats.includes('a') || !seats.includes('b')) ? 1 : 0;
  const lean = (s.newcomers?.strain ?? 0) > 0 ? 1 : 0;
  const parts: Array<[string, number]> = [['mood gap', 0.7 * gap], ['rivals', 0.3 * rivalPart], ['no voice', 0.3 * voiceless], ['short table', 0.15 * lean], ['friends across', -0.3 * friendPart]];
  const target = clamp(100 * parts.reduce((t, [, v]) => t + v, 0));
  return { target, parts: parts.filter(([, v]) => v !== 0) };
}

const SIGNS: Record<LineId, [string[], string[]]> = {
  kin_new: [
    ['The newcomers sit together at supper now, and the family sits together.', 'There are two conversations at the table, and nobody crosses between them.', 'Somebody said "your people" and somebody else heard it.'],
    ['It has come to "us" and "them" in the yard. Nobody will work the same row.', 'The family and the newcomers have stopped pretending. The air at meals is thick.', 'People are counting what each side does and what each side eats.'],
  ],
  soldier_farmer: [
    ['The ones who stand watch grumble about the ones who dig; the diggers grumble back.', 'The watch say the fields get all the daylight. The fields say the watch get all the credit.', 'The fighters eat at one end of the table now.'],
    ['Soldiers and farmers are not speaking. A hoe was left where a rifle is kept, on purpose.', 'The watch and the fields have drawn a line, and the line runs through the yard.', 'Half the table says the guns keep everyone alive. The other half says the corn does.'],
  ],
};
const EASED: Record<LineId, string> = {
  kin_new: 'The family and the newcomers are talking across the table again.',
  soldier_farmer: 'The watch and the fields have started to share a bench again.',
};

/** The effect of a split on one person's morale (strain scale), read by needs.ts with the rules'. */
export function factionMorale(s: GameState, id: string): number {
  const G = s.governance;
  if (!G) return 0;
  const p = s.people.find(x => x.id === id);
  if (!p) return 0;
  let m = 0;
  for (const line of LINE_IDS) {
    const L = G.lines[line];
    if (!L || !L.stage) continue;
    const sd = sidesOf(s, line); if (!sd) continue;
    const mine = sideOf(line, p); if (!mine) continue;
    m -= mine === smallerOf(sd) ? GOV.moraleSmall[L.stage] : GOV.moraleBig[L.stage];
  }
  return m;
}
/** A newcomer's daily loyalty cost on the smaller side of a split line (added with `ruleLoyalty`). */
export function factionLoyalty(s: GameState, id: string): number {
  const G = s.governance, p = s.people.find(x => x.id === id);
  if (!G || !p) return 0;
  let d = 0;
  for (const line of LINE_IDS) {
    if (G.lines[line]?.stage !== 2) continue;
    const sd = sidesOf(s, line);
    if (sd && sideOf(line, p) === smallerOf(sd)) d -= GOV.splitLoyalty;
  }
  return d;
}

/** How likely a person is to walk out (0 to 100) and why; the household's head and anyone who would leave the table too small are never at risk. */
export function leaveRisk(s: GameState, p: Person): { risk: number; why: string[] } {
  const why: string[] = [];
  if (p.kid || p.age < 16 || p.origin?.kind === 'guest') return { risk: 0, why };
  const day = dayIndex(s.clock.t), G = govOf(s);
  let r = 0;
  const mood = moodOf(s, p.id);
  if (mood < 40) { r += (40 - mood) * 2; why.push('low spirits'); }
  for (const line of LINE_IDS) {
    const L = G.lines[line], sd = sidesOf(s, line); if (!sd || !L.stage) continue;
    if (sideOf(line, p) === smallerOf(sd)) { r += L.stage === 2 ? 30 : 12; why.push(L.stage === 2 ? `a split with the ${LINES[line][smallerOf(sd) === 'a' ? 'b' : 'a']}` : 'the table is uneasy'); }
  }
  const b = newcomersOf(s).bonds[p.id];
  if (b && b.kind !== 'guest' && b.loyalty < 50) { r += (50 - b.loyalty) * 0.8; why.push('thin loyalty'); }
  const tr = traitsFor(p).map(t => t.id);
  if (tr.includes('worrier')) r += 6;
  if (tr.includes('cheerful')) r -= 10;
  const friends = Object.entries(bondsOf(s).pairs).filter(([k, v]) => (v.tag === 'friend' || v.tag === 'mentor') && k.split('|').includes(p.id)).length;
  r -= Math.min(2, friends) * 6 + (p.partner ? 6 : 0);
  const ease = G.restless[p.id]?.eased;
  if (ease != null && day < ease) r -= 25;
  return { risk: clamp(r), why };
}

const alive = (s: GameState, i: number) => { const n = s.personState[i]?.needs; return !!n && n.died == null && !n.left && !n.taken; };
/** Those who go with a person: a living adult partner and their children whose parents are all among the leavers or already gone. */
function partyOf(s: GameState, p: Person): Person[] {
  const party: Person[] = [p];
  const mate = p.partner ? s.people.find(x => x.id === p.partner) : undefined;
  if (mate && alive(s, idxOf(s, mate.id)) && !mate.kid) party.push(mate);
  const ids = new Set(party.map(x => x.id));
  for (const k of s.people) {
    if (!k.kid && k.age >= 16) continue;
    if (!alive(s, idxOf(s, k.id)) || !k.parents?.length || !k.parents.some(x => ids.has(x))) continue;
    if (k.parents.every(x => ids.has(x) || !alive(s, idxOf(s, x)))) party.push(k);
  }
  return party;
}

/** What a leaving party carries off (taken from the stores; returns the sentence). */
function takeShare(s: GameState, n: number): string {
  const share = Math.min(GOV.shareCap, GOV.shareEach * n), took: string[] = [];
  for (const [k, label] of [['canned', 'canned food'], ['staples', 'staples'], ['fuel', 'fuel'], ['meds', 'medicine']] as const) {
    const t = Math.floor((s.stock[k] ?? 0) * share);
    if (t > 0) { s.stock[k] -= t; took.push(`${t} ${label}`); }
  }
  return took.length ? took.join(', ') : 'only what they could carry on their backs';
}

/** Why a talk with this person cannot be had now (null = it can). */
export function talkProblem(s: GameState, id: string): string | null {
  const r = s.governance?.restless[id], day = dayIndex(s.clock.t);
  if (!r) return 'They are not wanting to go.';
  if (r.eased != null && day < r.eased) return 'You have only just talked. Give it a few days.';
  return null;
}
/** Sit down with someone who is restless: it eases the risk for ten days and warms a newcomer's loyalty. Returns the line, or null. */
export function talkItOver(s: GameState, id: string): string | null {
  if (talkProblem(s, id)) return null;
  const G = govOf(s), day = dayIndex(s.clock.t), p = s.people[idxOf(s, id)];
  G.restless[id].eased = day + GOV.talkDays;
  const b = newcomersOf(s).bonds[id];
  if (b) b.loyalty = clamp(b.loyalty + 10);
  const line = `You sit with ${p.first} on the porch a long while. Nothing is promised, but they stay for now.`;
  log(s, line);
  return line;
}

/** Why a table meeting on this line cannot be held (null = it can). */
export function airProblem(s: GameState, line: LineId): string | null {
  const L = s.governance?.lines[line], day = dayIndex(s.clock.t);
  if (!atVoteStage(stageNow(s))) return 'The place is not yet a hamlet.';
  if (!sidesOf(s, line)) return 'There are not two sides to speak of.';
  if (!L || L.tension < 10) return 'Nothing to air: the two sides get along.';
  if (L.aired != null && day - L.aired < GOV.airDays) return `The table met on this ${day - L.aired} days ago.`;
  return null;
}
/** Hold a meeting on a line: each side says its piece. Tension eases and both sides are glad to have been heard. */
export function airIt(s: GameState, line: LineId): string | null {
  if (airProblem(s, line)) return null;
  const G = govOf(s), L = G.lines[line], day = dayIndex(s.clock.t);
  L.tension = clamp(L.tension - GOV.airRelief); L.aired = day;
  if (L.stage && L.tension < GOV.uneasyAt - GOV.hyst) L.stage = 0;
  else if (L.stage === 2 && L.tension < GOV.splitAt - GOV.hyst) L.stage = 1;
  const R = rulesOf(s), sd = sidesOf(s, line);
  if (sd) R.mood = { until: day + 7, glad: [...sd.a, ...sd.b].map(p => p.id), sore: R.mood?.sore ?? [] };
  const text = `The table meets on it: ${LINES[line].a} and ${LINES[line].b} each say their piece. It is not fixed, but it has been said out loud.`;
  log(s, text);
  return text;
}

const sentence = (names: string[]) => names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** Once a day (after the rules and bonds): tension, warnings, who is restless, and who goes. Returns log lines. */
export function governanceDay(s: GameState): string[] {
  const out: string[] = [];
  // the dead and the gone drop off the restless list on any day, not only at a hamlet: a place that falls back below the vote stage kept their names (soak: "restless entry for gs0_0 who is not at home")
  if (s.governance) for (const id of Object.keys(s.governance.restless)) { const i = idxOf(s, id); if (i < 0 || !alive(s, i)) delete s.governance.restless[id]; }
  if (!atVoteStage(stageNow(s))) return out;
  const G = govOf(s), day = dayIndex(s.clock.t);
  if (G.day === day) return out;
  G.day = day;

  // the lines
  for (const line of LINE_IDS) {
    const L = G.lines[line], t = lineTarget(s, line);
    if (!t) { L.tension = Math.max(0, L.tension - 2); if (L.tension < GOV.uneasyAt - GOV.hyst) L.stage = 0; continue; }
    L.tension = clamp(L.tension + (t.target - L.tension) * GOV.ease);
    const was = L.stage;
    if (L.stage < 2 && L.tension >= GOV.splitAt) L.stage = 2;
    else if (L.stage === 0 && L.tension >= GOV.uneasyAt) L.stage = 1;
    else if (L.stage === 2 && L.tension < GOV.splitAt - GOV.hyst) L.stage = 1;
    else if (L.stage === 1 && L.tension < GOV.uneasyAt - GOV.hyst) L.stage = 0;
    if (L.stage > was) {
      const pool = SIGNS[line][L.stage - 1];
      out.push(pool[hash(`${s.seed}:${line}:${day}`) % pool.length]);
      if (L.stage === 2) chronicle(s, 'bond', `${LINES[line].name}: the place is split. ${pool[hash(`${s.seed}:${line}:${day}`) % pool.length]}`);
    } else if (L.stage < was && L.stage === 0) out.push(EASED[line]);
  }

  // who is restless, and who goes
  const head = headOf(s), grown = voters(s);
  for (const p of grown) {
    if (head && p.id === head.id) continue;
    const { risk, why } = leaveRisk(s, p), R = G.restless[p.id];
    if (!R) {
      if (risk >= GOV.riskRestless && Object.keys(G.restless).length < GOV.maxRestless) {
        G.restless[p.id] = { since: day, why: why[0] ?? 'it is not working here' };
        const tr = traitsFor(p).some(t => t.id === 'worrier') ? ' It is the worrying kind of night for them.' : '';
        out.push(`${p.first} has been quiet, and the pack by their bed is packed again.${tr} Talk to them.`);
      }
    } else if (risk < GOV.riskCalm) {
      delete G.restless[p.id];
      out.push(`${p.first} has settled. The pack went back in the closet.`);
    }
  }
  for (const id of Object.keys(G.restless)) { const i = idxOf(s, id); if (i < 0 || !alive(s, i)) delete G.restless[id]; }

  if (day - G.lastLeave >= GOV.leaveGap) {
    const ready = grown.filter(p => { const r = G.restless[p.id]; return r && day - r.since >= GOV.warnDays && leaveRisk(s, p).risk >= GOV.riskRestless && !(head && p.id === head.id); })
      .sort((x, y) => leaveRisk(s, y).risk - leaveRisk(s, x).risk || (x.id < y.id ? -1 : 1));
    for (const p of ready) {
      const party = partyOf(s, p), leavingGrown = party.filter(x => !x.kid && x.age >= 16).length;
      if (grown.length - leavingGrown < GOV.minGrown) continue;
      const why = G.restless[p.id].why;
      const took = takeShare(s, party.length);
      for (const x of party) {
        const b = newcomersOf(s).bonds[x.id];
        moveOut(s, x.id, 'walked out');
        if (b) leftNeighbor(s, b, 8);
        delete G.restless[x.id];
      }
      const names = party.map(x => x.first);
      G.lastLeave = day;
      G.departed.push({ day, names, why, took });
      if (G.departed.length > 10) G.departed.shift();
      const line = `${sentence(names)} ${names.length > 1 ? 'have' : 'has'} gone down the road at first light, over ${why}. They took ${took}.`;
      out.push(line);
      chronicle(s, 'coming', `${sentence(names)} left the place in ${calendarOf(s.clock).year}: ${why}.`);
      // the ones they leave behind carry it
      for (const q of grown) if (!party.includes(q) && (q.partner && party.some(x => x.id === q.partner) || party.some(x => q.parents?.includes(x.id) || x.parents?.includes(q.id)))) {
        const n = s.personState[idxOf(s, q.id)]?.needs; if (n) n.morale = Math.max(0, n.morale - 8);
      }
      break;
    }
  }
  return out;
}

/** One short phrase for the compound board's morale row: who is restless or which line is split (empty when the table is easy). */
export function governanceNote(s: GameState): { text: string; tone: 'warn' | 'bad' } | null {
  const G = s.governance;
  if (!G || !atVoteStage(stageNow(s))) return null;
  const rest = Object.keys(G.restless).map(id => s.people.find(p => p.id === id)?.first).filter((x): x is string => !!x);
  const split = LINE_IDS.filter(l => G.lines[l].stage === 2 && sidesOf(s, l)), uneasy = LINE_IDS.filter(l => G.lines[l].stage === 1 && sidesOf(s, l));
  const bits = [split.length ? `split: ${split.map(l => LINES[l].name.toLowerCase()).join(', ')}` : uneasy.length ? `uneasy: ${uneasy.map(l => LINES[l].name.toLowerCase()).join(', ')}` : '', rest.length ? `${sentence(rest)} may leave` : ''].filter(Boolean);
  return bits.length ? { text: bits.join('; '), tone: split.length || rest.length > 1 ? 'bad' : 'warn' } : null;
}
