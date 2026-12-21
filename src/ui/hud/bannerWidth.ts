import { drawerWidth } from './drawerRegistry';

/** The breaking banner is centered, so it must clear a right drawer (and the left panel) on both sides: 640 px at most, never under an open drawer (QA 39: at 1280 its right 45 px sat under the Projects drawer). */
export const bannerMaxWidth = (vw: number): number => Math.max(280, Math.min(640, vw - 2 * (drawerWidth(vw) + 28)));
