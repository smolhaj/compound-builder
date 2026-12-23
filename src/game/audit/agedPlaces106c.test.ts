/**
 * Aged places (Place 106): a grown place at years 5, 10 and 15 on real ground, with every world-level audit that reads drawn geometry: structures against the county road, the water, the drive and
 * the neighbors (overlapRows102), props, walls and trees through buildings, water clips, paths and routes through solids and water (collideAudit, including the ways people and trucks are sent),
 * and pieces floating over or buried in the ground (groundContact). The years differ in what the place has grown by then, laid by the showcase's own planner and the harness's placement:
 *   year 5   the starter ring and the first sheds and barn, two beds
 *   year 10  the full late kit (houses, workshop, garage, greenhouse, barn, cellar, tower) and a pier, tunnels, solar
 *   year 15  everything above plus the second ring, a pond, a helipad, the vehicle yard, sawmill, aquaponics, a terraced orchard and a cabin village
 * Default: two places x three ages. AGED106=1 runs every region (REGIONS=a,b, SEEDS=7,11 to narrow); AGED106_OUT=file appends the rows.
 */
import { agedShard } from './agedCases';

agedShard([2, 3]);
