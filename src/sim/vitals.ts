/**
 * The layout-A top bar's chip model (docs/UX_AUDIT.md 11.1): one selector over the state that turns the compound
 * board, the runway, the collapse clock and the wave clock into nine chips (plus the owe chip). It works nothing out
 * itself: every number and tone comes from `compoundBoard`, `runway`, `collapseChip`, `waveStatus` and `powerSummary`,
 * so a chip can never disagree with the Board. Pure.
 */
import type { GameState } from './state';
import type { BoardAct, BoardItem, BoardLine, BoardTone, CompoundBoard } from './compoundBoard';
import { RUNWAY, type RunwayRow } from './runway';
import { collapseChip } from './collapseChip';
import { waveStatus } from './waveStatus';
import { powerSummary, fmtKw } from './powerReport';
import { powerOnPlace } from './hookups';
import { netWorth } from './finance';
import { runOver } from './wipe';
import { dayIndex } from './state';
import type { ChipId } from './topBarPlan';

export type ChipTone = BoardTone;
export type ChipAct = BoardAct | { type: 'board' };
export type ChipIcon = ChipId;
export interface ChipFix { label: string; act: ChipAct }
export interface ChipModel {
  id: ChipId;
  /** Name for the hover card title and the accessible label. */
  label: string;
  /** Text beside the icon in full and compact mode (compact may be empty: icon plus tone glyph only). */
  full: string;
  compact: string;
  tone: ChipTone;
  /** True for a calm chip with nothing to say (drawn quieter). */
  quiet?: boolean;
  /** 0 to 1: a small progress bar (the threat clock). */
  bar?: number;
  /** Hover card: lines of detail, and the one-click fix when there is one. */
  lines: string[];
  items?: BoardItem[];
  fix?: ChipFix;
  /** What a click does. */
  open: ChipAct;
  /** Calm start only: the tone was neutralized but the number is real; the Threat chip shows it once day one is over. */
  realReadout?: boolean;
}

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const worst = (a: ChipTone, b: ChipTone): ChipTone => (a === 'bad' || b === 'bad' ? 'bad' : a === 'warn' || b === 'warn' ? 'warn' : 'good');
const fixOf = (v?: BoardLine, r?: RunwayRow): ChipFix | undefined => v?.fix ?? (v && v.tone !== 'good' && r ? r.fix : undefined);
const dayText = (n: number | null | undefined): string => n == null ? '' : n >= 999 ? '999+' : String(n);
/** "1 day", "12 days". */
const daysWord = (n: number | null | undefined): string => `${dayText(n)} ${n === 1 ? 'day' : 'days'}`;

function threatChip(s: GameState, b: CompoundBoard): ChipModel {
  const base = { id: 'threat' as const, label: 'Threat', open: { type: 'board' } as ChipAct };
  if (runOver(s)) return { ...base, full: 'Over', compact: 'Over', tone: 'bad', lines: ['This run has ended.'] };
  const wave = waveStatus(s), c = collapseChip(s);
  if (wave && wave.phase !== 'over') {
    const compact = wave.phase === 'arriving' ? `W${wave.next} now` : `W${wave.next} ${wave.daysTo}d`;
    return { ...base, full: wave.chip, compact, tone: wave.tone, bar: wave.threat, lines: [wave.explain, wave.expect, ...(c ? [c.title] : [])], fix: { label: 'Open the board', act: { type: 'board' } } };
  }
  if (c) {
    const n = /\d+/.exec(c.chip)?.[0] ?? '1';
    const tone: ChipTone = c.tone === 'dim' ? 'good' : c.tone;
    return { ...base, full: c.chip, compact: c.chip.startsWith('Day') ? c.chip : `${n} d`, tone, bar: c.tone === 'dim' ? undefined : c.w, quiet: c.tone === 'dim', lines: [c.title], fix: { label: 'Open the board', act: { type: 'board' } } };
  }
  if (b.threats.length) {
    const tone = b.threats.reduce<ChipTone>((a, t) => worst(a, t.tone), 'good'), n = b.threats.length;
    return { ...base, full: n === 1 ? '1 warning' : `${n} warnings`, compact: String(n), tone, lines: b.threats.map(t => t.text), items: b.threats, fix: { label: 'Open the board', act: { type: 'board' } } };
  }
  if (settingUp(s)) return { ...base, full: 'Getting set up', compact: 'Set up', tone: 'good', quiet: true, lines: ['Nothing of yours is built yet, so there is little to defend and nothing is coming. This chip switches to a real readout once the first day has played or you stake your first piece.', 'No warning signs, no raid clock, nobody hurt.'] };
  return { ...base, full: 'All quiet', compact: 'Quiet', tone: 'good', quiet: true, lines: ['No warning signs, no raid clock, nobody hurt.'] };
}

/** Day one of a new place: before the first in-game day has played and before anything is staked or fenced. Presentation only. */
export function settingUp(s: GameState): boolean {
  return calmStart(s) && dayIndex(s.clock.t) < 1 && !s.structures.some(st => !st.pre) && s.perimeter.length === 0;
}

/** The chips for this state, in priority order. `board` is the cached board (the HUD keeps one). */
export function topChips(s: GameState, b: CompoundBoard): ChipModel[] {
  const vital = (id: BoardLine['id']) => b.vitals.find(v => v.id === id);
  const row = (id: RunwayRow['id']) => b.runway.find(r => r.id === id);
  const out: ChipModel[] = [threatChip(s, b)];

  // cash (and the owe chip)
  { const owed = s.fin.debt?.owed ?? 0, nw = netWorth(s);
    const tone: ChipTone = s.money < 0 ? 'bad' : s.money < 250 ? 'warn' : 'good';
    out.push({ id: 'cash', label: 'Checking balance', full: usd(s.money), compact: usd(s.money), tone, lines: [`Net worth ${usd(nw)}`, owed >= 25 ? `Owed on the card: ${usd(owed)}` : 'No debt.'], fix: { label: 'Shop & money', act: { type: 'shop', tab: 'money' } }, open: { type: 'shop', tab: 'money' } });
    if (owed >= 25) {
      const card = s.fin.debt!.stage === 'card', gone = s.disaster.tracks.banks < 0.5;
      out.push({ id: 'debt', label: 'Owed', full: `owe ${usd(owed)}`, compact: usd(owed), tone: card ? 'warn' : 'bad',
        lines: [gone ? 'The banks are gone: nobody is collecting.' : `Owed on the card at 24 %${s.fin.debt!.lien ? ', with a judgment lien on the land' : ''}.`], fix: { label: 'Accounts', act: { type: 'shop', tab: 'money' } }, open: { type: 'shop', tab: 'money' } });
    } }

  // food, water, power (board vitals; the runway row supplies days and a fallback fix)
  { const v = vital('food'), r = row('food');
    out.push({ id: 'food', label: 'Food', full: v?.calm && (v.n ?? 0) < 1 ? 'Nothing put by' : daysWord(v?.n ?? r?.days), compact: `${dayText(v?.n ?? r?.days)} d`, tone: v?.tone ?? 'good', lines: [v?.value ?? '', r ? `${r.value} with nothing grown or bought. ${r.detail}` : ''].filter(Boolean), fix: fixOf(v, r), open: v?.open ?? { type: 'open', right: 'supplies', supplies: 'stores' } }); }
  { const v = vital('water'), r = row('water'), d = r?.days ?? 0;
    // a working well with empty tanks is fine (the pump fills them as the family draws): "0 days" next to a good tone read as an emergency
    const live = d < 1 && v?.tone === 'good' && !!v.value.startsWith('a working source');
    // day one with nothing built: "0 days" reads as an emergency; say plainly that there is no water source yet (the numbers are unchanged)
    const none = !live && d < 1 && calmStart(s);
    out.push({ id: 'water', label: 'Water', full: live ? 'Source OK' : none ? 'No water yet' : daysWord(d), compact: live ? 'OK' : none ? 'None' : `${dayText(d)} d`, tone: v?.tone ?? 'good', lines: [v?.value ?? '', r ? `${r.value} stored. ${r.detail}` : ''].filter(Boolean), fix: fixOf(v, r), open: v?.open ?? { type: 'open', right: 'utilities' } }); }
  { const v = vital('power'), r = row('power'), on = powerOnPlace(s), ps = powerSummary(s), kw = fmtKw(ps.solarKw + ps.genKw);
    out.push({ id: 'power', label: 'Power', full: on ? `${kw} kW` : 'None', compact: on ? kw : '0', tone: v?.tone ?? 'good', lines: [v?.value ?? '', r ? `${r.value} with no sun and no grid. ${r.detail}` : ''].filter(Boolean), fix: fixOf(v, r), open: v?.open ?? { type: 'open', right: 'utilities' } }); }

  // Needs: what waits on the player (what-to-do-now arrives in S3; the Board lists the same items)
  { const items = [...b.decisions, ...b.gaps], n = items.length;
    const tone = items.reduce<ChipTone>((a, t) => (t.tone === 'good' ? a : worst(a, t.tone)), 'good');
    out.push({ id: 'needs', label: 'Needs you', full: String(n), compact: String(n), tone, quiet: n === 0, lines: n ? [] : ['Nothing needs you today.'], items, open: { type: 'board' }, fix: n ? { label: 'Open the board', act: { type: 'board' } } : undefined }); }

  { const v = vital('defense'), r = row('defense');
    out.push({ id: 'defense', label: 'Defense', full: v ? `${v.value.split(',')[0]} ${v.n}/100` : '', compact: String(v?.n ?? ''), tone: v?.tone ?? 'good', lines: [v?.value ?? '', calmStart(s) ? 'The defense score is out of 100 for walls, gates, lookouts, guards and ammunition. It starts low because nothing of yours is built yet, which is normal on day one. It climbs as you add them.' : 'a score out of 100 for walls, gates, lookouts, guards and ammunition. A new place starts low because little is built yet; it climbs as you add them.', r ? `Ammunition: ${r.value}. ${r.detail}` : ''].filter(Boolean), items: b.gaps, fix: v?.fix, open: v?.open ?? { type: 'open', right: 'defense' } }); }
  { const v = vital('morale');
    out.push({ id: 'morale', label: 'Morale', full: `Mood ${v?.n ?? 0}`, compact: '', tone: v?.tone ?? 'good', lines: [v?.value ?? ''], fix: v?.fix, open: v?.open ?? { type: 'open', right: 'family' } }); }
  { const r = row('fuel');
    out.push({ id: 'fuel', label: 'Fuel', full: r?.days != null ? daysWord(r.days) : 'None', compact: r?.days != null ? `${dayText(r.days)} d` : '—', tone: r?.tone ?? 'good', quiet: r?.days == null, lines: r ? [`${r.value}. ${r.detail}`] : [], fix: r && r.tone !== 'good' ? r.fix : undefined, open: r?.fix.act ?? { type: 'shop', tab: 'fuel' } }); }
  return calmStart(s) ? out.map(c => (c.id === 'cash' || c.id === 'debt' || c.tone === 'good' ? c : { ...c, tone: 'good' as ChipTone, quiet: true, ...(c.id === 'defense' ? { realReadout: true } : {}) })) : out;
}

/**
 * The first days of a new place, before anything is built: every need is open (no roof, no water, no shelf), and that is the
 * starting position, not an emergency. The bar's warning colors are for real trouble, so its chips stay neutral (the numbers
 * and the hover cards still say it all) until the first building the player made stands (what came with the land, a well or shed, does not count), a week passes, or a disaster is actually coming.
 * Money and debt keep their own tones.
 */
export function calmStart(s: GameState): boolean {
  return s.disaster.phase === 'peace' && dayIndex(s.clock.t) < 7 && !s.gate.waves?.n && !s.structures.some(st => st.finishedAt !== null && !st.pre);
}

/**
 * The chips the bar actually draws (UI pass 2, DECISIONS 2026-12-01): defense folds into the Threat chip, and mood and fuel
 * share one "Mood and fuel" chip (id `morale`). Each folded chip takes the worst tone of its parts, so a critical defense,
 * mood or fuel shows on the bar exactly as before; the hover card lists every part. `topChips` stays the full nine.
 */
export function barChips(all: readonly ChipModel[]): ChipModel[] {
  const by = new Map(all.map(c => [c.id, c]));
  const def = by.get('defense'), fuel = by.get('fuel');
  const out: ChipModel[] = [];
  for (const c of all) {
    if (c.id === 'defense' || c.id === 'fuel') continue;
    if (c.id === 'threat' && def) {
      const tone = worst(c.tone, def.tone), takeDef = c.quiet && (def.tone !== 'good' || (!!def.realReadout && c.full === 'All quiet'));
      out.push({ ...c, tone, quiet: c.quiet && def.tone === 'good', full: takeDef ? def.full : c.full, compact: takeDef ? def.compact : c.compact,
        lines: [...c.lines, ...def.lines.map(l => `Defense: ${l}`)], items: c.items, fix: c.fix ?? def.fix });
    } else if (c.id === 'morale') {
      const parts = [c, ...(fuel ? [fuel] : [])], tone = parts.reduce<ChipTone>((a, p) => worst(a, p.tone), 'good');
      const bad = parts.find(p => p.tone !== 'good' && p.tone === tone);
      out.push({ ...c, label: 'Mood and fuel', tone, full: [c.full, fuel && !fuel.quiet ? `fuel ${fuel.compact}` : ''].filter(Boolean).join(' · '), compact: bad?.id === 'fuel' ? `Fuel ${fuel!.compact}` : `Mood ${c.full.replace(/^Mood /, '')}`,
        lines: parts.flatMap(p => p.lines.map(l => (p.id === 'fuel' ? `Fuel: ${l}` : l))), fix: bad?.fix ?? c.fix, open: bad?.open ?? c.open });
    } else out.push(c);
  }
  return out;
}

/**
 * One plain line per chip for its hover card: what the number means and what to do when it is amber or red. Presentation only
 * (the tests keep it short, in US words and free of metric units).
 */
export const CHIP_HINT: Record<ChipId, string> = {
  threat: 'Warning signs, the raid clock and your defense score. Amber means trouble is near: check the walls, the watch and the ammunition. Click for the Board.',
  cash: 'Cash in the bank. Under $250 is amber. Wages, orders and bills come out of it; the Shop and money window shows the accounts.',
  debt: 'What you owe, with interest. It grows every day it is unpaid; pay it down from the accounts.',
  food: `Days of food on the shelf at today's appetite. Under ${RUNWAY.food.warn} days is amber, under ${RUNWAY.food.bad} is red. Open the food shelf and use Quick-buy.`,
  water: 'Days of drinking water with nothing coming in. A working well keeps it full; if it runs short check the pump, the power and the tanks.',
  power: 'What the sun and generators make right now. Red means more is used than made: cut the load or add supply in Utilities.',
  needs: 'How many things wait on you: held orders, loose wiring, decisions. Click for the list; each one has a button.',
  defense: 'A score out of 100 for walls, gates, lookouts, guards and ammunition. Click for the Defense panel.',
  morale: 'How the household feels (mood) and how much fuel is left. Low mood: rest, a good meal, safety. Low fuel: order more before the trucks stop.',
  fuel: 'Days of fuel for the generator, stove and trucks at today\'s use.',
};

/** Plain words for a tone, for screen readers (the glyph is the visual signal). */
export const TONE_WORD: Record<ChipTone, string> = { good: 'fine', warn: 'needs attention', bad: 'critical' };
export const chipAria = (c: ChipModel): string => `${c.label}: ${c.full}${c.tone === 'good' ? '' : `, ${TONE_WORD[c.tone]}`}`;
