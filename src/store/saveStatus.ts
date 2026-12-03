/**
 * "Saved 2 min ago": the wall-clock time of the last save, the Save now action, and the timed
 * autosave (about every 60 s of play, and when the tab is hidden or closed). The cadence rule is
 * pure (sim/save/saveCadence.ts); this file only wires it to the store, the timer and the page.
 */
import { create } from 'zustand';
import { useGameStore } from './gameStore';
import { useFeelStore } from './feelStore';
import { AUTOSAVE, onSaved, saveGame } from '../sim/save/saveSystem';
import { autosaveDue } from '../sim/save/saveCadence';
import type { GameState } from '../sim/state';

interface SaveStatus {
  savedAt: number | null;
  /** The save that Continue loaded this session: its wall-clock time (for the recap card). */
  loadedAt: number | null;
  setLoadedAt: (t: number | null) => void;
}

export const useSaveStatus = create<SaveStatus>(set => ({
  savedAt: null,
  loadedAt: null,
  setLoadedAt: loadedAt => set({ loadedAt, savedAt: loadedAt }),
}));

let lastSavedGame: GameState | null = null;
onSaved((slot, at) => { if (slot === AUTOSAVE) useSaveStatus.setState({ savedAt: at }); });

/** The game is on screen: not the title, not the new-game wizard, not the "where we left off" card. */
function onScreen(): boolean {
  const f = useFeelStore.getState();
  return !f.title && !f.recap && !useGameStore.getState().setupOpen;
}

/** Save the current game now (the menu's Save now button and the page-hide hook). Resolves true when it landed. */
export async function saveNow(): Promise<boolean> {
  const g = useGameStore.getState().game;
  lastSavedGame = g;
  const ok = await saveGame(AUTOSAVE, g);
  if (!ok) lastSavedGame = null;
  return ok;
}

/** Start the timed autosave and the hide / close save. Returns a stop function. */
export function startAutosave(everyMs?: number): () => void {
  const hide = () => { if (document.visibilityState === 'hidden' && onScreen()) void saveNow(); };
  const tick = () => {
    const g = useGameStore.getState().game;
    if (autosaveDue({ lastSavedAt: useSaveStatus.getState().savedAt, now: Date.now(), playing: g.clock.speed > 0 && onScreen(), dirty: g !== lastSavedGame, everyMs })) void saveNow();
  };
  const timer = window.setInterval(tick, 5000);
  const pagehide = () => { if (onScreen()) void saveNow(); };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', pagehide);
  return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', pagehide); };
}
