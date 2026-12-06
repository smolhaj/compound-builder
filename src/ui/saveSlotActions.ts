import { useGameStore } from '../store/gameStore';
import { useFeelStore } from '../store/feelStore';
import { resumeRecap } from '../sim/resumeRecap';
import { saveGame, AUTOSAVE } from '../sim/save/saveSystem';
import { importVault } from '../sim/save/photoVault';
import { useSaveStatus } from '../store/saveStatus';
import type { GameState } from '../sim/state';

/**
 * Swap a game that has already been read, migrated and checked in for the running one (the caller never gets here with a bad one, so the
 * old game is untouched until this line). It is picked up paused with "Where we left off", exactly like Continue, and becomes the autosave
 * (the autosave it replaces rotates into the .bak copy, so the game you left is still one step away).
 */
export async function swapInGame(state: GameState, photoData?: Record<string, string>, savedAt: number | null = null): Promise<void> {
  if (photoData) await importVault(photoData);
  const resumeSpeed = state.clock.speed;
  const game: GameState = { ...state, clock: { ...state.clock, speed: 0 } };
  const st = useGameStore.getState();
  st.load(game);
  st.openSetup(false);
  const f = useFeelStore.getState();
  f.setRecap(resumeRecap(game), resumeSpeed);
  f.setTitle(false, true);
  if (savedAt != null) useSaveStatus.getState().setLoadedAt(savedAt);
  void saveGame(AUTOSAVE, game);
}
