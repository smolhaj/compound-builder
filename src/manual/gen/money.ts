import { BOX_FEE, CARD_APR, CHARGE_OFF, FDIC_LIMIT, JUDGMENT, METALS, METAL_KINDS } from '../../sim/finance';
import { INTRO_CASH, INTRO_NET, LAWYERS } from '../../sim/blackMarket';
import { bullets, table } from '../md';
import { usd } from './common';
import { CONTRACTOR_RATE, LAND_UPKEEP_ACRE_YEAR, PARTS_RATE, SAVINGS_CAP, SEASON_SHARE, VEHICLE_PARTS_YEAR } from '../../sim/moneySinks';
import { BUYOUT, DRAG, FREIGHT, MERC, OVERHEAD, REASSESS_CAP } from '../../sim/lastResort';
import { AMMO_DRIFT, FUEL_DRIFT } from '../../sim/priceDrift';

/** The Shop's Money tab: accounts, the card, and what the banks do. */
export function moneyText(): string {
  return bullets([
    '**Accounts** (Shop, Money tab): checking pays the bills, orders and crews; savings earns 4% a year; the brokerage account (an index fund) grows, swings and crashes; cash in the safe is what still spends when the banks do not; gold and silver are held at spot. **Net worth** adds them all up and takes off what you owe. Move money between the first four with the Move box.',
    `**When the banks fail** checking, savings and the brokerage account freeze. Deposits are insured to ${usd(FDIC_LIMIT)}; past that, a bank that fails for good can take a cut. Cash withdrawals over $10,000 are reported. Markets fall when the disaster hits.`,
    `**The card:** a bill that checking cannot cover goes on the card at ${Math.round(CARD_APR * 100)}% a year. Each statement is paid from checking as far as it goes. Short of the minimum it is late; after ${CHARGE_OFF} missed statements it goes to collections; after ${JUDGMENT} the collector gets a judgment, a lien on the land and 25% of wages. "Pay it down from checking" clears what it can.`,
  ]);
}

/** What a place costs to keep: the season's repair bill, hired help, the fall toll and the drift in fuel and ammunition. */
export function sinksText(): string {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  return bullets([
    `**Repair seasons.** From the second year, at the start of each season the place wants parts: ${pct(PARTS_RATE)} a year of what the finished buildings cost in materials (spring ${pct(SEASON_SHARE.spring)}, summer ${pct(SEASON_SHARE.summer)}, fall ${pct(SEASON_SHARE.fall)}, winter ${pct(SEASON_SHARE.winter)} of the year), ${usd(VEHICLE_PARTS_YEAR)} a year for each vehicle, and ${usd(LAND_UPKEEP_ACRE_YEAR)} an acre a year for land beyond the home forty (brush and fence lines). The bill is never more than ${pct(SAVINGS_CAP)} of the savings; what the money does not cover is patched by hand.`,
    '**Money against labor.** Each season also leaves hours of work (fences and roofs, the gear, the house) as backlog on the roster. Do it yourselves, or press **Hire help** in the Paperwork panel: a contractor takes it off the roster for ' + usd(CONTRACTOR_RATE) + ' a person-hour (more when the county is in trouble). **Hire help each season** does it by itself once the savings cover it four times over. It is off to begin with. Nobody is hiring once the banks and the law are gone.',
    '**Property tax and insurance** are billed as before (the Paperwork panel); in Cozy the county reappraises the place each year from the third.',
    `**Fuel and ammunition drift.** Each year the going rate takes a step: fuel creeps up about ${pct(FUEL_DRIFT.drift)} a year and ammunition about ${pct(AMMO_DRIFT.drift)}, with swings of ${pct(FUEL_DRIFT.swing)} and ${pct(AMMO_DRIFT.swing)}. A third of the fuel swing reaches every delivered order, because freight is part of the price. Stock bought early is worth more each year.`,
    `**The weight of wealth.** The county's appraisal follows what you build: the property tax rises by up to ${pct(REASSESS_CAP)} as the built value passes $2 million. Idle cash above ${usd(DRAG.from)} costs ${pct(DRAG.rate)} a year (${pct(DRAG.rateCollapse)} once the banks have failed, unless a standing, powered arcology shell covers the home), billed each quarter; Cozy pays half. Guards past the third cost ${pct(OVERHEAD.share)} of a wage more.`,
    `**Last resorts.** Once the shops, the bank or the agencies are gone, cash still buys a way out at a steep price (Paperwork panel; Cozy pays 20% less). A **food convoy**: ${FREIGHT.days} days of canned food for the household at ${FREIGHT.mult} times the shelf price plus ${usd(FREIGHT.fee)}, ${FREIGHT.wait} days out, one every ${FREIGHT.cooldown} days and ${FREIGHT.max} in all. A **hired gun**: a ${MERC.days}-day contract guard at ${MERC.mult} times the agency month, paid up front, up to ${MERC.max} at a time, only when no agency is sending guards. A **broker** for a person a raider crew is holding: ${usd(BUYOUT.base)} (more for a savage crew), one try for each person, and it can fail.`,
    '**A standing toll.** If you agree to a warlord\'s ledger (Years, threat chains), the fee is billed each fall for good.',
  ]);
}

/** The Shop's Gold & silver tab. */
export function metalsText(): string {
  return table(['Metal', 'Unit', 'Over spot', 'Buys back at'], METAL_KINDS.map(k => {
    const m = METALS[k], b = Math.round(m.buyback * 1000) / 10;
    return [m.name, m.unit, `${Math.round(m.premium * 1000) / 10}%`, `${b >= 0 ? '+' : ''}${b}% of spot`];
  })) + '\n\n' + bullets([
    'Dealers ship insured in about a week, and only while the banks and deliveries still work. Buys of $10,000 or more go on the dealer\'s books.',
    `Keep it in the safe (reachable, but a thief can take it), **buried** (safe from looters, but you must dig it up to sell or trade) or in a **safe-deposit box** (${usd(BOX_FEE)} a year, out of reach while the bank is shut). Move it between places on the same tab.`,
    'After the collapse metal is money: neighbors and traders barter at its value, and it climbs as trust in paper falls.',
  ]);
}

/** The black market (on the Guns & ammo tab). */
export function blackMarketText(): string {
  return bullets([
    `**Contact:** one try a month to be introduced. It needs at least ${usd(INTRO_CASH)} in the safe (deals are cash only) and either a net worth of ${usd(INTRO_NET)} or a negotiator with skill 4 or more. A good negotiator improves the odds.`,
    '**Offers rotate monthly:** things no shop sells, at several times the street price. Each deal can be a scam (the money is gone) or a sting.',
    `**A sting** seizes all your contraband, fines you twice the deal plus $25,000, costs ${usd(LAWYERS)} in lawyers, burns the contact and puts you under investigation that fades over about a year and raises the odds of the next sting. Odds rise with the size of the deal and the number of deals in a month, and fall with each clean deal with the same contact.`,
    '**After the law collapses** it is just traders: no stings and no contact needed, paid in gold and silver, prices swinging with scarcity. Scams still happen.',
  ]);
}
