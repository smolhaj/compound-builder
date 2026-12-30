/**
 * Raids played through the real player on real worlds (the audit harness's built compound with its camp, stacks, tents, vehicles and road): on every frame the lens stands
 * clear of everything solid the scene draws. The answer is checked twice: against the boxes, and by rays from the eye against the triangles themselves, which know
 * nothing of the boxes. (play 189: one gate shot in New England was the inside of the family's tent, the whole picture flat gray.) `CUT_EYES=16` plays that many
 * places instead of the four here.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cutEyeCase, CUT_EYE_CASES } from './cutEyesCases';
import { LONG_TEST_MS } from '../../testTime';

beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterAll(() => { vi.restoreAllMocks(); });

describe('the cutscene camera never stands inside something', () => {
  const many = Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CUT_EYES ?? 0);
  it.each(CUT_EYE_CASES.slice(0, many || 4))('%s seed %i, %i:00, %i men, %s', { timeout: LONG_TEST_MS * (many ? 4 : 1) }, async (...a) => {
    const r = await cutEyeCase(...a);
    expect(r.frames).toBeGreaterThan(20);
    expect(r.solids).toBeGreaterThan(10);
    expect(r.inside, r.note).toEqual([]);
    expect(r.enclosed, r.note).toEqual([]);
  });
});
