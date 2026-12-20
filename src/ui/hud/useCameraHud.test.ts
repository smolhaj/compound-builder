// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installCameraHud } from './useCameraHud';
import { useWorldStore } from '../../store/worldStore';
import { useGameStore } from '../../store/gameStore';
import { useFeelStore } from '../../store/feelStore';
import { newGame } from '../../sim/state';
import { useDrawerStore } from '../../store/drawerStore';

let stop: () => void;
beforeEach(() => {
  useWorldStore.setState({ cameraMode: 'diorama', hudHidden: false, viewOpen: true, boardOpen: false });
  useDrawerStore.setState({ open: 'projects' });
  // a fresh game and no card or recap: one left up by another file in a shared worker (a disaster warning, a recap) would send the camera home
  useGameStore.setState({ game: newGame(1), shopOpen: true, welcome: true, dayCard: null });
  useFeelStore.setState({ recap: null });
  stop = installCameraHud();
});
afterEach(() => { stop(); useWorldStore.setState({ cameraMode: 'diorama' }); });

describe('the camera modes and the panels (live stores)', () => {
  it('Walk closes the drawer, View box, Shop and welcome card and folds the panels; leaving restores them', () => {
    useWorldStore.getState().setCameraMode('walk');
    expect(useDrawerStore.getState().open).toBeNull();
    expect(useWorldStore.getState().viewOpen).toBe(false);
    expect(useWorldStore.getState().hudHidden).toBe(true);
    expect(useGameStore.getState().shopOpen).toBe(false);
    expect(useGameStore.getState().welcome).toBe(false);
    useWorldStore.getState().setHudHidden(false);   // H: panels back while walking
    useWorldStore.getState().setCameraMode('fly');   // Walk to Fly keeps the first snapshot
    useWorldStore.getState().setCameraMode('diorama');
    expect(useDrawerStore.getState().open).toBe('projects');
    expect(useWorldStore.getState().viewOpen).toBe(true);
    expect(useWorldStore.getState().hudHidden).toBe(false);
    expect(useGameStore.getState().shopOpen).toBe(true);
  });
  it('a decision card that comes up in a camera takes the camera back to the Diorama', () => {
    useWorldStore.getState().setCameraMode('cinematic');
    expect(useWorldStore.getState().cameraMode).toBe('cinematic');
    useGameStore.setState({ dayCard: {} as never });
    expect(useWorldStore.getState().cameraMode).toBe('diorama');
    expect(useDrawerStore.getState().open).toBe('projects');   // and the panels are back for the card
    useGameStore.setState({ dayCard: null });
  });
});
