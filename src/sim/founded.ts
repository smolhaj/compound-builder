/**
 * The Founded ending and the era epilogues (owner-approved 2026-11-30, playtest audit: the run had no win state and
 * every era closed with the same line). Pure.
 *
 *  Founded   a place is "founded" when it has been lived on for 20 years, two generations of the family are alive
 *            on it, and it has fed itself for a full year (the streak the dynasty score already keeps). The run gets
 *            an ending card of kind `founded` (the legacy screen: final grade and the chronicle), once, between
 *            eras (never over a report card, a gate card or a raid). "Retire and continue" clears the card and the
 *            run goes on; a founded place is never offered the card twice. A wipe still ends the line.
 *  Epilogues each era's close writes a line keyed by the kind of disaster, how the world ended up, the era's number
 *            and its grade (not "the world came back thinner" for every era).
 *  Payoff    an A closes an era with a bonus to the dynasty score that grows with how hard the era was; a B pays a
 *            smaller one. Only points: no resources and no outside threat changes, so survival odds do not move.
 *
 * The dome rule needs nothing here: nothing in this module touches an outside threat.
 */
import type { GameState } from './state';
import { dayIndex } from './state';
import type { Ending } from './report';
import { award, chronicle } from './lineage';
import { DISASTERS } from './disaster';
import { legacyMark } from './legacyDepth';

export const FOUNDED = { YEARS: 20, GENS: 2, SELF_FED_DAYS: 365, MIN_LIVING: 3 } as const;
/** The earlier payoff (owner goals pass, 2026-12-01: a competent run got nothing between the Settle-in goals and year 25): years on the place, a half-year feeding streak and a table of three. Points only: no resources, no card. */
export const ESTABLISHED = { YEARS: 12, SELF_FED_DAYS: 180, MIN_LIVING: 3, POINTS: 75 } as const;

/** The state kept on the lineage once the place is founded (save v110, optional). */
export interface FoundedRecord { day: number; year: number; grade: string; score: number; headline: string; /** The player chose "retire and continue". */ retired: boolean }

export interface FoundedProgress {
  years: number; gens: number; selfFedDays: number; living: number;
  /** Each test, for the Years drawer and the Field Guide: label, what it is now, what it needs, and whether it is met. */
  tests: Array<{ label: string; have: string; need: string; ok: boolean }>;
  met: boolean;
}

const alive = (s: GameState, id: string) => s.personState.find(p => p.id === id)?.needs.died == null;

export function foundedProgress(s: GameState): FoundedProgress {
  const years = Math.floor(dayIndex(s.clock.t) / 365);
  const living = s.people.filter(p => alive(s, p.id) && !s.personState.find(ps => ps.id === p.id)?.needs.left);
  const gens = new Set(living.filter(p => p.kin).map(p => p.gen ?? 1)).size;
  const sf = s.lineage.selfFedDays;
  const tests = [
    { label: 'Years on the place', have: `${years}`, need: `${FOUNDED.YEARS}`, ok: years >= FOUNDED.YEARS },
    { label: 'Generations living here', have: `${gens}`, need: `${FOUNDED.GENS}`, ok: gens >= FOUNDED.GENS },
    { label: 'Days feeding yourselves in a row', have: `${sf}`, need: `${FOUNDED.SELF_FED_DAYS}`, ok: sf >= FOUNDED.SELF_FED_DAYS },
    { label: 'People at the table', have: `${living.length}`, need: `${FOUNDED.MIN_LIVING}`, ok: living.length >= FOUNDED.MIN_LIVING },
  ];
  return { years, gens, selfFedDays: sf, living: living.length, tests, met: tests.every(t => t.ok) };
}

const livingOf = (s: GameState) => s.people.filter(p => alive(s, p.id) && !s.personState.find(ps => ps.id === p.id)?.needs.left).length;
export const establishedMet = (s: GameState): boolean => Math.floor(dayIndex(s.clock.t) / 365) >= ESTABLISHED.YEARS && s.lineage.selfFedDays >= ESTABLISHED.SELF_FED_DAYS && livingOf(s) >= ESTABLISHED.MIN_LIVING;

/** The compact Founded / Established line for the Years drawer and the What-to-do card: the next payoff and what is still missing. Null once founded. */
export function foundedLine(s: GameState): string | null {
  const L = s.lineage;
  if (L.founded) return null;
  const p = foundedProgress(s);
  const gap = (t: FoundedProgress['tests'][number]) => !t.ok;
  if (!L.established) {
    const y = p.years, sf = s.lineage.selfFedDays, miss: string[] = [];
    if (y < ESTABLISHED.YEARS) miss.push(`${ESTABLISHED.YEARS - y} more year${ESTABLISHED.YEARS - y === 1 ? '' : 's'}`);
    if (sf < ESTABLISHED.SELF_FED_DAYS) miss.push(`${ESTABLISHED.SELF_FED_DAYS - sf} more fed days in a row`);
    if (p.living < ESTABLISHED.MIN_LIVING) miss.push(`${ESTABLISHED.MIN_LIVING} at the table`);
    return miss.length ? `Established (year ${ESTABLISHED.YEARS}): ${miss.join(', ')}` : 'Established: counted at the next dawn';
  }
  const miss = p.tests.filter(gap).map(t => t.label === 'Years on the place' ? `${FOUNDED.YEARS - p.years} more years` : t.label === 'Generations living here' ? `${FOUNDED.GENS} generations alive` : t.label.startsWith('Days') ? `${FOUNDED.SELF_FED_DAYS - p.selfFedDays} more fed days in a row` : `${FOUNDED.MIN_LIVING} at the table`);
  return `Established. Founded (year ${FOUNDED.YEARS}): ${miss.join(', ')}`;
}
/**
 * The same line split for a row of the What-to-do list: a title that already carries the year ("Established: year 5 of 12", so a row never reads as a bare
 * label with the value clipped away) and, below it, what is still missing. Null once founded.
 */
export function foundedRow(s: GameState): { title: string; sub?: string } | null {
  const line = foundedLine(s);
  if (line === null) return null;
  const years = foundedProgress(s).years, j = line.indexOf('): '), sub = j >= 0 ? line.slice(j + 3) : undefined;   // (what follows the "(year N)" label)
  return s.lineage.established
    ? { title: `Founded: year ${Math.min(years, FOUNDED.YEARS)} of ${FOUNDED.YEARS}`, sub }
    : { title: `Established: year ${Math.min(years, ESTABLISHED.YEARS)} of ${ESTABLISHED.YEARS}`, sub };
}
/** "Close": established, and within three years of the Founded mark, or the Founded marks are mostly met. */
export const foundedClose = (s: GameState): boolean => !s.lineage.founded && !!s.lineage.established && (foundedProgress(s).years >= FOUNDED.YEARS - 3 || foundedProgress(s).tests.filter(t => t.ok).length >= 3);

/** Once a day: the Established tier pays its dynasty points the first day its marks are met (once, never a card). Returns the log line. */
export function establishedDay(s: GameState): string | null {
  const L = s.lineage;
  if (L.established || L.founded || !establishedMet(s)) return null;
  const year = Math.floor(dayIndex(s.clock.t) / 365);
  L.established = { day: dayIndex(s.clock.t), year };
  award(L, 'established', ESTABLISHED.POINTS);
  chronicle(s, 'milestone', `The ${L.family} place is established: ${year} years, and it feeds itself (+${ESTABLISHED.POINTS}).`);
  const kept = legacyMark(s, 'established');
  return `${kept ? kept + ' ' : ''}The place is established: ${year} years on the land and the table is full. The county knows the ${L.family} name (+${ESTABLISHED.POINTS} dynasty points).`;
}

/** Dynasty points for founding the place: a base, more for a better final grade. */
export const foundedPoints = (grade: string): number => 150 + (grade === 'A' ? 100 : grade === 'B' ? 50 : 0);

/**
 * Once a day, after the era code: if the place has become founded, raise the ending card. Returns the ending when it
 * is raised. Waits (does nothing) while another card, an ending, an era being closed or a decision is open.
 */
export function foundedDay(s: GameState, grade: (s: GameState) => { grade: string; score: number; headline: string }): Ending | null {
  const L = s.lineage;
  if (L.founded || s.ending || L.settling || L.wards.length || s.gate.pending || s.gate.aftermath) return null;
  if (!foundedProgress(s).met) return null;
  s.ending = { kind: 'founded', day: Math.floor(s.clock.t), continued: false };
  const card = grade(s);
  L.founded = { day: dayIndex(s.clock.t), year: Math.floor(dayIndex(s.clock.t) / 365), grade: card.grade, score: card.score, headline: card.headline, retired: false };
  award(L, 'founded', foundedPoints(card.grade));
  legacyMark(s, 'founded');
  chronicle(s, 'milestone', `The ${L.family} place is founded: ${L.founded.year} years, ${FOUNDED.GENS} generations, and it feeds itself. Grade ${card.grade}.`);
  return s.ending;
}

/** "Retire and continue": the legacy card is put away and the run goes on exactly as it was. */
export function retireAndContinue(s: GameState): void {
  if (s.ending?.kind !== 'founded') return;
  s.ending = null;
  if (s.lineage.founded) s.lineage.founded.retired = true;
}

/** The lines of the chronicle worth reading on the legacy screen: eras, milestones, partners and a few of the births and deaths. */
export function legacyChronicle(s: GameState, max = 10): string[] {
  const keep = s.lineage.chronicle.filter(c => c.kind === 'era' || c.kind === 'milestone' || c.kind === 'partner' || c.kind === 'death' || c.kind === 'retire');
  if (keep.length <= max) return keep.map(c => `Year ${c.year}: ${c.text}`);
  // the first lines, the last lines, and an even spread of the rest, so a long life reads as a whole
  const pick = new Set<number>([0, 1, keep.length - 1, keep.length - 2]);
  for (let i = 1; pick.size < max; i++) pick.add(Math.floor((i * (keep.length - 1)) / (max - 3)));
  return [...pick].sort((a, b) => a - b).slice(0, max).map(i => `Year ${keep[i].year}: ${keep[i].text}`);
}

// ---- era epilogues -------------------------------------------------------------------------------------

type Theme = 'power' | 'money' | 'order' | 'land' | 'plague' | 'fire' | 'sky' | 'war' | 'climate' | 'other';
const THEME: Record<string, Theme> = {
  grid_down: 'power', solar_flare: 'power', emp: 'power', cyberattack: 'power', satellite_loss: 'power', oil_shock: 'power', reactor_meltdown: 'fire', nuclear: 'fire',
  financial: 'money', mass_exodus: 'money',
  lawless: 'order', cult_takeover: 'order', zombies: 'order',
  drought: 'land', crop_blight: 'land', global_famine: 'land', water_war: 'land', dam_flood: 'land', livestock_plague: 'land',
  pandemic: 'plague', bioweapon: 'plague',
  wildfire: 'fire', mega_quake: 'land',
  ash_winter: 'sky', supervolcano: 'sky', asteroid: 'sky',
  invasion: 'war', civil_war: 'war',
  runaway_heat: 'climate', ice_age: 'climate',
};
export const themeOf = (kind: string): Theme => THEME[kind] ?? 'other';

/** What the era cost, in the family's words, by theme and how the world ended up. */
const COST: Record<Theme, Record<'full' | 'partial' | 'never', string>> = {
  power: { full: 'the lights came back on, and nobody took the switch for granted again', partial: 'the lines were never fully strung again, and the place learned to make its own light', never: 'the wires stayed dead, and the place became the only light for miles' },
  money: { full: 'the banks reopened, and the family kept its barter habit', partial: 'money came back as a rumor of what it was, and the place kept its stores in goods', never: 'money never came back, and what the family could grow and trade became the whole economy' },
  order: { full: 'the county got its law back, and the gate stayed locked at night out of habit', partial: 'order came back in pieces, and the place kept its own watch', never: 'no law came back, and the wall and the watch became the law' },
  land: { full: 'the rain, the crop or the river came back, and the cellar stayed full', partial: 'the land recovered, but thinner, and the family learned to farm it as it now was', never: 'the land never recovered, and the family learned to live on what was left' },
  plague: { full: 'the sickness passed, and the place was slow to open its gate again', partial: 'the sickness burned out, but the clinics did not come back whole', never: 'the sickness never fully left, and the family kept its distance as a way of life' },
  fire: { full: 'the air cleared, and the family measured the years by what it had breathed', partial: 'the burned and poisoned ground came back in patches, and the family planted where it could', never: 'the ground stayed ruined, and the place became an island of what could be kept clean' },
  sky: { full: 'the sky cleared at last, and the first clean harvest was remembered for years', partial: 'the light came back weaker, and the seasons were never quite the old ones', never: 'the sun never fully came back, and the family farmed under a dimmer sky' },
  war: { full: 'the fighting ended, and the family buried what it had to and kept the rest', partial: 'the fighting ended without anyone winning, and the borders were not the old ones', never: 'the fighting never ended so much as thinned out, and the place stayed ready' },
  climate: { full: 'the climate steadied, and the family finally planted for a normal year', partial: 'the climate settled at a new level, and the family replanted everything for it', never: 'the climate never steadied, and the family moved the crops, the roofs and the habits to meet it' },
  other: { full: 'the world came back', partial: 'the world came back thinner', never: 'the world never came back' },
};

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
/** How the era went, by grade: a short clause. */
const GRADE_WORD = (g: string) => g === 'A' ? 'came through it with hardly a loss worth the name' : g === 'B' ? 'came through it well' : g === 'C' ? 'came through it, with scars' : g === 'D' ? 'barely came through it' : g === 'R' || g === 'S' ? 'came through it' : 'did not come through it whole';   // (R = a rich start, S = a sandbox: not graded, so neither is told it fell short)
/** A family name in the plural ("the Hales", "the Reyeses", "the Marches"). */
const pluralName = (n: string): string => /(s|x|z|ch|sh)$/i.test(n) ? `${n}es` : `${n}s`;

/** The epilogue written when an era closes. Era-keyed: its number, the disaster, how the world ended up and the grade. */
export function eraEpilogue(n: number, kind: string, name: string, fate: 'full' | 'partial' | 'never', grade: string, family: string): string {
  const which = n <= 10 ? ORD[n] : `${n}th`;
  const t = themeOf(kind);
  const later = n >= 3 ? ` By now the ${pluralName(family)} were old hands at this.` : n === 2 ? ' The second time was a little easier to face, and no easier to bear.' : '';
  return `The ${which} era, ${name.toLowerCase()}, is over. The ${family} family ${GRADE_WORD(grade)}; ${COST[t][fate]}.${later}`;
}

/** Dynasty points for a closed era's payoff: an A pays most, a B a little; a harder era (the world never came back) pays more. */
export function eraPayoff(grade: string, fate: string, kind: string): number {
  const base = grade === 'A' ? 40 : grade === 'B' ? 15 : 0;
  if (!base) return 0;
  const hard = fate === 'never' ? 1.5 : fate === 'partial' ? 1.25 : 1;
  void kind;   // (every kind pays the same for the same fate; the fate carries the difficulty)
  return Math.round(base * hard);
}

/** Called once as an era closes (sim/eras.ts): the epilogue goes in the chronicle and a good grade pays. Returns the epilogue. */
export function closeEraEpilogue(s: GameState, grade: string, kind: string, fate: 'full' | 'partial' | 'never'): string {
  const L = s.lineage;
  const text = eraEpilogue(L.era, kind, DISASTERS[kind as keyof typeof DISASTERS]?.name ?? 'The collapse', fate, grade, L.family);
  chronicle(s, 'era', text);
  const pay = eraPayoff(grade, fate, kind);
  if (pay > 0) { award(L, 'honors', pay); chronicle(s, 'milestone', `Grade ${grade} for the ${ORD[L.era] ?? L.era + 'th'} era: the county remembers it (+${pay}).`); }
  return text;
}
