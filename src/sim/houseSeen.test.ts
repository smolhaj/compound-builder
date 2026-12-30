import { describe, expect, it } from 'vitest';
import { fitsHouse, houseSeen, trueToHouse, type HouseSeen } from './houseSeen';
import { LINES, LineDirector, resetRaidMemory, type Ctx, type Role } from './raidDialogue';
import { game, prepared } from './cutFixtures';
import { HOMES } from './blueprints';
import { promptNarration } from './siege';
import { stageRaid } from './raidCutscene';
import { KIT } from '../game/buildkit/kit';
import { LONG_TEST_MS } from '../testTime';
import type { GameState } from './state';

const NONE: HouseSeen = { upstairs: false, cellar: false, attic: false, hall: false, bedroom: false, pantry: false, couch: false };
const ALL = Object.fromEntries(Object.keys(NONE).map(k => [k, true])) as unknown as HouseSeen;
const pools = (): Array<{ role: Role; ctx: Ctx; key: string; t: string }> => (['raider', 'defender'] as const).flatMap(role => Object.entries(LINES[role]).flatMap(([ctx, v]) => Object.entries(v ?? {}).flatMap(([key, l]) => (l ?? []).map(t => ({ role, ctx: ctx as Ctx, key, t })))));
const WRITTEN = ['Everybody who can\'t hold, into the cellar!', 'Intruder downstairs. Everyone stay put.', 'Kids, downstairs. Now. Stay there till I say.', 'The dog barks downstairs, and then glass breaks.', 'A floorboard creaks downstairs. Someone is in the kitchen.', 'Footsteps in the hall, then a drawer pulled out. The bedroom door is shut.', 'Boots in the hall. A flashlight beam crosses the ceiling.', 'A man is shouting downstairs. Nobody answers him.', 'A step on the stairs. A line of light under the door.', 'Upstairs. He said sheriff.'];

describe('what is said in a house', () => {
  it('any line reworded for a house without the room names it no more, and still reads', () => {
    for (const t of [...pools().map(p => p.t), ...WRITTEN]) {
      for (const h of [NONE, ...Object.keys(NONE).map(k => ({ ...ALL, [k]: false }))]) { const l = trueToHouse(t, h); expect(fitsHouse(l, h), `${t} -> ${l}`).toBe(true); if (/^[A-Z]/.test(t)) expect(l, t).toMatch(/^[A-Z]/); expect(l).not.toMatch(/\b(the the|a the|to to|in in)\b/i); }
      expect(trueToHouse(t, ALL)).toBe(t);
    }
    expect(trueToHouse('A step on the stairs. A line of light under the door.', NONE)).toBe('A step in the next room. A line of light under the door.');
  });
  it('every pool keeps enough to say in a one-room house', () => {
    const left = new Map<string, number>(), all = new Map<string, number>();
    for (const p of pools()) { const k = `${p.role} ${p.ctx}`; all.set(k, (all.get(k) ?? 0) + 1); if (fitsHouse(p.t, NONE)) left.set(k, (left.get(k) ?? 0) + 1); }
    for (const [k, n] of all) expect(left.get(k) ?? 0, `${k}: ${n} in all`).toBeGreaterThanOrEqual(Math.min(n, 5));
  });
  it('knows every home, and a one-story home has no upstairs', () => {
    for (const kind of HOMES) {
      const h = houseSeen({ structures: [{ id: 'h', kind, x: 0, z: 0, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 }] } as unknown as GameState), blurb = KIT[kind].blurb;
      if (/one-story|one-level|one-room|camper|trailer/i.test(`${blurb} ${kind}`)) expect(h.upstairs, kind).toBe(false);
      if (/two[- ]stor/i.test(blurb)) expect(h.upstairs, kind).toBe(true);
      if (/\bbasement\b/.test(blurb) && !/instead of a basement/.test(blurb)) expect(h.cellar || kind === 'lodge_solar', kind).toBe(true); else if (kind !== 'lodge_solar') expect(h.cellar, kind).toBe(false);
    }
  });
  it('the picker leaves them out, and whole raids on a cabin name no stairs, cellar, hall or pantry', { timeout: LONG_TEST_MS }, () => {
    resetRaidMemory();
    const d = new LineDirector(4); d.house = NONE;
    for (let i = 0; i < 200; i++) for (const ctx of ['search', 'clear_room', 'found', 'fallback_stage'] as const) { const l = d.pick(ctx === 'fallback_stage' ? 'defender' : 'raider', ctx, { speaker: `r${i % 4}` }); if (l) expect(fitsHouse(l, NONE), l).toBe(true); }
    let said = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const g = game(seed, seed % 2 ? 2 : 13, 'log_palisade'); g.structures.find(s => s.id === 'house')!.kind = 'timber_cabin';
      const kind = seed % 6 ? 'gang' as const : 'break_in' as const, h = houseSeen(g); expect(h).toEqual({ ...NONE, bedroom: true });
      g.gate.pending = { id: 'e1', kind, day: 40 + seed, title: 'A', dossier: [], size: kind === 'gang' ? 12 : 2, armed: true, strength: 130, wants: { canned: 3 }, stances: ['defend', 'shout'], temper: (['hard', 'desperate', 'savage'] as const)[seed % 3] } as never;
      expect(fitsHouse(promptNarration(g, g.gate.pending!, 2), h)).toBe(true);
      const st = stageRaid(g, kind === 'gang' ? 'defend' : 'shout');
      for (const b of kind === 'gang' && st.report.entered ? [...st.battles, prepared(st.battles[st.battles.length - 1], g, 5)] : st.battles) for (const e of b.events) if (e.kind === 'say') { said++; expect(fitsHouse(e.text, h), `seed ${seed}: ${e.text}`).toBe(true); }
    }
    expect(said).toBeGreaterThan(300);
  });
});
