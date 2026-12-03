/**
 * IndexedDB saves (UE SaveSystem pattern): one autosave slot plus manual
 * slots, each storing the whole GameState. Loading always goes through
 * migrate() so old saves upgrade.
 */
import type { GameState } from '../state';
import { migrate } from './migrations';

const DB_NAME = 'compound_builder_saves';
const STORE = 'saves';
export const AUTOSAVE = 'autosave';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}

type SavedListener = (slot: string, at: number) => void;
const listeners = new Set<SavedListener>();
/** Tell the UI when a save lands (the "Saved 2 min ago" line). Returns an unsubscribe. */
export function onSaved(fn: SavedListener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

export async function saveGame(slot: string, s: GameState): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    const at = Date.now();
    tx.objectStore(STORE).put({ savedAt: at, state: s }, slot);
    await done(tx);
    db.close();
    listeners.forEach(fn => fn(slot, at));
    return true;
  } catch (e) {
    console.error('Save failed', e);
    return false;
  }
}

export async function loadGame(slot: string): Promise<GameState | null> {
  return (await loadSave(slot))?.state ?? null;
}

/** A save with the wall-clock time it was written (for the Continue card). */
export async function loadSave(slot: string): Promise<{ state: GameState; savedAt: number | null } | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readonly');
    const rec = await new Promise<{ state?: unknown; savedAt?: number } | undefined>((res, rej) => {
      const r = tx.objectStore(STORE).get(slot);
      r.onsuccess = () => res(r.result as { state?: unknown } | undefined);
      r.onerror = () => rej(r.error);
    });
    db.close();
    return rec?.state ? { state: migrate(rec.state), savedAt: typeof rec.savedAt === 'number' ? rec.savedAt : null } : null;
  } catch (e) {
    console.error('Load failed', e);
    return null;
  }
}

export async function deleteSave(slot: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDB();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(slot);
  await done(tx);
  db.close();
}
