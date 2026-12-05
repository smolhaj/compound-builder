/**
 * Backup and corrupt-slot logic of the IndexedDB save system, against a tiny in-memory IndexedDB
 * (just the calls saveSystem makes), so no browser or extra package is needed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../state';
import { exportJson } from './migrations';
import { AUTOSAVE, BACKUP, CORRUPT, deleteSave, loadGame, loadSave, onSaveFailed, onSaved, saveGame } from './saveSystem';

type Rec = unknown;
interface FakeOpts { quota?: boolean }

function installFakeIdb(data: Map<string, Rec>, opts: FakeOpts) {
  const tick = (fn: () => void) => setTimeout(fn, 0);
  const req = <T,>(get: () => T) => {
    const r: { result?: T; error?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
    tick(() => { r.result = get(); r.onsuccess?.(); });
    return r;
  };
  const makeTx = () => {
    const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown } = {
      objectStore: () => ({
        get: (k: string) => req(() => data.get(k)),
        put: (v: Rec, k: string) => {
          if (opts.quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
          data.set(k, v);
        },
        delete: (k: string) => { data.delete(k); },
        createObjectStore: () => ({}),
      }),
    };
    // complete once the caller is waiting for it (after its requests were queued)
    Object.defineProperty(tx, 'oncomplete', { set(fn: () => void) { tick(() => tick(fn)); }, get() { return undefined; } });
    return tx;
  };
  const db = { transaction: () => makeTx(), close: () => {}, createObjectStore: () => ({}) };
  vi.stubGlobal('indexedDB', {
    open: () => {
      const r: { result?: unknown; onsuccess?: () => void; onupgradeneeded?: () => void } = {};
      tick(() => { r.result = db; r.onsuccess?.(); });
      return r;
    },
  });
}

describe('saveSystem backup and corrupt slots', () => {
  let data: Map<string, Rec>;
  const opts: FakeOpts = {};
  beforeEach(() => {
    data = new Map(); opts.quota = false;
    installFakeIdb(data, opts);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const rec = (seed: number) => ({ savedAt: seed, state: JSON.parse(exportJson(newGame(seed)).replace('"game": "compound-builder",', '')) });

  it('keeps the previous autosave as the backup on every overwrite', async () => {
    const a = newGame(1), b = newGame(2);
    expect(await saveGame(AUTOSAVE, a)).toBe(true);
    expect(data.has(BACKUP)).toBe(false);
    expect(await saveGame(AUTOSAVE, b)).toBe(true);
    expect((data.get(BACKUP) as { state: { seed: number } }).state.seed).toBe(1);
    expect((await loadGame(AUTOSAVE))?.seed).toBe(2);
  });

  it('does not make a backup for manual slots', async () => {
    await saveGame('slot1', newGame(1)); await saveGame('slot1', newGame(2));
    expect(data.has(BACKUP)).toBe(false);
  });

  it('tells listeners when a save lands', async () => {
    const seen: string[] = [];
    const off = onSaved(s => seen.push(s));
    await saveGame(AUTOSAVE, newGame(1));
    off();
    expect(seen).toEqual([AUTOSAVE]);
  });

  it('sets an unreadable autosave aside untouched and loads the backup', async () => {
    const bad = { savedAt: 5, state: { version: 1, nonsense: true } };
    data.set(AUTOSAVE, bad);
    data.set(BACKUP, rec(7));
    const got = await loadSave(AUTOSAVE);
    expect(got?.recovered).toBe(true);
    expect(got?.state.seed).toBe(7);
    expect(data.get(CORRUPT)).toBe(bad);
    expect(data.get(AUTOSAVE)).toBe(bad);   // never deleted
  });

  it('returns null when the autosave is unreadable and there is no backup', async () => {
    data.set(AUTOSAVE, { state: 'garbage' });
    expect(await loadSave(AUTOSAVE)).toBeNull();
    expect(data.has(CORRUPT)).toBe(true);
  });

  it('does not fall back to the backup for a manual slot', async () => {
    data.set('slot1', { state: 'garbage' });
    data.set(BACKUP, rec(7));
    expect(await loadSave('slot1')).toBeNull();
  });

  it('loads a healthy autosave without recovered flag and a missing slot as null', async () => {
    data.set(AUTOSAVE, rec(3));
    const got = await loadSave(AUTOSAVE);
    expect(got?.recovered).toBeUndefined();
    expect(got?.savedAt).toBe(3);
    expect(await loadSave('nothing')).toBeNull();
  });

  it('a full disk fails the save, tells the banner "full", and keeps the old data', async () => {
    await saveGame(AUTOSAVE, newGame(1));
    opts.quota = true;
    const reasons: string[] = [];
    const off = onSaveFailed((_s, r) => reasons.push(r));
    expect(await saveGame(AUTOSAVE, newGame(2))).toBe(false);
    off();
    expect(reasons).toEqual(['full']);
    expect((data.get(AUTOSAVE) as { state: { seed: number } }).state.seed).toBe(1);
  });

  it('with no IndexedDB the save reports "blocked" and the load is null', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const reasons: string[] = [];
    const off = onSaveFailed((_s, r) => reasons.push(r));
    expect(await saveGame(AUTOSAVE, newGame(1))).toBe(false);
    off();
    expect(reasons).toEqual(['blocked']);
    expect(await loadSave(AUTOSAVE)).toBeNull();
  });

  it('deletes a slot', async () => {
    await saveGame('slot1', newGame(1));
    await deleteSave('slot1');
    expect(data.has('slot1')).toBe(false);
  });
});
