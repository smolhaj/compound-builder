/** Defenses never make a raid easier, a crew of 10 (monotoneCases.ts). */
import { afterEach } from 'vitest';
import { setGroundOverride } from './terrainState';
import { elementCases, tunnelCases, wallTopCases } from './monotoneCases';

afterEach(() => setGroundOverride(null));
elementCases(10);
tunnelCases(10);
wallTopCases(10);
