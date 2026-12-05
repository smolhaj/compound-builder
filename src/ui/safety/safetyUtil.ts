import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { exportJson } from '../../sim/save/migrations';
import { saveFileName } from '../../sim/save/saveFile';
import { AUTOSAVE, loadSave } from '../../sim/save/saveSystem';
import type { GameState } from '../../sim/state';

function download(game: GameState): boolean {
  try {
    const url = URL.createObjectURL(new Blob([exportJson(game)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = saveFileName(game); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch (e) { console.error('Export failed', e); return false; }
}

/** Download the game in the store as a save file. Returns false when there is nothing to export or it fails. */
export function exportCurrentGame(): boolean {
  const game = useGameStore.getState().game;
  return game ? download(game) : false;
}

/** Download the player's stored autosave (the live store may only hold a fresh default game, e.g. when WebGL never started). False when none is stored. */
export async function exportStoredGame(): Promise<boolean> {
  try {
    const got = await loadSave(AUTOSAVE);
    return got ? download(got.state) : false;
  } catch (e) { console.error('Export failed', e); return false; }
}

/** The graphics context was lost (a driver reset or too many tabs): say so, offer a reload. `count` is how many times it has been lost, so a dismissed notice can come back for the next loss. */
export function useContextLost(): { lost: boolean; count: number } {
  const [st, setSt] = useState({ lost: false, count: 0 });
  useEffect(() => {
    const l = (e: Event) => { e.preventDefault(); setSt(s => ({ lost: true, count: s.count + 1 })); };
    const r = () => setSt(s => ({ ...s, lost: false }));
    document.addEventListener('webglcontextlost', l, true);
    document.addEventListener('webglcontextrestored', r, true);
    return () => { document.removeEventListener('webglcontextlost', l, true); document.removeEventListener('webglcontextrestored', r, true); };
  }, []);
  return st;
}
