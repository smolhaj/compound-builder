/**
 * Fire aftermath (docs/depth/fire_aftermath.md). After a wildfire or a house fire has burned buildings, Standard plays a chain of decisions over the
 * following weeks instead of paying the insurer's check on the spot: assess and list what burned, file the claim (the records may have burned in the
 * house), accept or decline the neighbors' help while hostile ones circle the salvage, answer the smoke, choose where the family lives and whether to
 * rebuild, and carry a burn scar that raises slide risk for two years unless the slope is worked. Cozy and Hardcore keep the old instant check.
 *
 * Real-world anchors (the same numbers are in the card text): claims settle in about 30 to 60 days (45 days on a plain claim, 30 with a public
 * adjuster, who takes 10 percent); the proof of loss is due in about 60 days; loss-of-use cover pays living costs (about $60 a day for 60 days here); a worn
 * N95 filters about 95 percent of smoke (counted as 80 percent, since fit is never perfect); a cloth mask about half; debris flows after a fire are worst in
 * the first two rainy seasons and fall away over about two years (USGS); mulching a burned slope cuts erosion by well over half.
 * State lives in `disaster.fx.aftermath` (JSON-safe, the save-v98 bag), so there is no save bump. Pure; no THREE.
 */
import { calendarOf, dayIndex, type GameState, type Structure } from './state';
import { kindBag } from './physical';
import { materialsValue } from './paperwork';
import { isHome } from './blueprints';
import { addWork, isFinished } from './construction';
import { fireDepthOn } from './fireResponse';
import { feltOf } from './felt/state';
import { log } from './economy';
import { addBurnScar } from './raidDamage';
import { houseOf, recordFavor } from './neighborLedger';
import { mulberry32 } from './rng';
import { familyLabel } from './words';
import { adultsOf } from './felt/cardFx';
import { sentenceName } from './kindName';

export interface Aftermath {
  day0: number;
  src: 'wildfire' | 'house';
  lost: Array<{ kind: string; value: number }>;
  homeLost: boolean;
  /** The policy was in force and the banks were working when it burned. */
  covered: boolean;
  /** Papers: a fire-rated safe or an underground room keeps them; otherwise they burn with the house. */
  records: 'kept' | 'burned';
  inventory?: 'full' | 'rough';
  claim: 'open' | 'filed' | 'paid' | 'lapsed' | 'none';
  by?: 'self' | 'adjuster';
  payDay?: number; pay?: number; fee?: number;
  air?: 'masks' | 'cloth' | 'none';
  shelter?: 'outbuildings' | 'rebuild' | 'rent';
  rentDue?: number;
  helped?: 'work' | 'paid' | 'declined';
  circle?: 'watch' | 'lock' | 'ignore';
  circled?: boolean;
}

export const CLAIM = { selfDays: 45, adjusterDays: 30, fileByDays: 60, adjusterFee: 0.1, aleDay: 60, aleDays: 60, rough: 0.7, recordsBurnedSelf: 0.8, recordsBurnedAdjuster: 0.95 } as const;
export const AIR_MULT = { masks: 0.2, cloth: 0.5, none: 1 } as const;
export const RENT_MONTH = 1500, REBUILD_CREW_SHARE = 0.12, REBUILD_CREW_HOURS = 80, LOCK_USD = 90, WATCH_HOURS = 12;
export const MASK_USD = (people: number): number => 40 + 12 * people;
export const SCAR_DAYS = 730, SCAR_PEAK = 3;

export const aftermathOf = (s: GameState): Aftermath | null => (s.disaster.fx?.aftermath as Aftermath | undefined) ?? null;
const sinceDay = (s: GameState, am: Aftermath): number => dayIndex(s.clock.t) - am.day0;

const UNDERGROUND = /^(bunker_|root_cellar)/;
/** Do the papers survive a house fire here? A fire-rated safe or a finished underground room. */
export const papersSafe = (s: GameState): boolean => (s.stock.gun_safe ?? 0) >= 1 || s.structures.some(x => UNDERGROUND.test(x.kind) && isFinished(x));

/** A fire has burned these buildings: open (or add to) the aftermath. Standard only. `scars` adds the charred ground and its cleanup jobs (a raid fire has made its own). */
export function startAftermath(s: GameState, src: Aftermath['src'], burned: readonly Structure[], scars: boolean): void {
  if (!fireDepthOn(s) || !burned.length) return;
  const day = dayIndex(s.clock.t);
  let am = aftermathOf(s);
  if (!am || day - am.day0 > 30 || am.claim !== 'open') {
    am = kindBag(s, 'aftermath', () => ({}) as Aftermath);
    Object.assign(am, { day0: day, src, lost: [], homeLost: false, covered: s.paper.insured && s.disaster.tracks.banks >= 0.5, records: 'kept', claim: 'open' } satisfies Aftermath);
    for (const k of ['inventory', 'by', 'payDay', 'pay', 'fee', 'air', 'shelter', 'rentDue', 'helped', 'circle', 'circled'] as const) delete am[k];
    if (!am.covered) am.claim = 'none';
  }
  for (const st of burned) {
    am.lost.push({ kind: st.kind, value: Math.round(materialsValue(st.kind) * (st.kind.startsWith('well_') ? 0.2 : 1)) });
    if (isHome(st.kind)) am.homeLost = true;
    if (scars) addBurnScar(s, st.x, st.z, sentenceName(st.kind));
  }
  if (am.homeLost && !papersSafe(s)) am.records = 'burned';
  log(s, am.covered ? `The fire is out. List what burned and file the claim: the insurer wants it within ${CLAIM.fileByDays} days.${am.records === 'burned' ? ' The papers were in the house and are gone.' : ''}` : 'The fire is out. There was no policy paying, so everything that burned is ours to rebuild.');
}

export const lostValue = (am: Aftermath): number => am.lost.reduce((a, x) => a + x.value, 0);
/** What the insurer would pay, the days it takes and the adjuster's fee, for each way of filing. */
export function claimQuote(am: Aftermath, by: 'self' | 'adjuster', inventory: 'full' | 'rough' = am.inventory ?? 'rough'): { pay: number; days: number; fee: number } {
  const rec = am.records === 'burned' ? (by === 'adjuster' ? CLAIM.recordsBurnedAdjuster : CLAIM.recordsBurnedSelf) : 1;
  const ale = am.homeLost ? CLAIM.aleDay * CLAIM.aleDays : 0;
  const pay = Math.round((lostValue(am) * (inventory === 'full' ? 1 : CLAIM.rough) * rec + ale) / 10) * 10;
  return { pay, days: by === 'adjuster' ? CLAIM.adjusterDays : CLAIM.selfDays, fee: by === 'adjuster' ? Math.round(pay * CLAIM.adjusterFee) : 0 };
}

/** Neighbors who would come to help, and those who are circling. */
export function helpers(s: GameState): Array<{ id: string; name: string }> {
  return s.neighbors.filter(n => n.status === 'home' && n.members > 0 && n.disposition >= 55 && !(s.ledger?.houses[n.id]?.grudge)).sort((a, b) => b.disposition - a.disposition).slice(0, 2).map(n => ({ id: n.id, name: familyLabel(n.name) }));
}
export const hostiles = (s: GameState): string[] => s.neighbors.filter(n => n.status === 'home' && n.members > 0 && (n.disposition < 35 || (s.ledger?.houses[n.id]?.grudge ?? 0) >= 2)).map(n => n.id);

/** The slide-risk multiplier of a wildfire's burn scar (1 with none): the peak at the start, down to 1 over two years, cut by mulch or check dams. */
export function scarMult(s: GameState): number {
  const am = aftermathOf(s);
  if (!am || am.src !== 'wildfire') return 1;
  const left = 1 - sinceDay(s, am) / SCAR_DAYS;
  if (left <= 0) return 1;
  const w = feltOf(s)?.cards.done['wildfire:burn_scar'];
  return 1 + (SCAR_PEAK - 1) * left * (w === 'contract' ? 0.35 : w === 'seed' ? 0.65 : 1);
}

function theft(s: GameState, am: Aftermath, r: () => number): void {
  const n = hostiles(s).length;
  if (!n) return;
  const k = Math.min(0.5, 0.12 * n) * (am.shelter === 'rent' ? 2 : 1) * (am.circle === 'lock' ? 0.4 : 1);
  const took: string[] = [];
  for (const id of ['lumber', 'hardware', 'roofing'] as const) { const have = Math.floor(s.stock[id] ?? 0), n2 = Math.floor(have * k * (0.7 + 0.6 * r())); if (n2 > 0) { s.stock[id] = have - n2; took.push(`${n2} ${id}`); } }
  if (took.length) log(s, `Salvage walked off the burned yard in the night: ${took.join(', ')}. Somebody was circling.`);
}

/** Once a day: the claim pays, the smoke makes people ill, the rent falls due, the unanswered circling is settled. */
export function aftermathDay(s: GameState): void {
  const am = aftermathOf(s);
  if (!am) return;
  const day = dayIndex(s.clock.t), d = day - am.day0;
  if (am.claim === 'open' && d > CLAIM.fileByDays) { am.claim = 'lapsed'; log(s, 'The deadline to file passed and the insurer closed the claim without a check.'); }
  if (am.claim === 'filed' && day >= (am.payDay ?? 0)) { const net = (am.pay ?? 0) - (am.fee ?? 0); s.money += net; am.claim = 'paid'; log(s, `The claim was paid: $${net.toLocaleString('en-US')}${am.fee ? ` after the adjuster's $${am.fee.toLocaleString('en-US')}` : ''}.`); }
  if (am.shelter === 'rent' && am.rentDue != null && day >= am.rentDue) { s.money -= RENT_MONTH; am.rentDue = undefined; log(s, `The second month's rent in town: $${RENT_MONTH.toLocaleString('en-US')}.`); }
  if (d >= 13 && !am.circled) { am.circled = true; am.circle ??= 'ignore'; if (am.circle === 'ignore' || am.circle === 'lock') theft(s, am, mulberry32(s.seed * 4093 + day * 7 + 1)); }
  if (d >= 0 && d <= 14) {
    const r = mulberry32(s.seed * 4001 + day * 13 + 3), m = AIR_MULT[am.air ?? 'none'], base = d < 7 ? 0.06 : 0.03;
    let n = 0;
    s.personState.forEach((ps, i) => { if (ps.needs.died != null) return; if (r() < base * (s.people[i]?.kid ? 2 : 1) * m) { ps.needs.hurt.push({ what: 'smoke inhalation', sev: 12 }); n++; } });
    if (n) log(s, `Smoke and ash from the burned ground: ${n === 1 ? 'one person is' : `${n} people are`} coughing and short of breath.`);
  }
}

/** Resolve a card's effect. `ok` false means nothing was done (not enough cash), and the card stays open. */
export function resolveAftermath(s: GameState, id: string, choice: string): { line: string; ok: boolean } {
  const am = aftermathOf(s);
  if (!am) return { line: 'That decision has passed.', ok: false };
  const adults = adultsOf(s), day = dayIndex(s.clock.t);
  const hours = (h: number): void => { for (const { ps } of adults) ps.fatigue = Math.max(0, Math.min(100, (ps.fatigue ?? 0) + (h * 2) / Math.max(1, adults.length))); };
  const no = (line: string) => ({ line, ok: false }), yes = (line: string) => ({ line, ok: true });
  const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
  switch (id) {
    case 'fa_assess':
      if (choice === 'walk') { hours(5); am.inventory = 'full'; return yes('The family walked the ground with a notebook and listed every loss.'); }
      am.inventory = 'rough'; return yes('You wrote a rough list from memory.');
    case 'fa_claim': {
      const by = choice === 'adjuster' ? 'adjuster' : 'self', q = claimQuote(am, by);
      if (by === 'self') hours(4);
      am.claim = 'filed'; am.by = by; am.pay = q.pay; am.fee = q.fee; am.payDay = day + q.days;
      return yes(`Claim filed${by === 'adjuster' ? ' through a public adjuster' : ''}: about ${usd(q.pay)} in ${q.days} days${q.fee ? `, less his ${usd(q.fee)}` : ''}.`);
    }
    case 'fa_smoke': {
      const cost = (s.stock.filter_set ?? 0) >= 1 ? 0 : MASK_USD(s.people.length);
      if (choice === 'masks') { if (s.money < cost) return no(`The masks and filters cost ${usd(cost)}.`); s.money -= cost; am.air = 'masks'; return yes('Masks on whoever is outside, and a box fan with a filter running in the sleeping room.'); }
      if (choice === 'cloth') { hours(4); am.air = 'cloth'; return yes('The ash is wetted down and everyone wears a wet cloth over the face.'); }
      am.air = 'none'; return yes('Nobody covered up.');
    }
    case 'fa_neighbors': {
      const hs = helpers(s), home = s.structures.find(x => isHome(x.kind) && !isFinished(x));
      if (choice === 'decline' || !hs.length) { am.helped = 'declined'; return yes('You thanked them and said you would manage.'); }
      if (choice === 'pay' && s.money < 150 * hs.length) return no(`Squaring it in cash is ${usd(150 * hs.length)}.`);
      for (const h of hs) { const n = s.neighbors.find(x => x.id === h.id)!; n.disposition = Math.min(100, n.disposition + (choice === 'pay' ? 8 : 6)); if (choice === 'accept') recordFavor(s, h.id, -100); else { s.money -= 150; houseOf(s, h.id).lastSwap = day; } }
      s.stock.canned += hs.length * 2; s.gate.humanity = Math.min(100, s.gate.humanity + 3);
      const used = home ? addWork(s, home, 24 * hs.length) : 0;
      am.helped = choice === 'pay' ? 'paid' : 'work';
      return yes(`${hs.map(h => h.name).join(' and ')} came with tools and a pot of food${used > 0 ? ` and worked ${Math.round(used)} hours on the house` : ''}${choice === 'accept' ? '. The family owes them one.' : '; you squared it in cash.'}`);
    }
    case 'fa_circle':
      if (choice === 'watch') { hours(WATCH_HOURS); am.circle = 'watch'; am.circled = true; return yes('The family took turns watching the yard at night.'); }
      if (choice === 'lock') { if (s.money < LOCK_USD) return no(`A hasp, chain and lock cost ${usd(LOCK_USD)}.`); s.money -= LOCK_USD; am.circle = 'lock'; return yes('The salvage is chained inside the shop.'); }
      am.circle = 'ignore'; return yes('You left the yard as it was.');
    case 'fa_shelter': {
      const home = s.structures.find(x => isHome(x.kind) && !isFinished(x));
      if (choice === 'rebuild') {
        const price = rebuildCrewUsd(am);
        if (s.money < price) return no(`A framing crew costs ${usd(price)}.`);
        s.money -= price; am.shelter = 'rebuild';
        const used = home ? addWork(s, home, REBUILD_CREW_HOURS) : 0;
        return yes(`A crew started the house at once: ${usd(price)}, ${Math.round(used)} hours done${used < 1 ? ' (they are waiting on materials)' : ''}. The family sleeps in the outbuildings.`);
      }
      if (choice === 'rent') { if (s.money < RENT_MONTH) return no(`A month's rent in town is ${usd(RENT_MONTH)}.`); s.money -= RENT_MONTH; am.shelter = 'rent'; am.rentDue = day + 30; return yes('The family took a rental in town for two months. The yard is empty at night.'); }
      am.shelter = 'outbuildings';
      const r = mulberry32(s.seed * 4219 + day), cold = (calendarOf(s.clock).doy >= 300 || calendarOf(s.clock).doy <= 90) ? 2 : 1;
      s.personState.forEach(ps => { if (ps.needs.died == null) { ps.needs.morale = Math.max(0, ps.needs.morale - 4); if (r() < 0.12 * cold) ps.needs.hurt.push({ what: 'fever', sev: 25 }); } });
      return yes('The family bunks in the barn and the shop. It is free and it is crowded.');
    }
  }
  return no('');
}

/** The framing crew's price: 12 percent of the lost house's materials, at least $1,500. */
export const rebuildCrewUsd = (am: Aftermath): number => Math.max(1500, Math.round(am.lost.filter(x => isHome(x.kind)).reduce((a, x) => a + x.value, 0) * REBUILD_CREW_SHARE));
