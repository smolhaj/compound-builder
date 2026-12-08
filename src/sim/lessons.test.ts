import { describe, expect, it } from 'vitest';
import { LESSONS, lessonsFor } from './lessons';
import { newGame } from './state';
import type { GameState } from './state';

const fresh = (): GameState => newGame(7);
const clone = (g: GameState): GameState => structuredClone(g);

describe('lessons', () => {
  it('each has a title, a line, a fix and an id nobody else uses', () => {
    expect(new Set(LESSONS.map(l => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) for (const t of [l.title, l.line, l.fix]) expect(t.length, l.id).toBeGreaterThan(12);
  });
  it('one fires on the edge only: someone newly hurt, then not again', () => {
    const a = fresh(), b = clone(a);
    b.personState[0].needs.hurt.push({ what: 'a deep cut', sev: 30 });
    expect(lessonsFor(a, b, new Set()).map(l => l.id)).toContain('hurt');
    expect(lessonsFor(b, clone(b), new Set()).map(l => l.id)).not.toContain('hurt');
    expect(lessonsFor(a, b, new Set(['lesson_hurt'])).map(l => l.id)).not.toContain('hurt');
  });
  it('a loaded game that is already in trouble fires nothing (no edge)', () => {
    const a = fresh(); a.personState[0].needs.hurt.push({ what: 'a cut', sev: 10 });
    expect(lessonsFor(a, clone(a), new Set())).toEqual([]);
  });
  it('a departure shifts the array but not who is compared: no lesson fires, and a real one still does', () => {
    const a = fresh();
    a.personState[1].needs.hurt.push({ what: 'a cut', sev: 10 });
    const b = clone(a);
    b.personState.splice(0, 1);   // the first person leaves: everyone moves up one place
    expect(lessonsFor(a, b, new Set()).map(l => l.id)).not.toContain('hurt');
    const c = clone(b); c.personState[0].needs.dry = 5;
    expect(lessonsFor(b, c, new Set()).map(l => l.id)).toContain('thirst');
  });
});
