/**
 * Terrain sense gate (docs/VISUAL_QA.md): placement has to be physically possible and make sense on the ground it stands on. Runs the read-only
 * audit in terrainSense.ts over region x lot kind x seed for the starter compound and a hand-built hamlet. Findings that are SITING defects (the
 * planner chose a bad spot) are not fixed here: they sit in KNOWN_SITING (owned by the siting work, see docs/VISUAL_QA.md) and the test fails when one
 * stops reproducing, so the list only shrinks. Anything not listed fails.
 */
import { terrainShard } from './terrainCases';

terrainShard([1, 2]);
