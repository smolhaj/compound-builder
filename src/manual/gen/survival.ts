import { GUARD, GUARD_MONTH, MAX_GUARDS, WAGE, COLLAPSE, SHIFTS } from '../../sim/guards';
import { INSIDER } from '../../sim/insider';
import { BURN_HELP, BURN_NAME, BURN_MODES, DOG_TRAINER } from '../../sim/stealthState';
import { POST_FROM, POST_TO } from '../../sim/roadPost';
import { CANCER_PER_SV, REPAIR_HALF_DAYS } from '../../sim/radiation';
import { DRY_FATAL, DRY_LOSS_PER_DAY } from '../../sim/thirst';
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
    ['Radiation sickness', `Dose is counted as what is left unrepaired: about 90% of damage mends with a half-life of about ${REPAIR_HALF_DAYS} days, so a dose over weeks does far less than the same dose in a day. Under 100 rem is a queasy day at most; 200 to 600 rem means vomiting, a quiet week or two, then a month of fever and infection (about half die by 400 rem untreated; with care that moves to about 650); beyond 800 nobody lives. Lifetime cancer risk rises about ${Math.round(CANCER_PER_SV * 100)}% for every 100 rem, double for children.`, 'A shelter with a high protection factor (PF divides the dose; every building shows its own), the radiation meter, staying in until the outside falls, someone who knows medicine, clean water and food. Potassium iodide at the strike blocks about 90% of the thyroid risk to children, and nothing else.'],
    ['Thirst', `Drinking comes first: when water runs short the garden and washing go without before anyone's cup. With nothing to drink a resting adult loses about ${DRY_LOSS_PER_DAY}% of body weight a day (more in a heat wave, faster for children and the old). Thirst by 2%, weak and dizzy by 5%, confused by 10%, dead at about ${DRY_FATAL}%: three to five days.`, 'Water in storage, a hand pump (it works without power), a pond for the garden. Drinking again recovers a person in a day or two.'],
    ['Cold', 'While the town works nobody freezes. After the hit, a bare woodpile on a hard freezing night means a house as cold as the night: frostbite, then hypothermia night after night, the little and the old first. A tent or unfinished house is worse than a roofed one. Cozy never hurts, Standard is half, Hardcore the full risk.', 'Firewood (see Heat), insulated walls, a roof and a warm bed. The dusk-only stove trades warmth for stealth.'],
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
