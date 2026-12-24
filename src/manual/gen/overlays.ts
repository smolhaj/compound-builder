import { TERRAIN_LEGEND } from '../../game/terrain/TerrainOverlay';
import { bullets, table } from '../md';

/** The View box's overlays: sightlines, terrain, blueprint, weak spots and the property line. */
export function overlaysText(): string {
  const terrain = table(['Terrain overlay', 'What the colors mean'], (Object.values(TERRAIN_LEGEND)).map(t => [t.label, t.legend]));
  return bullets([
    '**Sightlines** (View box): **Road** shows how exposed each spot is to people on the county road, and on a corner lot from its second road as well (red-orange in plain view, a light green wash where trees, walls or the lie of the land hide it). **Ridge** shows what is seen from the high ground behind the place (the side away from the road). **Night** shows which lit windows can be seen from the road after dark; with nothing lit there is nothing to draw. **View from...** asks you to click a spot and shows what can be seen from there (Shift-click for the view from a 33 ft tower). The maps fill in over a few seconds after a change.',
    '**Blueprint:** names and roles over the buildings, the defensive rings, gates, towers and tunnels, with the defense readouts. Far from the compound the labels shrink to names only (the cursor on a name opens its card); up close each shows its role and state.',
    '**Weak spots:** marks only where a climber can bypass a wall: something that stands within a step of it, a tree that reaches over it, or overgrown brush. A key at the bottom of the screen names each color (red a building, orange a tree, olive brush) and counts the marks; with none, it says so and why.',
    '**Boundary:** draws the property line on the ground; it also shows while you draw a fence or a wall.',
    '**Terrain:** one wash at a time, with a one-line legend at the bottom of the screen:',
  ]) + '\n\n' + terrain;
}
