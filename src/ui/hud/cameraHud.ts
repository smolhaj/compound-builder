/**
 * What the HUD does when the camera leaves the Diorama (Walk, Fly, Tour), pure.
 * Those cameras are for looking at the compound, so on the way in the open drawer, the View box, the Shop and the Board close and the
 * panels fold away (the same state as H, "Hide panels"); the goal card shrinks to one chip and the hint line stays. H brings the panels
 * back (and hides them again). On the way out whatever was up before comes back as it was. Nothing here is saved with the game.
 */
import type { DrawerId } from './drawerRegistry';

export type CameraKind = 'diorama' | 'walk' | 'fly' | 'cinematic';

/** The pieces of the HUD this module closes and restores. */
export interface HudView { drawer: DrawerId | null; viewOpen: boolean; hudHidden: boolean; shopOpen: boolean; boardOpen: boolean }

/** What a change of camera does: the HUD to apply (null = leave it alone) and the snapshot to keep for the way out. */
export interface HudMove { apply: HudView | null; saved: HudView | null }

export const FOLDED: HudView = { drawer: null, viewOpen: false, hudHidden: true, shopOpen: false, boardOpen: false };

/** Diorama to a camera: remember the HUD and fold it. Camera to Diorama: restore it. Camera to camera: nothing changes. */
export function cameraHudMove(prev: CameraKind, next: CameraKind, cur: HudView, saved: HudView | null): HudMove {
  if (prev === 'diorama' && next !== 'diorama') return { apply: { ...FOLDED }, saved: { ...cur } };
  if (prev !== 'diorama' && next === 'diorama') return { apply: saved ? { ...saved } : null, saved: null };
  return { apply: null, saved };
}

/** The one-line hint under the top bar. `hudHidden` false means the panels are back (H again folds them). */
export function cameraHint(mode: CameraKind, hudHidden: boolean): string {
  const how = mode === 'walk' ? 'WASD to walk · drag or click to look · Shift to run'
    : mode === 'fly' ? 'WASD + Space / C to fly · wheel sets speed'
    : mode === 'cinematic' ? 'Cinematic tour'
    : '';
  return `${how} · H ${hudHidden ? 'shows' : 'hides'} the panels · Esc to leave`;
}

/** True while a camera other than the Diorama is up and the panels are folded: the goal card shows as a chip. */
export const goalChipOnly = (mode: CameraKind, hudHidden: boolean): boolean => mode !== 'diorama' && hudHidden;
