import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard A: every fourth case of all the regions, from 0 (see placementSweepCases.ts)
sweepRegions(REGION_IDS, [0, 4]);
