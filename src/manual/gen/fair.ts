import { EMPTY_RISK, FEE, GATE_USD, MAX_ENTRIES, MOURN_DAYS, NOTICE_DAYS, PRIZE, RAID_DAYS, TABLE } from '../../sim/countyFair';
import { ENTRIES, ENTRY_IDS, JUDGE } from '../../sim/fairEntries';
import { SKILL_NAME } from '../../sim/skills';
import { bullets, table } from '../md';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** The county fair: when, what it costs, how the judge works, what each entry needs. */
export function countyFair(): string {
  const facts = bullets([
    `**When:** one Saturday in the third week of September, in peace only. The notice comes ${NOTICE_DAYS} days ahead as a card, and the sheet can be changed until the day (Farm, Season page).`,
    `**What it costs:** $${GATE_USD} a head at the gate, $${FEE.small} an entry ($${FEE.stock} for an animal) and the gas. The card shows the total before you say yes. Staying home costs nothing.`,
    `**Who keeps the place:** you choose how many stay. Whoever goes is off the watch and off the work from 6 to 6. With nobody grown at home there is a small chance somebody goes through the house (${EMPTY_RISK.standard * 100} in 100 on Standard, ${EMPTY_RISK.hardcore * 100} on Hardcore, none on Cozy; a dog or an alarm service halves it).`,
    `**What to enter:** up to ${MAX_ENTRIES} things the place really has or makes. The card names the maker, says how good the entry looks and who it has to beat.`,
    `**How it is judged:** ${JUDGE.BASE} points to start, ${JUDGE.PER_SKILL} for each level of the maker's skill, up to ${JUDGE.THING} for the thing itself (fresh jars, a good garden year, a healthy, well-fed, well-bred animal), and up to ${JUDGE.DAY} either way for the judge's day. The best three with ${JUDGE.FLOOR} or more get blue, red and white.`,
    'The neighbors enter too, and families from across the county. Each has a hand of its own that gets better and worse over the years.',
    `**Prizes:** $${PRIZE.small[1]}, $${PRIZE.small[2]} and $${PRIZE.small[3]} for food and handwork, $${PRIZE.stock[1]}, $${PRIZE.stock[2]} and $${PRIZE.stock[3]} for animals, $${PRIZE.best} more for best of show (a blue with ${JUDGE.BEST} points or more). A blue for food or handwork also brings a sack of heirloom seed; a blue for an animal brings a breeding service that improves your own stock. A day at the fair costs about what it pays: it is for the ribbon, the mood and the good name.`,
    `**The afternoon:** one choice. Sell a table of food (${TABLE.fresh} baskets of fresh food and ${TABLE.canned} cases of canned food for $${TABLE.usd}), hear the county's news, let the young ones meet others, or walk around together.`,
    `**What calls it off:** a collapse or the warning before one, an epidemic, a storm over the grounds, a raid in the last ${RAID_DAYS} days, fever in the house, or a death in the family in the last ${MOURN_DAYS} days. The log says which. The first fair after a collapse lifts everybody, those who stayed home too.`,
    '**The ribbons** belong to the person who made the thing. The Farm Season page keeps the list, and the best of them hang on a wall of the biggest house.',
    '**Nobody answers the card:** the family stays home. A household on the Steward policy sends its best entries and keeps one grown person at home.',
  ]);
  const rows = ENTRY_IDS.map(id => { const d = ENTRIES[id]; return [d.name, SKILL_NAME[d.skill], cap(d.needs), d.uses ? cap(d.uses) : 'Nothing: it comes home']; });
  return facts + '\n\n' + table(['Entry', 'Judged on the hand at', 'What you need', 'What it uses'], rows);
}
