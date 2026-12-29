import { GOAL_IDS, firstHour } from '../../sim/firstHour';
import { MID_HEADING, midGoals } from '../../sim/midGoals';
import { BLUEPRINTS } from '../../sim/blueprints';
import { EVENINGS, LEGACY, LEGACY_KINDS, LEGACY_TUNE, LOCAL, type LegacyKind } from '../../sim/legacyWorks';
import { ELDER_HEADING, ELDER_PROJECTS, elderGoals } from '../../sim/elderYears';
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
  const rows = m.goals.map(g => { const d = PROJECTS.find(x => x.id === g.id)!; return [g.id === 'pp_ring2' ? 'A second ring of wall' : g.title, g.why, `+${d.points} points; ${d.perk.line}`]; });
  return `When "${MID_HEADING}" is finished, a year or more in and in peacetime, the card moves on to **${PEACE_HEADING}**: long jobs for the quiet years. Nothing is required. Each project gives dynasty points and a one-time perk the first time it is finished.\n\n${table(['Project', 'Why it matters', 'Reward'], rows)}\n\n**Dynasty tiers.** The dynasty score (Family tab) names three targets. Each pays out once, the day it is reached. A rich start has no score and no tiers.\n\n${table(['Tier', 'Score', 'Boon'], DYNASTY_TIERS.map(t => [t.name, t.points.toLocaleString('en-US'), t.perk]))}`;
}

/** The fourth tier (Standard only). */
export function elderYears(): string {
  const m = elderGoals(baseline());
  const rows = m.goals.map(g => { const d = ELDER_PROJECTS.find(x => x.id === g.id)!; return [g.title, g.why, `+${d.points} points; ${d.perk.line}`]; });
  return `Once the place is **Established** (year 12) the card moves on to **${ELDER_HEADING}**, six more long jobs for the years before the Founded mark. They are on Standard only, nothing is required, and each pays dynasty points and a one-time perk. The card shows them when at most two peace-year projects are left.\n\n${table(['Project', 'Why it matters', 'Reward'], rows)}`;
}

/** The legacy works (sim/legacyWorks.ts): each one's price, time and gifts, from the rules' own tables. */
export function legacyWorks(): string {
  const usd = (n: number) => `$${n.toLocaleString('en-US')}`, pct = (n: number) => `${Math.round(n * 100)} percent`;
  const gives: Record<LegacyKind, string> = {
    stone_chapel: `Grief weighs ${pct(LEGACY_TUNE.GRIEF)} less, the table can vote in it, and the bell is an alarm (+${LEGACY.stone_chapel.warning} warning). On November 1 it is rung for the dead and the living.`,
    county_library: `Children's lessons go ${pct(LEGACY_TUNE.LESSON)} faster (Standard), and each spring the vault makes up ${LEGACY_TUNE.SEED} seasons of heirloom seed. On a January night the chronicle is read aloud.`,
    observatory: `The family's own forecast is right ${Math.round(LEGACY_TUNE.CAST * 100)} points more often, and the gallery sees over the trees (+${LEGACY.observatory.warning} warning). On August 12 everyone watches the meteors.`,
  };
  const rows = LEGACY_KINDS.map(k => { const d = LEGACY[k]; return [d.name, usd(d.stages.reduce((a, s) => a + s.usd, 0)), `${d.stages.reduce((a, s) => a + s.days, 0)} days of masons, and no laid stone in deep winter`, `${BLUEPRINTS[k].stages.reduce((a, s) => a + s.hours, 0)} h`, gives[k]]; });
  return `Three great works for a finished, wealthy place: **Years, Works**, or the Legacy group of the Build menu. They open once the place is **Established** with its basics secure: a finished home, its own water, ${LEGACY_TUNE.FOOD_DAYS} days of food, and no disaster on top of you. All three difficulties. One goes up at a time.\n\n${table(['Work', 'The masons', 'At the least', 'The family\'s own hours', 'What it gives'], rows)}\n\n`
    + bullets([
      `**You pay stage by stage**, five payments, with a button on the Works page. The materials are bought besides, like any building's. A stage can only be paid from spare cash: what is left over the living reserve, the wages of the crews you have hired and a cushion of ${usd(LEGACY_TUNE.CUSHION)}. The steward and the caretaker never start one or pay for one.`,
      `**The stone:** fieldstone off the place costs ${pct(1 - LOCAL.USD)} less on the footing and the walls and takes ${pct(LOCAL.DAYS - 1)} longer; cut limestone comes by truck. You can see which you chose.`,
      '**The names and the door:** before the last stage you say whose names are cut over the door (who began it, the ones you lost, or everyone who worked) and whether it is open to the county or kept for the family. Neighbors think better of an open door; a door kept for the family makes everyone here a little prouder.',
      '**It waits.** Without money, in a disaster or after a death, a half-built work stands as it is and nothing is lost. When no crew can be hired the family goes on alone at half the pace. After a fire the walls stand: it gives nothing until it is roofed again, and the masons are not paid twice.',
      `**The lamps:** a work is lit when it is in use and dark on an ordinary night. ${LEGACY_KINDS.map(k => `${LEGACY[k].name}: ${EVENINGS[k][0].toLowerCase()}${EVENINGS[k].slice(1).replace(' Dark otherwise.', '')}`).join(' ')} None is lit in a blackout.`,
      `**It outlasts you.** The chronicle names who began it and who finished it. A finished work is worth ${LEGACY.stone_chapel.points} dynasty points (none for a rich start).`,
    ]);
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
