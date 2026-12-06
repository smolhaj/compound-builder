/**
 * Named manual save slots, pure part: ids, the small metadata record kept beside each slot (never inside GameState, so no save
 * version moves), name rules, the one-line summary, and the check that a loaded slot is safe to swap in. No IndexedDB here
 * (that is `slotStore.ts`), no DOM, no THREE.
 */
import { dateText } from '../resumeRecap';
import { dayIndex, type GameState } from '../state';
import { REGIONS } from '../regions';
import { sanitizeState } from './saveFile';

/** How many manual slots sit beside the autosave. */
export const SLOT_COUNT = 5;
export const MAX_SLOT_NAME = 32;

export type SlotId = `slot.${number}`;
export const slotId = (n: number): SlotId => `slot.${n}`;
export const slotMetaKey = (id: string): string => `${id}.meta`;
export const slotIds = (): SlotId[] => Array.from({ length: SLOT_COUNT }, (_, i) => slotId(i + 1));
/** Only the five known slot ids are ever read or written. */
export const isSlotId = (id: string): id is SlotId => slotIds().includes(id as SlotId);

export interface SlotMeta {
  name: string;
  /** "Jan 12, Year 2, 6:00 AM" */
  date: string;
  /** Days since the family arrived (day 1 is the first). */
  days: number;
  alive: number;
  difficulty: string;
  region: string;
  family: string;
  /** Wall-clock ms when the slot was written. */
  savedAt: number;
  /** Optional tiny picture (data URL); absent today. */
  thumb?: string;
}

/** One row of the list. `empty` has nothing; `corrupt` has a record that cannot be read (kept untouched). */
export type SlotRow =
  | { id: SlotId; kind: 'empty' }
  | { id: SlotId; kind: 'ok'; meta: SlotMeta }
  | { id: SlotId; kind: 'corrupt'; reason: string };

/** Trim, collapse spaces, cap the length; an empty name falls back to `fallback`. */
export function cleanSlotName(raw: string, fallback: string): string {
  const t = Array.from(String(raw ?? ''), ch => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim().slice(0, MAX_SLOT_NAME).trim();
  return t || fallback;
}

/** "The Miller place" by default; the family name makes the list readable. */
export const defaultSlotName = (s: Pick<GameState, 'lineage'>): string => `The ${s.lineage?.family ?? 'family'} place`;

export const difficultyName = (d: string | undefined): string => { const t = d || 'standard'; return t[0].toUpperCase() + t.slice(1); };

export function livingCount(s: GameState): number {
  return (s.personState ?? []).filter(ps => ps.needs.died == null && !ps.needs.left && !ps.needs.taken).length;
}

/** The metadata for a game being written to a slot. */
export function slotMeta(s: GameState, name: string, savedAt: number): SlotMeta {
  return {
    name: cleanSlotName(name, defaultSlotName(s)),
    date: dateText(s),
    days: dayIndex(s.clock.t) + 1,
    alive: livingCount(s),
    difficulty: difficultyName(s.disaster?.difficulty),
    region: REGIONS[s.site?.region]?.name ?? 'Unknown region',
    family: s.lineage?.family ?? '',
    savedAt,
  };
}

/** A stored metadata record is trusted only when every field has the right type. */
export function readMeta(raw: unknown): SlotMeta | null {
  const m = raw as Partial<SlotMeta> | null | undefined;
  if (!m || typeof m !== 'object') return null;
  if (typeof m.name !== 'string' || typeof m.date !== 'string' || typeof m.region !== 'string' || typeof m.difficulty !== 'string') return null;
  if (![m.days, m.alive, m.savedAt].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  return { name: m.name, date: m.date, days: m.days!, alive: m.alive!, difficulty: m.difficulty, region: m.region, family: typeof m.family === 'string' ? m.family : '', savedAt: m.savedAt!, ...(typeof m.thumb === 'string' && m.thumb.startsWith('data:image/') ? { thumb: m.thumb } : {}) };
}

/** "Day 41, 4 people alive, Standard, Plains". */
export function metaLine(m: SlotMeta): string {
  return `Day ${m.days.toLocaleString('en-US')}, ${m.alive} ${m.alive === 1 ? 'person' : 'people'} alive, ${m.difficulty}, ${m.region}`;
}

/** "Saved Dec 5, 2026, 3:20 PM" in the viewer's locale (U.S. format). */
export function savedAtText(at: number): string {
  return new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export type SafeLoad = { ok: true; state: GameState; warnings: string[] } | { ok: false; message: string };

/**
 * Is this migrated state safe to swap in for the running game? Structural checks only the game itself relies on (a household, a clock,
 * the arrays every system walks). Repairs absurd numbers (sanitizeState) and says so. Never throws.
 */
export function checkLoaded(state: GameState | null | undefined): SafeLoad {
  const bad = 'That slot is damaged and cannot be loaded. The rest of your saves are fine.';
  try {
    const s = state as GameState | null | undefined;
    if (!s || typeof s !== 'object') return { ok: false, message: bad };
    if (!Array.isArray(s.people) || s.people.length === 0 || !Array.isArray(s.personState) || s.personState.length < s.people.length) return { ok: false, message: bad };
    if (!s.clock || typeof s.clock.t !== 'number' || !Array.isArray(s.structures) || !s.site || !s.lineage || !s.stock || !s.disaster) return { ok: false, message: bad };
    const fixed = sanitizeState(s);
    // the same read the Continue card and the slot list make, so a state they could not read never goes live
    dateText(s); livingCount(s);
    return { ok: true, state: s, warnings: fixed.length ? [`This save had problems, so some values were corrected: ${fixed.join('; ')}.`] : [] };
  } catch {
    return { ok: false, message: bad };
  }
}
