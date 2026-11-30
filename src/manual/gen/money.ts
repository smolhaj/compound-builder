import { BOX_FEE, CARD_APR, CHARGE_OFF, FDIC_LIMIT, JUDGMENT, METALS, METAL_KINDS } from '../../sim/finance';
import { INTRO_CASH, INTRO_NET, LAWYERS } from '../../sim/blackMarket';
import { bullets, table } from '../md';
import { usd } from './common';

/** The Shop's Money tab: accounts, the card, and what the banks do. */
export function moneyText(): string {
  return bullets([
    '**Accounts** (Shop, Money tab): checking pays the bills, orders and crews; savings earns 4% a year; the brokerage account (an index fund) grows, swings and crashes; cash in the safe is what still spends when the banks do not; gold and silver are held at spot. **Net worth** adds them all up and takes off what you owe. Move money between the first four with the Move box.',
    `**When the banks fail** checking, savings and the brokerage account freeze. Deposits are insured to ${usd(FDIC_LIMIT)}; past that, a bank that fails for good can take a cut. Cash withdrawals over $10,000 are reported. Markets fall when the disaster hits.`,
    `**The card:** a bill that checking cannot cover goes on the card at ${Math.round(CARD_APR * 100)}% a year. Each statement is paid from checking as far as it goes. Short of the minimum it is late; after ${CHARGE_OFF} missed statements it goes to collections; after ${JUDGMENT} the collector gets a judgment, a lien on the land and 25% of wages. "Pay it down from checking" clears what it can.`,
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
