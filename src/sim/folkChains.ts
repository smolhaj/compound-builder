/**
 * Neighbor and stranger event chains (docs/depth/events.md). Twelve chains, 27 cards, on top of the county-road table in
 * sim/seasonalEncounters.ts: drifters, a family camped at the lane, a sick traveler, the county fair, a church supper, a barn fire, a line and
 * water dispute, a lost child, a harvest crew for hire, a lay preacher, an itinerant doctor, an estate auction.
 *
 * Each card is data: the words, and for each answer an `Fx` (what it takes, what it gives, who remembers it). The button text is built from
 * the same `Fx` that applies it, so the cost on the card is the cost paid. Pure, seeded (`mulberry32` of seed, day, card and answer), applied
 * once at resolve. Standard difficulty only: these kinds join the roll table and the chain queue only on Standard, so Cozy and Hardcore draw
 * the same numbers as before. A powered dome stops theft and contagion from outside.
 */
import { mulberry32 } from './rng';
import { dayIndex, type GameState } from './state';
import type { Encounter, Outcome, Stance } from './encounters';
import type { RegionId } from './regions';
import { MATERIALS, type MaterialId, type Stock } from './materials';
import type { SeasonalCard, SeasonalId, ChainEntry } from './seasonalEncounters';
import { domeImmune } from './domeShelter';
import { recordFavor } from './neighborLedger';
import { familyLabel, pluralSurname, materialCount } from './words';
import { addWork, blockedReason, isFinished } from './construction';
import { startCase } from './medical';
import { leaveRumor } from './seasonalEncounters';
import { ownBarn } from './barnWords';

export type FolkId =
  | 'drifters_ask' | 'drifters_week' | 'drifters_season'
  | 'camp_ask' | 'camp_after'
  | 'sick_ask' | 'sick_after'
  | 'fair_notice' | 'fair_after' | 'fair_gossip'
  | 'supper_invite' | 'supper_wood'
  | 'barnfire_seen' | 'barnfire_after' | 'barnfire_thanks'
  | 'water_claim' | 'water_second'
  | 'child_lost' | 'child_after'
  | 'crew_offer' | 'crew_return'
  | 'preacher_ask' | 'preacher_back'
  | 'doctor_ask' | 'doctor_back'
  | 'auction_notice' | 'auction_after';

// ── the data shapes ─────────────────────────────────────────────────────

export interface ChainSpec { id: FolkId; min: number; max: number; mood?: 'good' | 'bad' }
/** What an answer does. Every field is stated on the button. */
export interface Fx {
  take?: Partial<Stock>; give?: Partial<Stock>;
  /** Dollars: negative pays, positive is taken in. */
  money?: number;
  /** Humanity at the gate (how the family treats people). */
  hum?: number;
  /** The card's neighbor: disposition, and what they owe or are owed (ledger dollars). */
  nd?: number; fav?: number;
  /** Every neighbor at home: disposition (word goes around). */
  all?: number;
  /** Everyone alive: morale. */
  morale?: number;
  /** Person-hours of labor, on the next building that can be worked, else the garden (1 fresh per 6 hours). */
  work?: number;
  /** A word a stranger leaves: who says it, the chance it is true. */
  rumor?: [string, number];
  /** Chance one adult catches the flu; chance of a strain. */
  sick?: number; hurt?: number;
  /** Stolen goods (Standard only, never under a powered dome). */
  lost?: Partial<Stock>;
  /** Treatment of wounds and illness already on the place. */
  treat?: { by: number; who: 'all' | 'worst' };
  chain?: ChainSpec;
  /** Words for what the numbers do not say (a chance, a risk); shown on the button only. */
  note?: string;
}
interface Branch { fx: Fx; title: string; text: string; tone: Outcome['tone']; lines?: string[] }
export interface FolkOpt extends Branch {
  name: string;
  /** Words for what the money and stock do not say (a chance, a risk). */
  note?: string;
  /** A better turn that comes with chance `p` (plus `talk` per point of your best talker). The answer's own `fx` is the plain turn. */
  better?: Branch & { p: number; talk?: number };
}
interface FolkCardDef { title: string; dossier: string[]; size: number; kicker: string; foot?: boolean; opts: FolkOpt[] }
interface Ctx { who: string; nid?: string; nb: string; mood: 'good' | 'bad'; region: RegionId; r: () => number }
interface FolkDef {
  /** A rolled kind: the calendar window, the weight, the regions that see more or less of it, and whether a neighbor must be home. */
  roll?: { days: [number, number]; w: number; regions?: Partial<Record<RegionId, number>>; neighbor?: boolean };
  make: (c: Ctx) => FolkCardDef;
  /** Where a stranger's name comes from at the first beat (default: a man's first name). */
  names?: 'women' | 'surnames';
}

// ── small helpers ───────────────────────────────────────────────────────

const poss = (n: string) => (/s$/.test(n) ? `${n}'` : `${n}'s`);
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)];
const goods = (what: Partial<Stock>): string => (Object.entries(what) as Array<[MaterialId, number]>).filter(([, n]) => n > 0).map(([k, n]) => materialCount(k, n, MATERIALS[k].name)).join(', ');
const has = (s: GameState, what: Partial<Stock>): boolean => (Object.entries(what) as Array<[keyof Stock, number]>).every(([k, n]) => s.stock[k] >= n);
const homeNb = (s: GameState) => s.neighbors.filter(n => n.status === 'home' && n.members > 0);
const alive = (s: GameState): number[] => s.personState.map((_p, i) => i).filter(i => s.personState[i].needs.died == null && !s.personState[i].needs.taken && !s.personState[i].needs.left);
const talker = (s: GameState): number => Math.max(0, ...alive(s).filter(i => !s.people[i].kid).map(i => s.people[i].skills.negotiator ?? 0));
const inRange = (doy: number, [a, b]: [number, number]) => (doy >= a && doy <= b) || (b > 365 && doy + 365 <= b);
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const MEN = ['Dale', 'Ray', 'Walt', 'Curtis', 'Hank', 'Lonnie', 'Marcus', 'Tom', 'Gil'] as const;
const WOMEN = ['Donna', 'Rhonda', 'Carol', 'Lena', 'Maribel', 'Joan', 'Ruth'] as const;
const BOYS = ['Cody', 'Eli', 'Tyler', 'Jesse', 'Marco', 'Dewey'] as const;
const SURNAMES = ['Pruitt', 'Salazar', 'Okafor', 'Lindqvist', 'Tran', 'Whitaker', 'Moreau'] as const;

/** The cost line on the button, from the effect itself. */
export function costText(o: FolkOpt): string {
  const f = o.fx, costs: string[] = [], gets: string[] = [];
  if (f.take) costs.push(goods(f.take));
  if ((f.money ?? 0) < 0) costs.push(`$${-(f.money ?? 0)}`);
  if (f.give) gets.push(goods(f.give));
  if ((f.money ?? 0) > 0) gets.push(`$${f.money}`);
  if (f.work) gets.push(`about ${f.work} hours of work`);
  const lost = f.lost ? ` Lost either way: ${goods(f.lost)}.` : '';
  const t = `Costs ${costs.filter(Boolean).join(', ') || 'nothing'}.${gets.filter(Boolean).length ? ` Gets ${gets.filter(Boolean).join(', ')}.` : ''}${lost}`;
  return o.note ? `${t} ${o.note}` : t;
}

const opt = (name: string, fx: Fx, title: string, text: string, tone: Outcome['tone'], more: Partial<Pick<FolkOpt, 'note' | 'better' | 'lines'>> = {}): FolkOpt => {
  const { note, ...rest } = fx;
  return { name, fx: rest, title, text, tone, ...(note ? { note } : {}), ...more };
};
const best = (p: number, talk: number, fx: Fx, title: string, text: string, tone: Outcome['tone'], lines?: string[]): FolkOpt['better'] => ({ p, talk, fx, title, text, tone, ...(lines ? { lines } : {}) });

// ── the cards ───────────────────────────────────────────────────────────

const DEFS: Record<FolkId, FolkDef> = {
  // 1. drifters --------------------------------------------------------
  drifters_ask: {
    roll: { days: [80, 320], w: 1, regions: { rust_belt: 1.3, desert: 0.7, north_woods: 0.7 } },
    make: ({ who, r }) => {
      const woman = pick(r, WOMEN), boy = pick(r, BOYS);
      return {
        title: 'Three people asking for work', kicker: 'Work for food', foot: true, size: 3,
        dossier: [`A man, a woman and a boy of about twelve, two trash bags and a dog on a rope. The man says his name is ${who}, the woman is ${woman}, the boy is ${boy}. He says they will split wood or mend fence for food and a dry place. He says it before you ask.`, 'The boy is watching your chickens. The woman is watching the man.'],
        opts: [
          opt('A week on trial, board and a share', { take: { canned: 6 }, give: { fresh: 4 }, work: 30, hum: 2, chain: { id: 'drifters_week', min: 7, max: 9, mood: 'good' } }, 'A week of work', `${who} splits wood from first light and ${woman} takes over the wash. By Friday the fence on the north line has new wire. The boy has named one of the hens.`, 'good'),
          opt('Supper and the barn, one night', { take: { canned: 2 }, give: { firewood: 2 }, hum: 1 }, 'A night in the barn', `They eat on the tailgate and sleep in the hay. At dawn there is a pile of kindling by the kitchen door and the barn is swept.`, 'good'),
          opt('Food at the gate, nothing more', { take: { canned: 1 }, hum: 0, rumor: [who, 0.6] }, 'Food at the gate', `${who} says thanks twice and takes the bag. Down the lane he tells you what he has seen on the road.`, 'mixed'),
          opt('Send them on', { hum: -3, chain: { id: 'drifters_week', min: 12, max: 30, mood: 'bad' } }, 'Sent on', `${who} nods like he expected it. The boy looks back at the hens until the road bends.`, 'bad'),
        ],
      };
    },
  },
  drifters_week: {
    make: ({ who, mood }) => mood === 'good' ? {
      title: `${who} at the porch`, kicker: 'End of the week', size: 3, foot: false,
      dossier: [`${who} stands at the bottom step with his hat in his hand. The north fence is tight and the woodpile is up to the eaves.`, 'He asks if you would keep them through the harvest. Board, and a share at the end, whatever you think is fair.'],
      opts: [
        opt('Keep them through the season', { take: { canned: 5 }, give: { fresh: 6 }, work: 40, hum: 2, chain: { id: 'drifters_season', min: 40, max: 70, mood: 'good' } }, 'They stay on', `${who} sets up in the tack room with the boy. He asks what needs doing and then does it. He says little about where they came from.`, 'good'),
        opt('Pay him for the week and shake hands', { money: -40, hum: 2, all: 1, rumor: [who, 0.7] }, 'Paid and gone', `He counts the bills twice and puts them in his boot. By the end of the month two neighbors say a man named ${who} mentioned your place.`, 'good'),
        opt('Tell him no, they go in the morning', { hum: -1 }, 'Not this time', `He says that is fair. They are out of the barn before the rooster.`, 'mixed'),
      ],
    } : {
      title: 'The shed lock is cut', kicker: 'Something missing', size: 1,
      dossier: ['The padlock on the tool shed is on the ground with the hasp bent. A come-along, a coil of fence wire and a box of nails are gone.', 'There is a dog rope tied to the post by the lane. Small footprints, and larger ones, headed for the county road.'],
      opts: [
        opt('Go after them in the truck', { take: { fuel: 1 }, lost: { hardware: 2 }, hum: -1, note: 'A good chance you find them by the bridge and get it back.' }, 'Not found', `You drive the county road to the bridge and back. Nobody. The dog rope is still on the post when you get home.`, 'bad',
          { better: best(0.45, 0.06, { take: { fuel: 1 }, hum: 0 }, 'Caught up at the bridge', `They are sitting on the guardrail with the bag between them. The man hands it over and does not argue. The boy will not look at you.`, 'mixed') }),
        opt('Call it in to the sheriff', { lost: { hardware: 2 }, hum: 0 }, 'A report is taken', `The deputy writes it down and says the county has had four of these since June. He does not say he will come out.`, 'mixed'),
        opt('Let it go', { lost: { hardware: 2 }, hum: 1 }, 'Let go', `You buy a new lock at the feed store and say nothing about it at supper.`, 'mixed'),
      ],
    },
  },
  drifters_season: {
    make: ({ who }) => ({
      title: `${who} asks about the winter`, kicker: 'When the crop is in', size: 3,
      dossier: [`The crop is in and the rows are turned under. ${who} stands on the porch with the boy and says they have not got a place for the cold months.`, 'There is a loft over the shop with a stovepipe through it. He knows it is there; he put the new boards in.'],
      opts: [
        opt('Winter them in the loft', { take: { canned: 8, firewood: 4 }, work: 30, morale: 3, hum: 4 }, 'A winter under your roof', `The stovepipe ticks all night. ${who} does the early chores before anyone is up, and the boy is at your table most evenings doing sums on the back of a feed bag.`, 'good'),
        opt('A month of food and a letter for the next place', { take: { canned: 4 }, hum: 2, all: 1 }, 'A letter and a sack', `You write what he did on the back of a feed-store receipt and sign it. He folds it into his shirt pocket like it is money.`, 'good'),
        opt('Wish them luck', {}, 'Wished well', `He shakes your hand. By Thursday the loft is empty and the broom is back on its nail.`, 'mixed'),
      ],
    }),
  },

  // 2. a family camped at the lane ---------------------------------------
  camp_ask: {
    names: 'surnames',
    roll: { days: [90, 320], w: 0.8, regions: { desert: 0.6, rust_belt: 1.2 } },
    make: ({ who }) => {
      const name = `the ${pluralSurname(who)}`;
      return {
        title: 'A car at the end of the lane', kicker: 'Looking for a place to park', size: 6,
        dossier: [`A sedan with a roof rack and six people in and around it. ${cap(name)} say they are waiting on word from relatives two counties over and have nowhere to wait. The mother asks if they can park on the back corner for a few days.`, 'They have a camp stove and a cooler. Nobody is asking for money.'],
        opts: [
          opt('Let them park by the pond', { take: { canned: 3 }, work: 12, hum: 2, chain: { id: 'camp_after', min: 20, max: 35, mood: 'good' } }, 'A corner of the back forty', `They haul water from the pond and stack the downed limbs by the road. Two evenings the mother sits on your fence and talks to whoever comes out.`, 'good'),
          opt('A night, a hot meal and directions', { take: { canned: 3, firewood: 1 }, hum: 1, rumor: ['The father', 0.6] }, 'A night and a map', `You draw the county roads on a paper bag and mark the bridge that is out. They leave before it is light.`, 'mixed'),
          opt('A tank of gas and water, then move on', { take: { fuel: 1, canned: 1 }, hum: 0 }, 'Gas and water', `The father pours it in with a funnel cut from a milk jug. Nobody says much.`, 'mixed'),
          opt('No, the lane is private', { hum: -3, chain: { id: 'camp_after', min: 8, max: 20, mood: 'bad' } }, 'The lane stays closed', `They back the car out slowly. The youngest looks at you through the rear window the whole way.`, 'bad'),
        ],
      };
    },
  },
  camp_after: {
    make: ({ mood, nb, nid }) => mood === 'good' ? {
      title: 'The father is back with a trailer', kicker: 'Settling up', size: 6,
      dossier: ['A pickup you do not know, a borrowed trailer, the same man from the pond. Work came through at a sawmill forty miles north and they are leaving today.', 'He cannot pay cash. He has a case of peaches his sister put up, and he asks about fuel for the trailer.'],
      opts: [
        opt('Fuel for the road, peaches in trade', { take: { fuel: 2 }, give: { canned: 12 }, hum: 2 }, 'Peaches for fuel', `He sets the case on the porch and counts the jars out loud to be sure of them. His wife waves from the cab.`, 'good'),
        opt('Fuel, and tell him to keep the peaches', { take: { fuel: 2 }, hum: 4, all: 1 }, 'Fuel, no charge', `He holds out the case anyway, and you push it back. He says he will tell people. By spring you have heard it from a neighbor.`, 'good'),
        opt('Wave them off', {}, 'A wave from the porch', 'They go. The grass is flat where the car was, and then it is not.', 'mixed'),
      ],
    } : {
      title: `${cap(nb)} are at the gate about the camp`, kicker: 'A complaint', nid, size: 3,
      dossier: [`${cap(nb)} say the family you turned away have been living at their pond for a week. One of the boys got into their henhouse.`, 'They are not angry yet. They want to know what you are going to do about it.'],
      opts: [
        opt('Go down with food and move them along', { take: { canned: 4 }, nd: 4, fav: 30, hum: 1 }, 'Moved along, with a meal', `You and the neighbor walk down together. The father packs without a word. You hand the bag through the window.`, 'good'),
        opt('Pay for the hens', { money: -25, nd: 6, fav: 40 }, 'Paid for the hens', `They say it is not the money. They take it anyway, and the hen they could not find turns up the next day.`, 'good'),
        opt('Say it is none of your doing', { nd: -3 }, 'None of your doing', `They look at each other. It is true and it does not help.`, 'bad'),
      ],
    },
  },

  // 3. a sick traveler ----------------------------------------------------
  sick_ask: {
    names: 'women',
    roll: { days: [270, 424], w: 1 },
    make: ({ who, r }) => {
      const place = pick(r, ['Dunmore', 'Fallon', 'the next county', 'her sister in town']);
      return {
        title: `${who} on the shoulder, coughing`, kicker: 'A fever on the road', foot: true, size: 1,
        dossier: [`A woman in a canvas coat on the shoulder of the county road, a day pack at her feet. She is coughing hard enough to bend over, and you can see the fever in her face from the gate. She says her name is ${who}, that she is walking to ${place}, and that she has not eaten in two days.`, 'She asks for water and a place out of the wind. She does not ask to come in.'],
        opts: [
          opt('The barn, soup and meds, kept apart', { take: { meds: 1, canned: 2, firewood: 2 }, sick: 0.1, hum: 4, chain: { id: 'sick_after', min: 8, max: 14, mood: 'good' }, note: 'A small chance someone in the house catches it.' }, 'A bed in the barn', `You leave the soup at the door and keep the family out. She sleeps for most of two days. On the third she is sitting up.`, 'good'),
          opt('Bring her into the house', { take: { canned: 2, firewood: 1 }, sick: 0.5, hum: 5, chain: { id: 'sick_after', min: 8, max: 14, mood: 'good' }, note: 'A real chance someone in the house catches it.' }, 'A bed by the stove', `She takes the couch and your sister-in-law sits with her. Nobody argues. By morning the house smells of onions and vinegar.`, 'good'),
          opt('Water and food at the fence, six feet back', { take: { canned: 2 }, hum: 1 }, 'Food at the fence', `You set the bag on a fence post and step back. She takes it and says thank you through her sleeve.`, 'mixed'),
          opt('Send her on', { hum: -3, chain: { id: 'sick_after', min: 6, max: 14, mood: 'bad' } }, 'Sent on', `She says she understands. You watch her go as far as the bend, stopping twice to cough.`, 'bad'),
        ],
      };
    },
  },
  sick_after: {
    make: ({ who, mood, nb, nid }) => mood === 'good' ? {
      title: `${who} walks up the lane`, kicker: 'On her feet', foot: true, size: 1,
      dossier: [`${who} is thin and walking under her own power, with her pack on both shoulders. She says she owes you more than she has, and that she can work three days.`, 'She still has her sister to find. She says she will not be long.'],
      opts: [
        opt('Three days of work, then a ride to the bridge', { take: { fuel: 1 }, work: 20, hum: 2, rumor: [who, 0.65] }, 'Three days, then the bridge', `She weeds, sorts jars and mends seed sacks. At the bridge she gets out and walks the last stretch with her hand up, the way you do for someone you will not see again.`, 'good'),
        opt('Ask her to stay until the thaw', { take: { canned: 4 }, work: 40, morale: 2, hum: 3 }, 'She stays on', `She takes the cot in the pantry and does the kitchen. By the third week she is giving orders.`, 'good'),
        opt('A bag of food and let her go', { take: { canned: 2 }, hum: 1 }, 'A bag for the road', `She says she will write. She does not, but you did not expect it.`, 'mixed'),
        opt('Wish her well', {}, 'Wished well', 'She nods once and shoulders the pack. You do not see which way she turns at the road.', 'mixed'),
      ],
    } : {
      title: 'A death down the road', kicker: 'Word from the mail carrier', nid, size: 1,
      dossier: [`The mail carrier says a woman died in ${poss(nb)} barn three nights after she left your place. They found her in the hay. She had not eaten.`, `${cap(nb)} are burying her on their land, and they are short a few boards for the box.`],
      opts: [
        opt('Take boards and help bury her', { take: { lumber: 2, hardware: 1 }, nd: 5, fav: 40, hum: 3 }, 'A grave on the hill', `Four of you carry her up. Nobody knows her last name. ${cap(nb)} say the words and you stand with your hats off.`, 'mixed'),
        opt('Send the boards and stay home', { take: { lumber: 2 }, nd: 2, hum: 1 }, 'Boards only', `You drop them at the end of their lane. A hand lifts from the porch, and that is all.`, 'mixed'),
        opt('Say nothing', { hum: -2 }, 'Silence', `The carrier looks at you a moment longer than he needs to, and then he drives on.`, 'bad'),
      ],
    },
  },

  // 4. the county fair ----------------------------------------------------
  // (the fair is a planned day of its own now, sim/countyFair.ts: this card is never rolled again and stays only so a save with one at the gate can answer it; the two
  // cards after it are queued by the fair, `queueFolk`)
  fair_notice: {
    make: () => ({
      title: 'A flyer from the feed store', kicker: 'The county fair', size: 8,
      dossier: ['A xeroxed page on the feed-store board: the county fair at the grange hall, Saturday and Sunday. Pie auction, horse pull, a trade lot behind the hall, a table for canning entries.', 'Somebody has written in pencil at the bottom: "Bring what you have. People are buying."'],
      opts: [
        opt('Bring the family and a table of goods', { take: { fresh: 8, canned: 4 }, money: 110, morale: 6, rumor: ['A man at the next table', 0.6], chain: { id: 'fair_after', min: 12, max: 25, mood: 'good' } }, 'A table at the fair', `You sell out of tomatoes by noon and a woman buys the last four jars for her mother. In the afternoon the kids watch the horse pull from the fence.`, 'good'),
        opt('Send two with a jar for the contest', { take: { canned: 2 }, money: -5, morale: 2, note: 'A chance at a ribbon.' }, 'Just the jar', `They bring home a pie tin and the news of who beat whom.`, 'mixed',
          { better: best(0.4, 0, { take: { canned: 2 }, money: -5, morale: 3, all: 1, hum: 1, chain: { id: 'fair_gossip', min: 20, max: 40, mood: 'good' } }, 'A blue ribbon', `The judge tastes it twice and writes something down. It is pinned to the board by the door where everyone sees it.`, 'good') }),
        opt('Go for the trade lot only', { take: { firewood: 3 }, give: { hardware: 2 }, morale: 1 }, 'The trade lot', `A man with a trunk of salvaged hinges and bolts takes three face cords and calls it even. You do not stay for the music.`, 'mixed'),
        opt('Stay home', { morale: -1 }, 'Not this year', `Somebody from the road says it was a good one.`, 'mixed'),
      ],
    }),
  },
  fair_after: {
    make: ({ r }) => ({
      title: 'People remember the table', kicker: 'A standing order', size: 3,
      dossier: [`At the feed store a woman stops you to say your jars were the best she had that week. ${pick(r, ['A man from the church', 'The woman who runs the diner', 'A retired schoolteacher'])} wants to buy in bulk before the weather turns.`, 'There is also a boy, about fifteen, whose father says he needs something to do this winter.'],
      opts: [
        opt('Fill the order', { take: { canned: 6 }, money: 80, all: 1 }, 'The order is filled', 'You carry six cases to the car and she pays in small bills. She says she will tell her sister.', 'good'),
        opt('Take the boy on for winter chores, meals only', { take: { canned: 3 }, work: 20, hum: 1 }, 'The boy comes Saturdays', 'He is early the first morning and stays until dark. He asks a lot of questions about the goats.', 'good'),
        opt('Say you will think about it', {}, 'Left open', 'She nods and writes your number on her hand.', 'mixed'),
      ],
    }),
  },
  fair_gossip: {
    make: () => ({
      title: 'Talk after the ribbon', kicker: 'What got said', size: 4,
      dossier: ['Two people in a row have mentioned you at church: you came out of the hard months with a full cellar, they say, and a pantry that does not run out. It has not been said unkindly.', 'Word like that goes in more than one direction.'],
      opts: [
        opt('Let it ride', {}, 'Left alone', 'You say nothing. By the end of the month somebody else is the subject.', 'mixed'),
        opt('Put a few jars in the church pantry to turn the talk', { take: { canned: 5 }, all: 3, hum: 2 }, 'A shelf at the church', 'The minister writes your name in the book and does not announce it. It goes round anyway, as a kindness and not as a boast.', 'good'),
        opt('Let it be said you are barely getting by', { hum: -2, all: -1 }, 'Playing poor', 'It works for about a month. The neighbors who had said hello at the feed store look at you a little differently after.', 'mixed'),
      ],
    }),
  },

  // 5. the church supper ---------------------------------------------------
  supper_invite: {
    roll: { days: [300, 424], w: 1, neighbor: true, regions: { appalachia: 1.3, ozarks: 1.3, upper_midwest: 1.2, desert: 0.5 } },
    make: ({ nb, nid }) => ({
      title: `${cap(nb)} are saving you a seat`, kicker: 'The bean supper', nid, size: 5,
      dossier: [`${cap(nb)} are at the gate with a bundle of folded chairs. The church basement is doing its bean supper Saturday: everybody brings a dish, the minister reads out who is sick and who needs wood.`, 'They say the place has been quiet since the leaves came down, and it would do the family good to be seen.'],
      opts: [
        opt('Take the whole family and a big pot', { take: { canned: 4 }, morale: 6, all: 2, nd: 4, fav: 20, rumor: ['A woman from the church', 0.6], chain: { id: 'supper_wood', min: 30, max: 60, mood: 'good' } }, 'A long table in the basement', `Sixty people and one pot of ham and beans that has been going since Tuesday. Your youngest wins a cakewalk. You hear three things about the county road before the pie.`, 'good'),
        opt('One adult, a dish, back by dark', { take: { canned: 1 }, morale: 2, nd: 2 }, 'A dish and a handshake', 'You eat standing up and talk to the minister about the roof. You are home before the stove needs feeding.', 'good'),
        opt('Send regrets and ten dollars', { money: -10, nd: 0 }, 'Regrets', `${cap(nb)} say they will tell the minister.`, 'mixed'),
        opt('Stay home', { nd: -2 }, 'A chair stays empty', `${cap(nb)} do not ask twice.`, 'bad'),
      ],
    }),
  },
  supper_wood: {
    make: () => ({
      title: 'The minister at the gate', kicker: 'The wood pantry', size: 1,
      dossier: ['The minister stands at the gate with his hat in both hands. The wood pantry for widows and shut-ins is down to a few splits and the cold is coming.', 'He is asking each house for a face cord, or what it can spare.'],
      opts: [
        opt('A cord to the pantry', { take: { firewood: 6 }, hum: 3, all: 2 }, 'A full cord', 'He thanks you and does not stay long. A week later a widow you have never met leaves a loaf of bread at your gate.', 'good'),
        opt('Two armloads', { take: { firewood: 2 }, hum: 1, all: 1 }, 'Two armloads', 'He says that will do, and means it, mostly.', 'mixed'),
        opt('Nothing to spare', { hum: -1, all: -1 }, 'Not this year', 'He nods and puts his hat back on. It gets around the church.', 'mixed'),
      ],
    }),
  },

  // 6. a barn fire -----------------------------------------------------------
  barnfire_seen: {
    roll: { days: [170, 330], w: 0.8, neighbor: true, regions: { plains: 1.3, upper_midwest: 1.3, new_england: 1.2, desert: 0.4 } },
    make: ({ nb, nid }) => ({
      title: `Smoke over ${poss(nb)} hill`, kicker: 'A barn on fire', nid, size: 4,
      dossier: [`Black smoke from the foot of the ridge, where ${poss(nb)} barn stands. A truck is coming down their drive with the horn going. The hay is in.`, 'From the porch you can see men with buckets. The wind is toward their house.'],
      opts: [
        opt('Run over with every bucket and the truck', { take: { fuel: 1 }, nd: 10, fav: 120, hum: 3, hurt: 0.1, chain: { id: 'barnfire_after', min: 14, max: 30, mood: 'good' }, note: 'A small chance someone gets burned.' }, 'The line of buckets', `Eleven people in a line from the stock tank to the door. The barn goes, but the house and the machine shed do not.`, 'good'),
        opt('Send two with the water tank and stay home', { take: { fuel: 1 }, nd: 5, fav: 50, chain: { id: 'barnfire_after', min: 14, max: 30, mood: 'good' } }, 'Water by truck', `The tank holds three hundred gallons. They put it on the shed roof and hold the fire off the house.`, 'good'),
        opt('Call the volunteer fire department', { nd: 1, chain: { id: 'barnfire_after', min: 14, max: 30, mood: 'good' } }, 'The call goes out', `They are twenty-five minutes out. The barn is gone before the truck turns in.`, 'mixed'),
        opt('Watch from the ridge and wet your own fence line', { nd: -8, chain: { id: 'barnfire_after', min: 14, max: 30, mood: 'bad' } }, 'You stay put', `It is a reasonable thing to do. You watch the roof go in. You do not go over.`, 'bad'),
      ],
    }),
  },
  barnfire_after: {
    make: ({ mood, nb, nid }) => mood === 'good' ? {
      title: `${cap(nb)} are raising a frame`, kicker: 'A barn raising', nid, size: 8,
      dossier: [`The hay is gone, a cow and her calf with it. ${cap(nb)} have a roof frame cut and a Saturday set for the raising, and they are short of lumber and hands.`, 'They have not asked you. The word came by way of the minister.'],
      opts: [
        opt('Lumber and two people for the raising', { take: { lumber: 4, hardware: 1 }, nd: 8, fav: 100, morale: 2, chain: { id: 'barnfire_thanks', min: 60, max: 120, mood: 'good' } }, 'A frame goes up', `By dark the rafters are on and a woman on the ridge beam is waving her hat. Somebody has brought a tub of fried chicken.`, 'good'),
        opt('Two people for the day, no lumber', { nd: 4, fav: 40, chain: { id: 'barnfire_thanks', min: 60, max: 120, mood: 'good' } }, 'Hands for the day', 'You swing a hammer for ten hours. Nobody says your lumber is missing.', 'good'),
        opt('Lend the truck and a day of fuel', { take: { fuel: 2 }, nd: 3, fav: 30 }, 'The truck for a day', 'It hauls timber from the mill and returns with mud to the doors.', 'mixed'),
        opt('Stay out of it', { nd: -3 }, 'Not you', 'They get it done without you. The chicken is good, you hear.', 'bad'),
      ],
    } : {
      title: `${cap(nb)} have not forgotten`, kicker: 'A grudge', nid, size: 4,
      dossier: [`${cap(nb)} are at the gate. They are civil. They say they were two buckets short on the line the day the barn went and they know where everybody stood.`, 'They came for the ladder you borrowed in March.'],
      opts: [
        opt('Apologize and bring lumber for the frame', { take: { lumber: 3 }, nd: 6, fav: 20, hum: 1 }, 'Lumber at their gate', `The man looks at the boards a while. Then he takes the ladder, and the boards, and says thanks the way you say it to somebody who owes you.`, 'good'),
        opt('Say you had the place to guard', { nd: -2 }, 'Had a place to guard', 'He says that is how he figured. The ladder goes in his truck.', 'bad'),
        opt('Return the ladder and say nothing more', { nd: 1 }, 'The ladder is returned', 'He leans it in the truck bed. The talk does not go anywhere else.', 'mixed'),
      ],
    },
  },
  barnfire_thanks: {
    make: ({ nb, nid }) => ({
      title: `${cap(nb)} come with a steer`, kicker: 'Thanks', nid, size: 3,
      dossier: [`${cap(nb)} have a half-grown steer in the trailer, already dressed. They say the barn stands because of the week you spent on it.`, 'The wife says it is not payment. She says it is what a person does.'],
      opts: [
        opt('Take it, with thanks', { give: { fresh: 16 }, nd: 3, fav: -40 }, 'A steer for the freezer', 'You split it three ways in the yard and the kids learn the names of the cuts.', 'good'),
        opt('Take half, tell them to keep the rest', { give: { fresh: 8 }, nd: 6, fav: 20 }, 'Half, and a handshake', 'He says you are stubborn. She says you are right.', 'good'),
        opt('Turn it down', { nd: 8, fav: 60 }, 'Not for this', 'They look at each other. By the end of the year they have told half the county.', 'good'),
      ],
    }),
  },

  // 7. a line and water dispute ----------------------------------------------
  water_claim: {
    roll: { days: [150, 265], w: 0.9, neighbor: true, regions: { desert: 1.3, mountain_west: 1.2, hill_country: 1.2, pnw: 0.6 } },
    make: ({ nb, nid }) => ({
      title: `${cap(nb)} with a survey map`, kicker: 'The line and the ditch', nid, size: 2,
      dossier: [`${cap(nb)} are at the gate with a hand-drawn survey map and a posthole digger. They say the fence line is eight feet east of where it should be, and that the culvert you set last spring has backed water up into their pasture.`, 'They say it politely. The man says "that goddamn ditch" once and apologizes to his wife.'],
      opts: [
        opt('Walk the line together and talk it through', { nd: -2, chain: { id: 'water_second', min: 12, max: 25, mood: 'bad' }, note: 'It depends on how well you talk.' }, 'No agreement', 'You stand at the fence for an hour. By the end you are both repeating what you said at the start.', 'bad',
          { better: best(0.5, 0.06, { nd: 5, fav: 30, chain: { id: 'water_second', min: 12, max: 25, mood: 'good' } }, 'A handshake at the fence', 'You move the stakes four feet and agree to clear the ditch twice a year. He says his grandfather would have wanted it in writing, and he puts out his hand anyway.', 'good') }),
        opt('Pay for a surveyor and abide by it', { money: -120, nd: 6, chain: { id: 'water_second', min: 12, max: 25, mood: 'good' } }, 'A surveyor settles it', 'The surveyor drives stakes on a Tuesday and the line is six feet off, both ways. Nobody argues with a stake.', 'good'),
        opt('Move the fence and clear the ditch yourself', { take: { lumber: 2, hardware: 1 }, work: 16, nd: 8, fav: 60, chain: { id: 'water_second', min: 12, max: 25, mood: 'good' } }, 'The fence is moved', 'It takes two days. The water drains by the weekend, and he comes over with a six-pack.', 'good'),
        opt('The fence stays', { nd: -10, chain: { id: 'water_second', min: 8, max: 18, mood: 'bad' } }, 'The fence stays', 'He puts the map back in his pocket. He says you will hear from somebody.', 'bad'),
      ],
    }),
  },
  water_second: {
    make: ({ mood, nb, nid }) => mood === 'good' ? {
      title: `${cap(nb)} about the paperwork`, kicker: 'An easement', nid, size: 2,
      dossier: [`${cap(nb)} come by with a one-page easement drafted by their nephew at the title company. It puts the ditch in writing: you drain across their corner, they keep the gravel from your pit.`, 'The man says a handshake has worked for sixty years. His wife says write it down.'],
      opts: [
        opt('Sign it and file it at the courthouse', { money: -60, nd: 4, fav: 40 }, 'In writing', 'The clerk stamps both copies. The ditch is cleaner than it has been.', 'good'),
        opt('Handshake only', { nd: 2 }, 'On a handshake', 'He pumps your hand. His wife looks at the sky.', 'mixed'),
      ],
    } : {
      title: 'A letter from the conservation district', kicker: 'A complaint on file', nid, size: 1,
      dossier: [`A county envelope: a complaint about runoff on the line, from ${nb}. An inspector will come out Thursday week.`, 'You can settle, or you can argue with a man who reads culverts for a living.'],
      opts: [
        opt('Settle: fix the culvert and pay the fee', { money: -150, work: 14, nd: 10 }, 'Settled', 'The inspector signs off. The neighbor takes down his sign.', 'good'),
        opt('Fight it', { money: -200, nd: -8, note: 'About an even chance the inspector sides with you.' }, 'The inspector sides against you', 'He measures the ditch twice. You pay a fine and a lawyer, and you still fix the culvert.', 'bad',
          { better: best(0.45, 0.04, { nd: -4 }, 'The inspector finds for you', 'He finds the ditch is within the old easement. The neighbor leaves without a word, and that is the last you hear about it.', 'mixed') }),
        opt('Take the neighbor a sack of food and talk water', { take: { canned: 2 }, nd: 3 }, 'A sack and a talk', 'He lets you in. It is not a fix, but the complaint stays open.', 'mixed'),
        opt('Ignore the letter', { nd: -4 }, 'Ignored', 'The inspector comes anyway, measures, and writes it up as it stands.', 'bad'),
      ],
    },
  },

  // 8. a lost child -------------------------------------------------------------
  child_lost: {
    roll: { days: [100, 330], w: 1 },
    make: ({ nb, nid, r }) => {
      const boy = pick(r, BOYS), mine = !!nid;
      return {
        title: 'A boy at the end of the lane', kicker: 'Lost', nid, size: 1, foot: true,
        dossier: [`A boy of about seven in rubber boots and a coat too big for him, crying when he sees the dog. ${boy} says he was looking for the cows with his dad and then the creek came between. He does not know the name of the road. ${mine ? `He says "${nb}" and nothing more.` : `He says "Hollis" and nothing more.`}`, 'It will be dark in about two hours. His boots are wet to the knee.'],
        opts: [
          opt('Search the creek for his father', { take: { fuel: 1 }, nd: mine ? 14 : 0, fav: mine ? 150 : 0, hum: 4, hurt: 0.05, note: 'A small chance of a fall.' }, 'The father is found', `You take the truck to the creek and walk the bank with a flashlight. Three hundred yards down, a man with a lantern and a dog. ${boy} runs the last forty feet.`, 'good', { lines: [] }),
          opt('Feed him and drive him home', { take: { fuel: 1, canned: 1 }, nd: mine ? 10 : 0, fav: mine ? 100 : 0, hum: 3, chain: { id: 'child_after', min: 20, max: 60, mood: 'good' } }, 'Home before dark', `You put him in the front seat with a blanket. At the end of the drive a woman is already running down the lane.`, 'good'),
          opt('Keep him warm and call the sheriff', { take: { canned: 1 }, nd: mine ? 3 : 0, hum: 1 }, 'The sheriff comes', `He is asleep on the couch under a coat when the deputy turns in. His mother comes in a different car, an hour later.`, 'mixed'),
          opt('Point him down the road', { nd: mine ? -10 : 0, hum: -5 }, 'Pointed down the road', `You say it is a mile, and a mile is nothing. You tell yourself that for a while.`, 'bad'),
        ],
      };
    },
  },
  child_after: {
    make: ({ nb, nid }) => ({
      title: 'A pie on the porch', kicker: 'The boy and his mother', nid, size: 2, foot: true,
      dossier: [`The boy from the creek and his mother, with a pie in a dish towel. He has a list of things he wants to see: the goats, the generator, the kitten in the shop.`, `${nid ? `${cap(nb)} say` : 'She says'} he talked about nothing else for a week.`],
      opts: [
        opt('Take the pie and sit with her', { morale: 2, nd: nid ? 2 : 0, hum: 1 }, 'Pie on the porch', 'He disappears into the barn and reappears with straw in his hair. His mother tells you more about the county than the newspaper did.', 'good'),
        opt('Let him help with chores Saturdays', { take: { canned: 1 }, work: 12, morale: 3 }, 'A small helper', 'He feeds the hens and falls asleep on the porch swing. His mother picks him up at four.', 'good'),
        opt('Thank her and go back to work', {}, 'A short visit', 'She puts the pie on the rail and leaves.', 'mixed'),
      ],
    }),
  },

  // 9. a custom harvest crew ---------------------------------------------------------
  crew_offer: {
    roll: { days: [195, 285], w: 0.9, regions: { plains: 1.6, upper_midwest: 1.6, mountain_west: 0.8, desert: 0.5, new_england: 0.4, rust_belt: 0.4, appalachia: 0.5 } },
    make: ({ who }) => ({
      title: 'A combine on the county road', kicker: 'Custom cutters', size: 5,
      dossier: [`A combine on a lowboy, a grain truck and four men in a van. ${who === 'The family' ? 'Their boss' : who} says they work north from Texas to Canada, cutting by the acre, and he can have yours in by Thursday.`, 'He wants a fifth of the crop, or cash and meals. He is not in a hurry, and he is not offering twice.'],
      opts: [
        opt('A fifth of the crop for the whole field', { take: { canned: 6, fuel: 1 }, give: { fresh: 18, staples: 3 }, chain: { id: 'crew_return', min: 330, max: 380, mood: 'good' }, hum: 1 }, 'The field is in', `They start at six and are done by dark. The truck backs under the shed and the grain goes in with a sound you remember from a different life.`, 'good'),
        opt('Cash and meals, you keep the crop', { take: { canned: 8 }, money: -200, give: { fresh: 26, staples: 4 }, chain: { id: 'crew_return', min: 330, max: 380, mood: 'good' } }, 'Paid in cash', `He counts the bills at the tailgate and writes you a receipt on a seed-company pad.`, 'good'),
        opt('Half the field with the crew, the rest by hand', { take: { canned: 4 }, give: { fresh: 14 }, work: 20, hurt: 0.08, note: 'A small chance of a strain.' }, 'Half and half', `The crew does the long rows. Your people do the corners with a sickle, and everyone is quiet at supper.`, 'good'),
        opt('Thank him, do it yourselves', {}, 'On your own', 'He tips his cap and turns the van around in your yard.', 'mixed'),
      ],
    }),
  },
  crew_return: {
    make: ({ who }) => ({
      title: `${who === 'The family' ? 'The crew boss' : who} is back`, kicker: 'A year later', size: 5,
      dossier: ['The combine, the truck and the van. The boss says your place was clean and paid on time, and that is why he is stopping at your gate first.', 'He has news from the road: two burned farms south of the river, and a grain elevator that is paying cash on the barrelhead.'],
      opts: [
        opt('Book him again at last year\'s price', { take: { canned: 6, fuel: 1 }, give: { fresh: 22, staples: 4 }, hum: 1 }, 'Booked again', 'He is a day early. The weather turns the day after.', 'good'),
        opt('Ask him what he saw on the road', { take: { canned: 2 }, rumor: ['The crew boss', 0.8] }, 'Supper and the road', 'He talks with his mouth full. He says what he knows and what he heard, and he tells you which is which.', 'good'),
        opt('Not this year', {}, 'Passed', 'He writes your name in a book anyway.', 'mixed'),
      ],
    }),
  },

  // 10. a lay preacher ------------------------------------------------------------------
  preacher_ask: {
    names: 'surnames',
    roll: { days: [90, 330], w: 0.8, regions: { appalachia: 1.4, ozarks: 1.4, hill_country: 1.3, new_england: 0.6, pnw: 0.5 } },
    make: ({ who }) => ({
      title: 'A preacher with a tent roll', kicker: 'A Sunday meeting', foot: true, size: 1,
      dossier: [`A man with a canvas tent roll over one shoulder, a Bible in a plastic bag and a hitch in his hip. He says his name is Reverend ${who === 'The family' ? 'Pruitt' : who}, and that he has been going road to road since his church closed.`, 'He asks to hold a service in your yard Sunday for anyone who will come. No charge. He would take supper.'],
      opts: [
        opt('Host a Sunday meeting on the porch', { take: { canned: 4 }, morale: 6, all: 2, rumor: [`Reverend ${who === 'The family' ? 'Pruitt' : who}`, 0.6], chain: { id: 'preacher_back', min: 60, max: 120, mood: 'good' } }, 'Twenty-two in the yard', `People come on foot from three farms. He preaches forty minutes, and nobody checks a watch. Afterward the neighbors stay and talk until the light is gone.`, 'good'),
        opt('Supper and a blessing, just the family', { take: { canned: 2 }, morale: 3 }, 'A blessing at the table', 'He says grace in four sentences. He talks about his sister most of supper.', 'good'),
        opt('A meal at the gate', { take: { canned: 1 }, hum: 1 }, 'A plate at the gate', 'He eats it on the fence rail and leaves a tract in the mailbox.', 'mixed'),
        opt('Send him on', { hum: -1 }, 'Not here', 'He says the Lord will provide, and then he walks.', 'mixed'),
      ],
    }),
  },
  preacher_back: {
    make: () => ({
      title: 'The preacher, with a request', kicker: 'A wedding', size: 4,
      dossier: [`The preacher is back with a young couple, shy and holding hands. Their church burned in the spring, and they wonder if the wedding could be here, with the same neighbors who came before.`, `They have a cake from the Dollar General, and not much else. The preacher says it is what he asked the Lord for.`],
      opts: [
        opt('Host the wedding with a dish for fifty', { take: { canned: 8, fresh: 6 }, morale: 8, all: 4, hum: 3 }, 'A wedding in the yard', 'The bride wears her mother\'s dress. Somebody brings a fiddle. The neighbors dance on the grass until the stars are out.', 'good'),
        opt('A small ceremony, family only', { take: { canned: 3 }, morale: 4, all: 2, hum: 1 }, 'A small wedding', 'Six people in the front room. The couple leave by lantern, and the cake is eaten the next day.', 'good'),
        opt('The barn, but not the table', { take: { firewood: 2 }, morale: 2, all: 1 }, 'The barn is lent', 'They bring their own food. The barn has not looked that good since it was built.', 'mixed'),
        opt('Not this time', {}, 'Declined', 'He says he understands, and he looks like he does.', 'mixed'),
      ],
    }),
  },

  // 11. an itinerant doctor -------------------------------------------------------------------
  doctor_ask: {
    names: 'surnames',
    roll: { days: [60, 330], w: 0.8, regions: { desert: 0.6 } },
    make: ({ who }) => ({
      title: 'A station wagon with a hand-lettered sign', kicker: 'Home visits, barter', size: 1,
      dossier: [`A dented station wagon, "Dr. ${who === 'The family' ? 'Hale' : who}. Home visits. Barter." painted on the door in white house paint. A gray-haired woman, a worn black bag, jumper cables.`, 'She says she was a county nurse practitioner until the clinic closed. She sees families for food, gas or whatever they can spare. She starts by asking who is limping.'],
      opts: [
        opt('Have her see everyone', { take: { canned: 4, meds: 1 }, treat: { by: 20, who: 'all' }, chain: { id: 'doctor_back', min: 90, max: 200, mood: 'good' }, hum: 1 }, 'A morning of visits', `She goes through the house with a stethoscope and a flashlight. She finds a bad tooth, a slow cough and a blister gone septic. She leaves a list on the kitchen table.`, 'good'),
        opt('Just the one who is worst off', { take: { canned: 2 }, treat: { by: 25, who: 'worst' } }, 'One patient', 'She is with him for an hour. When she comes out she washes her hands at the pump and says he will mend if he rests.', 'good'),
        opt('A tank of gas for a case of antibiotics', { take: { fuel: 3 }, give: { meds: 3 }, chain: { id: 'doctor_back', min: 90, max: 200, mood: 'good' } }, 'Gas for medicine', 'She weighs the case in her hand and puts it on your table. She says to take them with food and finish the bottle.', 'good'),
        opt('Wave her on', {}, 'Not today', 'She says to come find her if something changes. She drives off with the window open.', 'mixed'),
      ],
    }),
  },
  doctor_back: {
    make: () => ({
      title: 'The doctor, asking a favor', kicker: 'A clinic day', size: 2,
      dossier: ['The station wagon again, a little more tired. She says something is going around the next valley, a bad cough that is not flu, and she wants a place to see people for a day. Your barn has a floor and a stove.', 'It means neighbors through your gate, some of them sick.'],
      opts: [
        opt('Host the clinic day in the barn', { take: { canned: 4, firewood: 2 }, give: { meds: 2 }, all: 3, hum: 4, sick: 0.1, note: 'A small chance someone in the house catches it.' }, 'Thirty-one patients', 'A line down the lane by seven. She works until dark and does not eat. Before she leaves she gives you what is left of her antibiotics.', 'good'),
        opt('Send word and hold it at the grange', { take: { canned: 2 }, all: 2, hum: 2 }, 'A day at the grange', 'The grange has a bigger floor and fewer cows. She is grateful you thought of it.', 'good'),
        opt('Not on the place', { hum: -1 }, 'Not here', 'She says that is fair. She puts the wagon in gear.', 'mixed'),
      ],
    }),
  },

  // 12. an estate auction ---------------------------------------------------------------------------
  auction_notice: {
    roll: { days: [250, 330], w: 0.8, neighbor: true, regions: { plains: 1.3, upper_midwest: 1.3, appalachia: 1.1, desert: 0.5 } },
    make: ({ nb, nid }) => ({
      title: 'An estate sale up the road', kicker: 'The Hollis auction', nid, size: 1,
      dossier: [`Mrs. Hollis is moving in with her daughter and selling up: a wood cookstove, a shop full of hand tools, a pantry of home-canned goods, forty acres to a dealer if the bids are right. Saturday, cash only.`, `${cap(nb)} say it would be a shame to see it go to a dealer, and they plan to be there.`],
      opts: [
        opt('Bid on the tools', { money: -140, give: { hardware: 4 }, nd: 3, chain: { id: 'auction_after', min: 20, max: 40, mood: 'good' } }, 'A shop full of tools', 'The auctioneer rattles through the lots. You pay for four boxes of wrenches and hand planes with the handles worn to the shape of her husband\'s palm.', 'good'),
        opt('Bid on the pantry lot', { money: -120, give: { canned: 10, staples: 4 }, nd: 2, chain: { id: 'auction_after', min: 20, max: 40, mood: 'good' } }, 'Forty jars and a barrel', 'It is peaches, beans and a barrel of flour with a lid taped down. Mrs. Hollis cries a little when you pick it up.', 'good'),
        opt('Run the price up so she gets a fair one', { money: -60, nd: 10, fav: 80, hum: 2, chain: { id: 'auction_after', min: 20, max: 40, mood: 'good' } }, 'A fair price for her', 'The dealer drops out at three times what he wanted to pay. You end up with a box of her recipes in the pile.', 'good'),
        opt('Do not go', {}, 'You stay home', 'Somebody from the road says it was well attended.', 'mixed'),
      ],
    }),
  },
  auction_after: {
    make: ({ nb, nid }) => ({
      title: `${cap(nb)} about the leftover stove`, kicker: 'Unsold', nid, size: 2,
      dossier: [`The cookstove did not sell: too heavy, and too old to bother with. The dealer will not haul it.`, `${cap(nb)} say Mrs. Hollis would give it free to anyone who takes it before the thaw. It is cast iron, and there is scrap in the shed behind it.`],
      opts: [
        opt('Haul the stove with the truck', { take: { fuel: 1 }, give: { hardware: 3 }, nd: 4, hurt: 0.08, note: 'A small chance of a strain.' }, 'The stove comes home', 'It takes four people and a ramp. The cast iron is good for plates, hinges and a roof flange.', 'good'),
        opt('Take the scrap pile in trade for a favor', { take: { fuel: 1 }, give: { hardware: 5 }, nd: 2 }, 'A load of scrap', 'A dozen bars, a hundred feet of pipe and a wheel off something. It will all find a use.', 'good'),
        opt('Leave it for somebody else', {}, 'Left behind', 'It sits in the shed until the dealer takes it for the weight.', 'mixed'),
      ],
    }),
  },
};

// ── making the encounter ───────────────────────────────────────────────

export const FOLK_IDS = Object.keys(DEFS) as FolkId[];
export const isFolk = (id: string): id is FolkId => id in DEFS;
const STANCES: readonly Stance[] = ['opt_a', 'opt_b', 'opt_c'];

const ctxOf = (s: GameState, c: { nid?: string; who?: string; mood?: 'good' | 'bad' }, r: () => number): Ctx => {
  const n = s.neighbors.find(x => x.id === c.nid);
  return { who: c.who ?? 'The family', nid: n?.id, nb: n ? familyLabel(n.name) : 'the neighbors', mood: c.mood ?? 'good', region: s.site.region, r };
};

/** The barn cards on a place with no barn (sim/barnWords.ts). The fire at a neighbor's barn is about theirs, and stays as written. */
function ownWords(s: GameState, card: FolkCardDef): FolkCardDef {
  const own = (t: string) => ownBarn(s, t);
  return { ...card, title: own(card.title), dossier: card.dossier.map(l => (/barn three nights after/.test(l) ? l : own(l))),
    opts: card.opts.map(o => ({ ...o, name: own(o.name), title: own(o.title), text: own(o.text) })) };
}

/** The encounter for a folk card (a rolled start or a chain beat). */
export function buildFolk(s: GameState, id: FolkId, day: number, enc: Pick<ChainEntry, 'nid' | 'who' | 'mood'>, r: () => number): Encounter {
  let nid = enc.nid, who = enc.who;
  const def = DEFS[id];
  if (!nid && def.roll?.neighbor) { const hn = homeNb(s); if (hn.length) nid = hn[Math.floor(r() * hn.length)].id; }
  // a stranger's name is drawn once, at the first beat, and carried by the chain
  if (!who && !nid) who = pick(r, def.names === 'women' ? WOMEN : def.names === 'surnames' ? SURNAMES : MEN);
  if (id === 'child_lost' && !nid && !who) who = 'The family';
  const ctx = ctxOf(s, { nid, who, mood: enc.mood }, r);
  const card = ownWords(s, def.make(ctx));
  const stances: Stance[] = [...STANCES.slice(0, card.opts.length - 1), 'turn_away'];
  const seasonal: SeasonalCard = { id: id as SeasonalId, kicker: card.kicker, opts: card.opts.map(o => [o.name, costText(o)]), ...(card.foot ? { foot: true } : {}), ...(nid ? { nid } : {}), ...(who ? { who } : {}), mood: enc.mood };
  return { id: `e${s.nextId++}`, kind: 'seasonal', day, title: card.title, dossier: card.dossier, size: card.size, armed: false, strength: 0, stances, seasonal } as Encounter;
}

/** The options of a card as they will resolve (the same function builds the buttons). */
export function folkOpts(s: GameState, c: SeasonalCard): FolkOpt[] {
  return ownWords(s, DEFS[c.id as FolkId].make(ctxOf(s, c, () => 0.5))).opts;
}

/** The rolled kinds in season today (Standard only), with their weights. */
export function folkWeights(s: GameState, doy: number): Array<[SeasonalId, number]> {
  if ((s.disaster.difficulty ?? 'standard') !== 'standard') return [];
  const out: Array<[SeasonalId, number]> = [], hn = homeNb(s).length;
  for (const id of FOLK_IDS) {
    const roll = DEFS[id].roll;
    if (!roll || !inRange(doy, roll.days)) continue;
    if (roll.neighbor && !hn) continue;
    const w = (roll.regions?.[s.site.region] ?? 1) * roll.w * 0.7;
    if (w > 0) out.push([id as SeasonalId, w]);
  }
  return out;
}

// ── applying an answer ──────────────────────────────────────────────────

const queue = (s: GameState, c: SeasonalCard, spec: ChainSpec, day: number, r: () => number): void => {
  const st = (s.gate.seasonal ??= { next: -1, chains: [], seen: {} });
  if (st.chains.some(x => x.id === spec.id)) return;
  st.chains.push({ id: spec.id as SeasonalId, due: day + spec.min + Math.floor(r() * (spec.max - spec.min)), mood: spec.mood ?? 'good', ...(c.nid ? { nid: c.nid } : {}), ...(c.who ? { who: c.who } : {}) });
};

/** A later card queued by another system (the county fair's two): due on `due`, once at a time. */
export function queueFolk(s: GameState, id: FolkId, due: number): void {
  const st = (s.gate.seasonal ??= { next: -1, chains: [], seen: {} });
  if (!st.chains.some(x => x.id === id)) st.chains.push({ id: id as SeasonalId, due, mood: 'good' });
}

const flu = (s: GameState, r: () => number, lines: string[]): void => {
  const pool = alive(s).filter(i => !s.people[i].kid && !s.personState[i].needs.hurt.some(h => h.med?.kind === 'flu'));
  if (!pool.length) return;
  const i = pool[Math.floor(r() * pool.length)];
  if (domeImmune(s, 'raid', { personId: s.people[i].id })) return;
  if (startCase(s, s.people[i].id, 'flu', 40, { src: 'contact' }, 'flu')) lines.push(`${s.people[i].first} is running a fever. It may be what the traveler had.`);
};

function apply(s: GameState, c: SeasonalCard, f: Fx, r: () => number, day: number): string[] {
  const lines: string[] = [];
  if (f.take) { for (const [k, n] of Object.entries(f.take) as Array<[keyof Stock, number]>) s.stock[k] = Math.max(0, s.stock[k] - n); lines.push(`Gave: ${goods(f.take)}.`); }
  if ((f.money ?? 0) < 0) { s.money += f.money!; lines.push(`Paid: $${-f.money!}.`); }
  if (f.give) { for (const [k, n] of Object.entries(f.give) as Array<[keyof Stock, number]>) s.stock[k] += n; lines.push(`Got: ${goods(f.give)}.`); }
  if ((f.money ?? 0) > 0) { s.money += f.money!; lines.push(`Got: $${f.money}.`); }
  if (f.hum) s.gate.humanity = clampN(s.gate.humanity + f.hum, 0, 100);
  if (f.nd && c.nid) { const n = s.neighbors.find(x => x.id === c.nid); if (n) n.disposition = clampN(n.disposition + f.nd, -100, 100); }
  if (f.fav && c.nid) recordFavor(s, c.nid, f.fav);
  if (f.all) for (const n of homeNb(s)) n.disposition = clampN(n.disposition + f.all, -100, 100);
  if (f.morale) for (const i of alive(s)) s.personState[i].needs.morale = clampN(s.personState[i].needs.morale + f.morale, 0, 100);
  if (f.work) {
    const st = s.structures.find(x => !isFinished(x) && blockedReason(s, x) === null);
    if (st) addWork(s, st, f.work); else s.stock.fresh += Math.round(f.work / 6);
  }
  if (f.rumor) lines.push(leaveRumor(s, f.rumor[0], f.rumor[1], 30 + (c.id.length % 7)));
  if (f.treat) {
    const sick = alive(s).filter(i => s.personState[i].needs.hurt.length);
    const who = f.treat.who === 'worst' ? sick.sort((a, b) => Math.max(...s.personState[b].needs.hurt.map(h => h.sev)) - Math.max(...s.personState[a].needs.hurt.map(h => h.sev))).slice(0, 1) : sick;
    for (const i of who) for (const h of s.personState[i].needs.hurt) h.sev = Math.max(1, h.sev - f.treat.by);
    if (who.length) lines.push(`${who.length === 1 ? s.people[who[0]].first : `${who.length} people`} looked after.`);
  }
  if (f.sick && !domeImmune(s, 'raid') && r() < f.sick) flu(s, r, lines);
  if (f.hurt && !domeImmune(s, 'raid') && r() < f.hurt) {
    const ok = alive(s).filter(i => !s.people[i].kid);
    if (ok.length) { const i = ok[Math.floor(r() * ok.length)]; s.personState[i].needs.hurt.push({ what: 'a strained back from the work', sev: 8 }); lines.push(`${s.people[i].first} strained a back.`); }
  }
  if (f.lost && !domeImmune(s, 'raid') && (s.disaster.difficulty ?? 'standard') !== 'cozy') {
    const took: Partial<Stock> = {};
    for (const [k, n] of Object.entries(f.lost) as Array<[keyof Stock, number]>) { const m = Math.min(n, s.stock[k]); if (m > 0) { s.stock[k] -= m; took[k] = m; } }
    if (Object.keys(took).length) lines.push(`Lost: ${goods(took)}.`);
  }
  if (f.chain) queue(s, c, f.chain, day, r);
  return lines;
}

/** What an answer of a folk card takes off the shelf (the gate card says so when it is not there: sim/seasonalEncounters.ts `seasonalShort`). */
export const folkTake = (s: GameState, c: SeasonalCard, i: number): Partial<Stock> | null => folkOpts(s, c)[i]?.fx.take ?? null;

/** Resolve a folk card's answer. The card is paid for or nothing is applied. */
export function resolveFolk(s: GameState, c: SeasonalCard, i: number, r: () => number, day: number): Outcome {
  const o = folkOpts(s, c)[i];
  if (!o) return { title: 'Nothing', text: 'They go.', tone: 'mixed', lines: [] };
  const need = (f: Fx) => (f.take ? has(s, f.take) : true) && (f.money ?? 0) >= -s.money;
  const short = (f: Fx) => f.take && !has(s, f.take) ? `You do not have ${goods(f.take)}.` : `You do not have $${-(f.money ?? 0)}.`;
  if (!need(o.fx)) return { title: 'Not enough', text: short(o.fx), tone: 'mixed', lines: [] };
  let b: Branch = o;
  if (o.better && r() < Math.min(0.95, o.better.p + (o.better.talk ?? 0) * talker(s))) b = o.better;
  if (b !== o && !need(b.fx)) b = o;
  const lines = apply(s, c, b.fx, r, day);
  return { title: b.title, text: b.text, tone: b.tone, lines: [...(b.lines ?? []), ...lines] };
}

export const folkRng = (s: GameState, e: Encounter, i: number, hashId: number): (() => number) => mulberry32(s.seed * 7121 + e.day * 29 + hashId + i * 13 + 5);
export const dayOf = (s: GameState): number => dayIndex(s.clock.t);

/** The Field Guide rows: [name, when it comes, the answers and what they bring]. */
export const FOLK_GUIDE: ReadonlyArray<[string, string, string]> = [
  ['Three people asking for work', 'Spring to fall, Standard only.', 'A week on trial, one night in the barn, food at the gate, or send them on. If the week goes well the man asks to stay the season, and then the winter; sent away, they may come back for the tool shed.'],
  ['A car at the end of the lane', 'Spring to fall, Standard only.', 'Let them park by the pond (3 cases of canned food, they work), a night and directions, gas and water, or no. They come back to settle up, or a neighbor comes to complain about them.'],
  ['A sick traveler on the road', 'Fall and winter, Standard only.', 'The barn with soup and meds (small risk of the flu in the house), the house itself (real risk), food at the fence, or send her on. She returns on her feet, or word comes that she did not make it.'],
  ['After the county fair', 'Some weeks after a blue ribbon for food or a table sold out, on Cozy, Standard and Hardcore.', 'A standing order for six cases, a boy who wants winter work, or what got said about your cellar. The fair itself is a day of its own: see The county fair.'],
  ['The church supper', 'Winter, Standard only, with a neighbor home.', 'The whole family with a pot (canned, morale, the neighbors), one adult with a dish, regrets and ten dollars, or stay home. Then the minister asks each house for a cord of firewood for the widows.'],
  ['A neighbor\'s barn fire', 'Summer and fall, Standard only, with a neighbor home.', 'Every bucket and the truck, the water tank, call the fire department, or stay on the ridge. A neighbor remembers who came, helps you at the raising, and brings a steer in thanks.'],
  ['A line and water dispute', 'Summer, Standard only, with a neighbor home.', 'Walk the line and talk (your best talker decides it), pay a surveyor, move the fence and clear the ditch, or hold the line. A written easement or a county letter follows.'],
  ['A lost child', 'Spring to fall, Standard only.', 'Search the creek for his father, drive him home, keep him warm and call the sheriff, or point him down the road. A neighbor\'s child earns a real favor.'],
  ['A custom harvest crew', 'Late summer, on grain land, Standard only.', 'A fifth of the crop, cash and meals, half and half, or do it yourselves. The boss is back next year with word from the road.'],
  ['A preacher with a tent roll', 'Spring to fall, most often in the hills, Standard only.', 'A Sunday meeting on the porch (morale, the neighbors), supper and a blessing, a plate at the gate, or send him on. Months later he asks to marry a couple in your yard.'],
  ['A doctor in a station wagon', 'Most of the year, Standard only.', 'Have her see everyone (wounds and illness eased, 4 cases of canned food and a medical kit), see only the worst case, trade gas for antibiotics, or wave her on. She may ask for a clinic day in your barn, which brings neighbors and some risk.'],
  ['An estate auction', 'Fall, Standard only, with a neighbor home.', 'Bid on the tools, the pantry lot, or run the price up so the widow gets a fair one. After, the leftover cookstove is yours for a truck and a day.'],
];
