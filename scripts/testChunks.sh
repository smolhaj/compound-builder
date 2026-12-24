#!/usr/bin/env bash
# Runs the whole Vitest suite in chunks (each well under the 9 minute tool limit) and prints a pass/fail summary with the time of each chunk
# and the slowest test files. Every test file belongs to exactly one chunk (the last chunk, "rest", takes whatever no pattern matched).
#
#   scripts/testChunks.sh                 all chunks
#   scripts/testChunks.sh sim-abce ui     only the named chunks
#   scripts/testChunks.sh --list          chunk names and file counts
#   TOP=25 scripts/testChunks.sh smoke    show the 25 slowest files (default 15)
#   KEEP_GOING=0 scripts/testChunks.sh    stop at the first failing chunk (default: run all)
#   VITEST_ARGS="--bail=1" ...            extra vitest arguments
#   ISOLATE=1 scripts/testChunks.sh       one fresh module graph per test file (what `npm test` does); the default shares modules between the files of a worker
# Per-chunk JSON reports land in $OUT (default /tmp/cb-testchunks); the box lock /tmp/cb-check.lock is held while a chunk runs (the wait is not
# counted in the chunk time), so two agents never run heavy suites at once.
# Shared modules (default): `--no-isolate`. Nothing is put back between files any more (the old CLASSIC restore is gone: `newGame()` copies the site), so a test must reset whatever module state it touches.
# A test file imports the sim again for every file otherwise: about 45 percent of the CPU of the light chunks. If a chunk fails that way, only its failing files are run again
# isolated (as `npm test` runs them); a file that passes there is reported as "passes isolated only" (a shared-state leak to fix, never a failure to ignore) and the chunk passes.
set -u
cd "$(dirname "$0")/.."
OUT=${OUT:-/tmp/cb-testchunks}
TOP=${TOP:-15}
KEEP_GOING=${KEEP_GOING:-1}
ISOLATE=${ISOLATE:-0}
JSONS=()
mkdir -p "$OUT"

# name|extended regex on the file path. Sized by measured CPU (docs/DECISIONS.md "Test cost 58"): a few minutes each on a quiet box, none near the 9 minute tool limit; the many
# tiny letter chunks of the first cut are merged (every vitest start is seconds of config and worker spin-up plus a lock hand-off).
CHUNKS=(
  'smoke|^src/(smoke\.test\.tsx|manual/|sim/unitsLint)'
  'light|^src/(engine|ui|store)/|^src/game/[^/]+$'
  'scripts|^scripts/'
  'game-buildkit|^src/game/buildkit/'
  'game-battle|^src/game/(battle|fx|felt|atmosphere)/'
  'game-audit-place|^src/game/audit/(placementSweep|terrainSense|visualPlacement)'
  'game-audit-world|^src/game/audit/(camp|collide|worldGeometry|roadBed|drapeLayers)'
  'game-audit|^src/game/audit/'
  'game-world|^src/game/(integrity|lived|livestock|parcel|paths|people|perimeter|props|region|sightlines|terrain|wildlife|blueprint|forestry)/'
  'sim-abce|^src/sim/[abce]'
  'sim-d|^src/sim/d'
  'sim-fghi|^src/sim/[fghi]'
  'sim-l|^src/sim/l'
  'sim-mno|^src/sim/[mno]|^src/sim/[jkquvyz]'
  'sim-ptw|^src/sim/[ptw]'
  'sim-r|^src/sim/r'
  'sim-siting|^src/sim/siting'
  'sim-fuzz|^src/sim/(sceneAudit|stallFuzz)'
  'sim-s|^src/sim/s'
)

mapfile -t ALL < <(find src scripts -name '*.test.ts' -o -name '*.test.tsx' | sort)
declare -A TAKEN
declare -A FILES
for c in "${CHUNKS[@]}"; do
  name=${c%%|*}; re=${c#*|}; list=()
  for f in "${ALL[@]}"; do
    [[ -n ${TAKEN[$f]:-} ]] && continue
    if [[ $f =~ $re ]]; then TAKEN[$f]=1; list+=("$f"); fi
  done
  FILES[$name]="${list[*]}"
done
rest=()
for f in "${ALL[@]}"; do [[ -z ${TAKEN[$f]:-} ]] && rest+=("$f"); done
CHUNKS+=('rest|')
FILES[rest]="${rest[*]}"

if [[ ${1:-} == --list ]]; then
  for c in "${CHUNKS[@]}"; do n=${c%%|*}; echo "$n $(wc -w <<<"${FILES[$n]}")"; done; exit 0
fi

WANT=("$@")
declare -a SUMMARY
FAILED=0
T0=$SECONDS
for c in "${CHUNKS[@]}"; do
  n=${c%%|*}
  if ((${#WANT[@]})); then
    skip=1; for w in "${WANT[@]}"; do [[ $w == "$n" ]] && skip=0; done
    ((skip)) && continue
  fi
  [[ -z ${FILES[$n]} ]] && continue
  echo "=== chunk $n ($(wc -w <<<"${FILES[$n]}") files)"
  # wait for the box lock first so the chunk time below is the run itself, not the queue behind another agent
  exec 9>/tmp/cb-check.lock; flock 9
  s=$SECONDS
  JSONS+=("$OUT/$n.json")
  if ((ISOLATE)); then ARGS=(); else ARGS=(--no-isolate); fi
  # shellcheck disable=SC2086
  # CPU seconds (user+sys of vitest and its workers) are what to compare between runs: wall time on the shared box swings 2x with the load
  TIMEFORMAT="%U %S"
  { time { npx vitest run ${FILES[$n]} --reporter=dot --reporter=json --outputFile.json="$OUT/$n.json" "${ARGS[@]}" ${VITEST_ARGS:-} 2>&1 | tail -n 25; rc=${PIPESTATUS[0]}; }; } 2>"$OUT/$n.cpu"
  cpu=$(awk '{printf "%d", $1+$2}' "$OUT/$n.cpu" 2>/dev/null || echo "?")
  note=""
  if ((rc != 0 && !ISOLATE)); then
    # which files failed with shared modules: run just those again, each in a fresh module graph
    mapfile -t BAD < <(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const t of j.testResults||[])if(t.status==="failed")console.log(t.name.replace(process.cwd()+"/",""))}catch{}' "$OUT/$n.json")
    if ((${#BAD[@]})); then
      echo "--- ${#BAD[@]} file(s) failed with shared modules; running them isolated: ${BAD[*]}"
      npx vitest run "${BAD[@]}" --reporter=dot --reporter=json --outputFile.json="$OUT/$n.iso.json" ${VITEST_ARGS:-} 2>&1 | tail -n 25
      rc=${PIPESTATUS[0]}
      ((rc == 0)) && note=" (passes isolated only: ${BAD[*]}; a shared-state leak to fix)"
    fi
  fi
  d=$((SECONDS - s))
  flock -u 9; exec 9>&-
  if ((rc == 0)); then SUMMARY+=("PASS  $n  ${d}s wall  ${cpu}s cpu$note"); else SUMMARY+=("FAIL  $n  ${d}s wall  ${cpu}s cpu"); FAILED=1; [[ $KEEP_GOING == 0 ]] && break; fi
done

echo; echo "=== summary"
printf '%s\n' "${SUMMARY[@]}"
echo "total $((SECONDS - T0))s"
node -e '
const fs=require("fs"),dir=process.argv[1],top=+process.argv[2];const rows=[];
for(const f of process.argv.slice(3)){let j;try{j=JSON.parse(fs.readFileSync(f,"utf8"))}catch{continue}
 for(const t of j.testResults||[])rows.push([t.endTime-t.startTime,t.name.replace(process.cwd()+"/",""),(t.assertionResults||[]).length]);}
rows.sort((a,b)=>b[0]-a[0]);console.log("\n=== slowest "+top+" test files (wall ms inside the run)");
for(const r of rows.slice(0,top))console.log(String(Math.round(r[0])).padStart(7),r[2]+" tests",r[1]);' "$OUT" "$TOP" "${JSONS[@]}"
exit $FAILED
