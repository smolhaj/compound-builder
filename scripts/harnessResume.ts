/**
 * Resumable harness runs: HARNESS_RESUME=1 skips the games already in the output file, HARNESS_UNTIL=<epoch ms> starts no new game after that time.
 * Lets a long sweep be played in short chunks (the shared-box lock allows about nine minutes at a time). Unset: no effect.
 */
import { existsSync, readFileSync } from 'node:fs';

export const timeUp = (): boolean => !!process.env.HARNESS_UNTIL && Date.now() > Number(process.env.HARNESS_UNTIL);

/** The keys of the rows already written (empty unless HARNESS_RESUME is set). */
export function doneKeys(out: string, key: (row: never) => string | number): Set<string | number> {
  if (!process.env.HARNESS_RESUME || !existsSync(out)) return new Set();
  return new Set(readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => key(JSON.parse(l) as never)));
}
