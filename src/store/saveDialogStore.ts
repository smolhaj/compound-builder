/** Whether the Save / Load dialog is up and where it was opened from (the menu in game, the title screen, the game-over card). */
import { create } from 'zustand';

export type SaveDialogFrom = 'game' | 'title' | 'gameover';

interface SaveDialogState {
  open: boolean;
  from: SaveDialogFrom;
  show: (from: SaveDialogFrom) => void;
  hide: () => void;
}

export const useSaveDialog = create<SaveDialogState>(set => ({
  open: false,
  from: 'game',
  show: from => set({ open: true, from }),
  hide: () => set({ open: false }),
}));
