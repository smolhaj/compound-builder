// @vitest-environment node
/**
 * What the game may hold in memory from its first frame. The drawers, the shop, the new-game screen, the save window, the raid and disaster cards and the Field Guide load
 * when they are first shown (ui/lazyPiece.ts); one plain `import` of any of them from a module the page starts with puts the code back into every session (docs/perf/lean182.md).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');
const LATE = ['ui/ShopWindow.tsx', 'ui/SetupScreen.tsx', 'ui/SaveLoadDialog.tsx', 'ui/SchedulePanel.tsx', 'ui/GateCard.tsx', 'ui/CutsceneOverlay.tsx', 'ui/BattleOverlay.tsx', 'ui/ReportCard.tsx', 'ui/DayCard.tsx', 'ui/felt/FeltCard.tsx', 'ui/felt/HitMoment.tsx',
  'ui/hud/FieldGuide.tsx', 'ui/hud/DefenseTab.tsx', 'ui/hud/ProjectsTab.tsx', 'ui/hud/BuildDrawer.tsx', 'ui/hud/BuildMenu.tsx', 'ui/hud/BoardDrawer.tsx', 'ui/hud/DomePanel.tsx', 'ui/hud/DomeSizeCard.tsx', 'ui/DomeSkirtCutaway.tsx',
  'ui/FarmTab.tsx', 'ui/PeoplePanel.tsx', 'ui/PantryPanel.tsx', 'ui/WorldPanels.tsx', 'ui/LegacyPanel.tsx', 'game/showcase.ts', 'game/grownScene.ts'];

const at = (from: string, spec: string): string | null => { const b = join(dirname(from), spec); return [b, b + '.ts', b + '.tsx', join(b, 'index.ts')].find(p => existsSync(p) && statSync(p).isFile()) ?? null; };
/** The modules a file imports for their values, not in a dynamic `import()`. */
const statics = (file: string): string[] => {
  const out: string[] = [];
  for (const m of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)([^;'"]*?from\s+)?['"](\.[^'"]+)['"]/gm)) {
    const names = /\{([^}]*)\}/.exec(m[1] ?? '')?.[1];
    if (names !== undefined && /^\s*\{/.test(m[1]) && names.split(',').every(n => !n.trim() || /^type\s/.test(n.trim()))) continue;
    const p = at(file, m[2]); if (p && /\.tsx?$/.test(p)) out.push(p);
  }
  return out;
};

describe('the code a session starts with', () => {
  it('holds none of the panels that load when they are first shown', () => {
    const via = new Map<string, string>(), queue = [join(SRC, 'main.tsx'), join(SRC, 'game/GameCanvas.tsx')];
    for (const f of queue) via.set(f, '');
    while (queue.length) { const f = queue.pop()!; for (const g of statics(f)) if (!via.has(g)) { via.set(g, f); queue.push(g); } }
    expect(via.size).toBeGreaterThan(500);   // (the walk really went through the game)
    const back = LATE.filter(l => { expect(existsSync(join(SRC, l)), l).toBe(true); return via.has(join(SRC, l)); }).map(l => `${l} (imported by ${relative(SRC, via.get(join(SRC, l))!)})`);
    expect(back).toEqual([]);
  });
});
