/**
 * IndexedDB saves (UE SaveSystem pattern): one autosave slot plus manual
 * slots, each storing the whole GameState. Loading always goes through
 * migrate() so old saves upgrade.
 */
import type { GameState } from '../state';
import { migrate } from './migrations';

const DB_NAME = 'compound_builder_saves';
export const STORE = 'saves';
export const AUTOSAVE = 'autosave';

export function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}

type SavedListener = (slot: string, at: number) => void;
const listeners = new Set<SavedListener>();
/** Tell the UI when a save lands (the "Saved 2 min ago" line). Returns an unsubscribe. */
export function onSaved(fn: SavedListener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Where the autosave's previous copy waits: written before every overwrite, so one bad write or bad state never costs the whole game. */
export const BACKUP = 'autosave.bak';
/** A record that would not load is kept here untouched (never deleted), so it can be exported and looked at later. */
export const CORRUPT = 'autosave.corrupt';
/** The record that was under CORRUPT before the newest one, so a second bad record does not erase the first (a ring of two). */
export const CORRUPT_OLDER = 'autosave.corrupt.1';

/** Set a record aside under CORRUPT, moving the one already there to CORRUPT_OLDER. Must run inside a readwrite transaction. */
async function shelve(store: IDBObjectStore, rec: unknown): Promise<void> {
  const older = await getRec(store, CORRUPT);
  if (older && older !== rec) store.put(older, CORRUPT_OLDER);
  store.put(rec, CORRUPT);
}

type FailListener = (slot: string, reason: string) => void;
const failListeners = new Set<FailListener>();
/** Tell the UI when a save cannot be written (storage full, blocked or missing), so it can offer an export. Returns an unsubscribe. */
export function onSaveFailed(fn: FailListener): () => void { failListeners.add(fn); return () => { failListeners.delete(fn); }; }

/** "full" (quota), "blocked" (no IndexedDB, private mode) or "error". */
export function failReason(e: unknown): string {
  const n = (e as { name?: string } | null)?.name;
  return n === 'QuotaExceededError' ? 'full' : n === 'SecurityError' || n === 'InvalidStateError' ? 'blocked' : 'error';
}

export function getRec(store: IDBObjectStore, slot: string): Promise<{ state?: unknown; savedAt?: number } | undefined> {
  return new Promise((res, rej) => {
    const r = store.get(slot);
    r.onsuccess = () => res(r.result as { state?: unknown; savedAt?: number } | undefined);
    r.onerror = () => rej(r.error);
  });
}

export async function saveGame(slot: string, s: GameState): Promise<boolean> {
  if (typeof indexedDB === 'undefined') { failListeners.forEach(fn => fn(slot, 'blocked')); return false; }
  try {
    const db = await openDB();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const at = Date.now();
      if (slot === AUTOSAVE) {
        // the previous autosave becomes the backup in the same transaction (all or nothing)
        const prev = await getRec(store, slot);
        // only a copy that still loads becomes the backup; one that does not is kept aside, so a bad write never costs the good backup
        if (prev?.state) {
          let loads = true;
          try { migrate(prev.state); } catch { loads = false; }
          if (loads) store.put(prev, BACKUP); else await shelve(store, prev);
        }
      }
      store.put({ savedAt: at, state: s }, slot);
      await done(tx);
      listeners.forEach(fn => fn(slot, at));
      return true;
    } finally { db.close(); }
  } catch (e) {
    console.error('Save failed', e);
    failListeners.forEach(fn => fn(slot, failReason(e)));
    return false;
  }
}

export async function loadGame(slot: string): Promise<GameState | null> {
  return (await loadSave(slot))?.state ?? null;
}

/** A save with the wall-clock time it was written (for the Continue card). */
export interface LoadedSave { state: GameState; savedAt: number | null; /** Set when the main copy was unreadable and this is the backup. */ recovered?: boolean }

async function readRaw(slot: string): Promise<{ state?: unknown; savedAt?: number } | undefined> {
  const db = await openDB();
  try { return await getRec(db.transaction(STORE, 'readonly').objectStore(STORE), slot); } finally { db.close(); }
}

/** Keep an unreadable record (copy, never delete) under CORRUPT. Best effort. */
async function quarantine(rec: unknown): Promise<void> {
  try {
    const db = await openDB();
    try { const tx = db.transaction(STORE, 'readwrite'); await shelve(tx.objectStore(STORE), rec); await done(tx); } finally { db.close(); }
  } catch { /* nothing more to do */ }
}

function fromRec(rec: { state?: unknown; savedAt?: number } | undefined): LoadedSave | null {
  return rec?.state ? { state: migrate(rec.state), savedAt: typeof rec.savedAt === 'number' ? rec.savedAt : null } : null;
}

/** Load a slot. An unreadable autosave is set aside (kept) and the backup copy is tried before giving up. */
export async function loadSave(slot: string): Promise<LoadedSave | null> {
  if (typeof indexedDB === 'undefined') return null;
  let rec: { state?: unknown; savedAt?: number } | undefined;
  try {
    rec = await readRaw(slot);
    return fromRec(rec);
  } catch (e) {
    console.error('Load failed', e);
    if (rec) await quarantine(rec);
  }
  if (slot !== AUTOSAVE) return null;
  try {
    const b = fromRec(await readRaw(BACKUP));
    return b ? { ...b, recovered: true } : null;
  } catch (e) {
    console.error('Backup load failed', e);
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
