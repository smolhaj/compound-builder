/**
 * Collision audit sweep (collideAudit.ts): paths, trees, walls and buildings against each other on the full late-game homestead of each region.
 * AUDIT_FULL=1 runs every region x three seeds. COLLIDE_REPORT=file appends one line per place and check class; COLLIDE_SOFT=1 reports without failing.
 */
import { collideShard } from './collideCases';

collideShard([1, 2]);
