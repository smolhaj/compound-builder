import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard C: every fourth case of all the regions, from 2 (see placementSweepCases.ts)
sweepRegions(REGION_IDS, [2, 4]);
