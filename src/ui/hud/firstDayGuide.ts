/**
 * The first-day guide: the new-game welcome card as three short, skippable steps (docs/DECISIONS.md 2026-12-01, "First hour pass").
 * Text only, from the drawer registry so a rebound key cannot leave it wrong. Nothing is saved: it is there on a new game and gone
 * once the clock runs or the player closes it. Pure (tested).
 */
import { drawerDef } from './drawerRegistry';

export interface GuideStep {
  id: 'welcome' | 'topbar' | 'bottombar';
  /** The card text, with `**bold**` marks the card turns into emphasis. */
  text: string;
  /** Bottom-bar buttons to ring while this step is up (their data-testid). */
  ring?: readonly string[];
}

const k = (id: Parameters<typeof drawerDef>[0]) => drawerDef(id).key;

export const GUIDE_STEPS: readonly GuideStep[] = [
  { id: 'welcome', text: 'Welcome. The clock is paused: look around (**drag** to turn the view, **wheel** to zoom, **right-drag** to pan), then follow **What to do now** on the left, one step at a time. Press play when you are ready.' },
  { id: 'topbar', text: 'The **top bar** is the clock and speed, then the vitals: threat, cash, food days, water days, power, things that need you, mood and fuel. Hover a chip to read it, click it to open it. **Space** pauses and plays.' },
  { id: 'bottombar', text: `The **bottom bar** opens the panels. **Build** (${k('build')}) stakes a house, well or wall. **Supplies** (${k('supplies')}) is the food shelf and your orders. **Land** (${k('land')}) is parcels, fences and boundaries. **${drawerDef('guide').label}** (${k('guide')}) explains everything (press **?** from anywhere).`, ring: ['bar-build', 'bar-supplies', 'bar-land'] },
];
