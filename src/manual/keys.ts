/**
 * Keys that are not drawer hotkeys (those come from the drawer registry). Each row names the source file and the literal that
 * handles the key there; `keys.test.ts` fails if that literal disappears, so a rebound key cannot leave the manual wrong.
 */
export interface KeyRow { keys: string; does: string; file: string; token: string }

export const OTHER_KEYS: readonly KeyRow[] = [
  { keys: 'Esc', does: 'Close the top thing that is up: a tool, a card, a window or menu (the Save menu, the Save / Load window and a photo too), the Walk, Fly or Tour camera, the View box, then the open drawer. One press closes one thing.', file: 'src/ui/hud/escStack.ts', token: 'ESC_ORDER' },
  { keys: 'Tab', does: 'Bring back the last drawer (or close the open one).', file: 'src/ui/hud/drawerHooks.ts', token: "e.code === 'Tab'" },
  { keys: 'Space', does: 'Pause or play the clock (Diorama camera, when no button has focus).', file: 'src/ui/hud/drawerHooks.ts', token: "e.code === 'Space'" },
  { keys: '1 2 3 4', does: 'Set the clock to 1x, 2x, 3x or 4x speed (Diorama camera, when no button has focus; Space pauses).', file: 'src/ui/hud/drawerHooks.ts', token: '/^Digit[1-4]$/' },
  { keys: 'M', does: 'Open or close the Shop and money.', file: 'src/ui/hud/drawerHooks.ts', token: "e.code === 'KeyM'" },
  { keys: 'V', does: 'Cycle the building view: Walls, Cutaway, X-ray.', file: 'src/game/GameCanvas.tsx', token: "e.code === 'KeyV'" },
  { keys: 'U', does: 'Underground view: see-through ground, bunker rooms cut open.', file: 'src/game/GameCanvas.tsx', token: "e.code === 'KeyU'" },
  { keys: 'H', does: 'Hide or show the panels to see the whole map. The Walk, Fly and Tour cameras fold the panels away when you enter (the goal card shrinks to a chip); H brings them back, and leaving the camera puts back whatever was open.', file: 'src/game/GameCanvas.tsx', token: "e.code === 'KeyH'" },
  { keys: 'Arrow keys', does: 'Pan the Diorama camera.', file: 'src/game/DioramaCamera.ts', token: "'ArrowUp'" },
  { keys: 'R (while placing)', does: 'Rotate the building you are placing (or flip a yard).', file: 'src/game/PlacementTool.ts', token: "e.code === 'KeyR'" },
  { keys: 'S (while placing)', does: 'Drop the piece at the snap point under the pointer. While you are placing, S does this and does not open Supplies.', file: 'src/game/PlacementTool.ts', token: "e.code === 'KeyS'" },
  { keys: '+ and - (or [ and ])', does: 'Make the dome you are placing one step bigger or smaller.', file: 'src/game/PlacementTool.ts', token: "'BracketRight'" },
  { keys: 'Enter, Backspace, Shift-click', does: 'While drawing a wall, fence or line: Enter (or a double-click) lays it out for the family to build, Backspace takes back the last point, and Shift-click on the line leaves a gate there. Esc or a right-click cancels.', file: 'src/game/PerimeterTool.ts', token: "e.code === 'Backspace'" },
  { keys: '/', does: 'With the Build drawer open: jump to its search box.', file: 'src/ui/hud/BuildDrawer.tsx', token: "'Slash'" },
  { keys: 'Task button on a Family row, or a click on a person in the world', does: 'Give that person a task in two clicks: a small menu lists the jobs they can do, what each needs and what it would take them off, with their last choice and three most used first (1-9 or the arrows pick, Esc closes). It pins them to the task; Back to the planner unpins. Remembered per person in this browser only.', file: 'src/ui/QuickTaskMenu.tsx', token: 'quick-task-menu' },
  { keys: '? (Shift and /)', does: 'The key cheat sheet: every panel key and the other keys on one card; it links to the Field Guide. F1 opens the Field Guide itself.', file: 'src/ui/hud/drawerHooks.ts', token: "e.code === 'Slash'" },
  { keys: 'Alt+L', does: 'Switch between the new layout and Classic.', file: 'src/ui/useLayout.ts', token: "'KeyL'" },
  { keys: 'W A S D, Space or E, C or Q', does: 'In the Walk and Fly cameras: move, rise, descend.', file: 'src/engine/world/camera/TourController.ts', token: "k.has('KeyW')" },
];
