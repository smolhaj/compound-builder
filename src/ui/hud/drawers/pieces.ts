/** The drawers' panels as pieces that load when their drawer is first opened (ui/lazyPiece.ts), one piece a drawer. */
import { lazyPiece, type Piece } from '../../lazyPiece';
import type { DrawerId } from '../drawerRegistry';

export const family = lazyPiece(() => import('./family'));
export const supplies = lazyPiece(() => import('./supplies'));
export const utilities = lazyPiece(() => import('./utilities'));
export const land = lazyPiece(() => import('./land'));
export const outside = lazyPiece(() => import('./outside'));
export const years = lazyPiece(() => import('./years'));
export const board = lazyPiece(() => import('./board'));
export const build = lazyPiece(() => import('./build'));
export const projects = lazyPiece(() => import('../ProjectsTab'));
export const defense = lazyPiece(() => import('../DefenseTab'));
export const toolCards = lazyPiece(() => import('./toolCards'));
export const guide = lazyPiece(() => import('../FieldGuide'));

const OF: Record<DrawerId, Piece<never>> = { family, supplies, utilities, land, outside, chronicle: years, board, log: board, build, projects, defense, guide } as unknown as Record<DrawerId, Piece<never>>;
/** The pointer is on a drawer's button: have its panels in before the click. */
export const warmDrawer = (id: DrawerId): void => { void OF[id].load(); };
