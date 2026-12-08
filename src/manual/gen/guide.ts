import { GOAL_IDS, firstHour } from '../../sim/firstHour';
import { MID_HEADING, midGoals } from '../../sim/midGoals';
import { ELDER_HEADING, ELDER_PROJECTS, LATE, elderGoals } from '../../sim/elderYears';
import { DYNASTY_TIERS, PEACE_HEADING, PROJECTS, peaceGoals } from '../../sim/peaceProjects';
import { DRAWERS, type DrawerId } from '../../ui/hud/drawerRegistry';
import { PAGES } from '../../ui/hud/subPages';
import { SHELF_TABS } from '../../sim/shelves';
import { RUNWAY } from '../../sim/runway';
import { TAKE_IN_SAFE_DAYS } from '../../sim/takeInFood';
import { T } from '../../ui/hud/tokens';
import { bullets, table } from '../md';
import { baseline } from './common';

const days = (n: number) => `${n} days`;

/** The real goal-card steps on a bare lot: the Get operational tier. */
export function firstHourGoals(): string {
  const fh = firstHour(baseline());
  return table(['Goal', 'Why it matters (the card\'s own words)'], fh.goals.map(g => [g.title, g.why]))
    + `\n\nThis is the sample lot, where ${fh.total} goals apply. The full list is ${GOAL_IDS.join(', ')}; a goal the land already meets (a well that came with it, a house, a drive that is in) is not listed and not counted. The card shows one at a time ("1 of ${fh.total}") with a button, an honest time estimate and what to do when cash is short.`;
}

/** The second tier, "Settle in", opened once the first is done. */
export function settleInGoals(): string {
  const m = midGoals(baseline());
  return `When every "Get operational" goal is ticked, the goal card moves on to **${MID_HEADING}**. Nothing here is required; each goal comes from a system that already exists and has one button and a plain reason.\n\n${table(['Goal', 'Why it matters'], m.goals.map(g => [g.title, g.why]))}`;
}

/** The third tier and the dynasty tiers. */
export function peaceProjects(): string {
  const m = peaceGoals(baseline());
  const rows = m.goals.map(g => { const d = PROJECTS.find(x => x.id === g.id)!; return [g.title, g.why, `+${d.points} points; ${d.perk.line}`]; });
  return `When "${MID_HEADING}" is finished, a year or more in and in peacetime, the card moves on to **${PEACE_HEADING}**: long jobs for the quiet years. Nothing is required. Each project gives dynasty points and a one-time perk the first time it is finished.\n\n${table(['Project', 'Why it matters', 'Reward'], rows)}\n\n**Dynasty tiers.** The dynasty score (Family tab) names three targets. Each pays out once, the day it is reached. A rich start has no score and no tiers.\n\n${table(['Tier', 'Score', 'Boon'], DYNASTY_TIERS.map(t => [t.name, t.points.toLocaleString('en-US'), t.perk]))}`;
}

/** The fourth tier (Standard only) and the late pressure step. */
export function elderYears(): string {
  const m = elderGoals(baseline());
  const rows = m.goals.map(g => { const d = ELDER_PROJECTS.find(x => x.id === g.id)!; return [g.title, g.why, `+${d.points} points; ${d.perk.line}`]; });
  return `Once the place is **Established** (year 12) the card moves on to **${ELDER_HEADING}**, six more long jobs for the years before the Founded mark. They are on Standard only, nothing is required, and each pays dynasty points and a one-time perk. The card shows them when at most two peace-year projects are left.\n\n${table(['Project', 'Why it matters', 'Reward'], rows)}\n\n**A known place.** On Standard, from year ${LATE.FROM} on, the pressure on raids and visits grows ${Math.round(LATE.STEP * 100)} points a year, up to ${Math.round((LATE.CAP - 1) * 100)} percent more at the ceiling. Cozy and Hardcore are unchanged.`;
}

/** Food chip colors: the thresholds and the calm first-days rule. */
export function foodChip(): string {
  const mark = (t: 'warn' | 'bad') => `${T.glyph[t]} `;
  return bullets([
    `**Normal (no mark):** ${days(RUNWAY.food.warn)} of food or more.`,
    `**Amber, ${mark('warn').trim()}:** fewer than ${days(RUNWAY.food.warn)}, or a thin pantry in the calm early days.`,
    `**Red, ${mark('bad').trim()}:** fewer than ${days(RUNWAY.food.bad)}, once hunger is real or the warning signs and the collapse are on.`,
    'In peacetime, before anyone is hungry and before any warning, an empty pantry reads **Nothing put by** in calm amber rather than red. It turns red in the warning window, in a collapse, or the moment the family goes hungry.',
  ]);
}

export function takeInWarning(): string {
  return `When newcomers ask to stay, the card works out the food the household would have with them inside, counting what they carry. If that is under ${days(TAKE_IN_SAFE_DAYS)}, a red line says so ("Taking them in now means going hungry"), and no button is lit as the default. Every choice is still open to you.`;
}

type Where = { what: string; drawer?: DrawerId; page?: string; shop?: string; other?: string };
const SHOP = (label: string): string => SHELF_TABS.find(([, l]) => l === label)?.[1] ?? label;
export const WHERE: readonly Where[] = [
  { what: 'Armory: guns, ammunition, range classes', shop: SHOP('Kit & security') },
  { what: 'Ammunition left, in fights', drawer: 'defense', page: 'checks' },
  { what: 'Animals, bees, greenhouses, orchards', drawer: 'supplies', page: 'animals' },
  { what: 'Birth, death and wedding record', drawer: 'chronicle', page: 'chronicle' },
  { what: 'Bunker rooms', other: 'Build (B), Bunker category; Utilities > Dome for a bunker under a dome' },
  { what: 'Camps outside the wall', drawer: 'outside', page: 'camps' },
  { what: 'Canning, drying, curing and the table', drawer: 'supplies', page: 'kitchen' },
  { what: 'Courses and drills', drawer: 'family', page: 'classes' },
  { what: 'Courses to buy (book sets)', shop: SHOP('Courses & evenings') },
  { what: 'Dogs and their posts', drawer: 'family', page: 'dogs' },
  { what: 'Dome air clock, filtering, climate, geothermal', drawer: 'utilities', page: 'dome' },
  { what: 'Eras and milestones', drawer: 'chronicle', page: 'eras' },
  { what: 'Fields, seed, soil and gardens', drawer: 'supplies', page: 'fields' },
  { what: 'Firewood and the chimney', drawer: 'utilities', page: 'heat' },
  { what: 'Food in days, spoilage, a year of food', drawer: 'supplies', page: 'plan' },
  { what: 'Gates, towers, wall tops, floodlights', drawer: 'defense', page: 'walls' },
  { what: 'Background checks on guards and joiners', drawer: 'defense', page: 'staff' },
  { what: 'Light, smoke and noise discipline (stealth)', drawer: 'defense', page: 'staff' },
  { what: 'Guards, armed response, reputation', drawer: 'defense', page: 'staff' },
  { what: 'Haying, the apiary, sugaring and the orchard chores', drawer: 'family', page: 'daily' },
  { what: 'Hunting, fishing and wildlife', drawer: 'supplies', page: 'keeping' },
  { what: 'Hardening a house, safe room', drawer: 'defense', page: 'houses' },
  { what: 'House rules and quarters', drawer: 'family', page: 'home' },
  { what: 'Injuries, illness and medicine', drawer: 'family', page: 'medical' },
  { what: 'Jobs, wages and the household budget', drawer: 'family', page: 'work' },
  { what: 'Kin and newcomers', drawer: 'family', page: 'kin' },
  { what: 'Land to buy next door', drawer: 'land', page: 'next' },
  { what: 'Neighbors, the market and trade', drawer: 'outside', page: 'neighbors' },
  { what: 'Permits, taxes and fines', drawer: 'land', page: 'paperwork' },
  { what: 'Photos', drawer: 'chronicle', page: 'album' },
  { what: 'Power, solar, batteries, generator', drawer: 'utilities', page: 'power' },
  { what: 'Prisoners and how exposed you are', drawer: 'outside', page: 'security' },
  { what: 'Radio and rumors', drawer: 'board', page: 'radio' },
  { what: 'Roadblock and what shows from the road', drawer: 'defense', page: 'road' },
  { what: 'Scavenging and what was taken', drawer: 'outside', page: 'world' },
  { what: 'Skills and who is learning what', drawer: 'family', page: 'people' },
  { what: 'The day plan and duties', drawer: 'family', page: 'daily' },
  { what: 'The defense score', drawer: 'defense', page: 'score' },
  { what: 'The wave clock, the vitals, days with no resupply, threats and what waits on you', drawer: 'board', page: 'status' },
  { what: 'What the county road says about the place (fortress reputation)', drawer: 'defense', page: 'staff' },
  { what: 'Tunnels, digging and the way in', drawer: 'defense', page: 'ground' },
  { what: 'Vehicles and the garage', drawer: 'utilities', page: 'vehicles' },
  { what: 'Water: wells, storage, what ran short', drawer: 'utilities', page: 'water' },
  { what: 'Everything being built, and what it waits for', drawer: 'projects' },
  { what: 'Every price, build piece or rule, searchable', drawer: 'guide' },
];

export const whereText = (w: Where): string => {
  if (w.shop) return `Shop (M), ${w.shop} shelf`;
  if (w.other) return w.other;
  const d = DRAWERS.find(x => x.id === w.drawer)!;
  const pg = w.page ? PAGES[d.id]?.find(p => p.id === w.page)?.label : null;
  return `${d.title} (${d.key})${pg ? `, ${pg} page` : ''}`;
};
export function whereThingsAre(): string {
  return table(['Looking for', 'Where it is'], WHERE.map(w => [w.what, whereText(w)]));
}
