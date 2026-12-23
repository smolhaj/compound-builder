import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard B: every fourth case of all the regions, from 1 (see placementSweepCases.ts)
sweepRegions(REGION_IDS, [1, 4]);
