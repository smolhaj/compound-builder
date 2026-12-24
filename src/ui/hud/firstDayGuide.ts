/**
 * The first-day opening: the new-game welcome card as three short, skippable steps you do (not read) (docs/DECISIONS.md 2026-12-01, "First hour pass").
 * Text only, from the drawer registry so a rebound key cannot leave it wrong. Nothing is saved: it is there on a new game and gone
 * once the clock runs or the player closes it. Pure (tested).
 */
import { drawerDef } from './drawerRegistry';

export interface GuideStep {
  id: 'roof' | 'food' | 'start';
  /** The card text, with `**bold**` marks the card turns into emphasis. */
  text: string;
  /** Bottom-bar buttons to ring while this step is up (their data-testid). */
  ring?: readonly string[];
}

const k = (id: Parameters<typeof drawerDef>[0]) => drawerDef(id).key;

/** Three things to do, in order, with no jargon: a roof, a look at the food, then the clock. Each step is done by doing it. */
export const GUIDE_STEPS: readonly GuideStep[] = [
  { id: 'roof', text: `Welcome. The clock is paused, so take your time: **drag** to turn the view, **wheel** to zoom. First, the family needs a roof. Press **Build** (${k('build')}) and stake a house, or press the button on the goal card, "Lay out a starter compound".`, ring: ['bar-build'] },
  { id: 'food', text: `Next, look at the food. Press **Supplies** (${k('supplies')}) to see the shelf. If it is thin, the Shop (**M**) has a Quick-buy button that fills what the family is missing.`, ring: ['bar-supplies'] },
  { id: 'start', text: 'Last, press **Start** (or **Space**) and the clock runs. Watch the chips in the top bar: amber means act soon, red means act now. **Space** pauses again whenever you want to think. The **Field Guide** (I) answers anything.' },
];

/** The first step's words when a home is already there but sleeps too few (UX 120: a lot with a farmhouse and a family of five read "the family needs a roof"). */
export const ROOF_STEP_SHORT_OF_BEDS = `Welcome. The clock is paused, so take your time: **drag** to turn the view, **wheel** to zoom. First, there is a roof but not a bed for everyone. Press **Build** (${k('build')}) and stake another home, or press the button on the goal card, "Lay out a starter compound".`;

/** What a step's main button does. Only the last step starts the clock; the first two open the panel the step is about (nothing runs before it has been looked at). */
export interface StepButton { label: string; /** The drawer to open; null starts the clock. */ drawer: 'build' | 'supplies' | null }
export function stepButton(id: GuideStep['id']): StepButton {
  return id === 'roof' ? { label: `Open Build (${k('build')})`, drawer: 'build' } : id === 'food' ? { label: `Open Supplies (${k('supplies')})`, drawer: 'supplies' } : { label: 'Start', drawer: null };
}

export interface OpeningFacts { hasHome: boolean; openedSupplies: boolean; foodDays: number; running: boolean }
/** Which step the player is on (0 to 2), or null when all three are done. A step counts as done when its thing is done, so a player who skips ahead is not held back. */
export function openingStep(f: OpeningFacts): number | null {
  if (f.running) return null;
  if (!f.hasHome) return 0;
  if (!f.openedSupplies && f.foodDays < 14) return 1;
  return 2;
}

/** The counter under the card: numbered from the first step the player is shown (a lot that already has a house opens on the food step, "Step 1 of 2", not "Step 2 of 3"). */
export function stepCounter(i: number, first: number, total: number = GUIDE_STEPS.length): string {
  const f = Math.min(first, i);
  return `Step ${i - f + 1} of ${total - f}`;
}
