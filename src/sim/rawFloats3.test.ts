/** No raw floats in the log or the ticker, shard 3 of 3 (the regions and the scan: rawFloatCases.ts). */
import { describe } from 'vitest';
import { rawFloatShard } from './rawFloatCases';

describe('no raw floats in the log or the ticker', () => rawFloatShard(2));
