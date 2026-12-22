/**
 * The camp on its ground (docs/DECISIONS.md, "Camp pad"): the tent, the table, the barrel and the chore yard (woodpile, block, line, tub) stand on the
 * drawn ground, not up to 4 ft over it on a slope. Bare worlds (the camp is the first thing there), the steep lots and every region.
 * CAMP_REPORT=file appends one line per place (the before / after numbers of the PR).
 */
import { campShard } from './campCases';

campShard([1, 3]);
