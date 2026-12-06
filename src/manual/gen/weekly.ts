import { BOOKS_USD, CAN_KCAL, CAN_USD, DRY_KCAL, ERRANDS_USD, LARDER_DAYS, SUPPER_USD, WOOD_USD, MISS_SCALE, REPAIR_BREAK_AT, REPAIR_BREAK_USD, REPAIR_FIX_USD, REPAIR_PATCH_USD, STOCKUP_USD, TREAT_USD } from '../../sim/weekAsk';
import { bullets } from '../md';

/** The weekly ask and the chore calendar. */
export function weekly(): string {
  return bullets([
    '**This week** (Farm, Season page): about once a week one small ask comes up, never one of the last three kinds again. It never stops the clock, and if you leave it alone the week passes and nothing changes.',
    `**The pantry:** eat lean (stretches the stores a few percent, a little mood lost), a good Sunday dinner ($${TREAT_USD}, mood up), or keep as is.`,
    `**Something working loose:** fix it properly ($${REPAIR_FIX_USD}, and clears what you owe), patch it ($${REPAIR_PATCH_USD}) or let it keep (free). Every repair put off raises the next fix by half; ${REPAIR_BREAK_AT} owed at once breaks something for $${REPAIR_BREAK_USD}. On Cozy a repair put off is never worse than one owed.`,
    `**A big picking** (garden season): a canning day ($${CAN_USD}, about ${Math.round(CAN_KCAL / 2000)} person-days of food), drying it (free, about ${Math.round(DRY_KCAL / 2000)} person-days), or eat it fresh and share a basket (mood up).`,
    `**A trip to town** (while the stores are open): errands ($${ERRANDS_USD}, mood up), a cash-and-carry run ($${STOCKUP_USD}, staples) or stay home.`,
    `**The woodpile is thin** (October to March, when the stack is under about six pieces a head): a day with the saw (free, a little mood lost), a load from the woodlot ($${WOOD_USD}), or make do.`,
    `**Supper at the neighbors':** go with a dish (free, mood up, goodwill up), have them to yours ($${SUPPER_USD}, more goodwill), or send regrets (a little goodwill lost, and a lapsed invitation loses some too).`,
    `**The children are behind on their lessons** (when there are children): a box of primers and slates ($${BOOKS_USD}, mood up), evenings by the lamp (free) or let them work the woodpile (free, firewood, mood down).`,
    `**Chore calendar:** four deadlines in the year show under This week as they near, with a reminder three weeks, one week and two days out: bring in the late crop before the first hard frost (a paid picking day, $40 a field or garden, mood down a little, gets a basket into the cellar), the roof and stovepipe before the cold ($120), the woodpile (two months of wood by December 1) and the larder (${LARDER_DAYS} days of food by December 1). Wood and food count as done by being there.`,
    `**Missing one** costs: the harvest costs the soil some fertility and a little mood, the roof a sweep called out at winter rates ($250), wood and food a scramble at winter prices (about 40% over, and what arrives is half-seasoned). Cozy takes ${Math.round(MISS_SCALE.cozy * 100)}% of the money and none of the mood; Hardcore ${Math.round(MISS_SCALE.hardcore * 100)}%. When the stores are shut there is nothing to buy, so the cost is the cold itself. A standing, powered arcology turns back the frost and the cold, so the harvest and roof costs do not apply under it.`,
    '**Stakes grow with the place:** every price on an ask is multiplied by how much you hold, cash plus a quarter of what the buildings cost new (1x at the starting purse, up to 3x for a rich place; Cozy rises only a third as fast). A $140 repair at the start is over $1,000 for a rich compound.',
    '**Leaving an ask alone is a choice:** on Standard and Hardcore a lapsed pantry ask spoils a little of the week\'s food, a lapsed garden glut rots and takes some of the shelf, a lapsed repair counts as one put off (three break something), and a neighbor ask loses some goodwill. Cozy only counts one repair owed and a small goodwill loss; it never loses stock or health.',
    '**Established places (cash and buildings well up) also get bigger asks:** hire a crew, a county boundary reassessment and a neighbor dispute (a survey or settling buys goodwill, pressing your claim spends it), and a major repair (do it properly, shore it up, or defer it for two owed).',
    '**Standing orders:** a household on the Steward policy answers the week\'s ask with the safest option its budget allows, so an unattended place never lapses into a break.',
    '**The log:** snow-shut road lines, held-up trucks, fog and forecast mornings fold into one counted line instead of filling the log.',
  ]);
}
