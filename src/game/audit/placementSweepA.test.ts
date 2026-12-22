import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard A: half of the regions (see placementSweepCases.ts)
sweepRegions(REGION_IDS.slice(0, Math.ceil(REGION_IDS.length / 2)));
