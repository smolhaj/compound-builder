/**
 * Saves and robustness sweep: the migration chain, a reload in the middle of a day, damaged / truncated / future files, a
 * bad previous autosave, every optional top-level field missing, and a wiped household. Pure; the IndexedDB parts use fakeIdb.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate, exportJson, importJson, SaveVersionError } from './migrations';
import { readSaveFile } from './saveFile';
import { newGame, SAVE_VERSION } from '../state';
import { step } from '../engine';
import { hashState, nonFinitePaths } from '../soak/invariants';
import { mulberry32 } from '../rng';
import { AUTOSAVE, BACKUP, CORRUPT, loadSave, saveGame } from './saveSystem';
import { sanitizeState } from './saveFile';
import { LONG_TEST_MS } from '../../testTime';
import { CORRUPT_OLDER } from './saveSystem';
import { installFakeIdb, type Rec } from './fakeIdb';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('migration chain', () => {
  it('has a step from every version below the current one (a current-shaped save stamped with an old version still loads)', () => {
    const bad: string[] = [];
    for (let v = 1; v < SAVE_VERSION; v++) {
      const o = clone(newGame(3)) as unknown as Record<string, unknown>; o.version = v;
      try { expect(migrate(o).version).toBe(SAVE_VERSION); } catch (e) { bad.push(`${v}: ${(e as Error).message}`); }
    }
    expect(bad).toEqual([]);
  });
  it('rejects version 0, a fraction, a string and a future version with a SaveVersionError', () => {
    for (const v of [0, -1, 1.5, '5', null, SAVE_VERSION + 1, 1e9]) {
      const o = { ...clone(newGame(3)), version: v };
      expect(() => migrate(o)).toThrow(SaveVersionError);
    }
  });
});

describe('determinism across a reload', () => {
  it('a game saved and reloaded mid-day plays on exactly like the one that never stopped', () => {
    for (const [seed, dt] of [[5, 0.1], [6, 0.37], [7, 1.5]] as const) {
      let a = step(newGame(seed), dt);
      let b = importJson(exportJson(a));
      expect(hashState(b)).toBe(hashState(a));
      for (let i = 0; i < 8; i++) { a = step(a, 0.3); b = importJson(exportJson(b)); b = step(b, 0.3); }
      expect(hashState(b)).toBe(hashState(a));
    }
  }, LONG_TEST_MS);
});

describe('damaged files', () => {
  const text = exportJson(step(newGame(9), 3));
  it('every truncation and every flipped character reads as a friendly error or a loadable game, and never throws', () => {
    const rnd = mulberry32(42);
    for (let i = 0; i < 40; i++) {
      const cut = Math.floor(rnd() * text.length);
      const r = readSaveFile(text.slice(0, cut));
      expect(r.ok).toBe(false);
    }
    for (let i = 0; i < 40; i++) {
      const at = Math.floor(rnd() * text.length);
      const mangled = text.slice(0, at) + String.fromCharCode(33 + Math.floor(rnd() * 90)) + text.slice(at + 1);
      expect(() => readSaveFile(mangled)).not.toThrow();
    }
  });
  it('gives the right message for a future save', () => {
    const r = readSaveFile(JSON.stringify({ ...JSON.parse(text), version: SAVE_VERSION + 5 }));
    expect(r.ok === false && r.message).toMatch(/newer version/);
  });
  it('a file with wrong types in the arrays it walks is refused or repaired, never thrown', () => {
    for (const k of ['people', 'personState', 'structures', 'log', 'stock', 'clock', 'lineage']) {
      for (const bad of [null, 'x', 5, {}]) {
        const o = JSON.parse(text); o[k] = bad;
        expect(() => readSaveFile(JSON.stringify(o)), `${k}=${JSON.stringify(bad)}`).not.toThrow();
      }
    }
  });
});

describe('autosave records', () => {
  let data: Map<string, Rec>;
  beforeEach(() => { data = new Map(); installFakeIdb(data, {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('a previous autosave that cannot load is set aside, and the good backup survives the next save', async () => {
    const good = { savedAt: 1, state: JSON.parse(exportJson(newGame(1)).replace('"game": "compound-builder",', '')) };
    const bad = { savedAt: 2, state: { version: SAVE_VERSION, nonsense: true } };
    data.set(BACKUP, good); data.set(AUTOSAVE, bad);
    expect(await saveGame(AUTOSAVE, newGame(3))).toBe(true);
    expect(data.get(BACKUP)).toBe(good);
    expect(data.get(CORRUPT)).toBe(bad);
    expect((await loadSave(AUTOSAVE))?.state.seed).toBe(3);
  });
  it('a future-version autosave is kept aside untouched and the backup is offered', async () => {
    const future = { savedAt: 2, state: { ...clone(newGame(2)), version: SAVE_VERSION + 3 } };
    const prev = { savedAt: 1, state: clone(newGame(1)) };
    data.set(AUTOSAVE, future); data.set(BACKUP, prev);
    const got = await loadSave(AUTOSAVE);
    expect(got?.recovered).toBe(true);
    expect(data.get(CORRUPT)).toBe(future);
    expect(data.get(AUTOSAVE)).toBe(future);
  });
});

describe('more repairs and costs', () => {
  it('NaN and Infinity anywhere in a loaded save are zeroed, with one warning line, and a clean save is untouched', () => {
    const g = step(newGame(5), 5);
    expect(sanitizeState(clone(g))).toEqual([]);
    g.personState[0].needs.hunger = NaN; g.fin.debt.owed = Infinity;
    const fixed = sanitizeState(g);
    expect(fixed.join()).toMatch(/broken/);
    expect(nonFinitePaths(g)).toEqual([]);
    expect(g.personState[0].needs.hunger).toBe(0);
  });
  it('two bad autosave records in a row are both kept (a ring of two)', async () => {
    const data = new Map<string, Rec>(); installFakeIdb(data, {}); vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad1 = { savedAt: 1, state: { version: SAVE_VERSION, a: 1 } }, bad2 = { savedAt: 2, state: { version: SAVE_VERSION, b: 2 } };
    data.set(AUTOSAVE, bad1);
    await saveGame(AUTOSAVE, newGame(3));
    data.set(AUTOSAVE, bad2);
    await saveGame(AUTOSAVE, newGame(4));
    expect(data.get(CORRUPT)).toBe(bad2);
    expect(data.get(CORRUPT_OLDER)).toBe(bad1);
    vi.unstubAllGlobals(); vi.restoreAllMocks();
  });
  it('the migrate pass every autosave makes is cheap on a big late-game save', { timeout: LONG_TEST_MS }, () => {
    const g = step(newGame(8), 200);
    for (let i = 0; i < 4000; i++) g.log.push({ t: i, text: 'entry ' + i });
    const rec = clone(g);
    migrate(rec);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) migrate(rec);
    const ms = (performance.now() - t0) / 20;
    console.log(`migrate on a ${Math.round(JSON.stringify(g).length / 1024)} KB state: ${ms.toFixed(2)} ms`);
    expect(ms).toBeLessThan(50);
  });
});

describe('missing and wiped', () => {
  it('a save missing any one optional top-level field loads and plays two days', () => {
    const base = step(newGame(5), 20) as unknown as Record<string, unknown>;
    const bad: string[] = [];
    for (const k of Object.keys(base)) {
      const o = clone(base); delete o[k];
      let g;
      try { g = migrate(o); } catch (e) { if (e instanceof SaveVersionError) continue; bad.push(`${k}: ${(e as Error).message}`); continue; }
      try { const out = step(g, 2); if (nonFinitePaths(out).length) bad.push(`${k}: NaN after play ${nonFinitePaths(out)[0]}`); } catch (e) { bad.push(`${k}: ${(e as Error).message.slice(0, 100)}`); }
    }
    expect(bad).toEqual([]);
  }, LONG_TEST_MS);
  it('everyone gone (died, left, taken): a month passes without a throw or a NaN', () => {
    for (const how of ['died', 'left', 'taken'] as const) {
      const g = newGame(4);
      for (const ps of g.personState) (ps.needs as unknown as Record<string, unknown>)[how] = how === 'died' ? 0 : true;
      const out = step(g, 30);
      expect(nonFinitePaths(out), how).toEqual([]);
      expect(() => importJson(exportJson(out))).not.toThrow();
    }
  }, LONG_TEST_MS);
});
