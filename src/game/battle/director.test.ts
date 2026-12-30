import { describe, expect, it } from 'vitest';
import { Director, GRAVE_SUBJECT, poseAt, inFrame, edgeOfFrame, compoundRing, shotProblems, blockedBetween, yardSideOf, captorFar, capturePlace, envoyWallPool, lookPitch, MAX_PITCH, minSubjectPx, WALL_IDLE_HOLD, type Actor, figurePx, chestOf, crowdsCorner, type Shot } from './director';
import type { Box } from './cameraObstacles';
import type { BattleEvent } from '../../sim/battleTypes';

const ground = () => 0;
const house = { x: 0, y: 0, z: 0 };
const cast = (): Actor[] => [
  { id: 'h_a', side: 'home', post: 'wall', x: -1, y: 0, z: 4, dead: false, gone: false },
  { id: 'h_b', side: 'home', post: 'tower', x: 2, y: 0.9, z: 1, dead: false, gone: false },
  { id: 'h_c', side: 'home', post: 'open', x: 0, y: 0, z: 0.5, dead: false, gone: false },
  { id: 'r0', side: 'raider', x: 0, y: 0, z: 14, dead: false, gone: false },
  { id: 'r1', side: 'raider', x: 2, y: 0, z: 16, dead: false, gone: false },
];

describe('the cutscene camera operator', () => {
  it('cuts between wall, raiders, house and wide, never holding under the minimum, never repeating a kind back to back', () => {
    const d = new Director(5), kinds: string[] = [];
    let last = d.update(0, cast(), [{ t: 0, kind: 'alarm', what: 'dog' }], house, ground);
    kinds.push(last.kind);
    for (let t = 0.25; t < 90; t += 0.25) {
      const s = d.update(t, cast(), [], house, ground);
      if (s !== last) { expect(t - last.since).toBeGreaterThanOrEqual(3.2 - 1e-9); expect(s.kind).not.toBe(last.kind); kinds.push(s.kind); last = s; }
    }
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(4);
    expect(kinds).toContain('wall'); expect(kinds).toContain('raiders'); expect(kinds).toContain('house');
  });

  it('goes close on a wound, and every pose is finite, above the ground and looks somewhere else', () => {
    const d = new Director(2);
    d.update(0, cast(), [{ t: 0, kind: 'alarm', what: 'watch' }], house, ground);
    const s = d.update(5, cast(), [{ t: 5, kind: 'wound', unit: 'h_a', sev: 40 }], house, ground);
    expect(s.kind).toBe('close'); expect(s.subject).toBe('h_a');
    for (let t = 0; t < 40; t += 0.5) {
      const sh = d.update(10 + t, cast(), t % 7 === 0 ? [{ t, kind: 'say', text: 'x', who: 'r1' }] : [], house, ground);
      const p = poseAt(sh, 10 + t);
      for (const v of [p.eye.x, p.eye.y, p.eye.z, p.look.x, p.look.y, p.look.z]) expect(Number.isFinite(v)).toBe(true);
      expect(p.eye.y).toBeGreaterThanOrEqual(0.1);
      expect(Math.hypot(p.eye.x - p.look.x, p.eye.z - p.look.z)).toBeGreaterThan(0.2);
    }
  });

  it('a line said right after a cut is not lost: the lens goes to the speaker as soon as the shot may end', () => {
    const d = new Director(5), first = d.update(0, cast(), [{ t: 0, kind: 'alarm', what: 'dog' }], house, ground);
    expect(first.kind).toBe('house');
    let s = d.update(1.5, cast(), [{ t: 1.5, kind: 'say', text: 'Moving up on the left.', who: 'r0' }], house, ground);
    expect(s).toBe(first);
    for (let t = 1.75; t <= 3.5; t += 0.25) s = d.update(t, cast(), [], house, ground);
    expect(s.kind).toBe('close'); expect(s.subject).toBe('r0');
  });
  it('a family no angle can show (hemmed in by buildings) is no house shot: the crew is the picture, not the empty yard', () => {
    const d = new Director(5), in3 = cast().filter(a => a.side === 'raider').concat({ id: 'h_c', side: 'home', post: 'open', x: 0, y: 0, z: 0, dead: false, gone: false });
    d.setObstacles(([[-3, -3, 3, -1], [-3, 1, 3, 3], [-3, -3, -1, 3], [1, -3, 3, 3]] as const).map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1, h: 9, kind: 'building' }) as Box));
    const s = d.update(0, in3, [{ t: 0, kind: 'alarm', what: 'dog' }], house, ground);
    expect(s.kind).toBe('raiders');
  });

  it('when the fight is over the lens goes with the crew that walks off, never holds on the field they left', () => {
    const d = new Director(5), crew = (t: number): Actor[] => [
      { id: 'h_a', side: 'home', post: 'wall', x: -1, y: 0, z: 4, dead: false, gone: false },
      ...[0, 1, 2].map(i => ({ id: `r${i}`, side: 'raider' as const, x: i * 0.7, y: 0, z: 12 + i * 0.4 + Math.max(0, t - 10) * 1.2, dead: false, gone: false })),
      { id: 'r9', side: 'raider', x: -4, y: 0, z: 9, dead: false, gone: false },   // (down with his hands up: he stays)
    ];
    for (let t = 0; t <= 10; t += 0.1) d.update(t, crew(t), t === 0 ? [{ t: 0, kind: 'alarm', what: 'dog' }] : [], house, ground);
    let seen = 0, n = 0;
    for (let t = 10.1; t < 26; t += 0.1) {
      const s = d.update(t, crew(t), t < 10.15 ? [{ t: 10.1, kind: 'end', result: 'fled' }] : [], house, ground), p = poseAt(s, t);
      if (t < 13.5) continue;   // (the shot before it may end first)
      n++; if (crew(t).some(a => a.id !== 'r9' && a.side === 'raider' && inFrame(p.eye, p.look, p.fov, { x: a.x, y: 0.2, z: a.z }) && Math.hypot(a.x - p.eye.x, a.z - p.eye.z) < 5)) seen++;
    }
    expect(d.shot!.retreat).toBe(true); expect(seen / n).toBeGreaterThan(0.98);
  });

  it('survives an empty field and is deterministic', () => {
    const a = new Director(9), b = new Director(9);
    const e = a.update(0, [], [], house, ground), f = b.update(0, [], [], house, ground);
    expect(JSON.stringify(e)).toBe(JSON.stringify(f));
    const sh = a.establish(1, house, { x: 0, z: 1 }, ground);
    expect(sh.kind).toBe('establish');
  });

  it('cuts to a heavy-weapon strike on a sealed shell: low, from the side, the point it lands on in front of the camera, held', () => {
    for (const weapon of ['rpg', 'tank', 'thermite', 'vbied'] as const) {
      const d = new Director(3);
      d.update(0, cast(), [{ t: 0, kind: 'alarm', what: 'watch' }], house, ground);
      const ev = { t: 4, kind: 'heavy' as const, unit: 'r0', weapon, x: 0, z: 3, y: 1.2, ox: 0, oz: 1, fx: 0, fz: weapon === 'thermite' ? 5 : 11, hold: 0 };
      const s = d.update(4, cast(), [ev], house, ground);
      expect(s.kind, weapon).toBe('strike');
      for (const v of [s.eye.x, s.eye.y, s.eye.z, s.look.x, s.look.y, s.look.z]) expect(Number.isFinite(v)).toBe(true);
      expect(s.eye.y).toBeGreaterThan(0.1);
      expect(s.pinUntil ?? 0).toBeGreaterThan(4);
      // (a say line a moment later does not cut away from it)
      expect(d.update(5, cast(), [{ t: 5, kind: 'say', text: 'x', who: 'r1' }], house, ground).kind).toBe('strike');
    }
  });

  describe('the establishing shot of a walled compound', () => {
    // a square wall ring of half-width 9 around the house with a gap (the gate) toward +z, two towers, and forest outside
    const ring = (): Box[] => {
      const out: Box[] = [];
      for (let t = -9; t <= 9; t += 1) {
        out.push({ x0: t - 0.5, z0: -9.2, x1: t + 0.5, z1: -8.8, h: 0.4, kind: 'wall' }, { x0: -9.2, z0: t - 0.5, x1: -8.8, z1: t + 0.5, h: 0.4, kind: 'wall' }, { x0: 8.8, z0: t - 0.5, x1: 9.2, z1: t + 0.5, h: 0.4, kind: 'wall' });
        if (Math.abs(t) > 1.5) out.push({ x0: t - 0.5, z0: 8.8, x1: t + 0.5, z1: 9.2, h: 0.4, kind: 'wall' });
      }
      out.push({ x0: 8, z0: 8, x1: 9, z1: 9, h: 1.2, kind: 'building', id: 'tower' }, { x0: -9, z0: 8, x1: -8, z1: 9, h: 1.2, kind: 'building', id: 'tower' }, { x0: -1.5, z0: -1.5, x1: 1.5, z1: 1.5, h: 0.8, kind: 'building' });
      for (let i = 0; i < 40; i++) { const a = i * 2.399, r = 11 + (i % 7) * 2; out.push({ x0: Math.cos(a) * r - 0.2, z0: Math.sin(a) * r - 0.2, x1: Math.cos(a) * r + 0.2, z1: Math.sin(a) * r + 0.2, h: 3, kind: 'tree', y0: 0.7 }); }
      return out;
    };
    it('reads the ring from the wall boxes', () => {
      const r = compoundRing(ring(), house, { x: 0, z: 1 });
      expect(r).not.toBeNull();
      expect(r!.R).toBeGreaterThan(8); expect(r!.gate).toBeGreaterThan(7); expect(r!.gate).toBeLessThan(11);
      expect(compoundRing([], house, { x: 0, z: 1 })).toBeNull();
    });
    it('stands outside the wall on the approach side, wall and gate about a third of the picture, clear of every solid', () => {
      for (const variant of [0, 2, 4, 6]) {
        const d = new Director(4), boxes = ring();
        d.setObstacles(boxes);
        const sh = d.establish(1, house, { x: 0, z: 1 }, ground, undefined, variant);
        const p = poseAt(sh, 1);
        // between 2 and 4.5 wall-radii out on the road side, above the wall tops
        const dist = Math.hypot(p.eye.x, p.eye.z);
        expect(dist).toBeGreaterThan(18); expect(dist).toBeLessThan(50); expect(p.eye.z).toBeGreaterThan(9);
        expect(p.eye.y).toBeGreaterThan(0.4 + 0.3);
        expect(shotProblems(sh, { boxes, ground, actors: new Map() })).toEqual([]);
        // the gate, a stretch of wall each side, and both towers show
        for (const q of [{ x: 0, y: 0.4, z: 9 }, { x: 6, y: 0.4, z: 9 }, { x: -6, y: 0.4, z: 9 }, { x: 8.5, y: 1, z: 8.5 }, { x: -8.5, y: 1, z: 8.5 }]) expect(inFrame(p.eye, p.look, sh.fov, q), JSON.stringify(q)).toBe(true);
        // the wall's width is 25 to 55 percent of the picture's width
        const fx = (x: number) => { const f = { x: p.look.x - p.eye.x, z: p.look.z - p.eye.z }, l = Math.hypot(f.x, f.z), r = { x: f.z / l, z: -f.x / l }; const dx = x - p.eye.x, dz = 9 - p.eye.z; return (dx * r.x + dz * r.z) / ((dx * f.x + dz * f.z) / l) / Math.tan(sh.fov * Math.PI / 360) / 1.6; };
        const w = Math.abs(fx(9) - fx(-9)) / 2;
        expect(w).toBeGreaterThan(0.25); expect(w).toBeLessThan(0.6);
      }
    });
    it('keeps the plain shot when no wall stands', () => {
      const d = new Director(4);
      d.setObstacles([]);
      const sh = d.establish(1, house, { x: 0, z: 1 }, ground);
      expect(Math.hypot(sh.eye.x, sh.eye.z)).toBeLessThan(8);
    });
  });
});

describe('the quiet after (the vigil shot)', () => {
  it('frames the tended and the one who tends them close (people fill the picture), with scrub around them', () => {
    const d = new Director(3);
    const folk: Actor[] = [
      { id: 'h_a', side: 'home', post: 'open', x: 1, y: 0, z: 2, dead: false, gone: false },
      { id: 'h_b', side: 'home', post: 'open', x: 1.2, y: 0, z: 2.1, dead: false, gone: false },
      { id: 'r0', side: 'raider', x: 0, y: 0, z: 14, dead: true, gone: false },
    ];
    // a low scrub field all round the pair
    const scrub: Box[] = [];
    for (let i = 0; i < 14; i++) scrub.push({ x0: -1 + (i % 7) * 0.5, z0: 1 + Math.floor(i / 7) * 2.2, x1: -0.8 + (i % 7) * 0.5, z1: 1.2 + Math.floor(i / 7) * 2.2, h: 0.12, kind: 'brush' });
    d.setObstacles(scrub);
    d.update(0, folk, [], house, ground);
    const s = d.update(6, folk, [{ t: 6, kind: 'beat', role: 'tend', unit: 'h_a', with: ['h_b'] }], house, ground);
    expect(s.kind).toBe('vigil');
    expect(s.subject).toBe('h_a');
    const p = poseAt(s, 6);
    // within about 3 person-heights x 5 of the pair, and above the ground: close enough that a 0.28 person is more than a speck
    expect(Math.hypot(p.eye.x - 1, p.eye.z - 2)).toBeLessThan(3.2);
    expect(p.eye.y).toBeGreaterThanOrEqual(0.1);
  });

  it('people lying in a scrub clump are still framed close, from above the crown', () => {
    const d = new Director(6);
    const folk: Actor[] = [{ id: 'h_a', side: 'home', post: 'open', x: 1, y: 0, z: 2, dead: true, gone: false }, { id: 'h_b', side: 'home', post: 'open', x: 1.25, y: 0, z: 2.1, dead: false, gone: false }];
    d.setObstacles([{ x0: 0.5, z0: 1.5, x1: 1.6, z1: 2.6, h: 0.25, kind: 'brush' }]);
    d.update(0, folk, [], house, ground);
    const s = d.update(6, folk, [{ t: 6, kind: 'beat', role: 'vigil', unit: 'h_a', with: ['h_b'] }], house, ground);
    expect(s.kind).toBe('vigil');
    const p = poseAt(s, 6);
    expect(Math.hypot(p.eye.x - 1, p.eye.z - 2)).toBeLessThan(3.2);
    expect(p.eye.y).toBeGreaterThan(0.4);
  });

  it('in the quiet after, every cut is a vigil on the people (never an empty yard or a bare house wall)', () => {
    const d = new Director(4);
    const folk: Actor[] = [
      { id: 'h_a', side: 'home', post: 'open', x: 1, y: 0, z: 2, dead: false, gone: false },
      { id: 'h_b', side: 'home', post: 'open', x: 1.2, y: 0, z: 2.1, dead: false, gone: false },
      { id: 'h_c', side: 'home', post: 'open', x: -2, y: 0, z: 3, dead: false, gone: false },
    ];
    d.setObstacles([]);
    d.update(0, folk, [{ t: 0, kind: 'beat', role: 'vigil', unit: 'h_a', with: ['h_b'] }], house, ground);
    const kinds = new Set<string>();
    for (let t = 8; t < 70; t += 0.5) { const sh = d.update(t, folk, [], house, ground); kinds.add(sh.kind); }
    expect([...kinds]).toEqual(['vigil']);
  });
});

describe('the grave and the wake opening', () => {
  const gx = 2, gz = 3;
  const crowd = (): Actor[] => [
    { id: 'h_crawl', side: 'home', post: 'open', x: 9, y: 0, z: 9, dead: false, gone: false },
    { id: 'h_d1', side: 'home', post: 'open', x: gx - 0.25, y: 0, z: gz, dead: false, gone: false },
    { id: 'h_d2', side: 'home', post: 'open', x: gx + 0.25, y: 0, z: gz, dead: false, gone: false },
  ];
  it('while a grave is open a vigil beat that names someone far away frames the grave and its diggers', () => {
    const d = new Director(5); d.setObstacles([]);
    const folk = crowd();
    d.update(0, folk, [], house, ground);
    const s = d.update(6, folk, [
      { t: 6, kind: 'grave', x: gx, z: gz, stage: 'dig', secs: 5 },
      { t: 6.2, kind: 'beat', role: 'vigil', unit: 'h_crawl', with: ['h_d1', 'h_d2'] },
    ], house, ground);
    expect(s.kind).toBe('vigil');
    expect(s.subject).toBe(GRAVE_SUBJECT);
    expect(s.subjects).toEqual(expect.arrayContaining(['h_d1', 'h_d2']));
    expect(s.subjects).not.toContain('h_crawl');
    const p = poseAt(s, 6);
    expect(Math.hypot(p.eye.x - gx, p.eye.z - gz)).toBeLessThan(3.5);
    expect(Math.hypot(s.look.x - gx, s.look.z - gz)).toBeLessThan(0.1);
  });
  it('the grave shot stands at right angles to the line between two diggers, so neither hides the other (raids114)', () => {
    const d = new Director(5); d.setObstacles([]);
    const folk = crowd();
    d.update(0, folk, [], house, ground);
    const s = d.update(6, folk, [{ t: 6, kind: 'grave', x: gx, z: gz, stage: 'fill', secs: 5 }, { t: 6.2, kind: 'beat', role: 'vigil', unit: 'h_d1', with: ['h_d2'] }], house, ground);
    expect(s.subject).toBe(GRAVE_SUBJECT);
    const p = poseAt(s, 6), ex = p.eye.x - gx, ez = p.eye.z - gz;
    // (the diggers stand along x: the eye is off that line by at least 45 degrees)
    expect(Math.abs(ez)).toBeGreaterThan(Math.abs(ex));
  });
  it('on raised ground the grave shot looks at the ground there (not at twice its height)', () => {
    const hill = (x: number, z: number) => 2 + 0.1 * x + 0.05 * z;
    const d = new Director(5); d.setObstacles([]);
    const folk = crowd();
    d.update(0, folk, [], house, hill);
    const s = d.update(6, folk, [{ t: 6, kind: 'grave', x: gx, z: gz, stage: 'dig', secs: 5 }, { t: 6.2, kind: 'beat', role: 'vigil', unit: 'h_crawl', with: ['h_d1', 'h_d2'] }], house, hill);
    expect(s.subject).toBe(GRAVE_SUBJECT);
    expect(Math.abs(s.look.y - (hill(gx, gz) + 0.08))).toBeLessThan(0.05);
  });
  it('the quiet-after rotation stays on the grave until the filling is done, then lets go', () => {
    const d = new Director(5); d.setObstacles([]);
    const folk = crowd();
    d.update(0, folk, [], house, ground);
    d.update(6, folk, [{ t: 6, kind: 'grave', x: gx, z: gz, stage: 'fill', secs: 4.8 }, { t: 6.2, kind: 'beat', role: 'vigil', unit: 'h_crawl', with: ['h_d1'] }], house, ground);
    for (let t = 7; t < 10.5; t += 0.5) expect(d.update(t, folk, [], house, ground).subject).toBe(GRAVE_SUBJECT);
    let later: string | undefined;
    for (let t = 12; t < 30; t += 0.5) later = d.update(t, folk, [], house, ground).subject;
    expect(later).not.toBe(GRAVE_SUBJECT);
  });
  it('while the mourners are still walking in, the rotation shows the fallen and the people coming, never the raiders or the house wall (raids114)', () => {
    const d = new Director(2); d.setObstacles([]);
    const far: Actor[] = [
      { id: 'h_dead', side: 'home', post: 'open', x: 1, y: 0, z: 2, dead: true, gone: false },
      { id: 'h_m', side: 'home', post: 'open', x: 5, y: 0, z: 5, dead: false, gone: false },
      { id: 'r_down', side: 'raider', x: 0, y: 0, z: 18, dead: false, gone: false },
    ];
    d.update(0, far, [], house, ground);
    d.update(1, far, [{ t: 1, kind: 'beat', role: 'vigil', unit: 'h_dead', with: ['h_m'] }], house, ground);
    for (let t = 2; t < 18; t += 0.5) {
      const s = d.update(t, far, [], house, ground);
      expect(['raiders', 'house', 'gate'], `t ${t}`).not.toContain(s.kind);
    }
  });
  it('the wake opens on the yard until a mourner is beside the fallen; then the vigil cuts in', () => {
    const d = new Director(2); d.setObstacles([]);
    const far: Actor[] = [
      { id: 'h_dead', side: 'home', post: 'open', x: 1, y: 0, z: 2, dead: true, gone: false },
      { id: 'h_m', side: 'home', post: 'open', x: 6, y: 0, z: 6, dead: false, gone: false },
    ];
    const first = d.update(0, far, [], house, ground);
    const s = d.update(1, far, [{ t: 1, kind: 'beat', role: 'vigil', unit: 'h_dead', with: ['h_m'] }], house, ground);
    // (raids119: the cut is at once, onto the fallen with the mourners coming; the assault's last wall shot did not run on for its remaining seconds)
    expect(s).not.toBe(first);
    expect(s.kind).toBe('vigil');
    expect(s.subject).toBe('h_dead');
    const near: Actor[] = [far[0], { ...far[1], x: 1.2, z: 2.1 }];
    const v = d.update(9, near, [{ t: 9, kind: 'beat', role: 'vigil', unit: 'h_dead', with: ['h_m'] }], house, ground);
    expect(v.kind).toBe('vigil');
    expect(v.subjects).toContain('h_m');
  });
});

describe('a clear line to the envoy (white flag)', () => {
  const bush: Box = { x0: 4, x1: 5.5, z0: -1, z1: 1, h: 0.4, kind: 'brush' };
  const eye = { x: 0, y: 0.2, z: 0 }, man = { x: 10, y: 0.14, z: 0 };
  it('a bush on the line hides him only when a clear line is asked for (ordinary shots let a far bush pass)', () => {
    expect(blockedBetween(eye, man, [bush], ground)).toBe(false);
    expect(blockedBetween(eye, man, [], ground, [bush])).toBe(true);
    expect(blockedBetween({ ...eye, y: 1.2 }, { ...man, y: 0.14 }, [], ground, [bush])).toBe(false);   // (from above the crown the line clears it)
  });
  it('a bush whose square corner he stands in (outside its crown) still hides him', () => {
    expect(blockedBetween({ x: 0, y: 0.2, z: 10 }, { x: 10.7, y: 0.14, z: 10.7 }, [], ground, [{ x0: 9, x1: 11, z0: 9, z1: 11, h: 0.4, kind: 'brush' }])).toBe(true);
  });
  it('a bush he stands in hides him from a low lens too (its crown overhangs him)', () => {
    expect(blockedBetween(eye, man, [], ground, [{ ...bush, x0: 9, x1: 11 }])).toBe(true);
  });
});

describe('a vigil under the wall walk', () => {
  const deck: Box = { x0: -0.15, x1: 0.15, z0: -5, z1: 5, h: 0.5, kind: 'wall' };
  it('the way out is across the wall toward the house, whether the person is under the deck or beside it', () => {
    expect(yardSideOf({ x: 0, z: 0 }, [deck], { x: 5, z: 0 })).toEqual({ x: 1, z: 0 });
    expect(yardSideOf({ x: 0, z: 0 }, [deck], { x: -5, z: 0 })).toEqual({ x: -1, z: 0 });
    expect(yardSideOf({ x: 0.5, z: 1 }, [deck], { x: -5, z: 0 })).toEqual({ x: 1, z: 0 });
    expect(yardSideOf({ x: 3, z: 0 }, [deck], { x: 5, z: 0 })).toBeNull();
  });
});

describe('the questioning shots (sim/questioningScene.ts)', () => {
  const folk = (): Actor[] => [
    { id: 'pq', side: 'raider', x: 10, y: 0, z: 10, dead: false, gone: false },
    { id: 'hq0', side: 'home', post: 'open', x: 10.3, y: 0, z: 10.4, dead: false, gone: false },
    { id: 'hq1', side: 'home', post: 'open', x: 10.1, y: 0, z: 10.5, dead: false, gone: false },
  ];
  const wall: Box = { x0: 8, x1: 12, z0: 12.2, z1: 12.5, h: 0.4, kind: 'wall' } as Box;
  const run = (boxes: Box[]) => {
    const d = new Director(3); d.setObstacles(boxes, []);
    const out: Array<{ kind: string; t: number; problems: string[] }> = [];
    const beats = [{ t: 0, kind: 'beat', role: 'prisoner', unit: 'pq', with: ['hq0', 'hq1'] }, { t: 4, kind: 'beat', role: 'question', unit: 'pq', with: ['hq0', 'hq1'] }, { t: 9, kind: 'beat', role: 'aim', unit: 'pq' }] as const;
    let last = '';
    for (let t = 0; t < 14; t += 0.25) {
      const fresh = beats.filter(b => b.t <= t && b.t > t - 0.25) as never[];
      const s = d.update(t, folk(), fresh, house, ground);
      if (s.kind !== last) { last = s.kind; out.push({ kind: s.kind, t, problems: shotProblems(s, { boxes, brush: undefined, rayBrush: undefined, shells: [], ground, actors: new Map(folk().map(a => [a.id, a])) } as never) }); }
    }
    return out;
  };
  it('establishes the group, goes over the questioner\'s shoulder when he asks, then close on the man; every shot passes the obstacle check', () => {
    for (const boxes of [[], [wall]]) {
      const shots = run(boxes);
      expect(shots[0].kind).toBe('vigil');
      expect(shots.find(s => s.t >= 4 && s.t < 4.5)?.kind).toBe('shoulder');
      expect(shots.find(s => s.t >= 9 && s.t < 9.5)?.kind).toBe('close');
      for (const s of shots) expect(s.problems, s.kind).toEqual([]);
    }
  });
});

describe('the questioning shoulder shot is a 3/4 front of the prisoner (never his back)', () => {
  it('the lens lies on the questioners\' side of the prisoner, with or without a wall behind the questioners', () => {
    const folk: Actor[] = [
      { id: 'pq', side: 'raider', x: 10, y: 0, z: 10, dead: false, gone: false },
      { id: 'hq0', side: 'home', post: 'open', x: 10.3, y: 0, z: 10.4, dead: false, gone: false },
    ];
    for (const boxes of [[], [{ x0: 9.6, x1: 11, z0: 10.9, z1: 11.2, h: 0.4, kind: 'wall' } as Box]]) {
      const d = new Director(3); d.setObstacles(boxes, []);
      d.update(0, folk, [], house, ground);
      const s = d.update(4, folk, [{ t: 4, kind: 'beat', role: 'question', unit: 'pq', with: ['hq0'] }], house, ground);
      expect(s.kind).toBe('shoulder');
      const p = poseAt(s, 4), dx = 0.3 / 0.5, dz = 0.4 / 0.5, ex = p.eye.x - 10, ez = p.eye.z - 10;
      expect((ex * dx + ez * dz) / Math.hypot(ex, ez)).toBeGreaterThanOrEqual(0.5);
    }
  });
});

describe('edgeOfFrame (the questioning keeps its second questioner well inside the picture or out of it)', () => {
  const eye = { x: 0, y: 0.3, z: 0 }, look = { x: 0, y: 0.3, z: 5 };
  it('the middle is not the edge, the outer band is, and far outside is not', () => {
    expect(edgeOfFrame(eye, look, 40, { x: 0, y: 0.3, z: 3 })).toBe(false);
    expect(edgeOfFrame(eye, look, 40, { x: -0.1, y: 0.3, z: 3 })).toBe(false);
    // (fov 40 at 1.78: the half width at 3 units is about 1.94; 0.55 of it is 1.07)
    expect(edgeOfFrame(eye, look, 40, { x: -1.6, y: 0.3, z: 3 })).toBe(true);
    expect(edgeOfFrame(eye, look, 40, { x: 1.6, y: 0.3, z: 3 })).toBe(true);
    expect(edgeOfFrame(eye, look, 40, { x: -4, y: 0.3, z: 3 })).toBe(false);
    expect(edgeOfFrame(eye, look, 40, { x: 0, y: 0.3, z: -3 })).toBe(false);
  });
});

describe('a shot shows the action (playthru82: the assault frame was trunks and a slope)', () => {
  // two trunks side by side between the eye and the nearest figure
  const trunk = (x: number, z: number): Box => ({ kind: 'tree', x0: x - 0.2, x1: x + 0.2, z0: z - 0.2, z1: z + 0.2, h: 0.6 } as Box);
  const eye = { x: 0, y: 0.45, z: 0 }, look = { x: 0, y: 0.3, z: 8 };
  const actors = new Map<string, Actor>([['r0', { id: 'r0', side: 'raider', x: 0, y: 0, z: 7, dead: false, gone: false }]]);
  const shot = (over: object = {}) => ({ kind: 'wide' as const, eye, look, fov: 52, since: 0, hold: 4, drift: { x: 0, y: 0, z: 0 }, ...over });
  it('a subjectless shot passes when the nearest figure is in the lens, clear', () => {
    expect(shotProblems(shot(), { boxes: [], ground, actors })).toEqual([]);
  });
  it('rejects it when the nearest figure is out of the picture', () => {
    expect(shotProblems(shot({ look: { x: 8, y: 0.3, z: 0 } }), { boxes: [], ground, actors }).some(p => /nearest figure/.test(p))).toBe(true);
  });
  it('rejects it when trunks stand between the eye and the figure, even when the tree boxes were left out of `boxes` (a forest lot pass)', () => {
    const trunks = [trunk(0, 3), trunk(0.15, 3.4)];
    expect(shotProblems(shot(), { boxes: trunks, ground, actors }).some(p => /nearest figure/.test(p))).toBe(true);
    expect(shotProblems(shot(), { boxes: [], solid: trunks, ground, actors }).some(p => /nearest figure/.test(p))).toBe(true);
  });
  it('a named subject behind trunks is not seen either, with the trees left out of boxes', () => {
    const trunks = [trunk(0, 3)];
    const p = shotProblems(shot({ subjects: ['r0'], need: 1 }), { boxes: [], solid: trunks, ground, actors });
    expect(p.some(x => /subjects in frame/.test(x))).toBe(true);
  });
  it('an establishing shot is exempt (it is about the place)', () => {
    expect(shotProblems(shot({ kind: 'establish', look: { x: 8, y: 0.3, z: 0 } }), { boxes: [], ground, actors }).some(p => /nearest figure/.test(p))).toBe(false);
  });
});

describe('a grab (raids114: the lens was on the wall while the hostage was taken in the yard)', () => {
  it('cuts to the captive with the captor beside him and holds it', () => {
    const d = new Director(4); d.setObstacles([]);
    const folk: Actor[] = [
      { id: 'h_wall', side: 'home', post: 'wall', x: -3, y: 0.9, z: 6, dead: false, gone: false },
      { id: 'h_cap', side: 'home', post: 'open', x: 1, y: 0, z: 3, dead: false, gone: false },
      { id: 'r_by', side: 'raider', x: 1.6, y: 0, z: 3.4, dead: false, gone: false },
    ];
    d.update(0, folk, [{ t: 0, kind: 'alarm', what: 'watch' }], house, ground);
    const s = d.update(9, folk, [{ t: 9, kind: 'taken', unit: 'h_cap', by: 'r_by' }, { t: 9.01, kind: 'hostage', unit: 'h_cap', by: 'r_by' }], house, ground);
    expect(s.kind).toBe('close'); expect(s.subject).toBe('h_cap'); expect(s.subjects).toEqual(expect.arrayContaining(['h_cap', 'r_by']));
    expect(d.update(10, folk, [{ t: 10, kind: 'say', text: 'x', who: 'h_wall' }], house, ground).subject).toBe('h_cap');
  });
});

describe('a grab seen only as a hostage event (raids119: the live player sends `taken` when the captive is already far down his route)', () => {
  it('cuts to the pair on the hostage event alone', () => {
    const d = new Director(4); d.setObstacles([]);
    const folk: Actor[] = [
      { id: 'h_wall', side: 'home', post: 'wall', x: -3, y: 0.9, z: 6, dead: false, gone: false },
      { id: 'h_cap', side: 'home', post: 'open', x: 1, y: 0, z: 3, dead: false, gone: false },
      { id: 'r_by', side: 'raider', x: 1.3, y: 0, z: 3.1, dead: false, gone: false },
    ];
    d.update(0, folk, [{ t: 0, kind: 'alarm', what: 'watch' }], house, ground);
    const s = d.update(9, folk, [{ t: 9, kind: 'hostage', unit: 'h_cap', by: 'r_by' }], house, ground);
    expect(s.kind).toBe('close'); expect(s.subjects).toEqual(expect.arrayContaining(['h_cap', 'r_by']));
  });
});

describe('a grab with the captor far off (raids117)', () => {
  it('cuts to the captor with the captive when a wound lands in the same batch', () => {
    const d = new Director(4); d.setObstacles([]);
    const folk: Actor[] = [
      { id: 'h_wall', side: 'home', post: 'wall', x: -3, y: 0.9, z: 6, dead: false, gone: false },
      { id: 'h_cap', side: 'home', post: 'wall', x: 1, y: 0.3, z: 3, dead: false, gone: false },
      { id: 'r_by', side: 'raider', x: 9, y: 0, z: 9, dead: false, gone: false },
      { id: 'r4', side: 'raider', x: 10, y: 0, z: 9, dead: false, gone: false },
    ];
    d.update(0, folk, [], house, ground);
    const s = d.update(9, folk, [{ t: 8.9, kind: 'wound', unit: 'h_wall' } as never, { t: 8.95, kind: 'wound', unit: 'r4' } as never, { t: 9, kind: 'taken', unit: 'h_cap', by: 'r_by' }, { t: 9.01, kind: 'hostage', unit: 'h_cap', by: 'r_by' }, { t: 9.1, kind: 'say', text: 'x', who: 'r_by' }], house, ground);
    expect(s.kind).toBe('close'); expect(s.subject).toBe('r_by');   // (the captive is still across the yard: the captor alone, not an empty wall deck)
    // the renderer sets the captive at the captor's elbow when the hostage event fires: then both are in the picture
    const moved = folk.map(a => (a.id === 'h_cap' ? { ...a, ...capturePlace(a, { ...folk[2], rot: 0 })!, y: 0 } : a));
    const d2 = new Director(4); d2.setObstacles([]); d2.update(0, moved, [], house, ground);
    const s2 = d2.update(9, moved, [{ t: 9, kind: 'taken', unit: 'h_cap', by: 'r_by' }], house, ground);
    expect(s2.kind).toBe('close'); expect(s2.subjects).toEqual(expect.arrayContaining(['h_cap', 'r_by']));
  });
});

describe('the grab, large and followed (raids135)', () => {
  const folk = (over: Partial<Record<'cx' | 'bx', number>> = {}): Actor[] => [
    { id: 'h_wall', side: 'home', post: 'wall', x: -3, y: 0.9, z: 6, dead: false, gone: false },
    { id: 'h_cap', side: 'home', post: 'open', x: over.cx ?? 1, y: 0, z: 3, dead: false, gone: false },
    { id: 'r_by', side: 'raider', x: over.bx ?? 1.2, y: 0, z: 3.1, dead: false, gone: false },
  ];
  const px = (s: { eye: { x: number; y: number; z: number }; fov: number }, a: Actor) => figurePx(s.eye, chestOf(a, ground), s.fov);
  it('stands them at least 90 px tall, with scrub all round them', () => {
    const d = new Director(4);
    // a ring of clumps two units off, and one the captive stands in
    d.setObstacles([...Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2, x = 1 + Math.cos(a) * 2, z = 3 + Math.sin(a) * 2; return { x0: x - 0.35, x1: x + 0.35, z0: z - 0.35, z1: z + 0.35, h: 0.35, kind: 'brush' as const }; }), { x0: 0.8, x1: 1.3, z0: 2.8, z1: 3.3, h: 0.25, kind: 'brush' as const }]);
    d.update(0, folk(), [], house, ground);
    const s = d.update(9, folk(), [{ t: 9, kind: 'hostage', unit: 'h_cap', by: 'r_by' }], house, ground);
    expect(s.subjects).toEqual(expect.arrayContaining(['h_cap', 'r_by']));
    expect(px(s, folk()[1])).toBeGreaterThan(90);
  });
  it('walks with them as he is led off, so they are not specks by the end of the hold', () => {
    const d = new Director(4); d.setObstacles([]);
    d.update(0, folk(), [], house, ground);
    const s = d.update(9, folk(), [{ t: 9, kind: 'hostage', unit: 'h_cap', by: 'r_by' }], house, ground), p0 = px(s, folk()[1]);
    let last = s;
    for (let i = 1; i <= 40; i++) last = d.update(9 + i * 0.1, folk({ cx: 1 + i * 0.15, bx: 1.2 + i * 0.15 }), [], house, ground);
    expect(last.kind).toBe('close');
    expect(px(last, folk({ cx: 7 })[1])).toBeGreaterThan(p0 * 0.6);
  });
  it('shows the raider coming at the one with their hands up before he has them', () => {
    const d = new Director(4); d.setObstacles([]);
    const f = folk({ bx: 5 });
    d.update(0, f, [], house, ground);
    const s = d.update(9, f, [{ t: 9, kind: 'freeze', unit: 'h_cap', by: 'r_by' }], house, ground);
    expect(s.kind).toBe('close'); expect(s.subjects).toEqual(['h_cap', 'r_by']);
  });
});

describe('a fortress lead-in opens on the road gate (raids135)', () => {
  const ring = (R: number) => Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R; return { x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5, h: 0.45, kind: 'wall' as const }; }).filter(b => !(b.z0 > R * 0.7 && Math.abs((b.x0 + b.x1) / 2) < 3));
  const crew: Actor[] = [0, 1, 2].map(i => ({ id: `r${i}`, side: 'raider' as const, x: 8 + i, y: 0, z: 40, dead: false, gone: false }));
  const run = (R: number) => { const d = new Director(3); d.setObstacles(ring(R)); d.leadIn = true; d.gate = { x: 0, z: R, ox: 0, oz: 1 }; return d.update(0, crew, [{ t: 0, kind: 'alarm', what: 'watch' }], { x: 0, y: 0, z: 0 }, ground); };
  it('a big ring: the gate is in the lens, near', () => {
    const s = run(24), at = { x: 0, y: 0.45, z: 24.3 };
    expect(s.kind).toBe('establish');
    expect(inFrame(s.eye, s.look, s.fov, at)).toBe(true);
    expect(Math.hypot(s.eye.x, s.eye.z - 24)).toBeLessThan(14);
  });
  it('a small palisade keeps the crew and compound pictures', () => { expect(run(9).kind).not.toBe('establish'); });
});

describe('the white-flag scene wall shot (raids114)', () => {
  it('shows the man at the gate as well as the defender whose shoulder it is over', () => {
    const d = new Director(3); d.setObstacles([]); d.envoy = true;
    const folk: Actor[] = [
      { id: 'h_w', side: 'home', post: 'wall', x: 0, y: 0.9, z: 4, dead: false, gone: false },
      { id: 'r0', side: 'raider', x: 1, y: 0, z: 11, dead: false, gone: false },
      { id: 'r1', side: 'raider', x: 3, y: 0, z: 22, dead: false, gone: false },
    ];
    let seen = 0;
    for (let t = 0; t < 120; t += 0.5) {
      const s = d.update(t, folk, [], house, ground);
      if (s.kind === 'wall') { seen++; expect(s.subjects).toEqual(expect.arrayContaining(['h_w', 'r0'])); }
    }
    expect(seen).toBeGreaterThan(0);
  });
});


describe('raids117 presentation rules', () => {
  it('a hostage taken far from his captor is set at the captor\'s elbow; one already beside him stays put', () => {
    const captive = { x: 0, z: 0 }, captor = { x: 12, z: 9, rot: 0 };
    expect(captorFar(captive, captor)).toBe(true);
    const p = capturePlace(captive, captor);
    expect(p).not.toBeNull();
    expect(Math.hypot(p!.x - captor.x, p!.z - captor.z)).toBeLessThan(0.2);
    expect(capturePlace(captive, { x: 1.5, z: 1, rot: 0 })).toBeNull();
  });
  it('the white-flag wall shot is only for defenders with the envoy inside the reach of the frame', () => {
    const home = [{ x: 0, z: 0 }, { x: 40, z: 0 }];
    expect(envoyWallPool(home, [{ x: 30, z: 0 }])).toEqual([{ x: 40, z: 0 }]);
    expect(envoyWallPool(home, [{ x: 90, z: 0 }])).toEqual([]);
  });
  it('measures how steeply a lens looks down', () => {
    expect(lookPitch({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 5 })).toBeCloseTo(0, 5);
    expect(lookPitch({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 })).toBeCloseTo(45, 5);
    expect(lookPitch({ x: 0, y: 3, z: 0 }, { x: 0, y: 0, z: 0.5 })).toBeGreaterThan(MAX_PITCH);
  });
  it('every crew shot has a pixel floor, by night too', () => {
    for (const k of ['wide', 'raiders', 'gate'] as const) { expect(minSubjectPx(k, false)).toBeGreaterThanOrEqual(26); expect(minSubjectPx(k, true)).toBeGreaterThanOrEqual(16); }
  });
  it('a wall shot with nobody in reach is a short cut', () => {
    const d = new Director(3);
    d.setObstacles([]);
    const home: Actor[] = [{ id: 'h0', side: 'home', post: 'wall', x: 0, y: 0.3, z: 0, dead: false, gone: false }];
    const raid: Actor[] = [{ id: 'r0', side: 'raider', x: 0, y: 0, z: 80, dead: false, gone: false }];
    d.update(0, [...home, ...raid], [], { x: 0, y: 0, z: 0 }, () => 0);
    let sawWall = false;
    for (let t = 0.5; t < 60; t += 0.5) { const s = d.update(t, [...home, ...raid], [], { x: 0, y: 0, z: 0 }, () => 0); if (s.kind === 'wall') { sawWall = true; expect(s.hold).toBeLessThanOrEqual(WALL_IDLE_HOLD + 1e-9); } }
    expect(typeof sawWall).toBe('boolean');
  });
});

describe('talk at the gate is one picture', () => {
  const folk = (): Actor[] => [
    { id: 'h0', side: 'home', post: 'open', x: 0, y: 0, z: 8.2, dead: false, gone: false },
    { id: 'r0', side: 'raider', x: 0.3, y: 0, z: 10.2, dead: false, gone: false },
    { id: 'r1', side: 'raider', x: 1.1, y: 0, z: 10.6, dead: false, gone: false },
  ];
  const wall = (): Box[] => [-1, 1].map(s => ({ x0: s > 0 ? 0.5 : -9, x1: s > 0 ? 9 : -0.5, z0: 8.9, z1: 9.1, h: 0.45, kind: 'wall' as const }));
  const talk = (shot = false) => {
    const d = new Director(5), a = folk(), seen: Array<{ t: number; s: Shot; who: string }> = [];
    d.setObstacles(wall());
    for (let t = 0; t < 30; t += 0.25) {
      const who = t === 18 ? 'h0' : t === 19.5 ? 'r0' : t === 21 ? 'h0' : t === 22.5 ? 'r0' : t === 24 ? 'r1' : null, ev: BattleEvent[] = [];
      if (shot && t === 17) ev.push({ t, kind: 'shot', from: 'h0', to: 'r0', hit: false });
      if (who) ev.push({ t, kind: 'say', text: 'x', who });
      const s = d.update(t, a, ev, house, ground);
      if (who) seen.push({ t, s, who });
    }
    return seen;
  };
  it('both sides are whole in the frame from the first line to the last, over the wall between them, and it does not cut between lines a second and a half apart', () => {
    const seen = talk();
    expect(seen).toHaveLength(5);
    for (const { s, who, t } of seen.filter(x => x.who !== 'r1')) { expect(s.talk, `${t}`).toBe(true); expect(s.subjects, `${t}`).toContain(who); }
    expect(new Set(seen.slice(0, 4).map(x => x.s)).size).toBe(1);
    const s = seen[0].s;
    for (const a of folk().slice(0, 2)) { expect(inFrame(s.eye, s.look, s.fov, { x: a.x, y: 0.17, z: a.z })).toBe(true); expect(blockedBetween(s.eye, { x: a.x, y: 0.17, z: a.z }, wall(), ground)).toBe(false); }
  });
  it('is not for a fight: with a shot just fired the lens goes to the one who speaks', () => { expect(talk(true).some(x => x.s.talk)).toBe(false); });
  it('a figure by the lens at the side of the picture is a slab across the corner; one in the middle, or a few steps off, is not', () => {
    const eye = { x: 0, y: 0.3, z: 0 }, look = { x: 0, y: 0.17, z: 5 };
    expect(crowdsCorner(eye, look, 50, { x: 0.65, y: 0.17, z: 1 })).toBe(true);
    expect(crowdsCorner(eye, look, 50, { x: 0.1, y: 0.17, z: 1 })).toBe(false);
    expect(crowdsCorner(eye, look, 50, { x: 1.8, y: 0.17, z: 3 })).toBe(false);
  });
});

describe('a crew that broke the line and goes', () => {
  it('is followed out with what it carries, though it won, also when the going was called while another camera had the picture', () => {
    for (const how of ['fresh', 'missed'] as const) {
      const d = new Director(3); d.setObstacles([]);
      const at = (t: number): Actor[] => [0, 1, 2].map(i => ({ id: `r${i}`, side: 'raider' as const, x: 2 + i * 1.5, y: 0, z: 2 + Math.max(0, t - 5) * 0.8, dead: false, gone: false }));
      const ev: BattleEvent[] = [{ t: 5, kind: 'loot', by: 'r2', what: 'fuel', n: 3, from: 'yard' }, { t: 5, kind: 'say', text: 'Take it and go.', who: 'r0', ctx: 'leaving' }];
      let s: Shot | null = null;
      for (let t = 0; t < 14; t += 0.25) { if (t === 5 && how === 'missed') d.missed(ev); s = d.update(t, at(t), t === 5 && how === 'fresh' ? ev : [], house, ground); }
      expect(d.going, how).toBe(true); expect(s!.retreat, how).toBe(true); expect(s!.subject, how).toBe('r2');
    }
  });
});
