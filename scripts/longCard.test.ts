/**
 * What the "What to do now" card says over a long game (measurement only, off by default). A player who presses only the card's own one-tap
 * buttons (order, hire, stake, stock, treat) plays YEARS years; every ten days the card is read. Prints, per game: the longest spell with the same
 * card, the longest spell with people in no bed and no row for it, infections that lasted over 40 days, and the row ids by days shown.
 *   LONGCARD=1 [SEEDS=1,2] [DIFF=standard] [REGION=appalachia] [YEARS=20] [FLOOR=200000] [OUT=/tmp/lc.txt] [DUMP=/tmp/save DUMP_YEARS=6,12] npx vitest run scripts/longCard.test.ts
 * QUIET=/tmp/q.jsonl also writes one JSON line a game with every choice the game put to the player, day by day (gate cards, weekly asks, decision cards,
 * card presses, chores, births and deaths) for `node scripts/quietSpells.mjs`; HARNESS_RESUME / HARNESS_UNTIL play a sweep in chunks. GAME=surprise plays a game with its
 * collapse and its eras; without it this harness is a Free build, where no disaster ever comes and the years are peace to the end. GATE=fair answers the
 * gate like a decent household (arrivals by the food, friendly visitors yes, raids by the odds) instead of `defend` to everything; ARM names the arm.
 */
import { describe, it } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import { siteFor } from './playtest.test';
import { newGame, dayIndex, type GameState } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { whatToDo, type TodoRow } from '../src/sim/whatToDo';
import { botTurn, placeAll, type BotLog } from '../src/sim/fuzz/passiveBot';
import { placeOrder } from '../src/sim/economy';
import { hireCrew } from '../src/sim/crews';
import { planProblem, planStructure } from '../src/sim/construction';
import { applyForPermit } from '../src/sim/paperwork';
import { orderHookup } from '../src/sim/improvements';
import { startRental } from '../src/sim/shelterBridge';
import { setAutopilot } from '../src/sim/autopilot';
import { orderFit } from '../src/sim/utilities';
import { housingShortfall } from '../src/sim/housing';
import { setPolicy } from '../src/sim/medical';
import { resolve } from '../src/sim/encounters';
import { cutRoadGates } from '../src/sim/roadGate';
import { roadPlanFor } from '../src/sim/roadState';
import { accessFromPlan } from '../src/game/region/access';
import { layCloseRing } from '../src/sim/closeRing';
import { doneKeys, timeUp } from './harnessResume';
import { choiceLog, fairCards, fairStance } from './quietLog';
import type { RegionId } from '../src/sim/regions';
import type { Difficulty, Mode } from '../src/sim/disaster';

const E = process.env, OUT = E.OUT ?? '/tmp/longcard.txt', YEARS = Number(E.YEARS ?? 20), FLOOR = Number(E.FLOOR ?? 0);

function stakeSomewhere(s: GameState, kind: string, n: number): boolean {
  if (planProblem(s, kind)) return false;
  const h = s.site.home, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, R = Math.min(h.x1 - h.x0, h.z1 - h.z0) / 2 - 3;
  for (let k = 0; k < 400; k++) {
    const a = (n + k) * 2.4, r = 5 + (R - 5) * ((n + k * 7) % 40) / 40, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (s.structures.some(t => Math.hypot(t.x - x, t.z - z) < 4)) continue;
    applyForPermit(s, planStructure(s, kind, x, z, 0)); return true;
  }
  return false;
}

function press(s: GameState, r: TodoRow, n: { v: number }): boolean {
  const a = r.act?.act; if (!a || r.act!.off) return false;
  switch (a.type) {
    case 'order': return placeOrder(s, a.lines) !== null;
    case 'crew': if (a.lines?.length && placeOrder(s, a.lines) === null) return false; return hireCrew(s, a.id) === null;
    case 'stake': return stakeSomewhere(s, a.kind, n.v++);
    case 'hookup': return orderHookup(s, a.what) === null;
    case 'rent': return startRental(s, a.kind) === null;
    case 'medPolicy': setPolicy(s, a.policy); return true;
    case 'fit': orderFit(s, a.id, a.fit); return true;
    case 'ringWall': return layCloseRing(s, {}) > 0;
    default: return false;
  }
}

describe.skipIf(!E.LONGCARD)('the card over a long game', () => {
  const Q = E.QUIET, keyOf = (seed: number) => `${E.ARM ?? ''}|${E.DIFF ?? 'standard'}|${E.REGION ?? 'appalachia'}|${seed}`;
  const done = Q ? doneKeys(Q, (r: { key: string }) => r.key) : new Set<string | number>();
  for (const seed of (E.SEEDS ?? '1').split(',').map(Number)) it(`seed ${seed}`, { timeout: 3_600_000 }, () => {
    if (done.has(keyOf(seed)) || timeUp()) return;
    const log2 = choiceLog();
    const say = (x: string) => appendFileSync(OUT, x + '\n');
    let s = newGame(seed, 105, 2027, { site: siteFor(seed, (E.REGION ?? 'appalachia') as RegionId), mode: E.GAME as Mode | undefined, peace: 'medium', grid: true, dayJobs: true, difficulty: (E.DIFF ?? 'standard') as Difficulty });
    placeAll(s); setAutopilot(s, 'steward');
    const log: BotLog = { placed: 1, orders: 0, crews: 0 }, n = { v: 0 }, shown = new Map<string, number>(), inf = new Map<string, { from: number; care: Set<string> }>();
    let run = 0, best = 0, bestCard = '', last = '', bedRun = 0, bedBest = 0, presses = 0, quiet = 0, quietBest = 0; const infOut: string[] = [];
    for (let d = 0; d < YEARS * 365; d++) {
      s = step(s, 1);
      if (s.ending && !s.ending.continued && !s.people.some((_, i) => s.personState[i]?.needs.died == null)) break;
      if (FLOOR && s.money < FLOOR && d > 300) s.money = FLOOR;
      if (Q) log2.day(s);
      if (s.gate.pending) { try { resolve(s, E.GATE === 'fair' ? fairStance(s) : 'defend'); } catch { /* the card times out */ } }
      if (E.GATE === 'fair') fairCards(s);
      const day = dayIndex(s.clock.t), live = new Set<string>();
      s.people.forEach((p, i) => { for (const h of s.personState[i]?.needs.hurt ?? []) if (h.med?.kind === 'infection' || /infected/.test(h.what)) { live.add(p.id); const e = inf.get(p.id) ?? { from: day, care: new Set<string>() }; e.care.add(`${h.what}/${h.med?.kind ?? '-'}/${(h.med?.care ?? '-').replace(/\d+/g, '#')}`); inf.set(p.id, e); } });
      for (const [k, e] of inf) if (!live.has(k)) { if (day - e.from > 40) infOut.push(`${k} d${e.from}+${day - e.from}: ${[...e.care].join('; ')}`); inf.delete(k); }
      if (E.DUMP && (E.DUMP_YEARS ?? '6').split(',').some(y => d === Number(y) * 365)) { const out = structuredClone(s); cutRoadGates(out, accessFromPlan(roadPlanFor(out.site, out.seed)).drive, true); writeFileSync(`${E.DUMP}-s${seed}-y${d / 365}.json`, JSON.stringify({ game: 'compound-builder', ...out })); }   // (a save the Save menu takes; the bot plans with a made-up straight drive, so the ring gets its gate where the real one crosses)
      if (d % 10) continue;
      const w = whatToDo(s), ids = w.rows.map(r => r.id).join(' ');
      for (const r of w.rows) shown.set(r.id, (shown.get(r.id) ?? 0) + 10);
      if (ids === last) { run += 10; if (run > best) { best = run; bestCard = `${ids} (to d${day})`; } } else run = 0;
      last = ids;
      const noBed = housingShortfall(s).noBed, row = w.rows.some(r => /bed|shelter|roof|house_crew|stalled/.test(r.id));
      bedRun = noBed > 0 && !row ? bedRun + 10 : 0; bedBest = Math.max(bedBest, bedRun);
      const before = presses;
      for (const r of w.rows) if (press(s, r, n)) presses++;
      if (E.BOT !== '0') { const o = log.orders + log.crews; botTurn(s, log); presses += log.orders + log.crews - o; }
      if (presses > before) log2.press(dayIndex(s.clock.t));
      quiet = presses === before ? quiet + 10 : 0; quietBest = Math.max(quietBest, quiet);
      if (d % Number(E.EVERY ?? 730) === 0) say(`  s${seed} y${(day / 365).toFixed(1)} $${Math.round(s.money / 1000)}k ${s.disaster.phase} people ${s.people.length} noBed ${noBed} meds ${s.stock.meds.toFixed(1)} abx ${s.stock.antibiotics ?? 0}: ${w.rows.map(r => `[${r.title} -> ${r.act?.label ?? '-'}${r.act?.off ? ' OFF' : ''}]`).join(' ')} +${w.more}`);
    }
    if (Q) appendFileSync(Q, JSON.stringify({ key: keyOf(seed), arm: E.ARM ?? '', diff: E.DIFF ?? 'standard', region: E.REGION ?? 'appalachia', seed, mode: E.GAME ?? 'sandbox', floor: FLOOR, gate: E.GATE ?? 'defend', days: dayIndex(s.clock.t), wiped: !s.people.some((_, i) => s.personState[i]?.needs.died == null), ...log2.out() }) + '\n');
    for (const [k, e] of inf) if (dayIndex(s.clock.t) - e.from > 40) infOut.push(`${k} d${e.from}+ open ${dayIndex(s.clock.t) - e.from}: ${[...e.care].join('; ')}`);
    say(`== s${seed} ${E.DIFF ?? 'standard'} ${E.REGION ?? 'appalachia'} day ${dayIndex(s.clock.t)}: same card ${best}d ${bestCard}; no bed and no row ${bedBest}d; quiet ${quietBest}d; presses ${presses}\n   rows ${[...shown].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v}`).join(', ')}\n   long infections ${infOut.length}: ${infOut.slice(0, 8).join(' || ')}`);
  });
});
