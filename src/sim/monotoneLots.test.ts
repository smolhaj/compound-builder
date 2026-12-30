/** Defenses never make a raid easier, whole lots: rings, six raids in a row, guards against a big late crew (monotoneCases.ts). */
import { afterEach } from 'vitest';
import { setGroundOverride } from './terrainState';
import { campaignCases, guardCases, ringCases } from './monotoneCases';

afterEach(() => setGroundOverride(null));
ringCases();
campaignCases();
guardCases();
