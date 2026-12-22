import { REGION_IDS } from '../../sim/regions';
import { sweepRegions } from './placementSweepCases';

// shard B: half of the regions (see placementSweepCases.ts)
sweepRegions(REGION_IDS.slice(Math.ceil(REGION_IDS.length / 2)));
