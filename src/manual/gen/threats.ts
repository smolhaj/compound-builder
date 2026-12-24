import { BLURB } from '../../sim/disasterBlurbs';
import { DISASTERS, TRACKS, TRACK_NAME, type DisasterKind } from '../../sim/disaster';
import { THREAT_NAME } from '../../sim/threatState';
import { LINE_OFF, LINE_ON, THREAT_DAYS, THREAT_K, THREAT_ODDS, THREAT_FROM_DOY, pickThreat } from '../../sim/threats';
import type { ThreatKind } from '../../sim/threatState';
import type { GameState } from '../../sim/state';
import { AHEAD, LASTS, SEASON, WARN } from '../../sim/weatherThreats';
import type { StormKind } from '../../sim/regions';
import { REGIONS } from '../../sim/regions';
import { bullets, table } from '../md';
import { EVENTS, HAZARD_GUIDE, HAZARD_KINDS, HAZARD_NAME, WORKS, type HazardKind } from '../../sim/terrainHazards';
import { ASK_DAYS, CHAIN_NAME, RETURN_DAYS } from '../../sim/threatChains';
import { TRADE_ODDS } from '../../sim/threats';
import { words } from './common';

export const disasterKinds = (): DisasterKind[] => Object.keys(BLURB) as DisasterKind[];

/** Every disaster the game can roll, in plain words, with the warning it gives and what it can lead to. */
export function disasters(): string {
  return table(['Disaster', 'Warning before it hits', 'What it is', 'Comes in these forms', 'Can lead to'], disasterKinds().map(k => {
    const d = DISASTERS[k];
    const warn = d ? `${d.warn[0]} to ${d.warn[1]} days` : 'varies';
    const forms = d ? d.variants.map(v => v.name).join('; ') : '';
    const next = d ? d.chain.map(c => `${words(c.kind)} (${Math.round(c.p * 100)}%)`).join(', ') : '';
    return [`${d?.name ?? words(k)}${d?.pulpy ? ' (pulpy)' : ''}`, warn, BLURB[k], forms, next || 'nothing in particular'];
  }));
}

export function tracks(): string {
  return bullets(TRACKS.map(t => `**${TRACK_NAME[t]}**`));
}

/** Share of a year's rolls that land on each kind, with the world's tracks healthy and with the matching one broken (pickThreat's own weights). */
function share(kind: ThreatKind, track: 'medical' | 'stores' | 'law' | null): number {
  const tracks = { medical: 1, stores: 1, law: 1 };
  if (track) tracks[track] = 0;
  const g = { disaster: { tracks } } as unknown as GameState;
  let n = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) if (pickThreat(g, (i + 0.5) / N) === kind) n++;
  return n / N;
}
const THREAT_TRACK: Record<ThreatKind, 'medical' | 'stores' | 'law' | null> = { plague: 'medical', famine: 'stores', hard_winter: null, warlord: 'law' };
const TRACK_WORDS: Record<'medical' | 'stores' | 'law', string> = { medical: 'the hospitals and pharmacies are gone', stores: 'the stores are empty', law: 'there is no law' };
const lasts = (k: ThreatKind): string => (k === 'hard_winter' ? 'the freeze and the thaw after it' : `about ${THREAT_DAYS[k]} days`);
export function yearlyThreats(): string {
  const kinds = Object.keys(THREAT_NAME) as ThreatKind[];
  const rows = kinds.map(k => {
    const t = THREAT_TRACK[k];
    return [THREAT_NAME[k], LINE_ON[k], LINE_OFF[k], lasts(k), t ? `${Math.round(share(k, null) * 100)}% of years; ${Math.round(share(k, t) * 100)}% when ${TRACK_WORDS[t]}` : `${Math.round(share(k, null) * 100)}% of years`];
  });
  return `${table(['Threat', 'The news when it starts', 'The news when it ends', 'How long', 'Share of the threats that come'], rows)}\n\nA year after the hit, once each autumn (from about day ${THREAT_FROM_DOY} of the year), a world that has not recovered may bring a threat. The chance is ${Math.round(THREAT_ODDS.never * 100)}% if nothing has come back, ${Math.round(THREAT_ODDS.partial * 100)}% if things have partly come back and ${Math.round(THREAT_ODDS.full * 100)}% if they are back but not yet whole, times the strength of the difficulty: Cozy ${Math.round(THREAT_K.cozy * 100)}%, Standard ${Math.round(THREAT_K.standard * 100)}%, Hardcore ${Math.round(THREAT_K.hardcore * 100)}%.\n\n${threatChains()}`;
}

/** The chains a threat grows into: two asks, the second about a year on. */
export function threatChains(): string {
  return `**Threat chains.** A threat does not end with its window. A few days after it ends, the family is asked what it does about it (the card is in the Paperwork panel and on the board under Waiting on you). The answer is remembered, and about ${RETURN_DAYS} days later the threat returns changed by it, with a second ask. Silence is an answer: after ${ASK_DAYS} days the default is taken. A world that has come back ends a chain on its own, and a standing arcology ends a warlord's.\n\n` + bullets([
    `**${CHAIN_NAME.warlord}.** A named warlord's envoy asks a toll. Pay it, refuse it, or go down and talk (about even odds). Paid, he returns with a ledger and a standing yearly fee; refused, he returns with the riders from the creek and a harder road; insulted, harder still. Stand with the neighbors and they come with their rifles.`,
    `**${CHAIN_NAME.plague}.** Stock the medicine shelf, close the gate for the winter, or do nothing. The fever returns with the first frost, lighter or heavier by what you did, and a neighbor's sick child is at the gate: take the child in or turn them away.`,
    `**${CHAIN_NAME.famine}.** Buy seed, trade seed with the neighbors, or plant thin. The second lean year comes with the late crop: hire hands or tighten belts.`,
    `**${CHAIN_NAME.hard_winter}.** After the thaw: fix the roof valleys right, patch them, or ignore the leak. The next autumn: winterize, or make do (an ignored leak costs a roofer in the thaw).`,
    `**${CHAIN_NAME.trade_turn}.** In any year with no threat, or in Cozy, about ${Math.round(TRADE_ODDS * 100)}% of years: a neighbor you trade with asks for credit. Lend, swap straight, or decline. If you lent, he may not pay; collect, write it off or cut him off. Cozy has this chain only: money and goodwill, nothing lethal.`,
  ]);
}

const STORM_TEXT: Record<StormKind, string> = {
  blizzard: 'Heavy snow and wind. Roads shut, roofs load up, heat and firewood matter.',
  tornado: 'A narrow path of ruin. A low or weak building may go. A hardened safe room is the answer.',
  derecho: 'A line of straight-line wind that takes trees, roofs and power.',
  hail: 'Hail takes that season\'s crop and cracks glass and film.',
  heat_wave: 'Days of heat. Elders and anyone without fans or cool shade suffer.',
  flood: 'The creek floods the bottom land. Build above it.',
  lightning_fire: 'Lightning or a spark starts a grass or forest fire. Defensible space and a water source help.',
  ice_storm: 'Ice on lines and branches. The power is out for days.',
  hurricane_remnants: 'A foot of rain on the ridges. The creek floods, trees come down, the power is out a day or two.',
  flash_flood: 'A wash runs bank-full with no warning. A low structure may go and the drive is cut for the day.',
  windstorm: 'A big Pacific low. Big firs come down and the power is out a day or two.',
};
const monthOf = (doy: number): string => new Date(2027, 0, doy).toLocaleString('en-US', { month: 'short' });
const daysText = (r: [number, number]): string => (r[1] === 0 ? 'strikes at once' : r[0] === r[1] ? `${r[0]} day` : `${r[0]} to ${r[1]} days`);
export function storms(): string {
  const where = (k: StormKind) => Object.values(REGIONS).filter(r => (r.storms[k] ?? 0) > 0).map(r => r.name).join(', ') || 'none at start';
  return table(['Storm', 'Usual season', 'Notice', 'Lasts', 'The warning you hear', 'What it does', 'Where it comes'], (Object.keys(STORM_TEXT) as StormKind[]).map(k => [words(k).charAt(0).toUpperCase() + words(k).slice(1), `${monthOf(SEASON[k][0])} to ${monthOf(SEASON[k][1])}`, AHEAD[k] ? `${AHEAD[k]} day${AHEAD[k] > 1 ? 's' : ''}` : 'none', daysText(LASTS[k]), WARN[k], STORM_TEXT[k], where(k)]));
}

/** For each region, the disasters it makes likelier or rarer than the usual. */
export function regionOdds(): string {
  const name = (k: string): string => DISASTERS[k as DisasterKind]?.name ?? words(k);
  const fmt = (o: [string, number][]): string => o.sort((a, b) => b[1] - a[1]).map(([k, v]) => `${name(k)} (${v}x)`).join(', ') || 'none';
  return table(['Region', 'Likelier than usual (1.5x or more)', 'Rarer than usual (0.5x or less)'], Object.values(REGIONS).map(r => {
    const e = Object.entries(r.odds) as [string, number][];
    return [r.name, fmt(e.filter(([, v]) => v >= 1.5)), fmt(e.filter(([, v]) => v <= 0.5))];
  }));
}

/** The ground hazards (sim/terrainHazards.ts): when, where by region, the priced work, the warning. */
export function groundHazards(): string {
  const where = (k: HazardKind) => Object.entries(EVENTS[k]).filter(([, v]) => (v ?? 0) >= (k === 'quake' ? 0.01 : 0.2)).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map(([r]) => REGIONS[r as keyof typeof REGIONS].name).join(', ');
  return table(['Hazard', 'When', 'Where it matters most', 'What it does', 'The work that cuts it', 'Price (a house; a shed pays half)'], HAZARD_KINDS.map(k => [HAZARD_NAME[k], HAZARD_GUIDE[k].when, where(k), HAZARD_GUIDE[k].does, `${WORKS[k].name} (cuts it to ${Math.round(WORKS[k].cut * 100)}%)`, `$${WORKS[k].usd.toLocaleString('en-US')}`]));
}
