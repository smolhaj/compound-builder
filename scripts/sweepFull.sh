#!/usr/bin/env bash
# The full placement sweep (seeds 2, 5, 9, 14 x 3 listings per region x every lot archetype) as many normal runs instead of one 50 minute run.
# Each (seed, half of the regions, shard) is its own vitest run holding the box lock /tmp/cb-check.lock only while it runs; the default is SHARDS=4, which keeps each run
# near the cost of the default sweep. Report rows land in $OUT (default /tmp/cb-sweepfull.txt). SWEEP_DEFENSE=1 adds the fortress and moat after the hamlet.
#   scripts/sweepFull.sh                 all seeds
#   SEEDS="9 14" SHARDS=2 scripts/sweepFull.sh
set -u
cd "$(dirname "$0")/.."
OUT=${OUT:-/tmp/cb-sweepfull.txt}; SHARDS=${SHARDS:-4}; SEEDS=${SEEDS:-"2 5 9 14"}
: > "$OUT"; rc=0
for seed in $SEEDS; do for half in A B; do for ((k = 0; k < SHARDS; k++)); do
  echo "=== seed $seed half $half shard $k/$SHARDS"
  SWEEP_FULL=1 SWEEP_SEEDS=$seed SWEEP_SHARD=$k/$SHARDS SWEEP_REPORT=$OUT flock /tmp/cb-check.lock npx vitest run src/game/audit/placementSweep$half.test.ts --reporter=dot 2>&1 | tail -n 6 || rc=1
done; done; done
echo "rows in $OUT: $(wc -l < "$OUT")"
exit $rc
