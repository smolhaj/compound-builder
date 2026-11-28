/** The Dome page's words for the air systems, the cooling ladder and the water loops (shared with the player manual). */
import type { Filtering } from '../../sim/dome/air';
import type { CoolStage } from '../../sim/dome/climate';
import type { WaterLoop } from '../../sim/dome/waterLoop';

export const NAME: Record<Filtering, string> = { none: 'None (shell leakage only)', scrubber: 'CO2 scrubbers', advanced: 'Advanced air bank', closed: 'Closed ecology' };

export const BLURB: Record<Filtering, string> = {
  none: '', scrubber: 'Soda-lime and amine beds that take most of the CO2 out. Powered.',
  advanced: 'HEPA, carbon and CO2 stripping plus an oxygen concentrator: takes nearly all the CO2, makes about half the oxygen, and keeps dust out of the vents. Powered.',
  closed: 'Algae and plant loops, soil beds, sensors and a second power plant. Makes the air for good and some food. Very expensive to build and to keep, and it can fail.',
};

export const STAGE: Record<CoolStage, string> = { idle: 'Floating inside the band: nothing running', heating: 'Heating (heat pump)', vent: 'Cooling with vents and fans', shade: 'Cooling with roof screens drawn', evap: 'Cooling with evaporative pads (drinks water)', chill: 'Cooling with chillers (the dear last resort)' };

export const LOOP_BLURB: Record<WaterLoop, string> = { none: '', grey: 'Sink and shower water goes to the beds and toilets, a first-flush diverter and sand filter clean the rain off the shell. Reuses about a third of the household water.', recycle: 'Wastewater is treated through a membrane skid and drunk again, plus everything the graywater loop does. Reuses about four fifths of the household water.' };
