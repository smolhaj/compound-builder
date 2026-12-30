/**
 * Cats and indoor pets, and a hard choice for any pet (docs/depth/cats.md; DECISIONS 2026-12-09 "Cats, a vet, and letting a pet go"). Pure; the engine calls
 * `catsDay` once a day after `petsDay`.
 *
 *  A cat       a named adult from the shop ("Cat"; vaccinated, wormed, fixed) or a stray that took to the barn (a seasonal card, `stray_cat`: unvaccinated,
 *              thin, maybe ill). It lives in the house or in the barn (`home`; the player flips it), eats a little (about 250 Calories a day, a kibble bag
 *              lasts about a year), and bonds slowly with whoever is about.
 *  Mousing     a working cat (grown, well, in the barn or the house) cuts the mouse losses in the sacks, the seed, the feed and the fresh food:
 *              one working cat by about a third, two by about half, three by about 58 percent (cap). A house cat counts for 0.7 of a barn cat. `miceFactor`.
 *  The vet     `catVet`: a priced check (a clinic while the town is open) or the family's own supplies: a dose of the vet kit (the barnyard kit: dewormer,
 *              antibiotics, fluids), then the medicine shelf. Vaccines need the clinic or a dose of the medicine shelf; the kit cannot give them.
 *  Hard years  (Standard only) unvaccinated cats catch the cat flu or panleukopenia; a cat unwormed for 8 months gets worms and fleas; barn cats get bitten and
 *              hurt, and are lost to owls, coyotes and the road about 7 percent a year (halved with a dog on guard); from 10 an old cat may develop kidney
 *              disease (a chronic illness: fluids and a diet slow it for 90 days at a time, nothing cures it); a cat past 15 may die of old age.
 *  Letting go  (Standard only) a pet, dog or cat, that is not old and has been badly sick or hurt five days running raises one card: let it go (a vet's bill, or
 *              a dose from the medicine shelf), try one more treatment (a stated chance, a cost), or wait and keep it comfortable (the card returns in two weeks).
 *              Letting a pet suffer for two weeks and more makes its death weigh heavier. Never an automatic cost: every answer is the player's.
 *
 * Cozy and Hardcore keep none of the hard years: a cat is a small comfort and a mouser there, and the card and the sicknesses never come. No state is written
 * unless a cat is owned (`GameState.catLife`), so a run without cats is byte-for-byte what it was.
 */
import { mulberry32, pick } from './rng';
import { dayIndex, type GameState } from './state';
import type { Encounter, Outcome } from './encounters';
import { clinicOpen, feedFromStores, killDog, life as petLifeOf, livingDogs, dogById, stageOf, ageYears as dogAge, type Injury } from './pets';
import { logGate } from './nag';

export type CatTrait = 'cuddly' | 'aloof' | 'hunter' | 'shy' | 'bold' | 'playful';
export const CAT_TRAITS: readonly CatTrait[] = ['cuddly', 'aloof', 'hunter', 'shy', 'bold', 'playful'];
export const CAT_TRAIT_TEXT: Record<CatTrait, string> = {
  cuddly: 'Cuddly: sleeps on a lap and bonds fast.', aloof: 'Aloof: bonds slowly and keeps to itself.', hunter: 'Hunter: the best mouser.',
  shy: 'Shy: hides when strangers come.', bold: 'Bold: sits on the porch rail and will take a fight.', playful: 'Playful: the children love it.',
};
/** Coat colors (body, trim): the model reads the tone index. */
export const CAT_COATS: ReadonlyArray<{ body: number; trim: number; name: string }> = [
  { body: 0x8a6a48, trim: 0x3a2a1a, name: 'brown tabby' }, { body: 0x2a2a2e, trim: 0x1a1a1e, name: 'black' }, { body: 0xd88a3a, trim: 0xb86a20, name: 'orange tabby' },
  { body: 0x242428, trim: 0xece8e0, name: 'black and white' },
];

export interface Chronic { what: string; sev: number; /** Day until which the vet's fluids and diet hold it. */ managedUntil: number }
export interface Cat {
  id: string;
  name: string;
  /** Index into CAT_COATS. */
  tone: number;
  sex: 'f' | 'm';
  trait: CatTrait;
  /** Day index of birth (negative: before the game). */
  born: number;
  health: number;
  /** 0 fed … 100 starving. */
  hunger: number;
  mood: number;
  /** Bond 0-100 with each person (by id). */
  bonds: Record<string, number>;
  /** Day of the last vaccination (-9999: never) and the last worming. */
  vax: number;
  wormed: number;
  sick: Injury | null;
  injury: Injury | null;
  chronic: Chronic | null;
  home: 'house' | 'barn';
  stray: boolean;
  /** Day of the last vet visit (-9999: never). */
  vetAt: number;
  died: number | null;
  cause?: string;
}
export interface CatLife { cats: Cat[]; nextCat: number }

/** Tuning, in one place. Every number is a proposal (DECISIONS 2026-12-09). */
export const CATS = {
  MAX: 4, PRICE: 45, LIFE: 15, OLD_AT: 13, SENIOR_AT: 10,
  /** Calories a day, grown; a barn cat gets this share of it from the mice. */
  KCAL: 250, HUNT_SHARE: 0.4,
  /** A house cat's share of a barn cat's mousing. */
  HOUSE_MOUSER: 0.7,
  /** Mouse losses cut by working cats: 1 - 0.55^n scaled to a 70 percent ceiling, n capped at 3. */
  MICE_CEIL: 0.7, MICE_BASE: 0.55, MICE_CAP: 3,
  /** The stray's card: weight in the seasonal roll (relative to a base kind). */
  STRAY_WEIGHT: 0.6,
  /** A barn cat lost a day (about 7 percent a year); halved with a dog on guard. */
  LOST_A_DAY: 0.0002,
  /** Days a vaccine holds, and the days of worms-free after a worming. */
  VAX_DAYS: 365, WORM_DAYS: 240,
  /** Vet prices while the town is open (dollars). */
  FEE: { exam: 65, vax: 35, sick: 95, injury: 85, worms: 25, chronic: 60 },
  /** A dose of the vet kit or of the medicine shelf. */
  KIT_DOSE: 0.1, MEDS_DOSE: 0.15,
  /** The let-go card: days of suffering before it asks, days before it asks again, and the prices. */
  LETGO_AFTER: 5, LETGO_EVERY: 14, WAIT_GUILT_DAYS: 14, LETGO_FEE: { dog: 90, cat: 70 }, TREAT_FEE: { dog: 140, cat: 110 },
} as const;

const NAMES_F = ['Pepper', 'Marigold', 'Clementine', 'Mabel', 'Juniper', 'Nutmeg', 'Dumpling', 'Poppy', 'Olive', 'Fig', 'Willa', 'Pip'];
const NAMES_M = ['Biscuit', 'Smoke', 'Rye', 'Tuck', 'Ash', 'Jasper', 'Mouser', 'Beans', 'Boots', 'Ferris', 'Sully', 'Hobbes'];

const today = (s: GameState): number => dayIndex(s.clock.t);
const log = (s: GameState, text: string): void => { s.log.push({ t: s.clock.t, text }); if (s.log.length > 60) s.log.splice(0, s.log.length - 60); };
const personIdx = (s: GameState, id: string): number => s.people.findIndex(p => p.id === id);
const present = (s: GameState, i: number): boolean => { const n = s.personState[i]?.needs; return !!n && n.died == null && !n.taken; };
/** The hard years (illness, loss, old age, the let-go card) are Standard's; Cozy and Hardcore keep the cat as a comfort and a mouser only. */
export const catsHard = (s: Pick<GameState, 'disaster'>): boolean => (s.disaster.difficulty ?? 'standard') === 'standard';

export const allCats = (s: Pick<GameState, 'catLife'>): Cat[] => s.catLife?.cats ?? [];
export const livingCats = (s: Pick<GameState, 'catLife'>): Cat[] => allCats(s).filter(c => c.died == null);
export const catById = (s: Pick<GameState, 'catLife'>, id: string): Cat | undefined => allCats(s).find(c => c.id === id);
export const catAge = (c: Cat, day: number): number => (day - c.born) / 365;
export type CatStage = 'kitten' | 'young' | 'adult' | 'senior' | 'old';
export function catStage(c: Cat, day: number): CatStage {
  const a = catAge(c, day);
  return a < 0.5 ? 'kitten' : a < 2 ? 'young' : a < CATS.SENIOR_AT ? 'adult' : a < CATS.OLD_AT ? 'senior' : 'old';
}
export const catAgeText = (c: Cat, day: number): string => {
  const a = catAge(c, day);
  return a < 1 ? `${Math.max(1, Math.round(a * 12))} month${Math.round(a * 12) === 1 ? '' : 's'}` : `${Math.floor(a)} year${Math.floor(a) === 1 ? '' : 's'}`;
};
export const catCoat = (c: Cat): string => CAT_COATS[c.tone % CAT_COATS.length].name;
export function catBond(c: Cat): { id: string | null; v: number } {
  let id: string | null = null, v = 0;
  for (const [k, x] of Object.entries(c.bonds)) if (x > v) { id = k; v = x; }
  return { id, v };
}
/** Does it need the vet? Same words as the dogs'. */
export function catVetNeed(c: Cat, day: number): string | null {
  if (c.sick) return `sick: ${c.sick.what}`;
  if (c.injury) return `hurt: ${c.injury.what}`;
  if (c.chronic && c.chronic.managedUntil <= day) return `${c.chronic.what}: fluids and a diet are due`;
  if (catAge(c, day) >= 0.2 && day - c.vax > CATS.VAX_DAYS) return c.vax < -9000 ? 'never vaccinated' : 'vaccines are due';
  if (day - c.wormed > CATS.WORM_DAYS) return 'worming is due';
  return null;
}

// ── making cats ──

export interface NewCatOpts { stray?: boolean; home?: 'house' | 'barn'; ageYears?: number; name?: string }
export function makeCat(s: GameState, o: NewCatOpts = {}): Cat {
  const L = (s.catLife ??= { cats: [], nextCat: 1 });
  const n = L.nextCat++;
  const r = mulberry32((s.seed * 2246822519 + n * 3266489917) >>> 0);
  const sex = r() < 0.5 ? 'f' : 'm';
  const used = new Set(L.cats.map(c => c.name));
  let name = o.name ?? pick(r, sex === 'f' ? NAMES_F : NAMES_M);
  for (let k = 0; used.has(name) && k < 30; k++) name = pick(r, [...NAMES_F, ...NAMES_M]);
  if (used.has(name)) name = `${name} ${n}`;
  const day = today(s), age = o.ageYears ?? (o.stray ? 0.6 + r() * 3 : 1 + r() * 3);
  const c: Cat = {
    id: `c${n}`, name, tone: Math.floor(r() * CAT_COATS.length), sex, trait: pick(r, CAT_TRAITS), born: Math.round(day - age * 365),
    health: o.stray ? 80 : 100, hunger: o.stray ? 55 : 8, mood: o.stray ? 45 : 65, bonds: {},
    vax: o.stray ? -9999 : day - Math.floor(r() * 120), wormed: o.stray ? day - 700 : day - Math.floor(r() * 60),
    sick: null, injury: null, chronic: null, home: o.home ?? 'barn', stray: !!o.stray, vetAt: -9999, died: null,
  };
  if (o.stray && r() < 0.35) c.sick = { what: 'cat flu', sev: 25 };
  return c;
}
export function adoptCat(s: GameState, o: NewCatOpts = {}): Cat | null {
  if (livingCats(s).length >= CATS.MAX) return null;
  const c = makeCat(s, o);
  for (const p of s.people) c.bonds[p.id] = o.stray ? (p.kid ? 6 : 2) : (p.kid ? 10 : 5);
  s.catLife!.cats.push(c);
  return c;
}
/** The shop delivers a cat: the log line. A place already keeping the most it will keep gets its money back. */
export function receiveCat(s: GameState): string {
  const c = adoptCat(s, { home: s.structures.some(st => st.finishedAt !== null && st.kind === 'barn') ? 'barn' : 'house' });
  if (!c) { s.money += CATS.PRICE; return `The place already keeps all the cats it can (${CATS.MAX}); the neighbor took this one home again, and the price came back.`; }
  return `${c.name}, a ${catCoat(c)} cat, has come home. ${c.home === 'barn' ? 'It looked over the barn and took the loft.' : 'It chose the warmest chair at once.'}`;
}

// ── mousing ──

/** Working cats: grown, well, fed. A barn cat counts 1, a house cat 0.7. */
export function mouserWeight(s: GameState): number {
  const day = today(s);
  let w = 0;
  for (const c of livingCats(s)) {
    if (catAge(c, day) < 0.5 || c.health < 40 || c.hunger > 80) continue;
    w += (c.home === 'barn' ? 1 : CATS.HOUSE_MOUSER) * (c.trait === 'hunter' ? 1.25 : 1) * (c.sick ? 0.5 : 1);
  }
  return Math.min(CATS.MICE_CAP, w);
}
/** The share of the usual mouse loss that still happens (1: no working cat). Every difficulty reads it; a run with no cats gets exactly 1. */
export function miceFactor(s: Pick<GameState, 'catLife' | 'clock' | 'disaster'>): number {
  if (!s.catLife) return 1;
  const w = mouserWeight(s as GameState);
  return w <= 0 ? 1 : 1 - CATS.MICE_CEIL * (1 - Math.pow(CATS.MICE_BASE, w));
}

// ── the vet ──

export interface VetReport { lines: string[]; error: string | null }
/**
 * A vet visit for one cat: do everything it needs. A clinic while the town is open (a bill), otherwise the family's own supplies: a dose of the vet kit
 * for treatment and worming, a dose of the medicine shelf for the rest. `who` is the person doing it (their medic skill helps).
 */
export function catVet(s: GameState, id: string, who: string | null = null): VetReport {
  const c = catById(s, id);
  if (!c || c.died != null) return { lines: [], error: 'No such cat.' };
  const day = today(s), clinic = clinicOpen(s), F = CATS.FEE;
  const medic = who ? s.people.find(p => p.id === who)?.skills.medic ?? 0 : 0;
  const stock = s.stock as unknown as Record<string, number>;
  let billed = 0;
  /** Pay for one item: the clinic's price, or a dose from the kit (when `kit`), or from the medicine shelf. */
  const pay = (bill: number, kit: boolean): boolean => {
    if (clinic && s.money >= bill) { s.money -= bill; billed += bill; return true; }
    if (kit && (stock.vet_kit ?? 0) >= CATS.KIT_DOSE) { stock.vet_kit -= CATS.KIT_DOSE; return true; }
    if ((stock.meds ?? 0) >= CATS.MEDS_DOSE) { stock.meds -= CATS.MEDS_DOSE; return true; }
    return false;
  };
  const did: string[] = [];
  if (c.sick && pay(F.sick, true)) {
    c.sick.sev = Math.max(0, c.sick.sev - (30 + 3 * medic));
    if (c.sick.sev <= 0) { did.push(`cured of ${c.sick.what}`); c.sick = null; } else did.push(`treated for ${c.sick.what}`);
  }
  if (c.injury && pay(F.injury, true)) {
    c.injury.sev = Math.max(0, c.injury.sev - (25 + 3 * medic));
    if (c.injury.sev <= 0) { did.push('the wound closed'); c.injury = null; } else did.push('wound dressed');
  }
  if (c.chronic && c.chronic.managedUntil <= day && pay(F.chronic, true)) { c.chronic.managedUntil = day + 90; did.push(`fluids and a diet for ${c.chronic.what} (holds for about three months)`); }
  if (catAge(c, day) >= 0.2 && day - c.vax > CATS.VAX_DAYS && pay(F.vax, false)) { c.vax = day; did.push('vaccinated'); }
  if (day - c.wormed > CATS.WORM_DAYS && pay(F.worms, true)) { c.wormed = day; did.push('wormed'); }
  if (!did.length) {
    const need = catVetNeed(c, day);
    return { lines: [], error: need ? `${c.name} needs the vet (${need}) and there is no money for the clinic and no vet kit or medicine to spare.` : `${c.name} needs nothing today.` };
  }
  if (clinic && billed > 0 && s.money >= F.exam) { s.money -= F.exam; billed += F.exam; }
  c.vetAt = day;
  if (who) c.bonds[who] = Math.min(100, (c.bonds[who] ?? 0) + 0.8);
  return { lines: [`${c.name}: ${did.join(', ')}.${billed ? ` $${billed}.` : ''}`], error: null };
}
/** The player's button. Returns an error line or null. */
export function vetCat(s: GameState, id: string): string | null {
  const i = s.people.findIndex((_, k) => present(s, k) && !s.people[k].kid);
  const r = catVet(s, id, i >= 0 ? s.people[i].id : null);
  for (const l of r.lines) log(s, l);
  return r.error;
}
export function setCatHome(s: GameState, id: string, home: 'house' | 'barn'): string | null {
  const c = catById(s, id); if (!c || c.died != null) return 'No such cat.';
  c.home = home;
  return null;
}

// ── death, grief ──

function grieveCat(s: GameState, c: Cat, guilt: number): void {
  const L = petLifeOf(s);
  s.people.forEach((p, i) => {
    if (!present(s, i)) return;
    const base = ((c.bonds[p.id] ?? 0) * 0.5 + 8) * (p.kid ? 1.6 : 1) * (c.trait === 'cuddly' ? 1.1 : 1);
    L.grief[p.id] = Math.min(100, (L.grief[p.id] ?? 0) + base * guilt);
  });
}
export function killCat(s: GameState, c: Cat, cause: string, guilt = 1): void {
  if (c.died != null) return;
  c.died = today(s); c.cause = cause;
  grieveCat(s, c, guilt);
  const L = petLifeOf(s); L.lost.unshift({ name: c.name, day: c.died, cause }); L.lost.length = Math.min(L.lost.length, 10);
  if (L.ail) delete L.ail[c.id];
  const kids = s.people.some((p, i) => p.kid && present(s, i));
  const gentle = cause.startsWith('was put to sleep');
  log(s, `${c.name} ${cause}.${gentle ? (kids ? ' The children said goodbye first.' : ' The family said goodbye first.') : kids ? ' The children are crying.' : ' The family is sad.'}`);
}

/** The small lift a cat gives a person (the morale code calls this beside `dogEffects`). */
export function catEffects(s: GameState, personId: string): { morale: number } {
  const cs = livingCats(s);
  if (!cs.length) return { morale: 0 };
  const p = s.people.find(x => x.id === personId);
  let up = 0, down = 0;
  for (const c of cs) {
    if (c.hunger > 60 || c.health < 30 || c.mood < 25) { down += 2; continue; }
    if (c.mood < 45) continue;
    up += 0.8 + (c.bonds[personId] ?? 0) * 0.04 + (p?.kid && (c.trait === 'playful' || c.trait === 'cuddly') ? 0.8 : 0);
  }
  return { morale: Math.round((Math.min(p?.kid ? 6 : 4, up * (p?.kid ? 1.3 : 1)) - Math.min(4, down)) * 10) / 10 };
}

// ── the day ──

const hasGuardDog = (s: GameState): boolean => livingDogs(s).some(d => d.guard);

export function catsDay(s: GameState): string[] {
  const out: string[] = [];
  const L = s.catLife;
  if (!L) return out;
  const day = today(s), r = mulberry32((s.seed * 6700417 + day * 2750159) >>> 0), hard = catsHard(s);
  const cats = livingCats(s);
  const peopleHere = s.people.filter((_, i) => present(s, i));
  for (const c of cats) {
    const age = catAge(c, day);
    // bonds grow a little with everyone about (kittens and the cuddly faster, the aloof slower)
    for (const p of peopleHere) c.bonds[p.id] = Math.min(80, (c.bonds[p.id] ?? 0) + (p.kid ? 0.06 : 0.03) * (c.trait === 'cuddly' ? 1.5 : c.trait === 'aloof' ? 0.5 : 1));
    for (const id of Object.keys(c.bonds)) { const i = personIdx(s, id); if (i < 0 || !present(s, i)) delete c.bonds[id]; }
    // food: kibble, then the table's scraps (the same stores the dogs eat from)
    const need = CATS.KCAL * (age < 0.5 ? 0.7 : 1) * (c.home === 'barn' ? 1 - CATS.HUNT_SHARE : 1);
    const got = feedFromStores(s, need);
    if (got >= need * 0.95) c.hunger = Math.max(0, c.hunger - 30);
    else c.hunger = Math.min(100, c.hunger + 22 * (1 - got / need));
    if (!hard) { c.health = Math.min(100, c.health + 2); c.mood = Math.min(100, c.mood + (c.hunger < 40 ? 1 : -1)); continue; }

    // sickness and hurt
    const unvax = age >= 0.1 && day - c.vax > CATS.VAX_DAYS, kitten = age < 0.5;
    if (!c.sick && r() < 0.0009 * (unvax ? 3 : 0.5) * (kitten ? 2 : 1) * (c.stray ? 1.6 : 1)) {
      c.sick = unvax && (kitten || c.stray) && r() < 0.3 ? { what: 'panleukopenia', sev: 70 } : { what: 'cat flu', sev: 28 };
      out.push(`${c.name} is sick: ${c.sick.what}.`);
    }
    if (!c.sick && day - c.wormed > CATS.WORM_DAYS && r() < 0.004) { c.sick = { what: 'worms and fleas', sev: 18 }; out.push(`${c.name} is thin and scratching: worms and fleas.`); }
    if (!c.injury && c.home === 'barn' && r() < 0.0007) {
      c.injury = { what: pick(r, ['a bitten ear from a fight', 'a torn pad', 'an abscess from a bite', 'a limp from a trap']), sev: 25 };
      out.push(`${c.name} came in hurt: ${c.injury.what}.`);
    }
    if (!c.injury && c.home === 'barn' && r() < 0.0001) { c.injury = { what: 'a broken leg from the drive', sev: 60 }; out.push(`${c.name} was hit on the drive: ${c.injury.what}.`); }
    if (!c.chronic && age >= CATS.SENIOR_AT && r() < 0.0003 * (age - CATS.SENIOR_AT + 1)) {
      c.chronic = { what: 'kidney disease', sev: 20, managedUntil: -1 };
      out.push(`${c.name} is drinking and drinking and losing weight: kidney disease, the vet would say. It does not go away.`);
    }
    let dh = 0.6;
    if (c.hunger > 90) dh -= 4; else if (c.hunger > 70) dh -= 2;
    if (c.sick) { dh -= c.sick.sev / 45; if (c.sick.sev < 40 && r() < 0.03) c.sick.sev = Math.max(0, c.sick.sev - 20); if (c.sick.sev <= 0) c.sick = null; }
    if (c.injury) { dh -= c.injury.sev / 70; c.injury.sev = Math.max(0, c.injury.sev - 0.8); if (c.injury.sev <= 0) c.injury = null; }
    if (c.chronic) {
      const held = c.chronic.managedUntil > day;
      c.chronic.sev = Math.min(100, c.chronic.sev + (held ? 0.01 : 0.12));
      dh -= (c.chronic.sev / 100) * (held ? 0.4 : 1.4);
    }
    c.health = Math.max(0, Math.min(100, c.health + dh));
    // mood settles toward what the cat has: fed, well, somebody about
    const bond = catBond(c).v;
    const target = Math.max(0, Math.min(100, 50 + bond * 0.2 + (c.hunger < 25 ? 6 : c.hunger > 50 ? -18 : 0) + (c.health < 50 ? -12 : 0) + (c.sick || c.injury ? -8 : 0) + (c.home === 'house' && peopleHere.length ? 4 : 0)));
    c.mood = Math.max(0, Math.min(100, c.mood + (target - c.mood) * 0.3));

    // the barn's dangers
    if (c.home === 'barn' && r() < CATS.LOST_A_DAY * (hasGuardDog(s) ? 0.5 : 1)) { killCat(s, c, 'never came back from the barn one morning', 0.7); continue; }
    // the end
    const old = age > CATS.LIFE ? ((age - CATS.LIFE) / 4 + 0.05) ** 2 * 0.05 : 0;
    if (c.health <= 0) {
      const starving = c.hunger > 90;
      killCat(s, c, starving ? 'starved' : c.sick ? `died of ${c.sick.what}` : c.injury ? 'died of its wound' : c.chronic ? `died of ${c.chronic.what}` : 'died', starving ? 1.4 : 1.1 + ((L as unknown as { n?: number }).n ? 0 : 0) + ((petLifeOf(s).ail?.[c.id] ?? 0) >= CATS.WAIT_GUILT_DAYS ? 0.25 : 0));
    } else if (old > 0 && r() < old) killCat(s, c, 'died of old age, asleep in the sun', 0.8);
  }

  // care by hand: the vet, when the family can (automatic care on): the sick and the hurt at once, the yearly shots when the clinic is open
  const pl = petLifeOf(s);
  const caretaker = s.people.find((p, i) => !p.kid && present(s, i));
  if (pl.auto && caretaker && hard) {
    for (const c of livingCats(s)) {
      const need = catVetNeed(c, day);
      if (!need) continue;
      const urgent = !!(c.sick || c.injury || (c.chronic && c.chronic.managedUntil <= day));
      if (!urgent && !(clinicOpen(s) && s.money >= 400)) continue;
      if (!logGate(s, `catvet:${c.id}`, urgent ? 3 : 30)) continue;
      const rep = catVet(s, c.id, caretaker.id);
      if (rep.lines.length) out.push(...rep.lines);
      else if (rep.error && logGate(s, `catvetno:${c.id}`, 14)) out.push(rep.error);
    }
  }
  return out;
}

// ── the stray's card ──

/** Does a stray come (the seasonal roll asks)? Standard only, and only while the place has room. */
export const strayWelcome = (s: GameState): boolean => catsHard(s) && livingCats(s).length < CATS.MAX;

/** The stray cat: the answers of the seasonal card (index 0 take it in, 1 feed it and see, 2 shoo it). Returns the outcome parts. */
export function resolveStray(s: GameState, i: number, r: () => number): Outcome {
  const out = (title: string, text: string, tone: Outcome['tone'], lines: string[] = []): Outcome => ({ title, text, tone, lines });
  if (i === 0) {
    const c = adoptCat(s, { stray: true, home: s.structures.some(st => st.finishedAt !== null && st.kind === 'barn') ? 'barn' : 'house' });
    if (!c) return out('Already a full house', 'The place keeps all the cats it can. It takes a saucer and goes on up the road.', 'mixed');
    s.gate.humanity = Math.min(100, s.gate.humanity + 1);
    return out('A cat in the barn', `${c.name}, a thin ${catCoat(c)} ${c.sex === 'f' ? 'she' : 'he'}-cat, eats like it has been a while and goes to sleep in the hay.`, 'good',
      [c.sick ? `${c.name} is sneezing: it may need the vet.` : `${c.name} has never seen a vet: vaccines and worming are due.`, 'Stray cats arrive unvaccinated and unwormed (a vet visit, or a dose of the medicine shelf).']);
  }
  if (i === 1) {
    const stock = s.stock as unknown as Record<string, number>;
    if ((stock.canned ?? 0) < 1) return out('Nothing to set out', 'There is not a spare can in the house. It looks at the empty saucer and goes.', 'mixed');
    stock.canned -= 1;
    if (r() < 0.5) {
      const c = adoptCat(s, { stray: true, home: s.structures.some(st => st.finishedAt !== null && st.kind === 'barn') ? 'barn' : 'house' });
      if (c) return out('It stayed', `${c.name} came back at dusk, and the next day. By the end of the week it owns the hay loft.`, 'good', ['Gave: 1 case of canned food.', `${c.name} is unvaccinated and unwormed: a vet visit is due.`]);
    }
    return out('A saucer for a night', 'It ate every scrap, looked the barn over, and was gone by morning.', 'mixed', ['Gave: 1 case of canned food.']);
  }
  return out('Shooed off', 'It stands at the end of the drive for a while, then goes.', 'mixed');
}

// ── letting a pet go ──

export interface Ailing { kind: 'dog' | 'cat'; id: string; name: string; sev: number; days: number; chronic: boolean }
const sevOf = (p: { sick: Injury | null; injury: Injury | null; chronic?: Chronic | null }): number => Math.max(p.sick?.sev ?? 0, p.injury?.sev ?? 0, p.chronic?.sev ?? 0);

/** Each day: count the days a pet (not old) has been badly hurt or sick. Standard only. */
export function ailDay(s: GameState): void {
  if (!catsHard(s)) return;
  const L = petLifeOf(s), day = today(s);
  const ail = (L.ail ??= {});
  const seen = new Set<string>();
  for (const d of livingDogs(s)) {
    const bad = d.health < 30 && sevOf(d) >= 40 && stageOf(d, day) !== 'old';
    if (bad) { ail[d.id] = (ail[d.id] ?? 0) + 1; seen.add(d.id); }
  }
  for (const c of livingCats(s)) {
    const bad = c.health < 30 && sevOf(c) >= 40 && catStage(c, day) !== 'old';
    if (bad) { ail[c.id] = (ail[c.id] ?? 0) + 1; seen.add(c.id); }
  }
  for (const k of Object.keys(ail)) if (!seen.has(k)) delete ail[k];
  if (!Object.keys(ail).length) delete L.ail;
}

const ailing = (s: GameState): Ailing[] => {
  const L = s.petLife?.ail, out: Ailing[] = [];
  if (!L) return out;
  for (const d of livingDogs(s)) if ((L[d.id] ?? 0) >= CATS.LETGO_AFTER) out.push({ kind: 'dog', id: d.id, name: d.name, sev: sevOf(d), days: L[d.id], chronic: false });
  for (const c of livingCats(s)) if ((L[c.id] ?? 0) >= CATS.LETGO_AFTER) out.push({ kind: 'cat', id: c.id, name: c.name, sev: sevOf(c), days: L[c.id], chronic: !!c.chronic && c.chronic.sev >= 40 });
  return out;
};

/** The chance one more treatment turns it around: the vet's honest guess (the card states it). Chronic illness: next to none. */
export function prognosis(s: GameState, a: Ailing): number {
  const day = today(s);
  const age = a.kind === 'dog' ? dogAge(dogById(s, a.id)!, day) : catAge(catById(s, a.id)!, day);
  if (a.chronic) return 0.05;
  const best = Math.max(0, ...s.people.filter((_p, i) => present(s, i)).map(p => p.skills.medic ?? 0));
  return Math.max(0.05, Math.min(0.7, 0.65 - a.sev / 140 - Math.max(0, age - 8) * 0.02 + 0.02 * best));
}
export const prognosisText = (p: number): string => `about ${Math.max(1, Math.round(p * 10))} chance${Math.round(p * 10) === 1 ? '' : 's'} in 10`;

/** The let-go card for the pet that has suffered longest, if one is due (Standard; one at a time; the gate calls it). */
export function letGoCard(s: GameState, day: number): Encounter | null {
  if (!catsHard(s)) return null;
  const L = petLifeOf(s), list = ailing(s).filter(a => day - (L.asked?.[a.id] ?? -999) >= CATS.LETGO_EVERY).sort((a, b) => b.days - a.days);
  const a = list[0];
  if (!a) return null;
  (L.asked ??= {})[a.id] = day;
  const p = prognosis(s, a), clinic = clinicOpen(s), fee = CATS.LETGO_FEE[a.kind], tfee = CATS.TREAT_FEE[a.kind];
  const pron = a.kind === 'dog' ? ['he', 'him', 'his'] : ['it', 'it', 'its'];
  const pet = a.kind === 'dog' ? dogById(s, a.id) : catById(s, a.id);
  const sex = pet && 'sex' in pet ? pet.sex : 'm', who = a.kind === 'dog' ? (sex === 'f' ? ['she', 'her', 'her'] : pron) : (sex === 'f' ? ['she', 'her', 'her'] : ['he', 'him', 'his']);
  const what = pet && 'sick' in pet ? (pet.sick?.what ?? pet.injury?.what ?? (a.kind === 'cat' ? catById(s, a.id)?.chronic?.what : '') ?? '') : '';
  const kids = s.people.some((q, i) => q.kid && present(s, i));
  const stay = `${a.name} has not been right for ${a.days} days. ${what ? `It is ${what}.` : ''} ${who[0][0].toUpperCase()}${who[0].slice(1)} will not eat much and hides from the light.`.replace(/\s+/g, ' ');
  const means = clinic ? `a vet's visit ($${fee})` : (s.stock.meds ?? 0) >= (a.kind === 'dog' ? 1 : 0.5) ? `a dose from the medicine shelf` : 'nothing gentle to do it with (no clinic, no medicine)';
  const tmeans = clinic ? `$${tfee} at the clinic` : (s.stock as unknown as Record<string, number>).vet_kit >= 0.3 ? 'part of a vet kit' : (s.stock.meds ?? 0) >= 1 ? '1 dose of medicine' : 'nothing to treat it with';
  return {
    id: `lg${a.id}d${day}`, kind: 'seasonal', day, title: `${a.name} is suffering`,
    dossier: [
      stay,
      `The vet's guess, with one more treatment: ${prognosisText(p)}${a.chronic ? ' (it is a sickness that does not go away)' : ''}. Letting ${who[1]} go would be ${means}.`,
      kids ? 'The children are watching you. They will ask.' : 'Nobody has said it aloud yet.',
    ],
    size: 1, armed: false, strength: 0, stances: ['opt_a', 'opt_b', 'turn_away'],
    seasonal: {
      id: 'pet_letgo', kicker: a.kind === 'dog' ? 'By the stove, a hard morning' : 'In the barn, a hard morning', who: `${a.kind}:${a.id}`,
      opts: [
        [`Let ${a.name} go`, `Costs ${clinic ? `$${fee} for the vet` : 'a dose from the medicine shelf'}. It is quick and gentle, and the family says goodbye first. It will still hurt, and not as much as the weeks of watching would.`],
        ['Try one more treatment', `Costs ${tmeans}. ${prognosisText(p)} that it turns. If it does not, the card comes back in a week.`],
        [`Wait, and keep ${who[1]} comfortable`, `Costs nothing now. ${a.name} goes on hurting; the card returns in two weeks, and a pet that suffers for weeks and then dies weighs heavier on everyone.`],
      ],
    },
  } as Encounter;
}

/** Resolve the let-go card's answer (0 let go, 1 treat, 2 wait). */
export function resolveLetGo(s: GameState, who: string, i: number, r: () => number): Outcome {
  const out = (title: string, text: string, tone: Outcome['tone'], lines: string[] = []): Outcome => ({ title, text, tone, lines });
  const [kind, id] = who.split(':');
  const L = petLifeOf(s), day = today(s);
  const dog = kind === 'dog' ? dogById(s, id) : undefined, cat = kind === 'cat' ? catById(s, id) : undefined;
  const pet = dog ?? cat;
  if (!pet || pet.died != null) return out('Too late', 'It went in the night, on its own.', 'mixed');
  const a: Ailing = { kind: kind as 'dog' | 'cat', id, name: pet.name, sev: sevOf(pet as { sick: Injury | null; injury: Injury | null; chronic?: Chronic | null }), days: L.ail?.[id] ?? CATS.LETGO_AFTER, chronic: !!cat?.chronic && cat.chronic.sev >= 40 };
  const stock = s.stock as unknown as Record<string, number>, clinic = clinicOpen(s);
  if (i === 0) {
    const fee = CATS.LETGO_FEE[a.kind], dose = a.kind === 'dog' ? 1 : 0.5;
    if (clinic && s.money >= fee) s.money -= fee;
    else if (!clinic && (stock.meds ?? 0) >= dose) stock.meds -= dose;
    else { L.asked![id] = day - (CATS.LETGO_EVERY - 4); return out('No gentle way', clinic ? `The vet asks $${fee} and the money is not there.` : 'With the clinic closed, there is no medicine on the shelf to do it without pain. You cannot do it any other way.', 'mixed', ['The card comes back in four days.']); }
    if (dog) killDog(s, dog, 'was put to sleep, with the family beside', 0.5);
    else killCat(s, cat!, 'was put to sleep, with the family beside', 0.5);
    return out('Goodbye', `${a.name} is laid down on an old blanket with everyone there. It is quiet, and then it is over.`, 'mixed', [clinic ? `Gave: $${fee}.` : `Gave: ${dose === 1 ? 'a dose' : 'half a dose'} of medicine.`, 'The grief is real, and short of the guilt of a long suffering.']);
  }
  if (i === 1) {
    const fee = CATS.TREAT_FEE[a.kind];
    let paid = '';
    if (clinic && s.money >= fee) { s.money -= fee; paid = `$${fee}`; }
    else if ((stock.vet_kit ?? 0) >= 0.3) { stock.vet_kit -= 0.3; paid = 'part of a vet kit'; }
    else if ((stock.meds ?? 0) >= 1) { stock.meds -= 1; paid = '1 dose of medicine'; }
    else { L.asked![id] = day - (CATS.LETGO_EVERY - 4); return out('Nothing to treat it with', 'No clinic, no kit, no medicine. You sit with it, and it comes back to you in four days.', 'mixed'); }
    if (r() < prognosis(s, a)) {
      if (pet.sick) pet.sick.sev = Math.min(pet.sick.sev, 15);
      if (pet.injury) pet.injury.sev = Math.min(pet.injury.sev, 15);
      pet.health = Math.min(100, pet.health + 25);
      delete L.ail![id];
      return out('It turned', `By evening ${a.name} lifts its head and takes a little water. By the end of the week it is eating.`, 'good', [`Gave: ${paid}.`]);
    }
    if (pet.sick) pet.sick.sev = Math.max(5, pet.sick.sev - 10);
    L.asked![id] = day - (CATS.LETGO_EVERY - 7);
    return out('No better', `${a.name} rallied for a day, and then it was no better. You knew the chance.`, 'bad', [`Gave: ${paid}.`, 'The card comes back in a week.']);
  }
  pet.mood = Math.max(0, pet.mood - 10);
  return out('A blanket by the stove', `You keep ${a.name} warm and quiet. It does not get better, and it does not get worse today.`, 'mixed', [`The card comes back in ${CATS.LETGO_EVERY} days. A pet that has hurt for two weeks and more weighs heavier when it goes.`]);
}
