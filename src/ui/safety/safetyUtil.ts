import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { exportJson } from '../../sim/save/migrations';
import { saveFileName } from '../../sim/save/saveFile';

/** Download the game in the store as a save file. Returns false when there is nothing to export or it fails. */
export function exportCurrentGame(): boolean {
  try {
    const game = useGameStore.getState().game;
    if (!game) return false;
    const url = URL.createObjectURL(new Blob([exportJson(game)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = saveFileName(game); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch (e) { console.error('Export failed', e); return false; }
}

/** The graphics context was lost (a driver reset or too many tabs): say so, offer a reload. */
export function useContextLost(): boolean {
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const l = (e: Event) => { e.preventDefault(); setLost(true); };
    const r = () => setLost(false);
    document.addEventListener('webglcontextlost', l, true);
    document.addEventListener('webglcontextrestored', r, true);
    return () => { document.removeEventListener('webglcontextlost', l, true); document.removeEventListener('webglcontextrestored', r, true); };
  }, []);
  return lost;
}
