/** Defenses never make a raid easier, a crew of 6, and the sappers at a portal (monotoneCases.ts). */
import { afterEach } from 'vitest';
import { setGroundOverride } from './terrainState';
import { elementCases, sapperCases, tunnelCases, wallTopCases } from './monotoneCases';

afterEach(() => setGroundOverride(null));
elementCases(6);
tunnelCases(6);
wallTopCases(6);
sapperCases();
