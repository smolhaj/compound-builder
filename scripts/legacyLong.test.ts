/**
 * Wealthy places over 30 years, with and without the legacy works (measurement only, off by default; docs/depth/legacy_projects.md).
 * Every place starts finished and rich: homes, wells, fields, power, a clinic, a schoolroom, towers and a steel ring stand on day 0 and the bank holds FUNDS ($3M) less the land, so
 * what is measured is what a finished, wealthy place does with its years, not how it got there. The "homestead" bot then runs it: feeds it, talks to who comes, never spends for its own sake.
 * Game j has the same world (region, disaster, seed, difficulty) in both arms; LEGACY=1 lets the bot start and pay for the works once they open.
 *
 *   LEGACYLONG=20 LEGACYLONG_YEARS=30 [LEGACY=1] [LEGACYLONG_IDS=0,3] [HARNESS_RESUME=1 HARNESS_UNTIL=<ms>] LEGACYLONG_OUT=/tmp/legacy.jsonl npx vitest run scripts/legacyLong.test.ts
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { play, siteFor, HOOKS } from './playtest.test';
import { REGION_IDS, PLAYABLE, type RegionId } from '../src/sim/regions';
import { SURPRISE_POOL, type DisasterKind } from '../src/sim/disaster';
import { mulberry32 } from '../src/sim/rng';
import { isFinished } from '../src/sim/construction';
import { layCloseRing } from '../src/sim/closeRing';
import { hireGuard } from '../src/sim/guards';
import type { GameState, Structure } from '../src/sim/state';
import { doneKeys, timeUp } from './harnessResume';

const N = Number(process.env.LEGACYLONG ?? 0), YEARS = Number(process.env.LEGACYLONG_YEARS ?? 30);
const DIFFS = ['standard', 'cozy', 'standard', 'hardcore'] as const;
const REGIONS = REGION_IDS.filter(r => PLAYABLE.has(r)) as RegionId[];

/** The finished place: what a rich player has standing by about year three, laid out round the camp. */
const PLACE = ['log_house', 'cottage', 'cottage', 'well_drilled', 'well_drilled', 'cistern', 'root_cellar', 'field', 'field', 'field', 'field', 'garden', 'garden', 'orchard', 'barnyard', 'chicken_coop', 'workshop', 'forge', 'solar_array', 'solar_farm', 'battery_bank',
  'clinic', 'schoolroom', 'meeting_hall', 'watchtower_wood', 'watchtower_wood', 'watchtower_wood', 'septic'];
function finishPlace(s: GameState): void {
  const h = s.site.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
  PLACE.forEach((kind, i) => { const a = i * 2.4, r = 3.5 + 2.6 * Math.sqrt(i); s.structures.push({ id: `rp${i}`, kind, x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, rot: i % 4, stage: 99, done: 0, supplied: true, finishedAt: 0, permit: 'ok' } as Structure); });
  s.utilities.lit = s.structures.map(x => x.id);
  layCloseRing(s);
  for (const r of s.perimeter) { r.kind = 'steel_wall'; r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
  Object.assign(s.stock, { staples: Math.max(s.stock.staples, 60), canned: Math.max(s.stock.canned, 300), hardware: 60, firewood: 40, fuel: 40, meds: 8, seed: 12 });
}

/** The LEGACY=1 arm: what a player who wants the works does. Stakes the next one when it opens, answers its questions, pays a stage when the spare cash covers it twice. */
async function legacyBot(): Promise<(s: GameState, day: number) => void> {
  const L = await import('../src/sim/legacyWorks'), C = await import('../src/sim/construction');
  return (s, day) => {
    if (day % 5) return;
    const w = L.underWay(s);
    if (!w) {
      const k = L.LEGACY_KINDS.find(q => C.planProblem(s, q) === null), h = s.site.home;
      if (k && L.spareFor(s) > 2 * (L.LEGACY[k].stages[0].usd + L.LEGACY[k].stages[1].usd)) { const st = C.planStructure(s, k, h.x0 + 6 + 5 * L.worksOf(s).length, h.z0 + 6, 0); st.permit = 'ok'; }
      return;
    }
    const st = s.structures.find(x => x.id === w.id)!;
    if (!w.stone) L.answerWork(s, w.id, { q: 'stone', a: s.seed % 2 ? 'local' : 'cut' });
    if (st.stage >= 3 && !w.names) { L.answerWork(s, w.id, { q: 'names', a: (['founders', 'lost', 'hands'] as const)[s.seed % 3] }); L.answerWork(s, w.id, { q: 'door', a: s.seed % 2 ? 'county' : 'family' }); }
    if (L.payProblem(s, w.id) === null && L.spareFor(s) >= 1.5 * L.stageUsd(w, st.stage)) L.payStage(s, w.id);
  };
}
let BOT: ((s: GameState, day: number) => void) | null = null;

function runOne(j: number) {
  const r = mulberry32(j * 104729 + 7), seed = 7000 + j, diff = DIFFS[j % 4], region = REGIONS[j % REGIONS.length];
  const kind = SURPRISE_POOL[Math.floor(r() * SURPRISE_POOL.length)] as DisasterKind;
  process.env.DIFF = diff; process.env.LIFESTYLE = 'fulltime'; process.env.FUNDS ??= '3000000';
  const at: Record<string, { cash: number; alive: number; dead: number; built: number }> = {};
  const quiet = { before12: 0, after12: 0, days12: 0 };
  let dead10 = 0, lastAsk = '', sawCard = false, established: number | null = null, hash10 = 0;
  const alive = (s: GameState) => s.personState.filter(p => p.needs.died == null && !p.needs.left).length, dead = (s: GameState) => s.personState.filter(p => p.needs.died != null).length;
  HOOKS.gate = () => { sawCard = true; };
  HOOKS.day = (s, day) => {
    if (day === 0) finishPlace(s);
    if (day === 30) { hireGuard(s); hireGuard(s); }
    BOT?.(s, day);
    if (day % 365 === 0 && [1, 5, 10, 12, 15, 20, 25, 30].includes(day / 365)) at[day / 365] = { cash: Math.round(s.money), alive: alive(s), dead: dead(s), built: s.structures.filter(isFinished).length };
    if (day <= 3650) dead10 = dead(s);
    if (day === 3650) { let h = 0; const t = JSON.stringify({ ...s, version: 0 }); for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; hash10 = h; }
    if (s.lineage.established && established === null) established = +(day / 365).toFixed(1);
    const ask = s.weekly?.ask ? `w${s.weekly.ask.kind}@${s.weekly.ask.week}` : '', ch = s.lineage?.chain?.ask ? `c${s.lineage.chain.kind}@${s.lineage.chain.ask.due}` : '', key = ask + ch;
    const card = sawCard || (key !== '' && key !== lastAsk); sawCard = false; if (key) lastAsk = key;
    const busy = card || s.structures.some(x => !isFinished(x) && !x.unplaced) || s.orders.some(o => o.status === 'ordered');
    if (day < 12 * 365) { if (!busy) quiet.before12++; } else { quiet.days12++; if (!busy) quiet.after12++; }
  };
  const t0 = Date.now(); let res: ReturnType<typeof play> | undefined, err: string | undefined;
  try { res = play('homestead', kind, seed, 'medium', siteFor(seed, region), YEARS); } catch (e) { err = String((e as Error).stack ?? e).slice(0, 500); } finally { HOOKS.day = HOOKS.gate = undefined; }
  const s = res?.s;
  return { j, arm: process.env.LEGACY ? 'after' : 'before', seed, diff, region, kind, err, ending: res?.ending, days: s ? Math.floor(s.clock.t) : 0, established, founded: s?.lineage.founded?.year ?? null, at, dead10, hash10, works: (s?.legacy?.works ?? []).map(w => ({ kind: w.kind, begun: +(w.begun / 365).toFixed(1), done: w.done ? +(w.done.day / 365).toFixed(1) : null, spent: w.spent })), dead: s ? dead(s) : null, alive: s ? alive(s) : null, quiet, causes: res?.causes, end: res?.endMoney, bugs: res?.bugs, ms: Date.now() - t0 };
}

describe.skipIf(!N)('wealthy places, 30 years', () => {
  it('plays them', async () => {
    if (process.env.LEGACY) BOT = await legacyBot();
    const out = process.env.LEGACYLONG_OUT ?? '/tmp/legacylong.jsonl', done = doneKeys(out, (g: { j: number; arm: string }) => `${g.arm}:${g.j}`), arm = process.env.LEGACY ? 'after' : 'before';
    let n = 0;
    for (const j of process.env.LEGACYLONG_IDS?.split(',').map(Number) ?? Array.from({ length: N }, (_, i) => i)) { if (timeUp()) break; n++; if (!done.has(`${arm}:${j}`)) appendFileSync(out, JSON.stringify(runOne(j)) + '\n'); }
    expect(n).toBeGreaterThan(0);
  }, 24 * 3_600_000);
});
