import { CALIBER, CALIBERS, CLASS_USD, FORM4_DAYS, GUN_GROUP, GUNS, NFA_STAMP, groupOf, type GunGroup } from '../../sim/armory';
import { table } from '../md';
import { usd } from './common';

const TYPE_NAME: Record<string, string> = { rimfire: 'rimfire rifle', bolt: 'bolt-action rifle', lever: 'lever-action rifle', semi_rifle: 'semi-auto rifle', pcc: 'pistol-caliber carbine', pump: 'pump shotgun', pistol: 'pistol', revolver: 'revolver', auto_rifle: 'full-auto rifle', smg: 'full-auto sub-gun' };

export function calibers(): string {
  return table(['Caliber', 'Box holds', 'Price a box', 'Fired from'],
    CALIBERS.map(c => [CALIBER[c].name, `${CALIBER[c].box} rounds`, usd(CALIBER[c].price), GUNS.filter(g => g.cal === c && !g.contraband).map(g => g.name).join(', ') || 'black market only']));
}

export function guns(): string {
  const out: string[] = [];
  for (const grp of ['hunting', 'handgun', 'semi', 'nfa'] as GunGroup[]) {
    const rows = GUNS.filter(g => !g.contraband && groupOf(g) === grp).map(g => [g.name, TYPE_NAME[g.type] ?? g.type, CALIBER[g.cal].name, usd(g.price), String(g.capacity), g.assault ? 'banned for sale in some states' : '', g.blurb]);
    out.push(`### ${GUN_GROUP[grp]}`, '', table(['Gun', 'Kind', 'Caliber', 'Price', 'Rounds', 'Law', 'About'], rows), '');
  }
  const bm = GUNS.filter(g => g.contraband);
  out.push(`Machine guns need a ${usd(NFA_STAMP)} tax stamp and a federal wait of ${FORM4_DAYS[0]} to ${FORM4_DAYS[1]} days. A range class costs ${usd(CLASS_USD)} a person. Black market only (illegal to own, never on the shop shelves): ${bm.map(g => `${g.name} (street value ${usd(g.price)})`).join('; ')}.`);
  return out.join('\n').trim();
}
