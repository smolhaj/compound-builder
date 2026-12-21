import { describe, expect, it } from 'vitest';
import { newGame, dayIndex, type GameState } from './state';
import { reception, type RadioState } from './radio';
import { netBoost, netPoints, setNetMode, netDay } from './radioNet';
import { journal, recordCheck, sourceOf, trust } from './threatJournal';
import { setSignal, signalWarn, signalCost, practice } from './signals';
import { sendSweep, sweepDay, sweepProblem } from './recon';
import { workerAmbush } from './raidOpeners';
import { exposureParts } from './opsec';
import { newCourses } from './courses';
import { step } from './engine';
import { sendScout, scoutDay } from './rumors';

function hit(seed: number): GameState {
  const g = newGame(seed);
  g.disaster.kind = 'lawless'; g.disaster.phase = 'survival'; g.disaster.hitAt = g.clock.t - 5; g.disaster.fate = 'never';
  g.disaster.tracks.law = 0.1;
  return g;
}
function ham(g: GameState): void {
  g.stock.ham_rig = 1; for (const p of g.people) p.skills.radio = 6;
  g.utilities.grid = true; g.disaster.tracks.grid = 1;
}

describe('net discipline', () => {
  it('listen is the default and changes nothing', () => {
    const g = hit(1); ham(g);
    const before = reception(g);
    expect(setNetMode(g, 'listen', true)).toBeNull();
    expect(reception(g)).toEqual(before);
    expect(netPoints(g, true)).toBe(0);
  });
  it('talking hears more and truer, and costs exposure; it cannot be chosen without a ham set', () => {
    const g = hit(2); ham(g);
    const base = reception(g);
    expect(setNetMode(g, 'net', false)).toMatch(/ham/);
    expect(g.radio?.net).toBeUndefined();
    setNetMode(g, 'net', true);
    const r = reception(g);
    expect(r.hear).toBeGreaterThan(base.hear); expect(r.truth).toBeGreaterThan(base.truth);
    expect(netPoints(g, true)).toBeGreaterThan(netBoost('brief').hear * 0 + 0.8);
    expect(exposureParts(g).transmit).toBeGreaterThan(0);
    const calm = hit(2); ham(calm); calm.disaster.tracks.law = 1; setNetMode(calm, 'net', true);
    expect(netPoints(calm, true)).toBeLessThan(netPoints(g, true));
  });
  it('check-in is cheaper than the open net; nothing before the hit; the weekly warning line only when loud', () => {
    const g = hit(3); ham(g); setNetMode(g, 'brief', true);
    const brief = netPoints(g, true); setNetMode(g, 'net', true);
    expect(netPoints(g, true)).toBeGreaterThan(brief);
    const peace = newGame(3); ham(peace); setNetMode(peace, 'net', true);
    expect(netPoints(peace, true)).toBe(0);
    const count = (m: 'brief' | 'net', law: number) => { const x = hit(3); ham(x); x.disaster.tracks.law = law; setNetMode(x, m, true); let n = 0; for (let i = 0; i < 400; i++) { x.clock.t += 1; n += netDay(x, true).length; } return n; };
    const open = count('net', 0.1), check = count('brief', 0.1), calm = count('net', 1);
    expect(open).toBeGreaterThan(40); expect(open).toBeLessThan(120);   // about weekly: 400 days / 5 x 0.9
    expect(check).toBeGreaterThan(8); expect(check).toBeLessThan(45);   // every couple of weeks
    expect(calm).toBeLessThan(open);
    g.clock.t = Math.floor(g.clock.t) + 0.5;   // the hour of the day does not change the odds
    expect(netDay(g, false)).toHaveLength(0);
  });
});

describe('source record', () => {
  it('reads the source from the line and needs three checks to judge it', () => {
    expect(sourceOf('On the 40-meter net: crews are working')).toBe('ham');
    expect(sourceOf('Over the fence: raiders')).toBe('none');
    expect(sourceOf('plain log')).toBeNull();
    const g = hit(4); const st: RadioState = (g.radio = { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0 });
    const h = (text: string) => ({ id: 'x', day: 1, text, kind: 'raiders' as const, truth: true, status: 'open' as const });
    recordCheck(st, h('Over the fence: a'), false); recordCheck(st, h('Over the fence: b'), false);
    expect(trust(st.ledger!.none)).toBe('untested');
    recordCheck(st, h('Over the fence: c'), true);
    expect(trust(st.ledger!.none)).toBe('unreliable');
    for (let i = 0; i < 9; i++) recordCheck(st, h('On the 40-meter net: ok'), true);
    expect(trust(st.ledger!.ham)).toBe('reliable');
    const j = journal(g);
    expect(j.sources.map(x => x.id).sort()).toEqual(['ham', 'none']);
  });
  it('a scout who settles a rumor writes the record', () => {
    const g = hit(5);
    const pid = g.people.find(p => p.age >= 16)!.id;
    g.radio = { warnedUntil: -1, bonus: 0, truths: 0, rumors: 0, heard: [{ id: 'h1', day: 1, text: 'Over the fence: the creek is poisoned', kind: 'poison', truth: false, status: 'open' }] };
    expect(sendScout(g, 'h1', pid)).toBeNull();
    g.clock.t += 2;
    for (let i = 0; i < 10 && g.radio.scout; i++) { scoutDay(g); g.clock.t += 1; }
    const e = g.radio.ledger?.none;
    if (g.radio.heard![0].status === 'false') expect(e).toEqual({ ok: 0, bad: 1 });
    else expect(g.radio.heard![0].status).toBe('unclear');
  });
});

describe('household signals', () => {
  it('none by default; costs money; works only as well as it is practiced', () => {
    const g = hit(6);
    expect(signalWarn(g)).toBe(0);
    g.money = 10;
    expect(setSignal(g, 'bell')).toMatch(/\$45/);
    g.money = 500;
    expect(setSignal(g, 'bell')).toBeNull();
    expect(g.money).toBe(455);
    const untrained = signalWarn(g);
    expect(untrained).toBeGreaterThan(0.09); expect(untrained).toBeLessThan(0.12);
    g.armory.guns.push({ model: 'ar15', condition: 1 } as never);
    g.courses = newCourses(); g.courses.drills.ready = Object.fromEntries(g.people.map(p => [p.id, 1]));
    expect(practice(g)).toBeCloseTo(1, 5);
    expect(signalWarn(g)).toBeCloseTo(0.3, 5);
    expect(setSignal(g, null)).toBeNull();
    expect(signalWarn(g)).toBe(0);
  });
  it('flags are useless at night; whistles cost per person', () => {
    const g = hit(7); g.money = 500; setSignal(g, 'flags');
    g.clock.t = Math.floor(g.clock.t) + 0.5;           // noon
    const day = signalWarn(g);
    g.clock.t = Math.floor(g.clock.t) + 0.1;           // 02:30
    expect(signalWarn(g)).toBeLessThan(day * 0.2);
    expect(signalCost(g, 'whistles')).toBeGreaterThan(4);
  });
  it('more of the people caught outside run in', () => {
    const w = [{ id: 'a', kid: false, age: 30 }, { id: 'b', kid: false, age: 30 }, { id: 'c', kid: false, age: 30 }];
    let plain = 0, signalled = 0;
    for (let seed = 1; seed < 400; seed++) {
      const mk = (k: number) => { let x = seed * 7919 + k; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; };
      const c = { detection: 20, hostile: true, night: false };
      plain += workerAmbush(w, c, mk(1)).filter(f => f.fate === 'ran').length;
      signalled += workerAmbush(w, { ...c, signal: 0.3 }, mk(1)).filter(f => f.fate === 'ran').length;
    }
    expect(signalled).toBeGreaterThan(plain);
  });
});

describe('road sweep', () => {
  const adult = (g: GameState) => g.people.find(p => p.age >= 16)!;
  function run(g: GameState): string[] {
    const p = adult(g); p.skills.hunter = 10;
    expect(sendSweep(g, p.id)).toBeNull();
    g.clock.t += 1.5;
    return sweepDay(g);
  }
  it('is refused before the hit, or while someone is out', () => {
    const g = newGame(8);
    expect(sweepProblem(g, adult(g).id)).toMatch(/yet/);
    const h = hit(8); sendSweep(h, adult(h).id);
    expect(sweepProblem(h, adult(h).id)).toMatch(/already/);
  });
  it('finds fresh sign when a hostile crew is on the road, and a trader is not counted, and raises the watch; a quiet road is just quiet', () => {
    let up = 0, quietN = 0;
    for (let seed = 10; seed < 30; seed++) {
      const g = hit(seed); g.gate.waves = { n: 0 }; g.gate.incoming = { e: { kind: 'gang' } as never, at: g.clock.t + 1 };
      const lines = run(g);
      if (lines.some(l => /fresh sign/.test(l))) { up++; expect(g.radio!.bonus).toBeGreaterThanOrEqual(6); expect(g.radio!.warnedUntil).toBeGreaterThan(dayIndex(g.clock.t)); }
      const q = hit(seed); q.gate.next = dayIndex(q.clock.t) + 1; q.gate.incoming = { e: { kind: 'trader' } as never, at: q.clock.t + 1 };
      if (run(q).some(l => /quiet/.test(l))) { quietN++; expect(q.radio?.bonus ?? 0).toBe(0); }
    }
    expect(up).toBeGreaterThan(10); expect(quietN).toBeGreaterThan(10);
  });
  it('tires the walker', () => {
    const g = hit(9); const p = adult(g); const ps = g.personState.find(x => x.id === p.id)!; ps.fatigue = 0;
    run(g);
    expect(ps.fatigue).toBeGreaterThanOrEqual(18);
  });
});

describe('with nothing chosen, nothing changes', () => {
  // the formula as it was before signals existed
  const old = (d: number, night: boolean) => Math.min(0.85, 0.1 + d / 100 * 0.8 - (night ? 0.1 : 0));
  it('workerAmbush with no signal is exactly the old odds, at every detection', () => {
    const w = [{ id: 'a', kid: false, age: 30 }, { id: 'b', kid: true, age: 14 }, { id: 'c', kid: false, age: 40 }];
    for (const d of [0, 30, 70, 100]) for (const night of [false, true]) for (let seed = 1; seed < 60; seed++) {
      const mk = () => { let x = seed * 7919 + d; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; }; };
      const r1 = mk(), r2 = mk();
      const got = workerAmbush(w, { detection: d, hostile: true, night }, mk());
      // replay the old rule with the same random stream
      const want: Array<string> = [];
      for (const x of w) { if (r1() < old(d, night)) { want.push('ran'); continue; } const u = r1(); const adult = !x.kid && x.age >= 16 && x.age <= 55; want.push(adult && want.filter(f => f === 'taken').length < 1 && u < 0.3 ? 'taken' : u < 0.5 ? 'killed' : 'hurt'); void r2; }
      expect(got.map(f => f.fate === 'ran' ? 'ran' : 'x')).toEqual(want.map(f => f === 'ran' ? 'ran' : 'x'));
    }
  });
  it('a default game never grows the new fields or the new exposure over a month of days, in every difficulty', () => {
    for (const diff of ['cozy', 'standard', 'hardcore'] as const) {
      const g = newGame(11, 105, 2027, { difficulty: diff, kind: 'lawless' });
      step(g, 30);
      expect(g.radio?.net).toBeUndefined(); expect(g.radio?.ledger).toBeUndefined(); expect(g.radio?.sweep).toBeUndefined(); expect(g.security?.signal).toBeUndefined();
      expect(exposureParts(g).transmit).toBe(0);
    }
  });
  it('the road can only be walked every few days', () => {
    const g = hit(12); const p = g.people.find(x => x.age >= 16)!; p.skills.hunter = 10;
    expect(sendSweep(g, p.id)).toBeNull(); g.clock.t += 1.5; sweepDay(g);
    expect(sweepProblem(g, p.id)).toMatch(/wait/);
    g.clock.t += 3;
    expect(sweepProblem(g, p.id)).toBeNull();
  });
});
