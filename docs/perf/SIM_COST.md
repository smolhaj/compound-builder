# Sim step cost (for the M1 Pro pass)

Companion to the Mac and Chrome checklist (`docs/perf/MAC_CHROME_CHECKLIST.md` on `claude/perfprofile-1`; fold this in when that merges).
Wall-clock numbers from the Linux QA box (software GL, shared 4 cores) are only good for RELATIVE comparisons; real frame times need the M1 Pro.

## What to check on the Mac
- A developed compound (walls, gate, a dozen buildings) at 4x speed should not show sim hitches. The sim runs `step()` once per frame; most frames cross no quarter-hour sub-step (clock move only), about one in four copies and steps the state.
- If a stall shows up in a DevTools Performance recording, look at the bottom-up view for `enclosure`, `subStep`, `fastClone`, `groundOf`/`terrainOf` (heat demand per home) and `stageAttention`. These were the top sim costs on 2026-12-10.

## Tools (Node, no GL)
- `PROFILE=1 PERF_OUT=/tmp/x.txt npx vitest run scripts/stepProfile.test.ts`: developed compound, ms per frame-sized step and per sim day; add `PROFILE_OUT=/tmp/x.cpuprofile` for a CPU profile (open in DevTools or sum self time).
- `PERF=1 PERF_OUT=/tmp/x.txt npx vitest run scripts/stepCostBench.test.ts`: state size, clone ms and step ms at year 1, 10 and 20 of a bare game.
- `SIMHASH_OUT=/tmp/x.txt npx vitest run scripts/stepDeterminism.test.ts`: final-state hashes of 20 seeded games (Cozy, Standard, Hardcore, two years) and 24 developed compounds (150 days). Run before and after any change to `step()` or a per-tick helper and `diff` the files; they must be identical. It also fails on clone hazards.

## Remaining known costs (not done)
- `enclosure()` is still called from `ringCount` (via `stageNow`/`sizeFacts`), `yardRings` and `postureOf` every sub-step; a per-tick memo needs a signature of everything it reads (runs, gates, garages, `gate.pending`).
- `heatWindK` calls `groundExposure` for every finished home on every `demandNow` (static terrain, cacheable per home).
- `stageAttention` under `exposureParts` and `raidPressure`.
