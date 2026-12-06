/**
 * The family's outlook at setup (GDS section 9 question 2: "a homesteading dream vs. an anxious prepper"). A light, optional
 * choice made once in the New Game wizard; None is the default and changes nothing. Small, readable trade-offs only, worth
 * about the same either way, applied at game creation and never again (nothing here runs per tick).
 *
 *  Prepper  less cash; stored food, water, medicine and fuel already in the pantry; a second set of good hand tools;
 *           the lead adult's garden and building skills one point lower (the family has read more than it has done).
 *  Dreamer  more cash; one adult a point better at gardening and one at building (they have been practicing for years);
 *           a bare pantry and only the basic toolbox.
 *
 * Pure and deterministic: the same seed and family give the same result. The cash move is a line on the start-funds list
 * (so the wizard shows it and the land listings price against it); the rest is applied by `applyArchetype`.
 */
import { type Person, type SkillId } from './family';
import type { GameState } from './state';
import type { StartFunds } from './startFunds';
import { MATERIALS, type MaterialId } from './materials';
import { giveTool, newKit, type ToolKind } from './tools';
import { mulberry32 } from './rng';
import { chronicle } from './lineage';

export type Archetype = 'prepper' | 'dreamer';
export const ARCHETYPES: readonly Archetype[] = ['prepper', 'dreamer'];

/** What was recorded at creation, for the chronicle and the recap. */
export interface ArchetypeRecord {
  id: Archetype;
  /** Dollars added to (+) or taken from (-) the opening cash. */
  cash: number;
  /** Goods that came with the family: material id and amount. */
  goods: Array<[MaterialId, number]>;
  /** Skill points moved: person id, skill, change. */
  skills: Array<[string, SkillId, number]>;
}

export interface ArchetypeInfo { name: string; blurb: string; gives: string; costs: string }
export const ARCHETYPE_INFO: Record<Archetype, ArchetypeInfo> = {
  prepper: { name: 'Prepper', blurb: 'They have been getting ready for years.', gives: 'a stocked pantry, water, medicine and fuel, and a second set of good hand tools', costs: 'less cash and a point less garden and building skill' },
  dreamer: { name: 'Dreamer', blurb: 'They have wanted this life for years.', gives: 'more cash and a point more garden and building skill', costs: 'a bare pantry and only the basic toolbox' },
};
export const archetypeLine = (a: Archetype): string => `${ARCHETYPE_INFO[a].blurb} You get ${ARCHETYPE_INFO[a].gives}; you give up ${ARCHETYPE_INFO[a].costs}.`;

/** The cash move as a share of the family's budget (about a tenth, rounded to $1,000). Tuned with the expert bot (docs/DECISIONS.md). */
export const CASH_SHARE: Record<Archetype, number> = { prepper: -0.1, dreamer: 0.1 };

/** Prepper's stores per head and per household. */
export const PREPPER_PER_PERSON: Array<[MaterialId, number]> = [['staples', 10], ['canned', 8], ['water_jugs', 8]];
export const PREPPER_PER_HOUSEHOLD: Array<[MaterialId, number]> = [['meds', 3], ['fuel', 8], ['water_filter', 1], ['traps', 2], ['hygiene', 2]];
export const PREPPER_TOOLS: ToolKind[] = ['pick_mattock', 'garden_fork', 'wrench_set', 'bolt_cutters', 'file', 'whetstone'];

const CASH_LABEL: Record<Archetype, string> = { prepper: 'Spent on stores and gear before the move', dreamer: 'Put aside for the leap, left untouched' };
/** The archetype's cash line on a funds list (0 when there is none). */
export const archetypeCash = (funds: StartFunds | null): number => funds?.lines.find(l => l.label === CASH_LABEL.prepper || l.label === CASH_LABEL.dreamer)?.usd ?? 0;

const k = (n: number) => Math.round(n / 1000) * 1000;

/** The start funds with the archetype's cash line added (the budget moves, the lines show why). None returns the funds as given. */
export function archetypeFunds(funds: StartFunds, a: Archetype | undefined): StartFunds {
  if (!a) return funds;
  const usd = k(funds.budget * CASH_SHARE[a]);
  if (usd === 0) return funds;
  const label = CASH_LABEL[a];
  return { ...funds, budget: funds.budget + usd, lines: [...funds.lines, { label, usd }].sort((x, y) => y.usd - x.usd) };
}

/** Retail value of a goods list at shop prices (for the tests and the tuning notes). */
export const goodsValue = (goods: ReadonlyArray<readonly [MaterialId, number]>): number => goods.reduce((a, [id, n]) => a + n * (MATERIALS[id].price ?? 0), 0);

/** The adults, strongest first at a skill, ties by id. */
function leadAt(people: readonly Person[], sk: SkillId, skip?: string): Person | undefined {
  return people.filter(p => !p.kid && p.id !== skip).sort((a, b) => b.skills[sk] - a.skills[sk] || a.id.localeCompare(b.id))[0];
}

/** What the archetype brings, as a pure plan (no state touched). */
export function archetypePlan(a: Archetype, people: readonly Person[]): { goods: Array<[MaterialId, number]>; skills: Array<[string, SkillId, number]> } {
  const n = people.length;
  if (a === 'prepper') {
    const goods: Array<[MaterialId, number]> = [...PREPPER_PER_PERSON.map(([id, q]) => [id, q * n] as [MaterialId, number]), ...PREPPER_PER_HOUSEHOLD];
    const g = leadAt(people, 'gardener'), b = leadAt(people, 'builder', g?.id);
    const skills: Array<[string, SkillId, number]> = [];
    if (g && g.skills.gardener > 1) skills.push([g.id, 'gardener', -1]);
    if (b && b.skills.builder > 1) skills.push([b.id, 'builder', -1]);
    return { goods, skills };
  }
  // dreamer: the best gardener gets a point of garden, the best builder (another adult when there is one) a point of building
  const g = leadAt(people, 'gardener'), b = leadAt(people, 'builder', g?.id) ?? leadAt(people, 'builder');
  const skills: Array<[string, SkillId, number]> = [];
  if (g && g.skills.gardener < 10) skills.push([g.id, 'gardener', 1]);
  if (b && b.skills.builder < 10) skills.push([b.id, 'builder', 1]);
  return { goods: [], skills };
}

/**
 * Apply the archetype to a new game: skills on the people, goods in the stock, tools in the kit. `cash` is what the funds
 * already carry (archetypeFunds), recorded for the chronicle. Runs once, inside newGame.
 */
export function applyArchetype(g: GameState, a: Archetype, cash: number): void {
  const plan = archetypePlan(a, g.people);
  for (const [id, sk, d] of plan.skills) { const p = g.people.find(x => x.id === id); if (p) p.skills[sk] = Math.max(0, Math.min(10, p.skills[sk] + d)); }
  for (const [id, q] of plan.goods) g.stock[id] = (g.stock[id] ?? 0) + q;
  const kit = g.tools ?? (g.tools = newKit());
  if (a === 'prepper') {
    const r = mulberry32(g.seed * 977 + 31);
    for (const kind of PREPPER_TOOLS) giveTool(kit, kind, 0.85 + 0.15 * r(), 0.8 + 0.2 * r(), 'pro');
  } else {
    // a bare pantry: the starting cans stay in town, and the toolbox is the plain one (no pro grade)
    g.stock.canned = 0;
    for (const t of kit.items) delete t.grade;
  }
  g.archetype = { id: a, cash, goods: plan.goods, skills: plan.skills };
  chronicle(g, 'coming', a === 'prepper' ? `The ${g.people[0].last} family came as preppers: the pantry was already stocked, the cash was thinner.` : `The ${g.people[0].last} family came as dreamers: money put aside for years, a bare pantry.`);
}
