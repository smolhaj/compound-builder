/**
 * Wires `cameraHud.ts` to the stores: when the camera leaves the Diorama the open drawer, View box, Shop and Board close and the panels fold
 * (H, "Hide panels", shows them); when it comes back they are restored. A decision, the recap or a day card that comes up while a camera is
 * on takes the camera back to the Diorama first, so no modal ever covers the view of a Walk, Fly or Tour.
 */
import { useEffect } from 'react';
import { useWorldStore } from '../../store/worldStore';
import { useGameStore } from '../../store/gameStore';
import { useDrawerStore } from '../../store/drawerStore';
import { useFeelStore } from '../../store/feelStore';
import { cameraHudMove, type HudView } from './cameraHud';
import { blockingUp } from './drawerHooks';

const read = (): HudView => {
  const w = useWorldStore.getState();
  return { drawer: useDrawerStore.getState().open, viewOpen: w.viewOpen, hudHidden: w.hudHidden, shopOpen: useGameStore.getState().shopOpen, boardOpen: w.boardOpen };
};
const write = (v: HudView): void => {
  const w = useWorldStore.getState(), g = useGameStore.getState();
  useDrawerStore.setState({ open: v.drawer });
  if (w.viewOpen !== v.viewOpen) w.setViewOpen(v.viewOpen);
  if (w.hudHidden !== v.hudHidden) w.setHudHidden(v.hudHidden);
  if (w.boardOpen !== v.boardOpen) w.setBoardOpen(v.boardOpen);
  if (g.shopOpen !== v.shopOpen) g.openShop(v.shopOpen);
};

/** Start watching the stores; returns the stop function. (A hook below calls it once for the HUD; the tests call it directly.) */
export function installCameraHud(): () => void {
  {
    let saved: HudView | null = null;
    const offMode = useWorldStore.subscribe(s => s.cameraMode, (next, prev) => {
      const m = cameraHudMove(prev, next, read(), saved);
      saved = m.saved;
      if (m.apply) write(m.apply);
      if (prev === 'diorama' && next !== 'diorama') useGameStore.getState().setWelcome(false);   // (the welcome card is a modal too)
    });
    // a decision card, the recap or a day card is a modal: it gets the screen, so the camera steps back to the Diorama
    const leaveForModal = () => { if (useWorldStore.getState().cameraMode !== 'diorama' && blockingUp()) useWorldStore.getState().setCameraMode('diorama'); };
    const offGame = useGameStore.subscribe(leaveForModal);
    const offFeel = useFeelStore.subscribe(leaveForModal);
    return () => { offMode(); offGame(); offFeel(); };
  }
}

export function useCameraHud(): void {
  useEffect(() => installCameraHud(), []);
}
