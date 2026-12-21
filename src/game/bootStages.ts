import { useWorldStore } from '../store/worldStore';
import type { WorldScene } from '../engine/world/WorldScene';

/**
 * Let the browser paint and handle input between two heavy stages of the boot (the loading screen only moves if the
 * main thread comes up for air). A hidden tab gets no animation frames, so the wait is capped.
 */
export function yieldToBrowser(): Promise<void> {
  return new Promise(ok => {
    let done = false;
    const go = () => { if (!done) { done = true; setTimeout(ok, 0); } };
    requestAnimationFrame(go);
    setTimeout(go, 80);
  });
}

/**
 * Start compiling every shader the scene needs now (`renderer.compile` issues the links; with KHR_parallel_shader_compile the browser
 * does them on its compile threads), then wait, yielding, until the programs report ready: instead of one blocking link per material on
 * the first frame that shows it. (three's own `compileAsync` throws on a material with no program and then never resolves.)
 * Capped, and never fatal: the first frame compiles whatever is left.
 */
export async function warmShaders(ws: WorldScene, capMs = 20000): Promise<void> {
  try {
    ws.bakeEnvironmentNow(useWorldStore.getState().timeOfDay);   // the sky's environment exists before the compile, so the frame's own (env) programs are the ones linked
    ws.compileForFrame();
    const progs = (ws.renderer.info.programs ?? []) as unknown as Array<{ isReady?: () => boolean }>;
    const t0 = performance.now();
    while (performance.now() - t0 < capMs && progs.some(p => p.isReady && !p.isReady())) await new Promise(ok => setTimeout(ok, 25));
  } catch { /* the first frame compiles it */ }
}

/**
 * After the loading screen: link what the first frames do not need but play will (on an idle moment a second or so after the first frame; the
 * browser links on its compile threads; nothing is drawn or changed). The sky's environment is baked at boot now (`warmShaders`), so the env
 * variant is only compiled here when a quality change dropped it (`envBakePending`); `extra` links more variants (the underground view's see-through ground).
 */
export function warmLater(ws: WorldScene, isCancelled: () => boolean, extra?: () => void): void {
  const go = () => {
    try { if (!isCancelled() && ws.envBakePending) ws.compileForFrame({ env: true }); } catch { /* the bake compiles it */ }
    try { if (!isCancelled()) extra?.(); } catch { /* compiled on first use instead */ }
  };
  setTimeout(() => { const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback; if (ric) ric(go, { timeout: 4000 }); else go(); }, 1500);
}

/**
 * Boot timeline for the load probe (scripts/loadProbe.mjs): `bootMark('name')` records the time since page start in `window.__bootMarks`.
 * Costs one array push per stage; read only by QA scripts.
 */
export function bootMark(name: string): void {
  try {
    const w = window as unknown as { __bootMarks?: Array<[string, number]> };
    (w.__bootMarks ??= []).push([name, Math.round(performance.now())]);
  } catch { /* no window (tests) */ }
}

/**
 * QA only (`?boottrace`): wrap every method of `obj` with a call counter and an inclusive timer (outermost call per method), kept in
 * `window.__bt` as `{ name: [calls, ms, first durations] }`, to find duplicate or heavy boot work. Does nothing without the query flag.
 */
export function traceMethods(obj: object, label: string): void {
  try {
    if (!/[?&]boottrace\b/.test(location.search)) return;
    const w = window as unknown as { __bt?: Record<string, [number, number, number[]]> };
    const bt = (w.__bt ??= {});
    const seen = new Set<string>();
    for (let p: object | null = obj; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
      for (const name of Object.getOwnPropertyNames(p)) {
        if (name === 'constructor' || seen.has(name)) continue;
        seen.add(name);
        const d = Object.getOwnPropertyDescriptor(p, name);
        if (!d || typeof d.value !== 'function') continue;
        const f = d.value as (...a: unknown[]) => unknown, key = `${label}.${name}`;
        let depth = 0;
        (obj as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
          const t0 = performance.now(); depth++;
          try { return f.apply(this, a); } finally {
            depth--; const e = (bt[key] ??= [0, 0, []]), dt = performance.now() - t0; e[0]++; if (depth === 0) { e[1] += dt; if (e[2].length < 8) e[2].push(Math.round(dt)); }
          }
        };
      }
    }
  } catch { /* QA only */ }
}
