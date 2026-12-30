/**
 * Legacy works (owner-approved 2026-12-29; docs/depth/legacy_projects.md): three large, slow, expensive buildings for a finished, wealthy place.
 * A stone chapel with a bell, a county library with a seed vault, a hilltop observatory. Each opens once the place is Established with its basics
 * secure, is paid for stage by stage out of spare cash by the player's own click, takes two to four years at the masons' pace, waits safely half
 * built, and pays back in meaning more than in power.
 *
 *  Perks (monotone: with the building down every number is what it was; tested)
 *    chapel       grief weighs GRIEF less, the table can vote here (sim/civic.ts), the bell adds its warning points (sim/gear.ts)
 *    library      children's lessons go LESSON faster (sim/schooling.ts), and each spring the vault makes up two seasons of heirloom seed
 *    observatory  the family's own forecast is right CAST more often (sim/dailyWeather.ts), and the gallery adds its warning points
 *    each         a little pride for everyone (PRIDE morale; FAMILY_DOOR more when the door is kept for the family)
 *
 * No dice. State: `GameState.legacy` (save v166, optional; absent: none begun).
 */
import { isFinished } from './construction';
import { crewMarket } from './crews';
import { payWith } from './economy';
import { ESTABLISHED } from './founded';
import { isGod, unscripted } from './godMode';
import { isHome } from './blueprints';
import { award, chronicle } from './lineage';
import { daysOfFood } from './needs';
import { committedCrewWages, livingReserve } from './spendGuard';
import { mourn, unmourned } from './grief';
import { calendarOf, dayIndex, type GameState, type Structure } from './state';
import { pluralize } from './words';
import { isLegacyKind, LEGACY, legacyHold, openChoice, stageDays, stageReady, stageUsd, STAGE_MASONRY, worksOf, workOf, type Door, type LegacyKind, type LegacyWork, type Names, type Stone } from './legacyDefs';

export * from './legacyDefs';

export const LEGACY_TUNE = {
  /** Days of food in the pantry before a work opens. */
  FOOD_DAYS: 90,
  /** Cash kept back over the living reserve and the crews' wages: a stage is never paid out of it. */
  CUSHION: 60_000,
  /** The masons' pace when no crew can be hired at all: the family goes on alone. */
  ALONE: 0.5,
  /** Stone is not laid between these days of the year (November 25 to March 1). */
  FROST_FROM: 329, FROST_TO: 60,
  GRIEF: 0.15, LOST_GRIEF: 0.05, LESSON: 0.08, CAST: 0.1, PRIDE: 0.4, FAMILY_DOOR: 0.2,
  /** Heirloom seed the vault keeps, seasons. */
  SEED: 2,
  /** Neighbors at home think better of a place that opens its door, and a little of one that names everyone who worked. */
  COUNTY_GOODWILL: 6, HANDS_GOODWILL: 3, GOODWILL_YEAR: 1, GOODWILL_CAP: 90,
  /** Morale on the night of the yearly moment. */
  MOMENT: 2,
} as const;

const WATER = /^(well_hand|well_drilled|cistern|water_tower)$/;
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const lc = (k: LegacyKind): string => LEGACY[k].name.toLowerCase();
const livingAt = (s: GameState) => s.people.filter(p => { const n = s.personState.find(x => x.id === p.id)?.needs; return !!n && n.died == null && !n.left && !n.taken; });

/** Finished and standing. */
export const hasLegacy = (s: GameState, kind: LegacyKind): boolean => !!s.legacy && s.legacy.works.some(w => w.kind === kind && !!w.done && s.structures.some(x => x.id === w.id && isFinished(x)));
/** A finished structure of the kind, however it came to stand (a sandbox, a test). */
const stands = (s: GameState, kind: LegacyKind): boolean => s.structures.some(x => x.kind === kind && !x.unplaced && isFinished(x));

/** The work going up now, or null (one at a time). */
export const underWay = (s: GameState): LegacyWork | null => worksOf(s).find(w => !w.done) ?? null;

/** Whether the works are open to this place, and what is missing. */
export function legacyOpen(s: GameState): { open: boolean; why: string | null } {
  if (unscripted(s.disaster.mode)) return { open: true, why: null };
  if (!s.lineage.established && !s.lineage.founded) return { open: false, why: `opens once the place is Established (${ESTABLISHED.YEARS} years, feeding itself)` };
  if (s.disaster.phase === 'impact') return { open: false, why: 'not while the disaster is on top of you' };
  if (!s.structures.some(x => isHome(x.kind) && isFinished(x))) return { open: false, why: 'the family needs a finished home first' };
  if (!s.structures.some(x => WATER.test(x.kind) && isFinished(x))) return { open: false, why: 'the place needs its own water first' };
  if (daysOfFood(s) < LEGACY_TUNE.FOOD_DAYS) return { open: false, why: `put ${LEGACY_TUNE.FOOD_DAYS} days of food by first` };
  return { open: true, why: null };
}
/** Why this kind cannot be staked now (null = it can; not a legacy work: always null). sim/construction.ts `planProblem`. */
export function legacyProblem(s: GameState, kind: string): string | null {
  if (!isLegacyKind(kind) || unscripted(s.disaster.mode)) return null;   // (Free build and God Mode: build what you like)
  if (s.structures.some(x => x.kind === kind)) return `the place already has its ${lc(kind)}`;
  const up = underWay(s);
  if (up) return `the masons are on the ${lc(up.kind)}: one great work at a time`;
  return legacyOpen(s).why;
}

/** Who speaks for the place: the eldest grown member of the family living here. */
export function headOf(s: GameState): { id: string; name: string } | null {
  const grown = livingAt(s).filter(p => !p.kid);
  const p = [...grown].sort((a, b) => Number(!!b.kin) - Number(!!a.kin) || b.age - a.age || (a.id < b.id ? -1 : 1))[0];
  return p ? { id: p.id, name: `${p.first} ${p.last}` } : null;
}

/** A legacy building was staked (sim/construction.ts `planStructure`): open its record. */
export function beginWork(s: GameState, st: Structure): void {
  if (!isLegacyKind(st.kind)) return;
  const h = headOf(s), day = dayIndex(s.clock.t);
  (s.legacy ??= { works: [] }).works.push({ id: st.id, kind: st.kind, begun: day, byId: h?.id ?? null, by: h?.name ?? `the ${s.lineage.family} family`, paid: 0, spent: 0, stage: 0, days: 0 });
  chronicle(s, 'milestone', `${h ? h.name : 'The family'} staked out a ${lc(st.kind)}.`);
}

/** Cash that is free for a stage: over the living reserve, the crews' wages and the cushion. */
export const spareFor = (s: GameState): number => Math.max(0, Math.floor(s.money - livingReserve(s.money) - committedCrewWages(s) - LEGACY_TUNE.CUSHION));

/** Why the work's next stage cannot be paid now (null = it can). */
export function payProblem(s: GameState, id: string): string | null {
  const w = workOf(s, id), st = s.structures.find(x => x.id === id);
  if (!w || w.done || !st || isFinished(st)) return 'there is nothing to pay';
  if (openChoice(w, st.stage) === 'stone') return 'choose the stone first';
  if (w.paid > st.stage) return 'this stage is paid for';
  if (isGod(s)) return null;
  if (payWith(s) !== 'bank' || !crewMarket(s).open) return 'no masons can be hired or paid while the banks and the roads are down';
  const cost = stageUsd(w, st.stage), spare = spareFor(s);
  if (cost > spare) return `it takes ${money(cost)} of spare cash; ${spare > 0 ? `${money(spare)} is spare` : 'nothing is spare'} over the living reserve`;
  return null;
}
/** Pay for the stage the work is on. Returns why not, or null. */
export function payStage(s: GameState, id: string): string | null {
  const why = payProblem(s, id);
  if (why) return why;
  const w = workOf(s, id)!, st = s.structures.find(x => x.id === id)!, cost = stageUsd(w, st.stage);
  s.money -= cost; w.spent += cost; w.paid = st.stage + 1; w.stage = st.stage; w.days = 0;
  return null;
}

export type LegacyAnswer = { q: 'stone'; a: Stone } | { q: 'names'; a: Names } | { q: 'door'; a: Door };
/** Answer one of a work's questions. The stone is settled once the footing is paid for; the names and the door once the work is done. */
export function answerWork(s: GameState, id: string, x: LegacyAnswer): string | null {
  const w = workOf(s, id), st = s.structures.find(q => q.id === id);
  if (!w || !st) return 'no such work';
  if (w.done) return 'it is cut in stone now';
  if (x.q === 'stone') {
    if (w.paid > 1) return 'the first courses are laid';
    w.stone = x.a;
    st.finish = { wall: x.a === 'local' ? 'stone' : 'cut_stone' };
  } else if (x.q === 'names') w.names = x.a;
  else w.door = x.a;
  return null;
}

/** The masons' day: 1 a full day, 0 none (frost on laid stone, a disaster's impact), a share when the family works alone. */
export function masonDay(s: GameState, w: LegacyWork, stage: number): number {
  if (s.disaster.phase === 'impact' || !stageReady(w, stage)) return 0;
  const doy = calendarOf(s.clock).doy;
  if (STAGE_MASONRY.has(stage) && (doy >= LEGACY_TUNE.FROST_FROM || doy < LEGACY_TUNE.FROST_TO)) return 0;
  return crewMarket(s).open ? 1 : LEGACY_TUNE.ALONE;
}
/** What the masons are doing, in a line for the Works page (null once done). */
export function workLine(s: GameState, w: LegacyWork): string | null {
  const st = s.structures.find(x => x.id === w.id);
  if (!st || w.done) return null;
  const q = openChoice(w, st.stage);
  if (q) return q === 'stone' ? 'Waiting on you: which stone?' : q === 'names' ? 'Waiting on you: whose names?' : 'Waiting on you: who is the door open to?';
  if (w.paid <= st.stage) return `Waiting to be paid. It keeps: nothing is lost by waiting.`;
  if (s.disaster.phase === 'impact') return 'Tarped and left standing while the disaster passes.';
  const doy = calendarOf(s.clock).doy, days = stageDays(w, st.stage);
  if (w.days >= days) return 'The masons are done with this stage; the family\'s own hours are left.';
  if (STAGE_MASONRY.has(st.stage) && (doy >= LEGACY_TUNE.FROST_FROM || doy < LEGACY_TUNE.FROST_TO)) return `Covered for the winter: mortar will not set in frost. Day ${Math.floor(w.days)} of ${days}.`;
  if (!crewMarket(s).open) return `No masons to be had: the family goes on alone at half the pace. Day ${Math.floor(w.days)} of ${days}.`;
  return `The masons are at work: day ${Math.floor(w.days)} of ${days} on this stage.`;
}

// ── the finish ──

const FAMILY = (s: GameState): string => s.lineage.family;
/** The name it goes by. */
export function workName(s: GameState, w: Pick<LegacyWork, 'kind'>): string {
  return w.kind === 'stone_chapel' ? `${FAMILY(s)} Chapel` : w.kind === 'county_library' ? `the ${FAMILY(s)} Library` : `the ${FAMILY(s)} Observatory`;
}
/** What is cut in the stone over the door. */
export function inscription(s: GameState, w: LegacyWork): string {
  const y = w.done?.year ?? calendarOf(s.clock).year;
  if (w.names === 'lost') {
    const dead = s.people.filter(p => { const n = s.personState.find(x => x.id === p.id)?.needs; return n?.died != null && !n.taken; }).map(p => p.first);
    return dead.length ? `For ${dead.length > 6 ? `${dead.slice(0, 6).join(', ')} and ${dead.length - 6} more` : list(dead)}. ${y}` : `For those who will come after. ${y}`;
  }
  if (w.names === 'hands') return `Built by ${pluralize(livingAt(s).length, 'pair', 'pairs')} of hands, ${y}`;
  return `${w.by}, who began it. ${y}`;
}
const list = (a: string[]): string => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

function goodwill(s: GameState, n: number): void {
  for (const h of s.neighbors) if (h.status === 'home' && h.disposition < LEGACY_TUNE.GOODWILL_CAP) h.disposition = Math.min(LEGACY_TUNE.GOODWILL_CAP, h.disposition + n);
}

function finishWork(s: GameState, w: LegacyWork): string[] {
  const h = headOf(s), year = calendarOf(s.clock).year, L = s.lineage;
  w.done = { day: dayIndex(s.clock.t), year, by: h?.name ?? w.by };
  w.kept = calendarOf(s.clock).doy >= MOMENT_DOY[w.kind] ? year : year - 1;   // (its first night may still be ahead this year)
  award(L, 'works', LEGACY[w.kind].points);
  if (w.door === 'county') goodwill(s, LEGACY_TUNE.COUNTY_GOODWILL);
  if (w.names === 'hands') goodwill(s, LEGACY_TUNE.HANDS_GOODWILL);
  const began = w.byId ? s.personState.find(p => p.id === w.byId)?.needs : undefined, gone = !!w.byId && (!began || began.died != null);
  const yrs = Math.max(1, Math.round((w.done.day - w.begun) / 365)), nm = workName(s, w);
  const cap = nm[0].toUpperCase() + nm.slice(1);
  const who = gone && h ? ` ${w.by} began it and did not live to see it; ${h.name} finished it.` : ` ${w.by} began it.`;
  chronicle(s, 'milestone', `${cap} is finished after ${pluralize(yrs, 'year')}.${who} Over the door: "${inscription(s, w)}"`);
  const out = [`${cap} is finished, ${pluralize(yrs, 'year')} after the first stake.${gone ? ` ${w.by} did not live to see it.` : ''}${L.unscored ? '' : ` (+${LEGACY[w.kind].points} dynasty points)`}`];
  if (w.kind === 'stone_chapel' && unmourned(s).length) { mourn(s); out.push('The first bell was for the ones nobody had buried properly. They have been, now.'); }
  return out;
}

// ── the yearly moment ──

/** The day of the year each work keeps (a named night). */
export const MOMENT_DOY: Record<LegacyKind, number> = { stone_chapel: 305, county_library: 15, observatory: 224 };   // (All Souls, November 1; a January evening; August 12, the Perseids)

/** The evenings each work is used, in words (the Works page and the manual say it; `legacyEvening` is the rule). */
export const EVENINGS: Record<LegacyKind, string> = {
  stone_chapel: 'Lit on Sunday evenings, for a wedding, a funeral or a service, for three nights after a death, and on its own night. Dark otherwise.',
  county_library: 'Lit on Tuesday and Thursday reading evenings, and on its own night. Dark otherwise.',
  observatory: 'Lit on Friday and Saturday evenings, and on its own night. Dark otherwise.',
};
/** Why a finished work has its lamps lit at this hour, or null: it is dark on an ordinary night. (Days run from a Monday, as in sim/weekender.ts.) Presentation only. */
export function legacyEvening(s: GameState, kind: LegacyKind, hour: number): string | null {
  if (s.disaster.phase === 'impact') return null;
  const late = hour < 6, day = dayIndex(s.clock.t) - (late ? 1 : 0), dow = ((day % 7) + 7) % 7;   // (the small hours belong to the night before)
  if (kind === 'stone_chapel' && (hour >= 17 || late) && s.personState.some(p => p.needs.died != null && !p.needs.taken && !p.needs.left && day - dayIndex(p.needs.died) >= 0 && day - dayIndex(p.needs.died) < 3)) return 'a vigil';
  if (hour < 17 || hour >= 23) return null;
  const g = s.daily?.social?.active;
  if (kind === 'stone_chapel' && g && s.clock.t >= g.at - 0.05 && s.clock.t <= g.until && (g.kind === 'wedding' || g.kind === 'funeral' || g.kind === 'service')) return `a ${g.kind}`;
  if (calendarOf(s.clock).doy === MOMENT_DOY[kind]) return 'its yearly night';
  if (hour >= 22) return null;
  if (kind === 'stone_chapel') return dow === 6 ? 'the Sunday service' : null;
  if (kind === 'county_library') return dow === 1 || dow === 3 ? 'a reading evening' : null;
  return dow === 4 || dow === 5 ? 'the telescope' : null;
}

function keepMoment(s: GameState, w: LegacyWork, year: number): string {
  const n = livingAt(s).length, dead = s.personState.filter(p => p.needs.died != null).length, nm = workName(s, w);
  for (const ps of s.personState) if (ps.needs.died == null && !ps.needs.left && !ps.needs.taken) ps.needs.morale = Math.min(100, ps.needs.morale + LEGACY_TUNE.MOMENT);
  if (w.door === 'county') goodwill(s, LEGACY_TUNE.GOODWILL_YEAR);
  const crowd = w.door === 'county' ? ' Wagons and trucks stood along the drive.' : '';
  if (w.kind === 'stone_chapel') return `The bell at ${nm} was rung ${dead ? `${dead === 1 ? 'once' : `${dead} times`} for the dead and ` : ''}${n === 1 ? 'once' : `${n} times`} for the living.${crowd}`;
  if (w.kind === 'observatory') return `The August meteors: everyone lay out on the grass by ${nm} until the small hours, counting.${crowd}`;
  // a line of the chronicle from years ago, read aloud (the pick moves on a line a year: no dice)
  const old = s.lineage.chronicle.filter(c => c.year <= year - 5 && c.kind !== 'photo' && c.kind !== 'home'), c = old.length ? old[(year * 7) % old.length] : null;
  return c ? `A January night at ${nm}, and the chronicle read aloud. ${c.year}: "${c.text}"${crowd}` : `A January night at ${nm}, and the chronicle read aloud from the first page.${crowd}`;
}

/** Once a day (sim/engine.ts): the masons' days, a finished work, the yearly moment and the vault's seed. Returns log lines. */
export function legacyWorksDay(s: GameState): string[] {
  if (!s.legacy?.works.length) return [];
  const out: string[] = [], { year, doy } = calendarOf(s.clock);
  // a work whose stakes were pulled is off the books (what was paid is gone with it)
  const lost = s.legacy.works.filter(w => !s.structures.some(x => x.id === w.id));
  if (lost.length) { s.legacy.works = s.legacy.works.filter(w => !lost.includes(w)); for (const w of lost) out.push(`The ${lc(w.kind)} is given up.`); }
  for (const w of s.legacy.works) {
    const st = s.structures.find(x => x.id === w.id)!;
    if (!w.done) {
      if (isFinished(st)) { out.push(...finishWork(s, w)); continue; }
      if (w.stage !== st.stage) { w.stage = st.stage; w.days = 0; }
      w.days += masonDay(s, w, st.stage);
      continue;
    }
    if (!isFinished(st)) continue;   // its roof is off: no bell, no lamp, no reading until it is mended
    if (doy >= MOMENT_DOY[w.kind] && (w.kept ?? 0) < year) { w.kept = year; if (doy < MOMENT_DOY[w.kind] + 7) out.push(keepMoment(s, w, year)); }
    if (w.kind === 'county_library' && doy === 75 && (s.stock.seed_heirloom ?? 0) < LEGACY_TUNE.SEED) {
      s.stock.seed_heirloom = LEGACY_TUNE.SEED;
      out.push(`${pluralize(LEGACY_TUNE.SEED, 'season')} of heirloom seed came up from the library's vault for the spring.`);
    }
  }
  return out;
}

// ── the perks other systems read ──

export const hasChapel = (s: GameState): boolean => stands(s, 'stone_chapel');
/** What grief weighs with the chapel standing (1 without). */
export const griefEase = (s: GameState): number => (hasChapel(s) ? 1 - LEGACY_TUNE.GRIEF - (worksOf(s).some(w => w.kind === 'stone_chapel' && w.names === 'lost') ? LEGACY_TUNE.LOST_GRIEF : 0) : 1);
export const lessonBoost = (s: GameState): number => (stands(s, 'county_library') ? 1 + LEGACY_TUNE.LESSON : 1);
export const castBoost = (s: GameState): number => (stands(s, 'observatory') ? LEGACY_TUNE.CAST : 0);
/** Warning points: the bell carries over the whole place, the gallery sees over the trees. */
export const legacyWarning = (s: GameState): number => (stands(s, 'stone_chapel') ? LEGACY.stone_chapel.warning : 0) + (stands(s, 'observatory') ? LEGACY.observatory.warning : 0);
/** The same in words, for the Defense drawer's list of what stands. */
export const legacyWatch = (s: GameState): string[] => [...(stands(s, 'stone_chapel') ? ['chapel bell'] : []), ...(stands(s, 'observatory') ? ['observatory gallery'] : [])];
/** Morale for everyone: the pride of it, a little more where the door is kept for the family. */
export function legacyMorale(s: GameState): number {
  if (!s.legacy) return 0;
  let m = 0;
  for (const w of s.legacy.works) if (w.done && hasLegacy(s, w.kind)) m += LEGACY_TUNE.PRIDE + (w.door === 'family' ? LEGACY_TUNE.FAMILY_DOOR : 0);
  return m;
}

/** What the player could do about the works today, for the What-to-do card: a question, a stage the spare cash covers, or a first work to begin. Null: nothing. Never a one-tap buy. */
export function legacyRow(s: GameState): { title: string; sub: string } | null {
  const w = underWay(s);
  if (w) {
    const st = s.structures.find(x => x.id === w.id);
    if (!st || isFinished(st)) return null;
    const q = openChoice(w, st.stage);
    if (q) return { title: `The ${lc(w.kind)} waits on a choice`, sub: workLine(s, w)! };
    return w.paid <= st.stage && payProblem(s, w.id) === null ? { title: `The ${lc(w.kind)}: the next stage`, sub: `The masons can go on for ${money(stageUsd(w, st.stage))}. It keeps if you wait.` } : null;
  }
  if (!isGod(s) && (payWith(s) !== 'bank' || !crewMarket(s).open)) return null;   // (nobody to hire and no bank to pay from: a stake would only wait)
  const left = (Object.keys(LEGACY) as LegacyKind[]).filter(k => legacyProblem(s, k) === null);
  const first = left.length ? Math.min(...left.map(k => LEGACY[k].stages[0].usd + LEGACY[k].stages[1].usd)) : Infinity;
  return left.length && !unscripted(s.disaster.mode) && spareFor(s) >= first * 2 ? { title: 'A work to outlast you', sub: 'The place is finished and the cash is idle. A chapel, a library or an observatory takes years, and stands for good.' } : null;
}
export { legacyHold };
