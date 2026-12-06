/**
 * Manual save slots in IndexedDB, beside the autosave and its .bak / .corrupt copies (same database, same store). A slot is two
 * records: `slot.N` (the whole GameState, written the same way as the autosave) and `slot.N.meta` (the small list record), put in one
 * transaction so they never disagree. Nothing here touches the running game: a load returns a checked state for the caller to swap in
 * only once it is good. An unreadable record is never deleted; it is copied to `slot.N.corrupt` and the rest of the list keeps working.
 */
import type { GameState } from '../state';
import { migrate } from './migrations';
import { AUTOSAVE, STORE, done, failReason, getRec, loadSave, openDB } from './saveSystem';
import { checkLoaded, cleanSlotName, defaultSlotName, isSlotId, readMeta, slotIds, slotMeta, slotMetaKey, type SafeLoad, type SlotId, type SlotMeta, type SlotRow } from './slots';

export const slotCorruptKey = (id: string): string => `${id}.corrupt`;

export type SlotWrite = { ok: true; meta: SlotMeta } | { ok: false; message: string };

const FAIL = { full: 'The browser has no room left to save. Export the game to a file instead.', blocked: 'This browser is not letting the game save (private window or blocked storage). Export the game to a file instead.', error: 'The save did not go through. Your other slots are untouched.' };

/** Write the game into a slot. Fails soft with a plain message; a failed write leaves the slot as it was (one transaction). */
export async function saveSlot(id: string, state: GameState, name?: string, now: number = Date.now()): Promise<SlotWrite> {
  if (!isSlotId(id)) return { ok: false, message: 'That is not a save slot.' };
  if (typeof indexedDB === 'undefined') return { ok: false, message: FAIL.blocked };
  try {
    const meta = slotMeta(state, name ?? defaultSlotName(state), now);
    const db = await openDB();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      store.put({ savedAt: now, state }, id);
      store.put(meta, slotMetaKey(id));
      await done(tx);
    } finally { db.close(); }
    return { ok: true, meta };
  } catch (e) {
    console.error('Slot save failed', e);
    return { ok: false, message: FAIL[failReason(e) as keyof typeof FAIL] };
  }
}

/** The five rows for the list. One bad record shows as `corrupt` and never stops the others. */
export async function listSlots(): Promise<SlotRow[]> {
  if (typeof indexedDB === 'undefined') return slotIds().map(id => ({ id, kind: 'empty' as const }));
  let db: IDBDatabase;
  try { db = await openDB(); } catch { return slotIds().map(id => ({ id, kind: 'empty' as const })); }
  try {
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    const rows: SlotRow[] = [];
    for (const id of slotIds()) {
      try {
        const [rec, rawMeta] = await Promise.all([getRec(store, id), getRec(store, slotMetaKey(id)) as Promise<unknown>]);
        const meta = readMeta(rawMeta);
        if (!rec?.state && !rawMeta) rows.push({ id, kind: 'empty' });
        else if (!rec?.state || typeof rec.state !== 'object') rows.push({ id, kind: 'corrupt', reason: 'No game data in this slot.' });
        else if (!meta) rows.push({ id, kind: 'corrupt', reason: 'This slot\'s label could not be read.' });
        else {
          // really read it (migrate + check), so a slot that cannot load shows as damaged before anyone presses Load
          let bad = false;
          try { bad = !checkLoaded(migrate(rec.state)).ok; } catch { bad = true; }
          rows.push(bad ? { id, kind: 'corrupt', reason: 'The game inside this slot cannot be read.' } : { id, kind: 'ok', meta });
        }
      } catch { rows.push({ id, kind: 'corrupt', reason: 'This slot could not be read.' }); }
    }
    return rows;
  } finally { db.close(); }
}

/** Read, migrate and check a slot without touching anything live. A record that fails is copied to its `.corrupt` key (never deleted). */
export async function loadSlot(id: string): Promise<SafeLoad> {
  if (!isSlotId(id)) return { ok: false, message: 'That is not a save slot.' };
  if (typeof indexedDB === 'undefined') return { ok: false, message: FAIL.blocked };
  let rec: { state?: unknown } | undefined;
  try {
    const db = await openDB();
    try { rec = await getRec(db.transaction(STORE, 'readonly').objectStore(STORE), id); } finally { db.close(); }
  } catch { return { ok: false, message: 'This slot could not be read from the browser\'s storage. The rest of your saves are fine.' }; }
  if (!rec?.state) return { ok: false, message: 'That slot is empty.' };
  let out: SafeLoad;
  try { out = checkLoaded(migrate(rec.state)); } catch (e) {
    console.error('Slot load failed', e);
    out = { ok: false, message: 'That slot is damaged and cannot be loaded. The rest of your saves are fine.' };
  }
  if (!out.ok) await keepAside(id, rec);
  return out;
}

async function keepAside(id: SlotId, rec: unknown): Promise<void> {
  try { const db = await openDB(); try { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(rec, slotCorruptKey(id)); await done(tx); } finally { db.close(); } } catch { /* best effort */ }
}

/** Change a slot's label only (the game data is not rewritten). */
export async function renameSlot(id: string, name: string): Promise<SlotWrite> {
  if (!isSlotId(id)) return { ok: false, message: 'That is not a save slot.' };
  try {
    const db = await openDB();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const meta = readMeta(await getRec(store, slotMetaKey(id)) as unknown);
      if (!meta) { tx.abort?.(); return { ok: false, message: 'That slot has no label to rename.' }; }
      const next = { ...meta, name: cleanSlotName(name, meta.name) };
      store.put(next, slotMetaKey(id));
      await done(tx);
      return { ok: true, meta: next };
    } finally { db.close(); }
  } catch (e) { console.error('Rename failed', e); return { ok: false, message: FAIL.error }; }
}

/** Empty a slot. The `.corrupt` copy, if any, is kept so a damaged save can still be looked at. */
export async function deleteSlot(id: string): Promise<boolean> {
  if (!isSlotId(id) || typeof indexedDB === 'undefined') return false;
  try {
    const db = await openDB();
    try { const tx = db.transaction(STORE, 'readwrite'); const st = tx.objectStore(STORE); st.delete(id); st.delete(slotMetaKey(id)); await done(tx); } finally { db.close(); }
    return true;
  } catch (e) { console.error('Slot delete failed', e); return false; }
}

/** The autosave as a list row: a label made from the state itself (the autosave keeps no meta record). Null when there is none or it cannot be read. */
export async function peekAutosave(): Promise<{ meta: SlotMeta; recovered: boolean } | null> {
  try {
    const got = await loadSave(AUTOSAVE);
    if (!got) return null;
    const ok = checkLoaded(got.state);
    return ok.ok ? { meta: slotMeta(ok.state, 'Autosave', got.savedAt ?? 0), recovered: !!got.recovered } : null;
  } catch { return null; }
}

/** The stored record of a slot exactly as it is, for exporting a damaged slot untouched. */
export async function rawSlot(id: string): Promise<unknown> {
  if (!isSlotId(id) || typeof indexedDB === 'undefined') return null;
  const db = await openDB();
  try { return await getRec(db.transaction(STORE, 'readonly').objectStore(STORE), id); } finally { db.close(); }
}
