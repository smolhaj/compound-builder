/**
 * Wealthy places over 30 years, with and without the legacy works (measurement only, off by default; docs/depth/legacy_projects.md).
 * Every place starts finished and rich: homes, wells, fields, power, a clinic, a schoolroom, towers, a steel ring, eight people, rifles and gear stand on day 0 and the bank holds $3M, so
 * what is measured is what a finished, wealthy place does with its years, not how it got there. The expert bot's judgment (sim/fuzz/expertBot.ts, cardBot.ts) then runs it on Steward.
 * Game j has the same world (region, disaster, seed, difficulty) in both arms, and the "after" arm goes on from the "before" arm's own year 12, the first day a work can open
 * (nothing before it can differ: sim/legacyWorks.test.ts, and LEGACYLONG_PROVE plays the first ten years on both builds and compares a hash of the whole state).
 * Resumable: the state is written to LEGACYLONG_DIR once a game year and when HARNESS_UNTIL comes, so any number of short runs adds up.
 *
 *   LEGACYLONG=20 LEGACYLONG_ARM=before|after LEGACYLONG_SHARD=0/3 HARNESS_UNTIL=<ms> LEGACYLONG_DIR=/tmp/legacylong npx vitest run scripts/legacyLong.test.ts
 */
import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { newGame, type GameState, type Structure } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { listings, affordable, CLASSIC } from '../src/sim/site';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { isFinished, planProblem, planStructure } from '../src/sim/construction';
import { layCloseRing } from '../src/sim/closeRing';
import { hireGuard } from '../src/sim/guards';
import { buyAmmo, buyGun } from '../src/sim/armory';
import { daysOfFood } from '../src/sim/needs';
import { foodLine, orderProblem, placeOrder } from '../src/sim/economy';
import { resolve } from '../src/sim/encounters';
import { resolveAftermath } from '../src/sim/aftermath';
import { retireAndContinue } from '../src/sim/founded';
import { setAutopilot } from '../src/sim/autopilot';
import { cardTurn, newCardLog, seasonalStance } from '../src/sim/fuzz/cardBot';
import { feltTurn, raidStance, welcomeStance } from '../src/sim/fuzz/expertBot';
import { missLines, waiters } from '../src/sim/stalls';
import { timeUp } from './harnessResume';

const N = Number(process.env.LEGACYLONG ?? 0), ARM = process.env.LEGACYLONG_ARM ?? 'before', DIR = process.env.LEGACYLONG_DIR ?? '/tmp/legacylong';
const [SH, SHN] = (process.env.LEGACYLONG_SHARD ?? '0/1').split('/').map(Number), PROVE = Number(process.env.LEGACYLONG_PROVE ?? 0);
const Y = 365, OPEN = 12 * Y, END = 30 * Y, DIFFS = ['cozy', 'standard', 'standard', 'hardcore'] as const;
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

interface Tally { day: number; at: Record<string, { cash: number; alive: number; dead: number; built: number }>; dead10: number; hash10: number; quiet: number; days12: number; lastAsk: string; established: number | null; founded: number | null; over: string | null; ms: number }
interface Saved { s: GameState; T: Tally }
const file = (kind: string, j: number) => `${DIR}/${kind}-${j}.json`;
const load = (f: string): Saved => JSON.parse(readFileSync(f, 'utf8')) as Saved;

/** The finished place: what a rich player has standing by about year three, laid out round the middle of the lot. */
const PLACE = ['log_house', 'cottage', 'cottage', 'guest_house', 'well_drilled', 'well_drilled', 'cistern', 'root_cellar', ...Array.from({ length: 16 }, () => 'field'), 'garden', 'garden', 'garden', 'greenhouse', 'orchard', 'orchard', 'barnyard', 'chicken_coop', 'workshop', 'forge', 'solar_array', 'solar_farm', 'battery_bank',
  'clinic', 'schoolroom', 'meeting_hall', 'watchtower_wood', 'watchtower_wood', 'watchtower_wood', 'septic'];
function start(j: number): Saved {
  const r = mulberry32(j * 104729 + 7), seed = 7000 + j, region = REGIONS[j % REGIONS.length], kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind;
  const site = listings(seed, region, undefined, 6, 3_000_000).find(l => affordable(l, 3_000_000) && l.acres >= 20) ?? CLASSIC;
  const s = newGame(seed, 105, 2027, { site: structuredClone(site), lifestyle: 'fulltime', mode: 'scenario', peace: 'medium', kind, dayJobs: true, grid: true, difficulty: DIFFS[j % 4] });
  s.money = 3_000_000;
  const h = s.site.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
  s.structures = [];
  PLACE.forEach((k, i) => { const a = i * 2.4, q = 3.5 + 2.6 * Math.sqrt(i); s.structures.push({ id: `rp${i}`, kind: k, x: cx + Math.cos(a) * q, z: cz + Math.sin(a) * q, rot: i % 4, stage: 99, done: 0, supplied: true, finishedAt: 0, permit: 'ok' } as Structure); });
  s.utilities.lit = s.structures.map(x => x.id);
  layCloseRing(s);
  for (const x of s.perimeter) { x.kind = 'steel_wall'; x.done = x.hours; x.supplied = true; x.finishedAt = 0; }
  const base = s.people.slice(), bs = s.personState.slice();
  for (let i = 0; s.people.length < 8; i++) { const k = i % base.length; if (base[k].elder) continue; const p = structuredClone(base[k]), ps = structuredClone(bs[k]); p.id = ps.id = `k${i}`; p.first = `${p.first} ${i + 2}`; s.people.push(p); s.personState.push(ps); }
  Object.assign(s.stock, { staples: 150, canned: 400, hardware: 80, firewood: 50, fuel: 60, meds: 12, antibiotics: 8, seed: 40, hygiene: 60, lids: 400, clinic_suite: 1, radio_mast: 1, gate_house: 1, cameras: 1, driveway_alarm: 1, floodlights: 1, radios: 1, steel_door: 1, sandbags: 20, ham_rig: 1, pump: 2, hand_pump: 1, ifak: 10, plate_carrier: 8 });
  for (let i = 0; i < 8; i++) buyGun(s, i % 2 ? 'ruger_mini14' : 'mossberg_500');
  buyAmmo(s, '556', 60); buyAmmo(s, '12ga', 40);
  setAutopilot(s, 'steward');
  return { s, T: { day: 0, at: {}, dead10: 0, hash10: 0, quiet: 0, days12: 0, lastAsk: '', established: null, founded: null, over: null, ms: 0 } };
}

type Bot = (s: GameState) => void;
/** The "after" arm: what a player who wants the works does. Stakes the next one when it opens, answers its questions, pays a stage when the spare cash covers it one and a half times. */
async function legacyBot(): Promise<Bot> {
  const L = await import('../src/sim/legacyWorks');
  return s => {
    const w = L.underWay(s);
    if (!w) {
      const k = L.LEGACY_KINDS.find(q => planProblem(s, q) === null), h = s.site.home;
      if (k && L.spareFor(s) > 2 * (L.LEGACY[k].stages[0].usd + L.LEGACY[k].stages[1].usd)) planStructure(s, k, h.x0 + 6 + 5 * L.worksOf(s).length, h.z0 + 6, 0).permit = 'ok';
      return;
    }
    const st = s.structures.find(x => x.id === w.id)!;
    if (!w.stone) L.answerWork(s, w.id, { q: 'stone', a: s.seed % 2 ? 'local' : 'cut' });
    if (st.stage >= 3 && !w.names) { L.answerWork(s, w.id, { q: 'names', a: (['founders', 'lost', 'hands'] as const)[s.seed % 3] }); L.answerWork(s, w.id, { q: 'door', a: s.seed % 2 ? 'county' : 'family' }); }
    if (L.payProblem(s, w.id) === null && L.spareFor(s) >= 1.5 * L.stageUsd(w, st.stage)) L.payStage(s, w.id);
  };
}

const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null && !p.needs.left).length, dead = (s: GameState) => s.personState.filter(p => p.needs.died != null).length;
/** Play one game on to `to`, or until the time is up. Returns true when it is there (or over). */
function playOn(v: Saved, to: number, bot: Bot | null, save: (v: Saved) => void): boolean {
  let s = v.s; const T = v.T, log = newCardLog(); let t0 = Date.now();
  const keep = () => { v.s = s; T.ms += Date.now() - t0; t0 = Date.now(); save(v); };
  for (; T.day < to && !T.over; T.day++) {
    const day = T.day;
    if (day === 30) { hireGuard(s); hireGuard(s); }
    s = step(s, 1);
    let card = false;
    cardTurn(s, 'careful', log); feltTurn(s);
    if (day % 5 === 0) {
      if (daysOfFood(s) < 270 && !s.orders.some(o => o.status === 'ordered' && o.lines.some(l => l.food || l.material === 'staples'))) { const l = [{ material: 'staples' as const, qty: 60 }]; if (!orderProblem(s, l)) placeOrder(s, l); void foodLine; }
      const want = waiters(s).flatMap(x => missLines(s, x.miss)); if (want.length && s.money > 60_000 && !orderProblem(s, want)) placeOrder(s, want);
      bot?.(s);
    }
    for (let k = 0; s.gate.pending && k < 5; k++) {
      const e = s.gate.pending, fed = daysOfFood(s) > 200 && alive(s) < 12; card = true;
      const st = seasonalStance('careful', e as never, () => {}) ?? (e.kind === 'ransom' ? 'pay' as const : ['arrival', 'kin', 'shelter', 'trial_end', 'refugees'].includes(e.kind) ? welcomeStance(e, fed) : raidStance(s, e));
      resolve(s, e.stances.includes(st) ? st : e.stances[0]); s.gate.card = null;
      if (s.gate.aftermath) resolveAftermath(s, 'treat_release');
    }
    if (s.ending && !s.ending.continued) { if (s.ending.kind === 'wipe') T.over = 'wipe'; else if (s.ending.kind === 'founded') retireAndContinue(s); else s.ending.continued = true; }
    if (!T.over && alive(s) === 0) T.over = 'gone';
    if (s.lineage.established && T.established === null) T.established = +(day / Y).toFixed(1);
    if (s.lineage.founded && T.founded === null) T.founded = +(day / Y).toFixed(1);
    if (day < 10 * Y) T.dead10 = dead(s);
    if (day === 10 * Y - 1) { let h = 0; const t = JSON.stringify({ ...s, version: 0 }); for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; T.hash10 = h; }
    const ask = s.weekly?.ask ? `w${s.weekly.ask.kind}@${s.weekly.ask.week}` : ''; if (ask && ask !== T.lastAsk) card = true; T.lastAsk = ask || T.lastAsk;
    if (day >= OPEN) { T.days12++; if (!card && !s.structures.some(x => !isFinished(x) && !x.unplaced)) T.quiet++; }
    if ((day + 1) % Y === 0) { T.at[(day + 1) / Y] = { cash: Math.round(s.money), alive: alive(s), dead: dead(s), built: s.structures.filter(isFinished).length }; if (day + 1 === OPEN) { T.day++; keep(); writeFileSync(file('mid', J), JSON.stringify(v)); T.day--; } }
    if ((day + 1) % Y === 0 || (day % 20 === 0 && timeUp())) { T.day++; keep(); T.day--; if (timeUp()) { T.day++; return false; } }
  }
  keep();
  return true;
}
let J = 0;

describe.skipIf(!N)('wealthy places, 30 years', () => {
  it('plays them', async () => {
    mkdirSync(DIR, { recursive: true });
    const bot = ARM === 'after' ? await legacyBot() : null; let n = 0;
    for (let j = 0; j < N; j++) {
      if (j % SHN !== SH || timeUp()) continue;
      J = j; n++;
      const mine = file(ARM, j), to = PROVE ? PROVE * Y : END;
      if (ARM === 'after' && !existsSync(mine) && !existsSync(file('mid', j))) continue;   // (its first twelve years are still being played, or it did not live to see them)
      const v = existsSync(mine) ? load(mine) : ARM === 'after' ? load(file('mid', j)) : start(j);
      if (v.T.over || v.T.day >= to) continue;
      if (ARM === 'after') { const { migrate } = await import('../src/sim/save/migrations'); v.s = migrate(v.s); }
      playOn(v, to, bot, x => writeFileSync(mine, JSON.stringify(x)));
    }
    expect(n).toBeGreaterThanOrEqual(0);
  }, 24 * 3_600_000);
});
