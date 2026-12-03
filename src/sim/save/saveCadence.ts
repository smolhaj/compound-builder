/**
 * Save cadence (pure): when a running game is due an autosave on the real clock, and the
 * words for "when did it last save". UI state only; nothing here is in GameState.
 */

/** Real-time autosave interval while the game is running (the day-boundary and action saves still happen). */
export const AUTOSAVE_EVERY_MS = 60_000;

export interface CadenceInput {
  /** Wall-clock ms of the last successful save (null: none yet this session). */
  lastSavedAt: number | null;
  now: number;
  /** The clock is running (speed above 0) and the game is on screen (no title, no recap card). */
  playing: boolean;
  /** The state has changed since the last save (the game clock moved). */
  dirty: boolean;
  everyMs?: number;
}

/** True when a timed autosave is due: playing, something to save, and a full interval since the last save. */
export function autosaveDue({ lastSavedAt, now, playing, dirty, everyMs = AUTOSAVE_EVERY_MS }: CadenceInput): boolean {
  if (!playing || !dirty) return false;
  return lastSavedAt === null || now - lastSavedAt >= everyMs;
}

/** "Saved just now", "Saved 2 min ago", "Saved 3 hr ago", "Saved yesterday"; "Not saved yet" for null. */
export function savedAgo(savedAt: number | null, now: number): string {
  if (savedAt === null) return 'Not saved yet';
  const s = Math.max(0, Math.floor((now - savedAt) / 1000));
  if (s < 10) return 'Saved just now';
  if (s < 60) return `Saved ${s} sec ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `Saved ${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `Saved ${h} hr ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'Saved yesterday' : `Saved ${d} days ago`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The exact saved time for the Continue card, e.g. "Dec 3, 3:42 PM" (local time, U.S. style). */
export function savedStamp(savedAt: number): string {
  const d = new Date(savedAt);
  const h = d.getHours(), m = d.getMinutes();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
