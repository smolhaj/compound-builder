/** A tiny in-memory IndexedDB (just the calls saveSystem makes) shared by the save tests. */
import { vi } from 'vitest';

export type Rec = unknown;
export interface FakeOpts { quota?: boolean }

export function installFakeIdb(data: Map<string, Rec>, opts: FakeOpts) {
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

