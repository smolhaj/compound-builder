import { GUARD, GUARD_MONTH, MAX_GUARDS, WAGE, COLLAPSE, SHIFTS } from '../../sim/guards';
import { INSIDER } from '../../sim/insider';
import { BURN_HELP, BURN_NAME, BURN_MODES, DOG_TRAINER } from '../../sim/stealthState';
import { POST_FROM, POST_TO } from '../../sim/roadPost';
import { CANCER_PER_SV, REPAIR_HALF_DAYS } from '../../sim/radiation';
import { DRY_FATAL, DRY_LOSS_PER_DAY } from '../../sim/thirst';
import { REP } from '../../sim/reputation';
import { BOARD } from '../../sim/compoundBoard';
import { bullets, table } from '../md';
import { usd } from './common';

const hr = (h: number): string => `${h % 12 === 0 ? 12 : h % 12}${h < 12 || h === 24 ? ' a.m.' : ' p.m.'}`;

/** Contract guards: pay, shifts, what they add, when they leave. */
export function guardsText(): string {
  return bullets([
    `**Hiring:** up to ${MAX_GUARDS} contract guards at about ${usd(GUARD_MONTH)} a month each, billed by the day. Each works one 8-hour shift (${SHIFTS.map(h => `${hr(h)} to ${hr((h + 8) % 24)}`).join(', ')}), so one guard covers a third of the day.`,
    `**What a guard adds,** only while on shift: a fighter at the gate and ${GUARD.detection} points of warning on the road (the total is capped at ${GUARD.detectionCap}).`,
    '**Quarters:** with a hardened gate house the guard on shift sits in it and the rest sleep there. Without one they drive up and park at the drive.',
    `**Pay:** ${Object.values(WAGE).map(w => `${w.name} (${Math.round(w.pay * 100)}% of the rate)`).join(', ')}. A low wage pulls a guard's loyalty down and an above-rate one lifts it. Tenure and family nearby lift it too.`,
    `**Quitting:** ordinary disasters do not send them home. They walk off only in a permanent collapse (banks and law both below ${Math.round(COLLAPSE.track * 100)}% for ${COLLAPSE.days} days running), each on his own day.`,
    '**A guard with nowhere to go** at the end of the contract may ask to be taken in; he is then vetted for good.',
  ]);
}

/** Insider threat and background checks. */
export function insiderText(): string {
  return bullets([
    `**Who can turn:** an unvetted guard or joiner. About ${Math.round(INSIDER.PLANT * 100)}% of guard applicants are a crew's plant, placed at hiring. Others are bought later when loyalty falls under ${INSIDER.LOW_LINE} (a below-rate wage is the usual cause). Wall strength does not stop this.`,
    '**What a bought guard does,** now and then: leaks the layout (the next crew knows your posts), opens the gate (the next raid arrives with the wall already down), or steals cash and ammunition and drives off.',
    `**Background check:** ${usd(INSIDER.VET_COST)} and ${INSIDER.VET_DAYS} days for a guard (${usd(INSIDER.JOIN_COST)} and ${INSIDER.JOIN_DAYS} days for a joiner). It finds a compromised man ${Math.round(INSIDER.VET_CATCH * 100)}% of the time, and the card then asks you to let him go. A man who comes back clear is loyal for good: nothing touches him again. The Staff page's "Vet new hires" box orders the check for every new hire.`,
    '**Without a check** a compromised guard is sometimes noticed anyway, more often with powered cameras; the dismissal card lets you let him go or keep him.',
    'Vetting is never required: a place with no guards, or only vetted ones, is exactly where it would be had it never hired anyone.',
  ]);
}

/** Stealth: light, smoke and noise. */
export function stealthText(): string {
  return bullets([
    '**Why:** after the hit and after dark, a chimney plume, a lit window, a barking dog or a party all show a passing crew where people live. Defense > Staff & reputation has the light-discipline panel and a readout of what gives you away.',
    `**The stove at night:** ${BURN_MODES.map(m => `${BURN_NAME[m]} (${BURN_HELP[m]})`).join(' ')}`,
    '**Quiet hours:** no outdoor work and no feeding of animals from 9 p.m. to 5 a.m. (night work at half rate); sound from the house drops by 40%.',
    `**Dogs:** a trainer teaches a dog to alert without barking for ${usd(DOG_TRAINER)} a dog, paid once. They still warn the family.`,
    '**Wall insulation** (a household good, one set a house) lets up to half the sound stay in and cuts up to a tenth of the heat needed.',
    '**Full stealth** is one switch for lights out, dusk-only stove and quiet hours together. Stealth only ever lowers what shows; it never makes a raid easier. The price is a cold house, slower night work and a dark house.',
  ]);
}

/** The road post. */
export function roadPostText(): string {
  return bullets([
    `**Roadblock crew:** a roadblock needs one named adult on the line and a checkpoint two, from ${hr(POST_FROM)} to ${hr(POST_TO)}. Outside those hours the pole is down and the sawhorses only slow a vehicle. The crew is re-named each morning if one is hurt, away or gone.`,
    '**Greeter:** the adult sent down to the drive to meet a visitor is on the post from the moment they go until the card is answered.',
    'Both show as the Road post duty in the day plan, and the person is not free for other chores meanwhile.',
  ]);
}

/** Radiation, thirst and cold. */
export function survivalText(): string {
  return table(['Danger', 'How it works', 'What helps'], [
    ['Radiation sickness', `Radiation dose is measured in rem. The body repairs most of the damage (about 90% mends, with a half-life of about ${REPAIR_HALF_DAYS} days), so a dose spread over weeks does far less harm than the same dose in a day. Under 100 rem is a queasy day at most. At 200 to 600 rem a person vomits, feels better for a week or two, then has a month of fever and infection; about half of those at 400 rem die untreated, and with care that point moves to about 650. Beyond 800 rem nobody lives. Cancer risk over a lifetime rises about ${Math.round(CANCER_PER_SV * 100)}% for every 100 rem, double for children.`, 'A shelter with a high protection factor (the number the outside dose is divided by; every building shows its own), the radiation meter, staying in until the outside falls, someone who knows medicine, clean water and food. Potassium iodide taken at the strike blocks about 90% of the thyroid risk to children, and nothing else.'],
    ['Thirst', `Drinking comes first: when water runs short the garden and washing go without before anyone's cup. With nothing to drink a resting adult loses about ${DRY_LOSS_PER_DAY}% of body weight a day (more in a heat wave, faster for children and the old). Thirsty at 2%, weak and dizzy at 5%, confused at 10%, dead at about ${DRY_FATAL}%: three to five days.`, 'Water in storage, a hand pump (it works without power), a pond for the garden. Drinking again recovers a person in a day or two.'],
    ['Cold', 'While the town works nobody freezes. After the hit, a bare woodpile on a hard freezing night means a house as cold as the night: frostbite, then hypothermia night after night, the little and the old first. A tent or unfinished house is worse than a roofed one. Cozy never hurts, Standard is half, Hardcore the full risk.', 'Firewood (see *Heat and firewood*), insulated walls, a roof and a warm bed. The dusk-only stove trades warmth for stealth.'],
  ]);
}

/** Lockdown. */
export function lockdownText(): string {
  return bullets([
    'When a raid reaches the place, the gate (or a dome\'s vehicle sally port) is shut and latched. Almost always it is already shut when the crew arrives.',
    'Rarely a family vehicle is out on a run and due back, so the gate is held open for it; the crew sees that at the end of their approach and closes it, and the raid movie shows the gate being shut.',
    'This is what you see, not an extra roll: the gate counts as a barrier in the fight either way, and a sally port holds a crew in its chamber.',
  ]);
}


const pct = (n: number): string => `${Math.round(n * 100)}%`;
/** Fortress reputation: what the county road says about the place, and what it changes. */
export function reputationText(): string {
  return bullets([
    'Defense (D), Staff & reputation page, "Reputation on the county road": a score from 0 to 100 and a name (An open place, Looks closed up, Looks hard to rob, Looks like a fortress). It is worked out from the place as it is; there is nothing to buy. It is the look, not the strength: the defense score says how the place holds in a fight, and the section prints both.',
    `**What builds it:** the look of the walls (${pct(REP.W_LOOK)} of the score, how fortress-like they read from the road), word that this place shoots back (${pct(REP.W_WORD)}; it comes from raids you beat and fades over months), guards at the gate (${pct(REP.W_GUARDS)}; two guards count in full) and a posted warning sign such as a live electric fence (${pct(REP.W_SIGNS)}). Each line shows its points and a note.`,
    `**What it does to opportunists:** looters come up to ${pct(REP.LOOT)} less often and peacetime burglaries up to ${pct(REP.BREAKIN)} less often on a fully hard place. It never makes a fight easier or harder once a crew is at the wall.`,
    '**What it does not do:** an organized gang, a militia or a requisition party plans around a wall and is not put off. A dome that can be seen from far away can draw attention that the road\'s word has to answer (the same section shows it).',
    `**Neighbors:** a wall that reads as a closed door cools neighbors who do not know you yet (their goodwill drifts down, never below ${REP.COOL_FLOOR}). A good-neighbor record (people taken in, kindness kept) warms every neighbor a little each day, up to ${REP.WARM_CAP}, more slowly behind a high wall. Neighbors who are already allies are never cooled, so a wall never costs you the help of a friend.`,
    'It never takes anything away that you have built: more walls, a posted fence or a guard can only raise the score.',
  ]);
}

/** The compound board (the Board drawer, N): one read-only page of how the place stands. */
export function boardText(): string {
  return bullets([
    'Press **N** (or the Board button) to open it. It is a read-only summary: it changes nothing by itself, and every line is a button that jumps to the exact tab that fixes it.',
    `**Vitals:** power (battery, made and used), water (a source and the days stored), food (days on hand; amber under ${BOARD.foodWarn} days, red under ${BOARD.foodBad}), defense (the score out of 100) and morale (the average of the people at home; amber under ${BOARD.moraleWarn}, red under ${BOARD.moraleBad}, and red if anyone is breaking). On the very first day a thin pantry shows calm amber with the first step beside it, and in peacetime before any warning a thin pantry reads "nothing put by" in amber; red comes with a warning, a collapse or real hunger.`,
    '**Days with no resupply:** how long the place could last on what is stored, for each thing it runs on, tightest first.',
    `**Threats** (up to ${BOARD.threats}): a yearly threat under way, a disaster expected, weather due, people hurt or ill, a sealed dome running short of air, and who is tied up at the road post.`,
    `**Waiting on you** (up to ${BOARD.decisions}): somebody at the gate, wounded raiders on the drive, a project stuck with the cash in hand, loose wiring or plumbing, a missing shelter, then the next suggested steps.`,
    `**Defense gaps** (the worst ${BOARD.gaps}, folded shut until you open it): failing checks from the defense score, red before amber.`,
    'The line at the top ("Operational 4 of 5") is the Get operational checklist. When nothing is red or amber and nothing waits, the board says all clear.',
  ]);
}
