import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard D: every fourth case of all the regions, from 3 (see placementSweepCases.ts)
sweepRegions(REGION_IDS, [3, 4]);
