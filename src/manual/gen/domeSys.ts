import { DOME_TIERS, TIER } from '../../sim/dome/tiers';
import { FILTERING, LEAK_PER_DAY, LIMIT_PPM, O2, SCRUB, advancedFilterUsd, closedEcologyUsd, scrubberUsd } from '../../sim/dome/air';
import { LIVE } from '../../sim/dome/live';
import { LOOP_NAME, REUSE, WATER_LOOPS } from '../../sim/dome/waterLoop';
import { PLANT_KINDS, PLANT_NAME, PLACE_NAME, SPAREABLE, placeOf, plantKinds, NO_SPEC } from '../../sim/dome/plantUnits';
import { BAND, CLIMATE_MODES, COOL_STAGES, SHELL_U } from '../../sim/dome/climate';
import { geoOptions, GEO_LABEL } from '../../sim/dome/geothermal';
import { ROOM_BEDS, STANDING_PER_ROOM } from '../../sim/dome/bunker';
import { NAME as FILTER_NAME, BLURB as FILTER_BLURB, STAGE, LOOP_BLURB } from '../../ui/hud/domeText';
import { KIT } from '../../game/buildkit/kit';
import { table } from '../md';
import { usd } from './common';

const full = (t: (typeof DOME_TIERS)[number]) => TIER[t];

/** Air: each filtering level, what it takes back and costs for each tier at its default size. */
export function domeAir(): string {
  const price = (f: (typeof FILTERING)[number], t: (typeof DOME_TIERS)[number]): string => {
    if (t === 'earthen') return 'n/a';
    return f === 'scrubber' ? usd(scrubberUsd(t)) : f === 'advanced' ? usd(advancedFilterUsd(t)) : f === 'closed' ? usd(closedEcologyUsd(t)) : 'free';
  };
  const lv = table(['Air system', 'Takes back of the CO2', 'Makes of the oxygen', ...DOME_TIERS.slice(1).map(t => `Cost, ${full(t).name}`), 'What it is'],
    FILTERING.map(f => [FILTER_NAME[f], `${Math.round(SCRUB[f].co2 * 100)}%`, `${Math.round(SCRUB[f].o2 * 100)}%`, ...DOME_TIERS.slice(1).map(t => price(f, t)), FILTER_BLURB[f] || 'The shell leaks and that is all.']));
  const leak = table(['Dome', 'Shell leaks a day'], DOME_TIERS.map(t => [full(t).name, `${Math.round(LEAK_PER_DAY[t] * 100)}% of its air`]));
  return `${lv}\n\nSealed air is read two ways: carbon dioxide (the alarm sounds at ${LIMIT_PPM.alarm.toLocaleString('en-US')} ppm and it turns dangerous at ${LIMIT_PPM.hard.toLocaleString('en-US')} ppm) and oxygen (${O2.normal}% is normal, trouble from ${O2.impaired}%, danger at ${O2.danger}%). The **air clock** on the Dome page counts the hours left. ${Object.entries(LIVE.INSTALL_DAYS).map(([k, d]) => `${FILTER_NAME[k as (typeof FILTERING)[number]]}: ${d} days to install`).filter((_, i) => i > 0).join('; ')}.\n\n${leak}\n\nWater loops (the Dome page):\n\n${table(['Loop', 'Reuses of the household water', 'What it does'], WATER_LOOPS.map(l => [LOOP_NAME[l], `${Math.round(REUSE[l] * 100)}%`, LOOP_BLURB[l] || 'Nothing is recycled.']))}`;
}

/** The plant: which machines each dome tier has, where they stand, which can be doubled. */
export function domePlant(): string {
  const rows = PLANT_KINDS.map(k => {
    const where = DOME_TIERS.filter(t => plantKinds(t, { filtering: 'closed', loop: 'recycle', spares: [] }).includes(k)).map(t => `${full(t).name.replace(' dome', '')}: ${PLACE_NAME[placeOf(t, k)]}`).join('; ');
    return [PLANT_NAME[k], where || 'none', SPAREABLE.includes(k) ? 'yes (a spare carries the load while one is down)' : 'no'];
  });
  return `${table(['Machine', 'Where it stands, by dome', 'A second one can be bought'], rows)}\n\nA machine is whole, damaged (half its work) or down (none). A raid, a fire or a storm damages it, and mending the repair job mends it. More damage never helps the air, the heat, the power or the water. The earthen dome has no machinery to lose.`;
}

/** Climate and heat rejection. */
export function domeClimate(): string {
  const modes = table(['Climate mode', 'Held between'], CLIMATE_MODES.map(m => [m[0].toUpperCase() + m.slice(1), `${BAND[m][0]} and ${BAND[m][1]} degrees F`]));
  const shell = table(['Dome', 'Shell insulation (heat loss per sq ft per degree F)'], DOME_TIERS.map(t => [full(t).name, String(SHELL_U[t])]));
  const stages = COOL_STAGES.map(s => `- ${STAGE[s]}`).join('\n');
  const geo = ['glass', 'arcology'] as const;
  const opts = table(['Option', ...geo.map(t => `Cost, ${full(t).name}`)], (['high_ambient', 'tower', 'loop_half', 'loop_full', 'deep_well', 'curtains'] as const).map(id => [GEO_LABEL[id], ...geo.map(t => usd(geoOptions(t, full(t).cells).find(o => o.id === id)?.usd ?? 0))]));
  return `${modes}\n\n${shell}\n\nWhen the air drifts out of its band the plant works down a ladder, cheapest first:\n\n${stages}\n\nHeat rejection and extras for the glass and arcology plants (prices at the default size; they run a wider yard):\n\n${opts}`;
}

/** The bunker rooms: beds and what each is for. */
export function bunkerRooms(): string {
  const rows = Object.entries(ROOM_BEDS).map(([k, n]) => [KIT[k]?.name ?? k.replace(/_/g, ' '), String(n), KIT[k]?.blurb ?? '']);
  return `${table(['Room', 'Beds', 'What it is'], rows)}\n\nEvery other finished bunker room (the plant room, stores, hatch and stairs excepted) adds standing room for ${STANDING_PER_ROOM}. Under a dome, the bunker is one more refuge when the shell is breached, burning, fallout falls or a siege closes in.`;
}
void NO_SPEC;
