/**
 * Sheet-drape audit (docs/DECISIONS.md, "Drape layers"): everything laid on the ground (path ribbons, patches, the worn skirt at a building's foot,
 * the gravel aprons, the ground cover's cards, litter and stones) must sit on the ground the world draws NOW. The scene is built, lived in for a
 * year, then more is staked next to it (its pad is graded: the ground under what was already draped changes) and the layers are measured again.
 * Before the layers followed the terrain, a skirt lay up to 0.35 u (7 ft) over the new ground, or 0.1 u under it.
 * The wall-foot bands (contact shadows) and the lime lines of a plan nobody has started are measured too: before they followed the ground, a band hung up to
 * 1 u (20 ft) over a slope below the pad's edge and a plan's lime lines up to 1.4 u over it or 0.5 u under it.
 * AUDIT_FULL=1 runs all 14 steep lots and every region (slow).
 */
import { drapeShard } from './drapeCases';

drapeShard([1, 2]);
