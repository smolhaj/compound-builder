/** The windows and cards over the map that load when they are first shown (ui/lazyPiece.ts); the drawers' own are in hud/drawers/pieces.ts. */
import { lazyPiece } from './lazyPiece';

export const shop = lazyPiece(() => import('./ShopWindow'));
export const setup = lazyPiece(() => import('./SetupScreen'));
export const saves = lazyPiece(() => import('./SaveLoadDialog'));
export const schedule = lazyPiece(() => import('./SchedulePanel'));
/** The gate, the raid prompt and the cutscene's frame. Loaded as soon as there is trouble in the county, so a raid never waits for them. */
export const raidCards = lazyPiece(() => import('./raidCards'));
export const disasterCards = lazyPiece(() => import('./disasterCards'));
