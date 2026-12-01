import { LONG_TEST_MS } from '../../testTime';
import { describe, expect, it } from 'vitest';
import type { DomeTier } from './tiers';
import { place, opts } from '../raidTestKit';
import { planBattle } from '../battle';
import { LineDirector, resetRaidMemory, LINES } from '../raidDialogue';
import { DOME_LINES, DOME_RAIDER_CTX, DOME_DEFENDER_CTX, DOME_VARIANT_KEYS } from '../raidLinesDome';
import { domeBeats, BEAT_CTX_USED, shellWording, mildWording, sealedFight, settleAfterHeavy, HEAVY_QUIET } from './domeBeats';
import { domesOf, PANELS } from './standing';
import { addScars, visibleScars, SCAR_LIFE } from './scars';
import { blastOdds, ramOdds } from '../breachMeans';
import { rate } from './domeOddsKit';
import { SHELL_ODDS, AIRLOCK_DOOR, cutSeconds } from './siege';
import { climbRateK } from '../perimeter';
import type { BattleEvent } from '../battleTypes';
import { dayIndex } from '../state';

const KIND: Record<DomeTier, string> = { earthen: 'dome_earthen', geodesic: 'dome_geodesic', glass: 'dome_glass', arcology: 'dome_arcology' };
const fight = (tier: DomeTier, seed: number, n = 8, means = { truck: true, satchels: 2 }) => {
  const g = place(3, 'hardcore', 'armed'); g.structures.push({ id: 'dm', kind: KIND[tier], x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }); g.perimeter = [];
  const b = planBattle(g, n, seed, { ...opts({ kind: 'gang', temper: 'hard', n }), means });
  const dome = domesOf(g)[0];
  return { g, b, dome };
};
const say = (b: { events: BattleEvent[] }) => b.events.filter((e): e is Extract<BattleEvent, { kind: 'say' }> => e.kind === 'say');

describe('raids on a dome are staged (presentation only)', () => {
  it('every tier gets probes on the shell, voiced, in order, without changing the outcome', () => {
    for (const tier of ['geodesic', 'glass', 'arcology'] as const) {
      let probes = 0; const kinds = new Set<string>();
      for (let seed = 300; seed < 306; seed++) {
        resetRaidMemory();
        const { b, dome } = fight(tier, seed);
        const out = domeBeats(b, { dome, seed, temper: 'hard', dir: new LineDirector(seed) });
        expect(out.events.filter(e => e.kind !== 'say' && e.kind !== 'move' && e.kind !== 'cover' && e.kind !== 'probe' && e.kind !== 'tool' && e.kind !== 'dome_shot' && e.kind !== 'gesture' && e.kind !== 'heavy')).toEqual((tier === 'arcology' ? sealedFight(b) : b).events.filter(e => e.kind !== 'say' && e.kind !== 'move' && e.kind !== 'cover'));
        for (let i = 1; i < out.events.length; i++) expect(out.events[i].t).toBeGreaterThanOrEqual(out.events[i - 1].t);
        for (const e of out.events) if (e.kind === 'probe') {
          probes++; kinds.add(e.what);
          expect(Math.hypot(e.x - dome.x, e.z - dome.z)).toBeCloseTo(dome.r, 1);   // on the shell, never past it
          expect(Math.hypot(e.ox, e.oz)).toBeCloseTo(1, 1);
          expect(e.tier).toBe(tier);
        }
        // nobody is sent into the dome: every added move stays outside the shell
        const before = new Set(b.events);
        for (const e of out.events) if (e.kind === 'move' && !before.has(e) && b.units.find(u => u.id === e.unit)?.side === 'raider') expect(Math.hypot(e.x - dome.x, e.z - dome.z)).toBeGreaterThan(dome.r - 0.001);
        // the crew starts within a short run of the shell, and every probe has its man standing at the shell when it lands
        const first = Math.min(...out.units.filter(u => u.side === 'raider' && !u.machine && !u.job).map(u => Math.hypot(u.x - dome.x, u.z - dome.z)));
        expect(first).toBeLessThan(dome.r + 8);
        for (const e of out.events) if (e.kind === 'probe') {
          const mv = out.events.filter(m => m.kind === 'move' && m.unit === e.unit && m.t <= e.t).pop();
          expect(mv, `${tier} ${e.unit} @${e.t}`).toBeTruthy();
          if (mv && mv.kind === 'move') { const walk = Math.hypot(mv.x - dome.x, mv.z - dome.z); expect(walk, `${tier} ${e.unit} probe@${e.t} move@${mv.t}`).toBeLessThan(dome.r + 1); }
        }
        // an arcology shows nothing the shell does not hold against
        if (tier === 'arcology') for (const e of out.events) if (e.kind === 'probe') expect(e.holds).toBe(true);
        const t = say(out).filter(s => s.ctx?.startsWith('dome_')).map(s => s.text);
        expect(new Set(t).size).toBe(t.length);
      }
      expect(probes, tier).toBeGreaterThan(10);
      expect(kinds.has('rifle') && kinds.has('pry'), tier).toBe(true);
    }
  });
  it('is deterministic, and a plain fight with no dome is not touched', () => {
    resetRaidMemory(); const a = fight('glass', 301); const j1 = JSON.stringify(domeBeats(a.b, { dome: a.dome, seed: 301, temper: 'hard', dir: new LineDirector(301) }));
    resetRaidMemory(); const c = fight('glass', 301); expect(JSON.stringify(domeBeats(c.b, { dome: c.dome, seed: 301, temper: 'hard', dir: new LineDirector(301) }))).toBe(j1);
  });
  it('the crew speaks in the moods of the scene: reports, shock, the airlock, an argument, an order, a vow, and the family answers', () => {
    const seen = new Set<string>();
    for (let seed = 300; seed < 330; seed++) for (const tier of ['glass', 'arcology'] as const) {
      resetRaidMemory(); const { b, dome } = fight(tier, seed, 6 + (seed % 9));
      for (const s of say(domeBeats(b, { dome, seed, temper: (['desperate', 'hard', 'savage'] as const)[seed % 3], dir: new LineDirector(seed), skirtCrew: seed % 4 === 0 }))) if (s.ctx) seen.add(s.ctx);
    }
    for (const c of ['dome_scout', 'dome_shots', 'dome_tool', 'dome_airlock', 'dome_argue', 'dome_order', 'dome_panic', 'dome_vow', 'dome_watch', 'dome_holds', 'dome_gone', 'dome_skirt']) expect([...seen], c).toContain(c);
  });
});

describe('dome voice tables', () => {
  const all = (role: 'raider' | 'defender') => Object.entries(DOME_LINES[role]).flatMap(([c, v]) => Object.entries(v ?? {}).flatMap(([k, ls]) => (ls ?? []).map(t => ({ c, k, t }))));
  it('every key is used by the planner and every context is a real pool', () => {
    expect([...DOME_RAIDER_CTX, ...DOME_DEFENDER_CTX].sort()).toEqual([...BEAT_CTX_USED].sort());
    for (const c of DOME_RAIDER_CTX) expect(Object.keys(DOME_LINES.raider[c] ?? {}).length, c).toBeGreaterThan(0);
    for (const c of DOME_DEFENDER_CTX) expect(DOME_LINES.defender[c]?.any?.length ?? 0, c).toBeGreaterThanOrEqual(4);
    for (const r of ['raider', 'defender'] as const) for (const { k } of all(r)) expect(DOME_VARIANT_KEYS).toContain(k);
    for (const c of ['dome_shots', 'dome_airlock', 'dome_argue', 'dome_vow']) expect(Object.keys(DOME_LINES.raider[c as 'dome_shots'] ?? {}).length, c).toBeGreaterThanOrEqual(5);   // crews differ by temper and size
    expect(LINES.raider.dome_shots?.any?.length).toBeGreaterThan(5);
  });
  it('plain American English: no jargon, nothing stronger than damn, no repeats inside a pool', () => {
    for (const r of ['raider', 'defender'] as const) {
      const seen = new Set<string>();
      for (const { c, t } of all(r)) {
        expect(t, t).not.toMatch(/\bsortie|\bnigg|\bcunt/i);
        expect(t.length).toBeLessThan(110);
        const key = `${c}|${t}`; expect(seen.has(key), key).toBe(false); seen.add(key);
      }
    }
  });
});

describe('what a raid leaves on the shell, and the audit claims', () => {
  it('scorch, chips and dents are recorded, wear off, and never outlive their life', () => {
    resetRaidMemory(); const { g, b, dome } = fight('arcology', 302);
    const staged = domeBeats(b, { dome, seed: 302, temper: 'hard', dir: new LineDirector(302) });
    const n = addScars(g, dome, staged);
    expect(n).toBeGreaterThan(3); expect(visibleScars(g, dome).length).toBe(n);
    g.clock.t += SCAR_LIFE.scorch.arcology + 1;
    expect(visibleScars(g, dome).filter(s => s.kind === 'scorch').length).toBe(0);
    expect(dayIndex(g.clock.t)).toBeGreaterThan(0);
  });
  it('the arcology holds against raiders: no ram, satchel or tool opens a panel or an airlock door (PROPOSED ladder)', () => {
    expect(SHELL_ODDS.arcology).toEqual({ ram: 0, blast: 0 }); expect(AIRLOCK_DOOR.arcology).toEqual({ ram: 0, blast: 0 });
    for (const gate of [false, true]) { expect(ramOdds({ wallKind: 'shell_arcology', gate, difficulty: 'hardcore', bollards: false, gateBarrier: 0, vehicleBlocked: 0 })).toBe(0); expect(blastOdds({ wallKind: 'shell_arcology', gate, difficulty: 'hardcore', gateBarrier: 0, heavy: true })).toBe(0); }
    expect(cutSeconds('arcology', 40)).toBe(Infinity); expect(climbRateK('shell_arcology')).toBe(0);
  });
  it('hand tools: glass takes a long siege, the geodesic less, and a bigger crew is never slower', () => {
    expect(cutSeconds('glass', 9)).toBeGreaterThan(cutSeconds('geodesic', 9));
    for (const t of ['earthen', 'geodesic', 'glass'] as const) expect(cutSeconds(t, 16)).toBeLessThan(cutSeconds(t, 4));
    expect(cutSeconds('glass', 16)).toBeGreaterThan(300); expect(PANELS.glass).toBeGreaterThan(0);
  });
  it('the proposed ladder: arcology never, glass rarely (more for a heavy late crew), geodesic about a third, and a smaller crew is never better', { timeout: LONG_TEST_MS }, () => {
    const big = { truck: true, satchels: 2 }, none = { truck: false, satchels: 0 };
    for (const n of [8, 12, 16]) expect(rate('arcology', n, big, 300, 24)).toBe(0);
    expect(rate('glass', 8, { truck: true, satchels: 1 }, 60, 30)).toBeLessThanOrEqual(0.1);
    const g8 = rate('glass', 8, big, 300, 30), g16 = rate('glass', 16, big, 300, 30);
    expect(g8).toBeGreaterThan(0); expect(g16).toBeLessThanOrEqual(0.4); expect(g16).toBeGreaterThanOrEqual(g8);
    const e = [8, 12, 16].map(n => rate('geodesic', n, big, 300, 30));
    expect(e[0]).toBeLessThanOrEqual(e[1] + 0.05); expect(e[1]).toBeLessThanOrEqual(e[2] + 0.05);
    expect((e[0] + e[1] + e[2]) / 3).toBeGreaterThan(0.2); expect((e[0] + e[1] + e[2]) / 3).toBeLessThan(0.55);
    for (const t of ['geodesic', 'glass'] as const) expect(rate(t, 4, none, 60, 30)).toBeLessThanOrEqual(rate(t, 16, big, 300, 30));
  });
});

describe('dome caption wording', () => {
  it('names the right shell for each tier', () => {
    const everyLine = Object.values(DOME_LINES).flatMap(r => Object.values(r)).flatMap(v => Object.values(v ?? {}).flat() as string[]);
    for (const tier of ['geodesic', 'arcology', 'earthen']) for (const l of everyLine) expect(shellWording(l, tier).replace(tier === 'arcology' ? /\b(even|really made of|made of) glass\b/g : /^$/, ''), `${tier}: ${l}`).not.toMatch(/glass/i);
    expect(shellWording('Everybody on the glass! All at once!', 'geodesic')).toBe('Everybody on the panels! All at once!');
    expect(shellWording('Everybody on the glass! All at once!', 'glass')).toBe('Everybody on the glass! All at once!');
  });
  it('dome captions keep to the owner language rule: no slurs, no curse in a child\'s or elder\'s mouth', () => {
    for (const r of ['raider', 'defender'] as const) for (const t of Object.values(DOME_LINES[r]).flatMap(v => Object.values(v ?? {}).flat() as string[])) expect(t, t).not.toMatch(/\bnigg|\bfag|\bretard|\bcunt|\bchink|\bspic\b/i);
    expect(mildWording('Oh shit, the barn!')).not.toMatch(/shit/i);
  });
});

describe('anger, ricochets and the household at the shell (presentation only)', () => {
  const run = (tier: DomeTier, seed: number, temper: 'hard' | 'savage' | 'desperate' = 'hard') => {
    resetRaidMemory();
    const { b, dome } = fight(tier, seed, 10);
    return { b, dome, out: domeBeats(b, { dome, seed, temper, dir: new LineDirector(seed) }) };
  };
  it('some raiders fire on the shell, on the shell, in bursts, in order, and the beats are deterministic', () => {
    for (const tier of ['glass', 'geodesic', 'arcology'] as const) {
      let shots = 0;
      for (let seed = 300; seed < 310; seed++) {
        const { out, dome } = run(tier, seed);
        const sh = out.events.filter((e): e is Extract<BattleEvent, { kind: 'dome_shot' }> => e.kind === 'dome_shot');
        shots += sh.length;
        for (const e of sh) { expect(Math.hypot(e.x - dome.x, e.z - dome.z)).toBeCloseTo(dome.r, 1); expect(e.t).toBeGreaterThan(0); expect(e.t).toBeLessThan(out.duration); }
        // at most one round in a fight comes back at a shooter, and it is the last of its burst
        const back = sh.filter(e => e.bounce === 'back');
        expect(back.length).toBeLessThanOrEqual(1);
        for (const e of back) { expect(sh.filter(x => x.unit === e.unit).pop()).toBe(e); expect(e.down).toBeGreaterThan(0); }
        // his voice follows within a few seconds, and nobody is wounded or killed by it
        for (const e of back) expect(out.events.some(s => s.kind === 'say' && s.ctx === 'dome_bounce' && s.who === e.unit && s.t > e.t && s.t < e.t + 3)).toBe(true);
        if (tier !== 'arcology') expect(out.events.filter(e => e.kind === 'wound' || e.kind === 'death').length).toBe(run(tier, seed).b.events.filter(e => e.kind === 'wound' || e.kind === 'death').length);
        expect(JSON.stringify(run(tier, seed).out)).toBe(JSON.stringify(out));
      }
      expect(shots, tier).toBeGreaterThan(10);
    }
  });
  it('the household comes to the inside of the shell, makes a sign, and speaks in a voice of its own', () => {
    let taunts = 0, signs = 0;
    for (let seed = 300; seed < 310; seed++) {
      const { out, dome, b } = run('glass', seed);
      const before = new Set(b.events);
      for (const e of out.events) {
        if (e.kind === 'gesture') { signs++; expect(e.secs).toBeGreaterThan(0); }
        if (e.kind === 'say' && e.ctx === 'dome_taunt') { taunts++; expect(e.who && out.units.find(u => u.id === e.who)?.side).toBe('home'); }
        // a household member sent to the shell stands just inside it
        if (e.kind === 'move' && !before.has(e) && out.units.find(u => u.id === e.unit)?.side === 'home' && Math.hypot(e.x - dome.x, e.z - dome.z) < dome.r + 1) expect(Math.hypot(e.x - dome.x, e.z - dome.z)).toBeLessThan(dome.r);
      }
    }
    expect(taunts).toBeGreaterThan(5); expect(signs).toBeGreaterThan(5);
  });
  it('taunts name no stronger word than "damn", and never give a child or an elder a curse', () => {
    for (const t of Object.values(DOME_LINES.defender.dome_taunt ?? {}).flat() as string[]) expect(t).not.toMatch(/nigg|cunt|jesus/i);
    for (const t of [...(DOME_LINES.defender.dome_taunt?.kid ?? []), ...(DOME_LINES.defender.dome_taunt?.elder ?? [])]) expect(t).not.toMatch(/damn|hell/i);
  });
});

describe('a sealed dome (the arcology) is a household watching, not a firefight', () => {
  const homeUnits = (b: { units: Array<{ id: string; side: string }> }) => new Set(b.units.filter(u => u.side === 'home').map(u => u.id));
  it('emits no defender shots, hits, reloads, flares, cover, wounds or generic lines, and flags the fight sealed (no orders bar)', () => {
    for (let seed = 300; seed < 312; seed++) {
      resetRaidMemory();
      const { b, dome } = fight('arcology', seed, 10);
      const out = domeBeats(b, { dome, seed, temper: 'hard', dir: new LineDirector(seed) });
      const home = homeUnits(out);
      expect(out.sealed).toBe(true);
      for (const e of out.events) {
        expect(['shot', 'wound', 'death', 'aid', 'carry', 'flare', 'reload', 'jam', 'fallback', 'panic', 'heroic', 'surrender']).not.toContain(e.kind);
        if (e.kind === 'cover') expect(home.has(e.unit)).toBe(false);
        if (e.kind === 'say') expect(e.ctx ?? '', e.text).toMatch(/^dome_/);
        if (e.kind === 'say' && e.who && home.has(e.who)) expect(e.ctx).not.toBe('dome_fire');
      }
      // the household is out at the glass, many of it, and it speaks as spectators
      expect(out.events.filter(e => e.kind === 'say' && e.ctx === 'dome_spectate').length).toBeGreaterThan(1);
    }
  });
  it('a lower tier whose home side never fires has no gunfire talk from the home side; a tier that can fail is not sealed', () => {
    for (const tier of ['geodesic', 'glass'] as const) for (let seed = 300; seed < 312; seed++) {
      resetRaidMemory();
      const { b, dome } = fight(tier, seed, 10);
      const out = domeBeats(b, { dome, seed, temper: 'hard', dir: new LineDirector(seed) });
      expect(out.sealed).toBeUndefined();
      const home = homeUnits(out), fires = out.events.some(e => e.kind === 'shot' && home.has(e.from));
      if (!fires) for (const e of out.events) if (e.kind === 'say' && e.who && home.has(e.who)) expect(['first_shots', 'fight', 'defender_hit', 'mate_down', 'fire']).not.toContain(e.ctx);
    }
  });
  it('the raiders\' bounce lines are about their own round, never a hit by the defenders', () => {
    for (const t of Object.values(DOME_LINES.raider.dome_bounce ?? {}).flat() as string[]) expect(t).not.toMatch(/\bhit\b|shot at|they shot/i);
  });
});

describe('work chatter after a heavy strike', () => {
  const say = (t: number, ctx: string): BattleEvent => ({ t, kind: 'say', text: ctx, who: 'r1', ctx });
  const hv = (t: number): BattleEvent => ({ t, kind: 'heavy', unit: 'r0', weapon: 'mortar', x: 0, z: 0, y: 0, ox: 0, oz: 1, fx: 0, fz: 5, hold: 0 });
  it('moves a pry-bar line off the strike and keeps the strike\'s own lines', () => {
    const ev = [hv(51), say(52, 'dome_airlock'), say(52.6, 'dome_heavy_mortar'), say(40, 'dome_tool')];
    settleAfterHeavy(ev, 80);
    const air = ev.find(e => e.kind === 'say' && e.ctx === 'dome_airlock')!;
    expect(air.t).toBeGreaterThanOrEqual(51 + HEAVY_QUIET);
    expect(ev.find(e => e.kind === 'say' && e.ctx === 'dome_heavy_mortar')!.t).toBe(52.6);
    expect(ev.find(e => e.kind === 'say' && e.ctx === 'dome_tool')!.t).toBe(40);
  });
  it('drops a line that would land in the next strike\'s window or past the end', () => {
    const ev = [hv(10), hv(14), say(11, 'dome_tool'), say(78, 'dome_cut'), hv(77.5)];
    settleAfterHeavy(ev, 80);
    expect(ev.filter(e => e.kind === 'say')).toHaveLength(0);
  });
  it('does nothing without a heavy strike', () => {
    const ev = [say(5, 'dome_airlock')]; settleAfterHeavy(ev, 80); expect(ev[0].t).toBe(5);
  });
});
