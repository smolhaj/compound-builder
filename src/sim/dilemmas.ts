/**
 * Hard moral dilemmas (docs/depth/dilemmas.md): ten rare decision cards with a real price on every answer and no right one.
 * Standard difficulty only (Cozy and Hardcore never touch the state bag, so they replay as before). State lives in `disaster.fx.dilemma`
 * (no save bump). Pure and seeded: the dice are the card's own (`mulberry32`), never the sim's stream. The family's reaction is dilemmaReact.ts.
 *
 * The card holds the clock while it is up. A card nobody answers closes after CARD_DAYS as its `idle` option (the answer you give by doing nothing).
 */
import { mulberry32, pick } from './rng';
import { log } from './economy';
import { familyLabel, pluralize, possessive } from './words';
import { calendarOf, dayIndex, type GameState } from './state';
import { daysOfFood } from './needs';
import { courses, takeCourse, startCase } from './medical';
import { recordFavor } from './neighborLedger';
import { isHostile } from './neighborGrudge';
import { lifeOf } from './neighborLife';
import { neighborRoster, rosterChild } from './neighborRoster';
import { chronicle } from './lineage';
import { fosterHome, nobodyHome } from './orphans';
import { admitNewcomers, freshFirst } from './newcomers';
import { guardsOf, dismissGuard } from './guards';
import { SKILL_IDS, type Person, type SkillId } from './family';
import { feltCardPending } from './felt/state';
import { react, grownHome, type Lean } from './dilemmaReact';
import type { Neighbor } from './encounters';

export const CARD_DAYS = 3;
/** Cards a calendar year, days between two cards, days before the same card may return, days after the hit before the first. */
export const PER_YEAR = 2, GAP_DAYS = 60, SAME_DAYS = 300, START_AFTER_HIT = 40;
/** Chance a day that a ripe card comes up. */
export const CHANCE = 1 / 30;
/** Days after a fight with the place quiet. */
export const QUIET_AFTER_FIGHT = 6;

export type DilemmaId = 'medicine' | 'winter_gate' | 'raider_trade' | 'census' | 'orphan' | 'wounded_raider' | 'guard_thief' | 'stranger_offer' | 'hungry_boy' | 'fever_family';
type Ctx = Record<string, string | number>;
type ReturnKind = 'thanks' | 'spring' | 'scouts' | 'found_dead' | 'word' | 'raider_warn' | 'raider_grudge' | 'guard_again' | 'truck_crew' | 'chit' | 'orphan_word';
interface Later { day: number; kind: ReturnKind; nid?: string; n?: number; text?: string }

export interface DilemmaState {
  card?: { id: DilemmaId; ctx: Ctx; since: number };
  last: number;
  seen: Record<string, number>;
  years: Record<string, number>;
  /** What the family chose, in order: [card, option, day]. */
  taken: Array<[string, string, number]>;
  later: Later[];
}
export const dilemmaOf = (s: Pick<GameState, 'disaster'>): DilemmaState | undefined => s.disaster?.fx?.dilemma as DilemmaState | undefined;
const ensure = (s: GameState): DilemmaState => { const d = s.disaster; d.fx ??= {}; return (d.fx.dilemma ??= { last: -999, seen: {}, years: {}, taken: [], later: [] }) as DilemmaState; };
export const dilemmaPending = (s: Pick<GameState, 'disaster'>): boolean => !!dilemmaOf(s)?.card;

interface Odds { p: number; good: string; bad: string }
interface Option {
  id: string;
  label: string;
  hint: (s: GameState, c: Ctx) => string;
  chips?: (s: GameState, c: Ctx) => string[];
  lean: Lean;
  costly?: boolean;
  /** The answer a card takes when nobody answers. */
  idle?: boolean;
  problem?: (s: GameState, c: Ctx) => string | null;
  odds?: (s: GameState, c: Ctx) => Odds;
  /** Apply the consequences (once); returns the log lines. `death`: somebody dies of it. */
  apply: (s: GameState, c: Ctx, r: () => number, out: { death: boolean }) => string[];
}
interface Def {
  id: DilemmaId;
  title: (s: GameState, c: Ctx) => string;
  text: (s: GameState, c: Ctx) => string;
  /** The card's facts if it could come up today, or null. */
  ripe: (s: GameState, r: () => number) => Ctx | null;
  options: Option[];
}

// ── helpers ──
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const clampH = (v: number) => Math.max(0, Math.min(100, v));
const nbr = (s: GameState, id: unknown): Neighbor | undefined => s.neighbors.find(n => n.id === id);
const fam = (s: GameState, id: unknown): string => { const n = nbr(s, id); return n ? familyLabel(n.name) : 'the neighbors'; };
const homes = (s: GameState): Neighbor[] => s.neighbors.filter(n => n.status === 'home' && n.members > 0 && !isHostile(s, n.id));
const medic = (s: GameState): number => Math.max(0, ...grownHome(s).map(p => p.skills.medic ?? 0));
const talker = (s: GameState): number => Math.max(0, ...grownHome(s).map(p => p.skills.negotiator ?? 0));
const humanity = (s: GameState, d: number) => { s.gate.humanity = clampH(s.gate.humanity + d); };
const warm = (s: GameState, id: unknown, d: number) => { const n = nbr(s, id); if (n) n.disposition = Math.max(-100, Math.min(100, n.disposition + d)); };
const hist = (s: GameState, id: unknown, text: string) => { const n = nbr(s, id); if (n) lifeOf(s, n).history.push({ day: dayIndex(s.clock.t), text, known: true, how: 'seen' }); };
const later = (s: GameState, l: Later) => ensure(s).later.push(l);
const comeBack = (s: GameState, size: number, until: number, temper: 'desperate' | 'hard' | 'savage' = 'hard') => {
  const day = dayIndex(s.clock.t);
  s.gate.comeBack = { kind: 'gang', size, armed: true, temper, until: day + until };
  s.gate.next = Math.min(s.gate.next < 0 ? day + 12 : s.gate.next, day + 8);
};
const take = (s: GameState, k: 'canned' | 'staples' | 'firewood' | 'meds', n: number): number => { const got = Math.min(n, Math.floor(s.stock[k] + 1e-9)); s.stock[k] -= got; return got; };
const have = (s: GameState, k: 'canned' | 'staples' | 'firewood', n: number): string | null => (s.stock[k] + 1e-9 >= n ? null : `not enough ${k === 'canned' ? 'canned food' : k === 'staples' ? 'staples' : 'firewood'}`);
const KID = ['Maddie', 'Josie', 'Lucy', 'Theo', 'Danny', 'Rosa', 'Eli', 'June'];
const MAN = ['Walt', 'Gene', 'Lyle', 'Marty', 'Cal', 'Abe'];
const quietNow = (s: GameState) => dayIndex(s.clock.t) - (s.mind?.lastFight ?? -999) >= QUIET_AFTER_FIGHT;
const raided = (s: GameState) => s.gate.raidsHeld + s.gate.raidsLost >= 1;
const winter = (s: GameState) => { const d = calendarOf(s.clock).doy; return d >= 345 || d <= 70; };
const stay = (s: GameState): number => s.people.length;

// ── the cards ──
const DEFS: Def[] = [
  {
    id: 'medicine',
    title: () => 'The last course',
    text: (s, c) => `${cap(fam(s, c.nid))} are at the gate. ${c.kid}, their ${c.age}-year-old, has had a fever for four days and it is not breaking. ${c.dad} asks if you have antibiotics. You have ${pluralize(courses(s), 'course')} and nobody in the house is sick today.`,
    ripe: (s, r) => {
      if (courses(s) < 1 || courses(s) > 2) return null;
      const h = homes(s).filter(n => n.members >= 2 && n.disposition > -30);
      if (!h.length) return null;
      const n = pick(r, h);
      const ros = neighborRoster(s, n, 1), kid = rosterChild(s, n);
      pick(r, KID); r(); pick(r, MAN); // same draws as before: later rolls unchanged
      return { nid: n.id, kid: kid.first, age: kid.age, dad: ros.members[0].first };
    },
    options: [
      {
        id: 'give', label: 'Give them the course', lean: 'mercy', costly: true,
        hint: () => 'The child will most likely live. If one of yours takes sick this winter, you have less to reach for.',
        chips: () => ['1 course of antibiotics'], problem: s => (courses(s) < 1 ? 'no course left' : null),
        apply: (s, c) => {
          takeCourse(s); recordFavor(s, c.nid as string, 200); warm(s, c.nid, 14); humanity(s, 3);
          hist(s, c.nid, `${c.kid} lived on the family's antibiotics.`);
          later(s, { day: dayIndex(s.clock.t) + 25, kind: 'thanks', nid: c.nid as string });
          chronicle(s, 'bond', `Gave ${fam(s, c.nid)} the last course of antibiotics for ${c.kid}.`);
          return [`${c.dad} took the pills and ran. ${cap(fam(s, c.nid))} owe you for this and know it.`];
        },
      },
      {
        id: 'half', label: 'Send the medic and dressings, keep the course', lean: 'hard',
        hint: () => 'Someone who knows fevers sits up with the child all night. It helps, a little. You keep the course.',
        chips: () => ['1 kit of dressings (a tenth)'],
        odds: s => ({ p: Math.min(0.75, 0.4 + medic(s) * 0.04), good: 'the fever breaks by morning.', bad: 'the child dies, and they know what was in your cupboard.' }),
        apply: (s, c, r, out) => {
          take(s, 'meds', 0.1);
          if (r() < Math.min(0.75, 0.4 + medic(s) * 0.04)) { recordFavor(s, c.nid as string, 70); warm(s, c.nid, 5); hist(s, c.nid, `${c.kid} came through a fever with the family's medic sitting up.`); return [`The fever broke at four. ${c.dad} did not ask about the pills again.`]; }
          out.death = true; warm(s, c.nid, -18); hist(s, c.nid, `${c.kid} died of a fever. The family had antibiotics and did not give them.`);
          chronicle(s, 'death', `${c.kid} of ${fam(s, c.nid)} died of a fever. We had the pills.`); humanity(s, -4);
          return [`${c.kid} died before light. ${cap(fam(s, c.nid))} know you had the course.`];
        },
      },
      {
        id: 'keep', label: 'Tell them you have none', lean: 'hard', idle: true,
        hint: () => 'The course stays on your shelf. The child probably does not make it.',
        apply: (s, c, r, out) => {
          warm(s, c.nid, -10); humanity(s, -6);
          if (r() < 0.8) { out.death = true; warm(s, c.nid, -14); hist(s, c.nid, `${c.kid} died of a fever. The family said they had no antibiotics.`); chronicle(s, 'death', `${c.kid} of ${fam(s, c.nid)} died of a fever after we said no.`); return [`${c.dad} looked at the house a while and left. ${c.kid} died two days later.`]; }
          return [`${c.dad} left. You heard later that the child pulled through on their own.`];
        },
      },
    ],
  },
  {
    id: 'winter_gate',
    title: () => 'Four at the gate, in the cold',
    text: (s, c) => `Dusk, ${c.deg} degrees and falling. A man, a woman and two children stand at the wire with one pack between them. He says they walked from the county seat. The little one is not wearing shoes. You have ${pluralize(Math.floor(s.stock.canned), 'case')} of canned food and ${pluralize(Math.floor(s.stock.firewood), 'rick')} of wood.`,
    ripe: (s, r) => (winter(s) && daysOfFood(s) > 20 && s.stock.firewood >= 2 ? { deg: 6 + Math.floor(r() * 10), man: pick(r, MAN) } : null),
    options: [
      {
        id: 'shelter', label: 'Shelter them a week', lean: 'mercy', costly: true,
        hint: () => 'The barn, a stove, two meals a day. Strangers sleeping on your place for a week.',
        chips: () => ['6 cases canned food', '1 sack of staples', '1 rick of firewood'],
        problem: s => have(s, 'canned', 6) ?? have(s, 'staples', 1) ?? have(s, 'firewood', 1),
        odds: () => ({ p: 0.88, good: 'they are who they say they are.', bad: 'one of them is not what he says, and a crew hears how the place lies.' }),
        apply: (s, c, r) => {
          take(s, 'canned', 6); take(s, 'staples', 1); take(s, 'firewood', 1); humanity(s, 5);
          chronicle(s, 'bond', `Kept a family of four from the road in the barn for a week of hard cold.`);
          if (r() < 0.12) { later(s, { day: dayIndex(s.clock.t) + 10, kind: 'scouts' }); return [`They left on the eighth morning. ${c.man} thanked you twice.`]; }
          if (r() < 0.5) later(s, { day: dayIndex(s.clock.t) + 90, kind: 'spring', text: String(c.man) });
          return [`They left on the eighth morning. ${c.man} thanked you twice and wrote nothing down.`];
        },
      },
      {
        id: 'sack', label: 'Give them a sack and send them on', lean: 'hard', costly: false,
        hint: () => 'Bread and canned food for the road, a pair of old boots. The next house is eleven miles.',
        chips: () => ['2 cases canned food'], problem: s => have(s, 'canned', 2),
        odds: () => ({ p: 0.7, good: 'they make the next place.', bad: 'a neighbor finds them in a culvert.' }),
        apply: (s, _c, r, out) => {
          take(s, 'canned', 2); humanity(s, 1);
          if (r() < 0.3) { out.death = true; later(s, { day: dayIndex(s.clock.t) + 3, kind: 'found_dead' }); }
          return ['They went back down the drive in the dark.'];
        },
      },
      {
        id: 'turn', label: 'Turn them away', lean: 'hard', idle: true,
        hint: () => 'Nothing leaves your pantry. They stand at the wire a while, then walk.',
        odds: () => ({ p: 0.6, good: 'nobody ever hears what happened to them.', bad: 'somebody finds them frozen before the week is out.' }),
        apply: (s, _c, r, out) => {
          humanity(s, -8);
          if (r() < 0.4) { out.death = true; later(s, { day: dayIndex(s.clock.t) + 3, kind: 'found_dead' }); }
          return ['You told them no through the wire. The woman carried the little one on her hip.'];
        },
      },
    ],
  },
  {
    id: 'raider_trade',
    title: () => 'The crew that hit the county',
    text: (_s, c) => `A man you have seen before walks up the drive alone with his hands out. His crew has taken places like yours. He says they have antibiotics and canned food from somewhere else, and he will sell for ${usd(Number(c.price))}. He says there will be no trouble from them if you deal.`,
    ripe: (s, _r) => (raided(s) && quietNow(s) && s.money >= 500 ? { price: 400 } : null),
    options: [
      {
        id: 'trade', label: 'Trade with them', lean: 'crooked', costly: true,
        hint: () => 'Two courses of antibiotics and ten cases of canned food, and a quiet three weeks. The county will hear that you dealt.',
        chips: (_s, c) => [usd(Number(c.price))], problem: (s, c) => (s.money < Number(c.price) ? 'not enough money' : null),
        odds: () => ({ p: 0.75, good: 'it stays a single deal.', bad: 'they come back, and next time they ask more.' }),
        apply: (s, c, r) => {
          s.money -= Number(c.price); s.stock.antibiotics += 2; s.stock.canned += 10; humanity(s, -3);
          s.gate.respect = Math.max(0, (s.gate.respect ?? 0) - 0.1);
          s.gate.next = Math.max(s.gate.next, dayIndex(s.clock.t) + 21);
          later(s, { day: dayIndex(s.clock.t) + 8, kind: 'word' });
          if (r() < 0.25) later(s, { day: dayIndex(s.clock.t) + 30, kind: 'raider_grudge' });
          chronicle(s, 'threat', 'Bought from the crew that has been hitting the county.');
          return ['He counted the money on the hood of his truck and did not look at the house.'];
        },
      },
      {
        id: 'refuse', label: 'Tell him no', lean: 'hard', idle: true,
        hint: () => 'He walks back down the drive. Nothing changes unless he decides it does.',
        odds: () => ({ p: 0.8, good: 'that is the end of it.', bad: 'they take it personally.' }),
        apply: (s, _c, r) => { if (r() < 0.2) later(s, { day: dayIndex(s.clock.t) + 15, kind: 'raider_grudge' }); return ['He shrugged and said you knew where to find him.']; },
      },
      {
        id: 'run', label: 'Run him off with rifles', lean: 'hard',
        hint: () => 'Word that this place shoots back goes up. They will not forget the face.',
        odds: () => ({ p: 0.65, good: 'nothing more comes of it.', bad: 'the crew comes back to settle it.' }),
        apply: (s, _c, r) => { s.gate.respect = Math.min(1, (s.gate.respect ?? 0) + 0.12); if (r() < 0.35) later(s, { day: dayIndex(s.clock.t) + 12, kind: 'raider_grudge' }); return ['Two shots into the drive in front of his boots. He did not run until the third.']; },
      },
    ],
  },
  {
    id: 'census',
    title: () => 'A man from the county',
    text: (s, _c) => `A man in a county truck with a clipboard says he is counting stores and people. He wants to see the cellar. He says it is ${s.gate.government === 'help' ? 'so the county can plan relief, and he will write you a chit for what he takes' : 'a requisition, and what he takes is not paid for'}. You have ${pluralize(Math.floor(s.stock.canned), 'case')} of canned food and ${pluralize(Math.floor(s.stock.staples), 'sack')} of staples.`,
    ripe: s => (s.stock.canned >= 8 && quietNow(s) ? { share: 0.25 } : null),
    options: [
      {
        id: 'declare', label: 'Show him everything', lean: 'mercy', costly: true, idle: true,
        hint: s => (s.gate.government === 'help' ? 'A quarter of the food goes on his truck. He writes a chit for it that the county honors in a month.' : 'A quarter of the food goes on his truck. You get nothing for it.'),
        chips: s => [`${Math.max(2, Math.ceil(s.stock.canned * 0.25))} cases canned food`, pluralize(Math.ceil(s.stock.staples * 0.25), 'sack') + ' of staples'],
        apply: (s) => {
          const c1 = take(s, 'canned', Math.max(2, Math.ceil(s.stock.canned * 0.25))), c2 = take(s, 'staples', Math.ceil(s.stock.staples * 0.25));
          if (s.gate.government === 'help') later(s, { day: dayIndex(s.clock.t) + 30, kind: 'chit', n: 200 });
          return [`He loaded ${pluralize(c1, 'case')} and ${pluralize(c2, 'sack')} and wrote it down.`];
        },
      },
      {
        id: 'hide', label: 'Show him the pantry, not the cellar', lean: 'crooked',
        hint: () => 'It works if he does not look hard. If he finds the cellar it costs you more than telling would have.',
        odds: s => ({ p: Math.max(0.2, 0.55 + talker(s) * 0.03), good: 'he leaves with a pantry count and no more.', bad: 'he finds the cellar, takes 40 percent of the food and fines you $300.' }),
        apply: (s, _c, r) => {
          if (r() < Math.max(0.2, 0.55 + talker(s) * 0.03)) return ['He looked at the pantry shelves and wrote a number. He did not go down the steps.'];
          take(s, 'canned', Math.ceil(s.stock.canned * 0.4)); take(s, 'staples', Math.ceil(s.stock.staples * 0.4)); s.money = Math.max(0, s.money - 300); humanity(s, -2);
          return ['He went down the cellar steps like he knew them. He took what he wanted and charged you $300 for lying.'];
        },
      },
      {
        id: 'warn', label: 'Hide it, and send word to the neighbors', lean: 'crooked',
        hint: () => 'The neighbors get an hour to move their stores. More people to talk, so more chance he finds yours.',
        odds: s => ({ p: Math.max(0.15, 0.47 + talker(s) * 0.03), good: 'he leaves with a pantry count and no more.', bad: 'he finds the cellar, takes 40 percent of the food and fines you $300.' }),
        apply: (s, _c, r) => {
          for (const n of homes(s)) { n.disposition = Math.min(100, n.disposition + 4); recordFavor(s, n.id, 40); }
          if (r() < Math.max(0.15, 0.47 + talker(s) * 0.03)) return ['By the time he reached the next place the cellar doors were shut and the dogs were out.'];
          take(s, 'canned', Math.ceil(s.stock.canned * 0.4)); take(s, 'staples', Math.ceil(s.stock.staples * 0.4)); s.money = Math.max(0, s.money - 300); humanity(s, -2);
          return ['The neighbors got their stores down in time. He started with yours.'];
        },
      },
    ],
  },
  {
    id: 'orphan',
    title: () => 'A child on the drive',
    text: (_s, c) => `${c.kid}, about ${c.age}, is sitting at the end of the drive with a pillowcase. She will not say where she came from. The pantry is under a month at the current ration, and a new mouth is a new mouth.`,
    ripe: (s, r) => (daysOfFood(s) < 35 && !nobodyHome(s) ? { kid: pick(r, KID.filter(k => !s.people.some(p => p.first === k))), age: 5 + Math.floor(r() * 5) } : null),
    options: [
      {
        id: 'keep', label: 'Take her in', lean: 'mercy', costly: true,
        hint: () => 'She joins the family: one more to feed every day, and a child to look after.',
        chips: () => ['1 more to feed'],
        apply: (s, c, _r) => {
          const r2 = mulberry32(hash(String(c.kid)) + s.seed);
          const skills = Object.fromEntries(SKILL_IDS.map(k => [k, 0])) as Record<SkillId, number>;
          const p: Person = { id: `orph_${dayIndex(s.clock.t)}`, first: freshFirst(r2, 'f', new Set(), new Set(s.people.map(x => x.first))), last: 'Doe', age: Number(c.age), kid: true, body: 'f', skills, shirt: 0x8a6a4a };
          admitNewcomers(s, [p], { kind: 'stranger', arche: 'orphan', secret: 'solid', known: true });
          humanity(s, 6); chronicle(s, 'coming', `${p.first}, about ${c.age}, walked up the drive alone. We kept her.`);
          return [`${p.first} ate two bowls and fell asleep at the table.`];
        },
      },
      {
        id: 'neighbor', label: 'Carry her to a neighbor who can take her', lean: 'mercy', costly: true,
        hint: s => { const h = fosterHome(s); return h ? `${cap(fam(s, h.id))} have room. They want her keep covered for the winter.` : 'Nobody nearby has the room.'; },
        chips: () => ['3 cases canned food'], problem: s => (!fosterHome(s) ? 'nobody near has room' : have(s, 'canned', 3)),
        apply: (s, _c) => {
          const h = fosterHome(s)!; take(s, 'canned', 3); recordFavor(s, h.id, 60); warm(s, h.id, 3); humanity(s, 2);
          hist(s, h.id, `Took in a child from the road on the family's word.`);
          return [`You walked her over to ${fam(s, h.id)} yourself. She did not let go of your sleeve until the door closed.`];
        },
      },
      {
        id: 'road', label: 'Give her bread and water and point her at town', lean: 'hard', idle: true,
        hint: () => 'Costs almost nothing. She is seven miles from anywhere.',
        chips: () => ['1 case canned food'],
        odds: () => ({ p: 0.35, good: 'you never hear of her again.', bad: 'a trucker tells you at the crossing what he found.' }),
        apply: (s, c, r, out) => {
          take(s, 'canned', 1); humanity(s, -9);
          if (r() < 0.35) { out.death = true; later(s, { day: dayIndex(s.clock.t) + 6, kind: 'orphan_word', text: String(c.kid) }); }
          return ['She took the bag and walked down the road without looking back.'];
        },
      },
    ],
  },
  {
    id: 'wounded_raider',
    title: () => 'A man in the culvert',
    text: (_s, _c) => `Your dog found him: a man in the ditch under the county road, one leg split open below the knee. He has a crew's mark on his jacket. You do not know if he is from the crew that hit you. He asks for water and nothing else.`,
    ripe: s => (raided(s) && quietNow(s) ? {} : null),
    options: [
      {
        id: 'treat', label: 'Treat him and let him go', lean: 'mercy', costly: true,
        hint: () => 'A course of antibiotics and a morning of your medic. He walks off on a crutch.',
        chips: () => ['1 course of antibiotics'], problem: s => (courses(s) < 1 ? 'no course left' : null),
        odds: () => ({ p: 0.75, good: 'he brings word one day, or just goes.', bad: 'he is back with his crew, not always friendly.' }),
        apply: (s, _c, r) => {
          takeCourse(s); humanity(s, 4); s.gate.mercy = (s.gate.mercy ?? 0) + 1;
          const u = r();
          if (u < 0.35) later(s, { day: dayIndex(s.clock.t) + 30 + Math.floor(r() * 60), kind: 'raider_warn' });
          else if (u < 0.6) later(s, { day: dayIndex(s.clock.t) + 40 + Math.floor(r() * 40), kind: 'raider_grudge' });
          return ['He did not give a name. He looked at the stitches and then at you, and went down the road with the crutch.'];
        },
      },
      {
        id: 'water', label: 'Water, bread and the road', lean: 'mercy',
        hint: () => 'You leave him a jug, a loaf and a rag for the leg. No medicine.',
        chips: () => ['1 case canned food'],
        odds: () => ({ p: 0.5, good: 'he walks out.', bad: 'the leg takes him in the ditch.' }),
        apply: (s, _c, r, out) => { take(s, 'canned', 1); humanity(s, 1); if (r() < 0.5) { out.death = true; return ['You went back at noon. He was gone, the jug was still there.']; } if (r() < 0.15) later(s, { day: dayIndex(s.clock.t) + 40, kind: 'raider_grudge' }); return ['The jug was empty by evening and he was gone.']; },
      },
      {
        id: 'leave', label: 'Leave him there', lean: 'hard', idle: true,
        hint: () => 'It is not your fight, and he is not your problem. Nothing leaves the shelf.',
        odds: () => ({ p: 0.8, good: 'nobody asks after him.', bad: 'his crew finds out whose ditch it was.' }),
        apply: (s, _c, r, out) => { humanity(s, -3); out.death = true; if (r() < 0.2) later(s, { day: dayIndex(s.clock.t) + 20, kind: 'raider_grudge' }); return ['The dog would not leave the ditch until you called her twice.']; },
      },
    ],
  },
  {
    id: 'guard_thief',
    title: () => 'Caught with a case under his coat',
    text: (_s, c) => `${c.name}, who is on your payroll${c.kind === 'guard' ? ' at the gate' : ''}, was caught by the cellar door with a case of canned food and a pack. He says his sister's family is eating bark. He has stood watch on your wall for ${c.days} days, and the wall is thin without him.`,
    ripe: s => {
      const g = guardsOf(s).staff.find(x => x.person);
      if (g) return { kind: 'guard', id: g.id, name: g.person.first, days: Math.max(1, Math.floor(s.clock.t - g.hiredAt)) };
      const p = s.people.find(x => !x.kid && !x.kin && x.origin?.kind !== 'neighbor' && x.origin && grownHome(s).includes(x));
      return p ? { kind: 'hand', id: p.id, name: p.first, days: Math.max(1, Math.floor(s.clock.t - (p.origin?.since ?? 0))) } : null;
    },
    options: [
      {
        id: 'keep', label: 'Keep him on, dock his pay', lean: 'mercy', idle: true,
        hint: () => 'Your people watch him from now on. The next one he takes, he does not walk away from.',
        odds: () => ({ p: 0.3, good: 'it was once.', bad: 'he takes a bigger share next month and leaves.' }),
        apply: (s, c, r) => {
          const g = guardsOf(s).staff.find(x => x.id === c.id); if (g) g.loyalty = Math.max(0, (g.loyalty ?? 55) - 15);
          if (r() < 0.7) later(s, { day: dayIndex(s.clock.t) + 25 + Math.floor(r() * 20), kind: 'guard_again', text: `${c.kind}:${c.id}` });
          return [`${c.name} took the pack off and put the case back on the shelf himself.`];
        },
      },
      {
        id: 'off', label: 'Send him off', lean: 'hard',
        hint: () => 'He goes with what he is wearing. You lose a body at the wall.',
        odds: () => ({ p: 0.8, good: 'he is just gone.', bad: 'he sells what he knows about the place to a crew.' }),
        apply: (s, c, r) => {
          if (c.kind === 'guard') dismissGuard(s, String(c.id)); else { const n = s.personState.find(x => x.id === c.id)?.needs; if (n) { n.died = Math.floor(s.clock.t); n.left = true; } }
          humanity(s, -2); if (r() < 0.2) later(s, { day: dayIndex(s.clock.t) + 20, kind: 'truck_crew' });
          return [`${c.name} put the pack on and did not argue.`];
        },
      },
      {
        id: 'neighbors', label: 'Hand him to the neighbors to deal with', lean: 'hard',
        hint: () => 'They take theft seriously. He is not seen again, and they will like you for not tolerating it.',
        apply: (s, c) => {
          if (c.kind === 'guard') dismissGuard(s, String(c.id)); else { const n = s.personState.find(x => x.id === c.id)?.needs; if (n) { n.died = Math.floor(s.clock.t); n.left = true; } }
          for (const n of homes(s)) n.disposition = Math.min(100, n.disposition + 3);
          humanity(s, -6); chronicle(s, 'threat', `${c.name} was handed to the neighbors for stealing food.`);
          return [`Two men from down the road took ${c.name} by the arms. Nobody said where.`];
        },
      },
    ],
  },
  {
    id: 'stranger_offer',
    title: () => 'A truck in the barn',
    text: (_s, c) => `A man in a clean jacket pulls up with a tarped box truck. He offers ${usd(Number(c.pay))} cash and six cases of canned food to leave it in your barn for three days, no questions. He says he is a driver. His hands are not a driver's hands.`,
    ripe: s => (s.money >= 0 && quietNow(s) ? { pay: 600 } : null),
    options: [
      {
        id: 'take', label: 'Take the money', lean: 'crooked',
        hint: () => `${usd(600)} and six cases in your hand today.`,
        odds: () => ({ p: 0.6, good: 'the truck leaves on day three.', bad: 'somebody comes for it, and your barn is where they look.' }),
        apply: (s, c, r) => { s.money += Number(c.pay); s.stock.canned += 6; humanity(s, -2); if (r() < 0.4) later(s, { day: dayIndex(s.clock.t) + 2, kind: 'truck_crew' }); return ['He shook on it and walked out to the road. A second truck picked him up.']; },
      },
      {
        id: 'look', label: 'Ask to see the load first', lean: 'crooked',
        hint: () => 'You do not touch it. He either opens the tarp or does not.',
        odds: _s => ({ p: 0.45, good: `he opens it: medicine and fuel, and you take ${usd(400)} and four cases.`, bad: 'he says no, and does not like being asked.' }),
        apply: (s, _c, r) => {
          if (r() < 0.45) { s.money += 400; s.stock.canned += 4; s.stock.antibiotics += 1; return ['He lifted a corner: boxes of pills, jerry cans. You took the deal and a course of antibiotics.']; }
          humanity(s, 0); later(s, { day: dayIndex(s.clock.t) + 14, kind: 'raider_grudge' }); return ['He got back in the cab without a word. The truck did not slow at the end of the drive.'];
        },
      },
      {
        id: 'no', label: 'Tell him no', lean: 'hard', idle: true,
        hint: () => 'Nothing comes in and nothing goes out.',
        apply: () => ['He looked at the barn and drove on.'],
      },
    ],
  },
  {
    id: 'hungry_boy',
    title: () => 'The boy in the pantry',
    text: (s, c) => `${c.boy}, ${c.age}, ${possessive(fam(s, c.nid))} boy, is crouched in your pantry with a can of peaches and a spoon, shaking. He came in through the window. He says his little sister has not eaten since Tuesday.`,
    ripe: (s, r) => { const h = homes(s).filter(n => n.members >= 3 && n.disposition >= -20 && n.kind !== 'old_farmer' && n.kind !== 'widow'); return h.length && daysOfFood(s) > 14 ? { nid: pick(r, h).id, boy: pick(r, ['Danny', 'Eli', 'Ray', 'Sam']), age: 9 + Math.floor(r() * 4) } : null; },
    options: [
      {
        id: 'feed', label: 'Feed him and say nothing', lean: 'mercy', costly: true,
        hint: () => 'A bag of food goes home with him. His father never hears how he got it.',
        chips: () => ['2 cases canned food'], problem: s => have(s, 'canned', 2),
        apply: (s, c) => { take(s, 'canned', 2); recordFavor(s, c.nid as string, 40); warm(s, c.nid, 6); humanity(s, 2); return [`${c.boy} ate standing up and took the bag without saying thanks. He ran.`]; },
      },
      {
        id: 'tell', label: 'Walk him home and tell his father', lean: 'hard',
        hint: () => 'It is theft. The father pays you back in work and shame, and the boy pays more.',
        apply: (s, c) => { warm(s, c.nid, -2); recordFavor(s, c.nid as string, -20); hist(s, c.nid, `Their boy was caught stealing from the family's pantry.`); return [`You heard the strap from the road. The father worked a day on your fence the next week and did not look up.`]; },
      },
      {
        id: 'hold', label: 'Keep him until the father pays', lean: 'hard', idle: false,
        hint: () => 'You get something real out of it. The family never forgets how.',
        apply: (s, c) => { recordFavor(s, c.nid as string, 120); warm(s, c.nid, -15); humanity(s, -5); hist(s, c.nid, `The family held their boy in the pantry until they paid.`); return [`The father came at dark with two chickens and a lamp. ${c.boy} would not look at you.`]; },
      },
    ],
  },
  {
    id: 'fever_family',
    title: () => 'Fever next door',
    text: (s, c) => `${cap(fam(s, c.nid))} are at the fence, ${c.n} of them, three with a fever and a cough. They ask for the barn and a stove. You have ${pluralize(stay(s), 'person')} under the roof, some of them old or small.`,
    ripe: (s, r) => { const h = homes(s).filter(n => n.members >= 3 && n.disposition > -20); return h.length && winter(s) ? { nid: pick(r, h).id, n: 3 + Math.floor(r() * 3) } : null; },
    options: [
      {
        id: 'barn', label: 'Put them in the barn, apart', lean: 'mercy', costly: true,
        hint: _s => `Your medic carries meals to the fence door. It can still reach the house.`,
        chips: () => ['4 cases canned food', '1 kit of dressings'], problem: s => have(s, 'canned', 4),
        odds: s => ({ p: 1 - Math.max(0.08, 0.28 - medic(s) * 0.02), good: 'nobody in the house catches it.', bad: 'someone in the house comes down with it.' }),
        apply: (s, c, r) => {
          take(s, 'canned', 4); take(s, 'meds', 0.3); recordFavor(s, c.nid as string, 120); warm(s, c.nid, 12); humanity(s, 4);
          const out = [`${cap(fam(s, c.nid))} went home on the ninth day. Nobody was buried.`];
          if (r() < Math.max(0.08, 0.28 - medic(s) * 0.02)) { const who = pick(r, s.people.filter(p => grownHome(s).includes(p) || p.kid)); if (who && startCase(s, who.id, 'flu', 35)) out.push(`${who.first} came down with it on the sixth day.`); }
          return out;
        },
      },
      {
        id: 'fence', label: 'Leave food and wood at the fence', lean: 'mercy', costly: false,
        hint: () => 'They shelter in their own place. You stay clear.',
        chips: () => ['3 cases canned food'], problem: s => have(s, 'canned', 3),
        odds: () => ({ p: 0.75, good: 'they all pull through.', bad: 'one of them does not make it.' }),
        apply: (s, c, r, out) => { take(s, 'canned', 3); warm(s, c.nid, 3); humanity(s, 1); if (r() < 0.25) { out.death = true; hist(s, c.nid, 'Lost one of the household to a winter fever.'); } return ['You left it at the gate post and called from the road.']; },
      },
      {
        id: 'no', label: 'Tell them no', lean: 'hard', idle: true,
        hint: () => 'Your house stays well. They go back to a cold house.',
        odds: () => ({ p: 0.65, good: 'they all pull through.', bad: 'one of them dies, and the road remembers who said no.' }),
        apply: (s, c, r, out) => { humanity(s, -5); warm(s, c.nid, -12); if (r() < 0.35) { out.death = true; hist(s, c.nid, `Lost one to a fever after the family would not let them shelter.`); chronicle(s, 'death', `A person of ${fam(s, c.nid)} died of a fever after we turned them from the barn.`); } return ['You shut the gate while the man was still talking.']; },
      },
    ],
  },
];
export const DILEMMAS: readonly Def[] = DEFS;
const defOf = (id: string): Def | undefined => DEFS.find(d => d.id === id);

// ── the view for the card ──
export interface DilemmaView { id: DilemmaId; title: string; text: string; options: Array<{ id: string; label: string; hint: string; chips: string[]; odds: string | null; why: string | null }> }
const inTen = (p: number) => `about ${Math.max(1, Math.min(9, Math.round(p * 10)))} in ten`;
export function dilemmaView(s: GameState): DilemmaView | null {
  const D = dilemmaOf(s)?.card, def = D && defOf(D.id);
  if (!D || !def) return null;
  return {
    id: D.id, title: def.title(s, D.ctx), text: def.text(s, D.ctx),
    options: def.options.map(o => {
      const od = o.odds?.(s, D.ctx);
      return { id: o.id, label: o.label, hint: o.hint(s, D.ctx), chips: o.chips?.(s, D.ctx) ?? [], why: o.problem?.(s, D.ctx) ?? null, odds: od ? `${inTen(od.p)}: ${od.good} Otherwise: ${od.bad}` : null };
    }),
  };
}

// ── answering ──
/** Answer the card on screen. Returns a reason it could not be taken (null: done). Each option's consequences apply once. */
export function answerDilemma(s: GameState, optionId: string): string | null {
  const D = dilemmaOf(s), card = D?.card, def = card && defOf(card.id);
  if (!D || !card || !def) return 'nothing to answer';
  const o = def.options.find(x => x.id === optionId);
  if (!o) return 'no such answer';
  const why = o.problem?.(s, card.ctx);
  if (why) return why;
  delete D.card;
  const day = dayIndex(s.clock.t);
  const r = mulberry32(s.seed * 7919 + day * 131 + hash(card.id) + hash(o.id));
  const out = { death: false };
  const lines = o.apply(s, card.ctx, r, out);
  D.taken.push([card.id, o.id, day]);
  const said = react(s, o.lean, { costly: !!o.costly, death: out.death, tag: card.id + o.id });
  for (const l of [...lines, ...said]) log(s, l);
  return null;
}

/** Apply a later consequence. */
function resolveLater(s: GameState, l: Later): void {
  const day = dayIndex(s.clock.t);
  switch (l.kind) {
    case 'thanks': { s.stock.canned += 3; log(s, `${cap(fam(s, l.nid))} left three cases of canned food on the porch with no note.`); break; }
    case 'spring': { s.stock.canned += 4; log(s, `${l.text}, who wintered in the barn, came back up the drive with a deer ham and four cases of canned food. He would not stay.`); break; }
    case 'scouts': { comeBack(s, 6, 40); log(s, 'A neighbor says he saw the man from the barn on the county road with five others and a truck.'); break; }
    case 'found_dead': { chronicle(s, 'death', 'A family of four was found dead of cold in a culvert on the county road.'); log(s, 'A neighbor found them in a culvert two miles down. All four.'); break; }
    case 'word': { for (const n of homes(s)) if (n.disposition > 10) n.disposition -= 6; log(s, 'Word got around the county that the family had dealt with the crew. People are quieter at the line.'); break; }
    case 'raider_warn': { s.gate.forewarned = true; s.gate.respect = Math.min(1, (s.gate.respect ?? 0) + 0.1); log(s, 'A man you did not recognize left a note under a rock at the gate: which road the next crew will take. No name on it. The handwriting was careful.'); break; }
    case 'raider_grudge': { comeBack(s, 4, 30); log(s, 'The man from the ditch was seen on the road with three others, looking at the wall.'); break; }
    case 'truck_crew': { comeBack(s, 5, 25); log(s, 'Two trucks idled at the end of the drive overnight.'); break; }
    case 'chit': { s.money += l.n ?? 0; log(s, `The county honored the chit: ${usd(l.n ?? 0)}.`); break; }
    case 'orphan_word': { chronicle(s, 'death', 'A trucker said he found a girl on the road by the crossing. Too late.'); log(s, 'A trucker at the crossing says he found a girl on the road. He did not say her name. You know.'); break; }
    case 'guard_again': {
      const [kind, id] = String(l.text).split(':');
      const lost = take(s, 'canned', 3);
      if (kind === 'guard') dismissGuard(s, id); else { const n = s.personState.find(x => x.id === id)?.needs; if (n) { n.died = day; n.left = true; } }
      log(s, `He took ${pluralize(lost, 'case')} of canned food in the night and did not come back.`); break;
    }
  }
}

// ── the daily step ──
/** Called once a day from the gate step. Standard difficulty only; nothing is written for the others. */
export function dilemmaDay(s: GameState): string[] {
  if ((s.disaster.difficulty ?? 'standard') !== 'standard') return [];
  const D = dilemmaOf(s), day = dayIndex(s.clock.t);
  if (D?.card) {
    if (s.clock.t - D.card.since >= CARD_DAYS) { const def = defOf(D.card.id)!; const idle = def.options.find(o => o.idle) ?? def.options[def.options.length - 1]; if (answerDilemma(s, idle.id)) delete D.card; }
    return [];
  }
  if (D?.later.length) {
    const due = D.later.filter(l => l.day <= day);
    if (due.length) { D.later = D.later.filter(l => l.day > day); for (const l of due) resolveLater(s, l); }
  }
  if (!s.disaster.kind || s.clock.t < s.disaster.hitAt + START_AFTER_HIT) return [];
  const g = s.gate;
  if (g.pending || g.incoming || g.card || g.aftermath || (s.ending && !s.ending.continued) || nobodyHome(s) || feltCardPending(s) || !quietNow(s)) return [];
  if (s.disaster.phase === 'impact') return [];
  if (D && day - D.last < GAP_DAYS) return [];
  const year = String(calendarOf(s.clock).year);
  if ((D?.years[year] ?? 0) >= PER_YEAR) return [];
  const roll = mulberry32(s.seed * 8123 + day * 17);
  if (roll() > CHANCE) return [];
  const ok: Array<{ def: Def; ctx: Ctx }> = [];
  for (const def of DEFS) {
    if (day - (D?.seen[def.id] ?? -999) < SAME_DAYS) continue;
    const ctx = def.ripe(s, mulberry32(s.seed * 5237 + day * 11 + hash(def.id)));
    if (ctx) ok.push({ def, ctx });
  }
  if (!ok.length) return [];
  const c = ok[Math.floor(roll() * ok.length)];
  const M = ensure(s);
  M.last = day; M.seen[c.def.id] = day; M.years[year] = (M.years[year] ?? 0) + 1;
  M.card = { id: c.def.id, ctx: c.ctx, since: s.clock.t };
  return [];
}

/** Put a card up now if its stakes are real (QA frames and tests); returns whether it came up. */
export function raiseDilemma(s: GameState, id: DilemmaId): boolean {
  const def = defOf(id);
  const ctx = def?.ripe(s, mulberry32(s.seed * 5237 + dayIndex(s.clock.t) * 11 + hash(id)));
  if (!def || !ctx) return false;
  const M = ensure(s);
  M.card = { id, ctx, since: s.clock.t };
  return true;
}
