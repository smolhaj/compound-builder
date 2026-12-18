import { describe, expect, it } from 'vitest';
import { questioningBattle, questioningExchange, PRISONER_UNIT, questionerUnit, type QuestioningInput } from './questioningScene';

const base = (o: Partial<QuestioningInput> = {}): QuestioningInput => ({
  prisoner: { id: 'p1', name: 'Dale Reyes' }, questioners: [{ personId: 'a' }, { personId: 'b' }], spot: { x: 10, z: 20, face: 0.6 }, night: false,
  question: 'who_sent', approach: 'kind', result: { ok: true, lines: ['Dale Reyes says a man called the Colonel runs them.'] }, seed: 7, ...o,
});

describe('the questioning scene', () => {
  it('is deterministic and ends after its last line', () => {
    const a = questioningBattle(base()), b = questioningBattle(base());
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const last = Math.max(...a.events.filter(e => e.kind === 'say').map(e => e.t));
    expect(a.duration).toBeGreaterThan(last);
    expect(a.events.filter(e => e.kind === 'end')).toHaveLength(1);
    expect(a.scene).toEqual({ kind: 'questioning', approach: 'kind', prisoner: PRISONER_UNIT, name: 'Dale Reyes' });
  });
  it('speaks only the words the Hud conversation shows, and no line twice', () => {
    for (const approach of ['kind', 'harsh'] as const) for (const ok of [true, false]) {
      const inp = base({ approach, result: { ok, lines: ok ? ['Dale says it.'] : [] } });
      const said = questioningBattle(inp).events.filter(e => e.kind === 'say').map(e => (e as { text: string }).text);
      expect(said).toEqual(questioningExchange(inp).map(x => x.text));
      expect(new Set(said).size).toBe(said.length);
      expect(said.every(t => t.length > 0)).toBe(true);
    }
  });
  it('the prisoner kneels bound, facing the questioners, who walk up and stop within reach', () => {
    const b = questioningBattle(base());
    const bound = b.events.find(e => e.kind === 'bound') as { unit: string; face: number };
    expect(bound.unit).toBe(PRISONER_UNIT);
    expect(bound.face).toBeCloseTo(0.6, 2);
    expect(b.units.filter(u => u.side === 'raider')).toHaveLength(1);
    for (const m of b.events.filter(e => e.kind === 'move') as Array<{ unit: string; x: number; z: number }>) {
      const d = Math.hypot(m.x - 10, m.z - 20);
      expect(d).toBeGreaterThan(0.3); expect(d).toBeLessThan(0.8);
    }
  });
  it('a harsh question is asked standing closer; one questioner is enough; the camera beats are in order', () => {
    const k = questioningBattle(base()), h = questioningBattle(base({ approach: 'harsh' }));
    const dist = (b: ReturnType<typeof questioningBattle>) => { const m = b.events.find(e => e.kind === 'move' && e.unit === questionerUnit(0)) as { x: number; z: number }; return Math.hypot(m.x - 10, m.z - 20); };
    expect(dist(h)).toBeLessThan(dist(k));
    const one = questioningBattle(base({ questioners: [{ personId: 'a' }] }));
    expect(one.units.filter(u => u.side === 'home')).toHaveLength(1);
    const roles = k.events.filter(e => e.kind === 'beat').map(e => (e as { role: string }).role);
    expect(roles).toEqual(['prisoner', 'question', 'aim']);
  });
  it('a lantern only at night', () => {
    expect(questioningBattle(base()).events.some(e => e.kind === 'lantern')).toBe(false);
    const night = questioningBattle(base({ night: true })), l = night.events.find(e => e.kind === 'lantern') as { x: number; z: number };
    expect(l).toBeTruthy();
    // (set on the ground clear of the kneeling man and of both standing places: nobody stands on it)
    expect(Math.hypot(l.x - 10, l.z - 20)).toBeGreaterThan(0.2);
    for (const m of night.events.filter(e => e.kind === 'move') as Array<{ x: number; z: number }>) expect(Math.hypot(l.x - m.x, l.z - m.z)).toBeGreaterThan(0.25);
    for (const face of [0, 1.5, 3, -2]) for (const h of ['kind', 'harsh'] as const) {
      const b = questioningBattle(base({ night: true, approach: h, spot: { x: 10, z: 20, face } })), q = b.events.find(e => e.kind === 'lantern') as { x: number; z: number };
      for (const m of b.events.filter(e => e.kind === 'move') as Array<{ x: number; z: number }>) expect(Math.hypot(q.x - m.x, q.z - m.z), `face ${face} ${h}`).toBeGreaterThan(0.22);
    }
  });
  it('the staging differs by approach: a rope at his hands always, a kneeling questioner when kind, one who looms when harsh, a lower lantern when harsh', () => {
    const k = questioningBattle(base({ night: true })), h = questioningBattle(base({ night: true, approach: 'harsh' }));
    for (const b of [k, h]) expect(b.events.filter(e => e.kind === 'rope')).toHaveLength(1);
    const st = (b: ReturnType<typeof questioningBattle>) => b.events.filter(e => e.kind === 'stance') as Array<{ unit: string; how: string }>;
    expect(st(k).map(e => e.how)).toEqual(['kneel']);
    expect(st(h).map(e => e.how)).toEqual(['loom']);
    expect(st(k)[0].unit).toBe(questionerUnit(0));
    expect((k.events.find(e => e.kind === 'lantern') as { harsh?: boolean }).harsh).toBe(false);
    expect((h.events.find(e => e.kind === 'lantern') as { harsh?: boolean }).harsh).toBe(true);
  });
});
