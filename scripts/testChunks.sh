#!/usr/bin/env bash
# Runs the whole Vitest suite in chunks (each well under the 9 minute tool limit) and prints a pass/fail summary with the time of each chunk
# and the slowest test files. Every test file belongs to exactly one chunk (the last chunk, "rest", takes whatever no pattern matched).
#
#   scripts/testChunks.sh                 all chunks
#   scripts/testChunks.sh sim-a sim-b     only the named chunks
#   scripts/testChunks.sh --list          chunk names and file counts
#   TOP=25 scripts/testChunks.sh smoke    show the 25 slowest files (default 15)
#   KEEP_GOING=0 scripts/testChunks.sh    stop at the first failing chunk (default: run all)
#   VITEST_ARGS="--bail=1" ...            extra vitest arguments
# Per-chunk JSON reports land in $OUT (default /tmp/cb-testchunks); the box lock /tmp/cb-check.lock is held while a chunk runs (the wait is not
# counted in the chunk time), so two agents never run heavy suites at once.
set -u
cd "$(dirname "$0")/.."
OUT=${OUT:-/tmp/cb-testchunks}
TOP=${TOP:-15}
KEEP_GOING=${KEEP_GOING:-1}
mkdir -p "$OUT"

# name|extended regex on the file path
CHUNKS=(
  'smoke|^src/(smoke\.test\.tsx|manual/|sim/unitsLint)'
  'engine|^src/engine/'
  'ui|^src/ui/'
  'store|^src/store/'
  'scripts|^scripts/'
  'game-buildkit|^src/game/buildkit/'
  'game-battle|^src/game/(battle|fx|felt|atmosphere)/'
  'game-world|^src/game/(audit|integrity|lived|livestock|parcel|paths|people|perimeter|props|region|sightlines|terrain|wildlife|blueprint|forestry)/'
  'game-top|^src/game/[^/]+$'
)
# src/sim by first letter (letters are grouped where the files are few)
for L in a b c d e f g h i l m n o p r s t w; do CHUNKS+=("sim-$L|^src/sim/$L"); done
CHUNKS+=('sim-misc|^src/sim/[jkquvyz]')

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
  # shellcheck disable=SC2086
  npx vitest run ${FILES[$n]} --reporter=dot --reporter=json --outputFile.json="$OUT/$n.json" ${VITEST_ARGS:-} 2>&1 | tail -n 25
  rc=${PIPESTATUS[0]}
  d=$((SECONDS - s))
  flock -u 9; exec 9>&-
  if ((rc == 0)); then SUMMARY+=("PASS  $n  ${d}s"); else SUMMARY+=("FAIL  $n  ${d}s"); FAILED=1; [[ $KEEP_GOING == 0 ]] && break; fi
done

echo; echo "=== summary"
printf '%s\n' "${SUMMARY[@]}"
echo "total $((SECONDS - T0))s"
node -e '
const fs=require("fs"),dir=process.argv[1],top=+process.argv[2];const rows=[];
for(const f of fs.readdirSync(dir)){if(!f.endsWith(".json"))continue;let j;try{j=JSON.parse(fs.readFileSync(dir+"/"+f,"utf8"))}catch{continue}
 for(const t of j.testResults||[])rows.push([t.endTime-t.startTime,t.name.replace(process.cwd()+"/",""),(t.assertionResults||[]).length]);}
rows.sort((a,b)=>b[0]-a[0]);console.log("\n=== slowest "+top+" test files (wall ms inside the run)");
for(const r of rows.slice(0,top))console.log(String(Math.round(r[0])).padStart(7),r[2]+" tests",r[1]);' "$OUT" "$TOP"
exit $FAILED
