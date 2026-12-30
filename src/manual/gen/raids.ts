import { SEASONAL_GUIDE } from '../../sim/seasonalEncounters';
import { FOLK_GUIDE } from '../../sim/folkChains';
import { ORDERS, ORDER_HINT, ORDER_NAME, STAGES } from '../../sim/raidOrders';
import { SCOUT_HINT, SCOUT_NAME, SCOUT_PLANS } from '../../sim/scoutPlans';
import { STANCE } from '../../ui/stanceText';
import type { EncounterKind, Stance } from '../../sim/encounters';
import { table } from '../md';

export function orders(): string {
  return table(['Order', 'What it does'], ORDERS.map(o => [ORDER_NAME[o], ORDER_HINT[o]]));
}
export function stages(): string {
  return `A fight moves through ${STAGES.length} stages: ${STAGES.join(', then ')}. Each has its own cover; the house is the best, the open yard the worst.`;
}
export function scouts(): string {
  return table(['Plan for spotted scouts', 'What it does'], SCOUT_PLANS.map(p => [SCOUT_NAME[p], SCOUT_HINT[p]]));
}
type Group = 'crews' | 'newcomers' | 'breakin' | 'tunnel' | 'flag' | 'talk' | 'weekend' | 'insider' | 'seasonal';
const GROUPS: ReadonlyArray<[Group, string, string]> = [
  ['crews', 'Crews at the gate (looters, gangs, militia, patrols, the dead)', 'The raid choices. Defending is a fight; the others try to end it first. A small family (four able adults or fewer) in the first four years is spared the worst: one raid cannot kill more than half the household (three quarters on Hardcore), a child is not lost while an adult still stands, a raid never takes the last able adult (hurt, not finished; the next four months too, on Cozy and Standard), and the Take cover answer trades the yard for lives. A larger household with defenders on the ground loses at most about a third of its people in one raid (half on Hardcore); a fight with nobody defending is not capped. A small family with weak Defense gets one warning card a year with a button to the Defense tab.'],
  ['newcomers', 'People who ask to stay (arrivals, refugees, kin, a guard with nowhere to go)', 'A household decision more than a fight. The card warns when the food would not stretch.'],
  ['breakin', 'A break-in at night', 'Someone is already inside the wall.'],
  ['tunnel', 'Tunnelers under the wall', 'A crew digging in: answers that work against the dig.'],
  ['flag', 'Under a white flag', 'A crew sends a man forward to ask for something.'],
  ['talk', 'Terms at a parley', 'What you can offer once talks have started.'],
  ['weekend', 'Weekenders and the trip home', 'Before the collapse, a town house and a long drive.'],
  ['seasonal', 'The seasons on the county road', 'Harvest hands, a family in the cold, a washed-out road, a peddler, hunters. Each card has its own answers with the cost on the button.'],
  ['insider', 'A man you suspect', 'A guard or newcomer who may be working for someone else.'],
];
/** Each button, filed under the situation that shows it. A new stance without an entry here fails the build. */
const STANCE_GROUP: Record<Stance, Group> = {
  hide: 'crews', cover: 'crews', parley: 'crews', warn: 'crews', defend: 'crews', trade: 'crews', pay: 'crews', refuse: 'crews',
  take_in: 'newcomers', trial: 'newcomers', turn_away: 'newcomers', build_first: 'newcomers',
  call_911: 'breakin', shout: 'breakin', confront: 'breakin',
  ambush: 'tunnel', flood: 'tunnel', collapse: 'tunnel', counter_hold: 'tunnel', counter_fall: 'tunnel', seal: 'tunnel', ignore: 'tunnel',
  flag_pay: 'flag', flag_pass: 'flag', flag_bluff: 'flag', flag_shoot: 'flag',
  neg_toll: 'talk', neg_aid: 'talk', neg_redirect: 'talk',
  move_sell: 'weekend', move_keep: 'weekend', move_lease: 'weekend', hold_on: 'weekend', drive_now: 'weekend', back_roads: 'weekend', resupply: 'weekend',
  dismiss: 'insider',
  opt_a: 'seasonal', opt_b: 'seasonal', opt_c: 'seasonal', opt_d: 'seasonal',
};
export const stanceGroups = (): Record<Group, Stance[]> => {
  const out = Object.fromEntries(GROUPS.map(([g]) => [g, [] as Stance[]])) as Record<Group, Stance[]>;
  for (const k of Object.keys(STANCE) as Stance[]) out[STANCE_GROUP[k]].push(k);
  return out;
};
/** Every button the gate cards can show, grouped by the situation. */
export function gateChoices(): string {
  const by = stanceGroups();
  return GROUPS.map(([g, title, intro]) => `### ${title}\n\n${intro}\n\n${g === 'seasonal' ? `${table(['Who', 'When', 'Answers'], [...SEASONAL_GUIDE, ...FOLK_GUIDE].map(x => [...x]))}\n\n` : ''}${table(['Choice', 'What it does'], by[g].map(k => [STANCE[k][0], STANCE[k][1]]))}`).join('\n\n');
}

const KIND_TEXT: Record<EncounterKind, [string, string]> = {
  arrival: ['A stranger at the gate', 'A lone traveler or small party asking for help, work or a place to stay. The commonest visitor.'],
  refugees: ['A column of refugees', 'Families on foot out of the city: hungry, mostly harmless. More come the more of the place shows from the road.'],
  looters: ['Looters', 'A few men in a pickup after easy food and fuel. They keep away from a hard place.'],
  gang: ['An armed crew', 'Organized and armed, working the farms. They come where the law is gone and the place looks worth it.'],
  requisition: ['A requisition team', 'A deputy and guardsmen with a clipboard, taking fuel, food and medicine for the common good (when the government hinders).'],
  trader: ['A trader', 'A truck of odds and ends to swap: goods for goods, now and then a used tool.'],
  neighbor_help: ['A neighbor comes by', 'News, a swap or a hand from a neighbor who is still home.'],
  horde: ['A herd of the dead', 'In pulpy zombie runs only: drawn by noise and light.'],
  patrol: ['An occupation patrol', 'Soldiers and an armored car, in an invasion: they check papers and take what they like.'],
  militia: ['Militia at the gate', 'Armed men with a recruiter and a list: food, fuel and a fighting-age person for the line.'],
  break_in: ['A break-in', 'A burglar or two inside the wall at night, before the collapse.'],
  ransom: ['A ransom demand', 'A crew holds one of your people and names a price.'],
  trial_end: ['A month\'s trial ends', 'The camped newcomers have worked their month: keep them or send them off.'],
  tunnelers: ['Tunnelers', 'A crew digging under the wall, found by sensors, a guard or a dog.'],
  kin: ['Kin arrive', 'Relatives show up and ask to stay.'],
  shelter: ['Neighbors need shelter', 'Neighbors driven out ask for a roof.'],
  move_in: ['Weekenders decide', 'The family that owns the place only on weekends has to decide about moving in for good.'],
  seasonal: ['Seasonal visitors', 'Harvest hands, a family in the cold, a washed-out road, a peddler or hunters, by season and region, and the people who come back.'],
  stranded: ['Stranded on the road', 'The long drive home from town when the collapse hits.'],
  insider: ['An insider suspected', 'Someone on the place may be passing the layout to a crew.'],
  guard_stay: ['A guard with nowhere to go', 'A contract guard whose job ended and who asks to be taken in.'],
};
/** The kinds of visitor the gate sees. */
export function encounterKinds(): string {
  return table(['Who', 'What it is'], (Object.keys(KIND_TEXT) as EncounterKind[]).map(k => KIND_TEXT[k]));
}
