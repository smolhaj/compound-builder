#!/usr/bin/env bash
# The whole local gate, resumable: tsc, eslint, build, then every Vitest chunk of scripts/testChunks.sh. A step that passed is remembered in a state file,
# so a restart (box reboot, usage limit, a failing chunk you fixed) carries on with the first step that has not passed instead of starting over.
#
#   scripts/gate.sh [tag]            run (or resume) the gate; tag names the state/log files (default: the branch name)
#   scripts/gate.sh --status [tag]   show which steps passed, which are left
#   scripts/gate.sh --reset [tag]    forget the state (start from the top)
#   STEPS="tsc eslint" scripts/gate.sh   only these steps; CHUNKS="sim-s ui" restricts the chunks (names from `scripts/testChunks.sh --list`)
#   RERUN="sim-s" scripts/gate.sh    forget these steps first (e.g. after fixing a chunk) and run them again
# State and logs: $GATE_DIR (default /tmp/cb-gate)/<tag>.state and .log. Every heavy step takes the box lock /tmp/cb-check.lock (testChunks.sh takes it
# per chunk), so several agents on the 4-core box queue instead of fighting. Exit code 0 only when every wanted step has passed.
# Run it in the background for a long queue: `nohup scripts/gate.sh mytag >/dev/null 2>&1 &` then `scripts/gate.sh --status mytag`.
set -u
cd "$(dirname "$0")/.."
MODE=run
case ${1:-} in --status) MODE=status; shift;; --reset) MODE=reset; shift;; esac
tag=${1:-$(git rev-parse --abbrev-ref HEAD | tr '/' '_')}
dir=${GATE_DIR:-/tmp/cb-gate}; mkdir -p "$dir"
st=$dir/$tag.state; log=$dir/$tag.log; touch "$st"
ALLCHUNKS=$(scripts/testChunks.sh --list | awk '{print $1}')
chunks=${CHUNKS:-$ALLCHUNKS}
steps=${STEPS:-"tsc eslint build chunks"}
for r in ${RERUN:-}; do sed -i "/^$r\$/d" "$st"; done
done_() { grep -qx "$1" "$st"; }
if [[ $MODE == reset ]]; then : >"$st"; echo "reset $tag"; exit 0; fi
if [[ $MODE == status ]]; then
  for s in tsc eslint build $ALLCHUNKS; do if done_ "$s"; then echo "PASS  $s"; else echo "todo  $s"; fi; done; tail -n 3 "$log" 2>/dev/null; exit 0
fi
locked() { ( flock 9; "$@" ) 9>/tmp/cb-check.lock; }
step() { # name command...
  local n=$1; shift
  done_ "$n" && { echo "skip $n (passed)"; return 0; }
  echo "== $n $(date +%T)" >>"$log"; local s=$SECONDS
  if "$@" >>"$log" 2>&1; then echo "$n" >>"$st"; echo "PASS $n $((SECONDS - s))s" | tee -a "$log"; else echo "FAIL $n $((SECONDS - s))s (see $log)" | tee -a "$log"; return 1; fi
}
rc=0
for s in $steps; do
  case $s in
    tsc) step tsc locked npx tsc -b || rc=1;;
    eslint) step eslint locked npx eslint src scripts --cache || rc=1;;
    build) step build locked npm run build || rc=1;;
    chunks) for c in $chunks; do step "$c" scripts/testChunks.sh "$c" || rc=1; done;;
  esac
done
echo "DONE rc=$rc" | tee -a "$log"; exit $rc
