import { CAN_KCAL, CAN_USD, DRY_KCAL, ERRANDS_USD, LARDER_DAYS, MISS_SCALE, REPAIR_BREAK_AT, REPAIR_BREAK_USD, REPAIR_FIX_USD, REPAIR_PATCH_USD, STOCKUP_USD, TREAT_USD } from '../../sim/weekAsk';
import { bullets } from '../md';

/** The weekly ask and the chore calendar. */
export function weekly(): string {
  return bullets([
    '**This week** (Farm, Season page): about once a week one small ask comes up, never the same kind twice running. It never stops the clock, and if you leave it alone the week passes and nothing changes.',
    `**The pantry:** eat lean (stretches the stores a few percent, a little mood lost), a good Sunday dinner ($${TREAT_USD}, mood up), or keep as is.`,
    `**Something working loose:** fix it properly ($${REPAIR_FIX_USD}, and clears what you owe), patch it ($${REPAIR_PATCH_USD}) or let it keep (free). Every repair put off raises the next fix by half; ${REPAIR_BREAK_AT} owed at once breaks something for $${REPAIR_BREAK_USD}. On Cozy a repair put off is never worse than one owed.`,
    `**A big picking** (garden season): a canning day ($${CAN_USD}, about ${Math.round(CAN_KCAL / 2000)} person-days of food), drying it (free, about ${Math.round(DRY_KCAL / 2000)} person-days), or eat it fresh and share a basket (mood up).`,
    `**A trip to town** (while the stores are open): errands ($${ERRANDS_USD}, mood up), a cash-and-carry run ($${STOCKUP_USD}, staples) or stay home.`,
    `**Chore calendar:** four deadlines in the year show under This week as they near, with a reminder three weeks, one week and two days out: bring in the late crop before the first hard frost (a paid picking day, $40 a field or garden, mood down a little, gets a basket into the cellar), the roof and stovepipe before the cold ($120), the woodpile (two months of wood by December 1) and the larder (${LARDER_DAYS} days of food by December 1). Wood and food count as done by being there.`,
    `**Missing one** costs: the harvest costs the soil some fertility and a little mood, the roof a sweep called out at winter rates ($250), wood and food a scramble at winter prices (about 40% over, and what arrives is half-seasoned). Cozy takes ${Math.round(MISS_SCALE.cozy * 100)}% of the money and none of the mood; Hardcore ${Math.round(MISS_SCALE.hardcore * 100)}%. When the stores are shut there is nothing to buy, so the cost is the cold itself. A standing, powered arcology turns back the frost and the cold, so the harvest and roof costs do not apply under it.`,
    '**The log:** snow-shut road lines, held-up trucks, fog and forecast mornings fold into one counted line instead of filling the log.',
  ]);
}
