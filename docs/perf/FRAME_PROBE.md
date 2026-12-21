# Frame probe and perf-budget runs

Companion to `docs/perf/SIM_COST.md` (sim step cost) and `docs/perf/MAC_CHROME_CHECKLIST.md` (manual Chrome checklist; lives on `claude/perfprofile-1` until PR #622 merges, so this file does not edit it; fold the three together after that merge).

## Two tools, two jobs
- `scripts/perfBudget.mjs` counts draw calls, triangles, shadow triangles and casters and boot heap from the scene graph (no GPU, deterministic) and fails over `scripts/perfBudget.json`. It says nothing about frame time.
- `scripts/frameProbe.mjs` draws every frame along a scripted camera path (slow orbit and dolly over the compound) in the showcase worlds at each quality tier and records frame time (median, mean, p95, p99, max), long frames (over 50 ms by default), heap, draw calls and triangles into a JSON report. `--compare a.json b.json` prints the change per row and exits 1 when a median or p95 is more than `--tol` percent (default 15) worse.

## Linux QA box (software GL, relative numbers only)
```
npm run build
flock /tmp/cb.lock node scripts/frameProbe.mjs --out /tmp/before.json            # mountain + dome_glass, low/medium/high, 180 frames each
# make a change, rebuild
flock /tmp/cb.lock node scripts/frameProbe.mjs --out /tmp/after.json
node scripts/frameProbe.mjs --compare /tmp/before.json /tmp/after.json
```
Options: `--scenes mountain,felt_quake,dome_arcology` (any scene in `perfBudget.json`), `--tiers medium`, `--frames 300`, `--w 1280 --h 800`, `--dist <dir>` to serve a build elsewhere. SwiftShader on a shared 4-core box is noisy: run the pair back to back, expect a few percent of jitter, and only trust changes well above the tolerance. Never compare these numbers to a real GPU.

`perfBudget.mjs` flags: `--dist <dir>` (reuse a build), `--watchdog-min N` (minutes for the whole run, default 48; about 21 rows take 30+ minutes on a loaded box), `--scenes a,b`, `--tiers medium`, `--json out.json`. A busy port 4195 (a stale `vite preview`) is skipped automatically. Only kill preview processes you started.

## On the M1 Pro (real numbers)
1. Install Node 22+ and clone the repo at the commit to test. `npm ci`, `npm run build`, then `npx playwright install chromium`.
2. Plug in power, Low Power Mode off, close other apps and tabs, put the display at its default scale.
3. Run `node scripts/frameProbe.mjs --gl hw --headed --w 1280 --h 800 --scenes mountain,dome_glass --out mac-before.json`. `--gl hw` uses the machine's GPU (ANGLE/Metal) instead of SwiftShader; `--headed` opens a real window (keep it visible and in front: a hidden or covered window throttles requestAnimationFrame and the numbers are wrong).
4. Expect 60 fps (median about 16.7 ms) on Medium at homestead scale. Send back the JSON, plus the first three sections of `docs/perf/MAC_CHROME_CHECKLIST.md` answers (FPS readout, `chrome://gpu` WebGL line, fans).
5. For a stall in play, record a DevTools Performance profile and look at the bottom-up view for the sim costs listed in `SIM_COST.md`.
