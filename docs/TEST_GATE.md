# Running the local gate (and keeping it fast)

CI is manual-only, so the local gate is the check. On the shared 4-core box every heavy command takes `/tmp/cb-check.lock` (a queue of ten agents is normal: the wait, not the run, is the biggest cost). Keep your holds short and your chunks small.

## One command, resumable

```
scripts/gate.sh mytag                 # tsc, eslint, build, then every Vitest chunk; a step that passed is remembered
nohup scripts/gate.sh mytag >/dev/null 2>&1 &    # for a long queue; then:
scripts/gate.sh --status mytag        # PASS / todo per step, last log lines
RERUN="sim-r" scripts/gate.sh mytag   # forget one step (after fixing it) and carry on
STEPS="eslint chunks" CHUNKS="sim-siting sim-l" scripts/gate.sh mytag   # only some steps / chunks
scripts/gate.sh --reset mytag
```

State and the log are in `/tmp/cb-gate/<tag>.state` and `.log` (`GATE_DIR` changes it). A restart (reboot, usage limit) resumes at the first step that has not passed. The exit code is 0 only when every wanted step passed. The chunk names come from `scripts/testChunks.sh --list`, so a new chunk is picked up without editing the gate.

## Chunks

`scripts/testChunks.sh` runs the suite in chunks (shared modules per worker, a failing file is re-run isolated). Every chunk prints wall time and CPU seconds (user + sys of vitest and its workers). **Compare CPU, not wall**: wall swings 2x with the load of the other agents. `TOP=25` lists the slowest files. Chunk sizes follow the measured cost; the heavy planner and audit families have chunks of their own (`sim-siting`, `sim-fuzz`, `game-audit-place`, `game-audit-world`).

## Keeping a test cheap

- A worker takes one file at a time, so one long file bounds its chunk's wall time: shard a long sweep over several files that share a helper (`game/battle/cameraShots*.test.ts` over `cameraShotsKit.ts`, `sim/lotsMoreCases.ts`, `game/audit/placementSweep*.test.ts`).
- Share the expensive read-only thing (a built world, a seed sweep) inside the file; carry one game forward instead of rebuilding it; step the one system under test.
- Never skip, loosen or retry a test to get green. A test that times out only under load gets its cost cut or its sweep split; `LONG_TEST_MS` is headroom, not a fix.
- The break-in sweeps (`sim/breakins.test.ts`) used to time out at 180 s; since #640 they read the rate once and take 0.1 s. A branch that predates it still shows that failure: merge main.
