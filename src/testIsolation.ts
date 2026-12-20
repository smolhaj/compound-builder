/**
 * Vitest setup for shared-module runs (`CB_NOISO=1`, which scripts/testChunks.sh sets together with `--no-isolate`; vite.config.ts only registers this file then, so a
 * plain `npm test` is untouched). With isolation off a worker keeps its module cache from one test file to the next, which saves re-importing the sim (about 45 percent of
 * the CPU of the light chunks). The one thing that leaked was `CLASSIC`, the default site every `newGame()` uses: many tests set `g.site.improvements.house = ...` or
 * `.drive = false` on it (the game and the site share the object), so the next file's `newGame()` started on a house with no roof. Put it back after every test.
 */
import { afterEach } from 'vitest';
import { CLASSIC } from './sim/site';

const snap = JSON.stringify(CLASSIC);
const pristine: unknown = JSON.parse(snap);

/** Make `target` equal `src` in place (the sites share their nested objects by identity, so a replaced object would not reach every holder). */
function restore(target: Record<string, unknown>, src: Record<string, unknown>): void {
  for (const k of Object.keys(target)) if (!(k in src)) delete target[k];
  for (const k of Object.keys(src)) {
    const a = target[k], b = src[k];
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) restore(a as Record<string, unknown>, b as Record<string, unknown>);
    else if (JSON.stringify(a) !== JSON.stringify(b)) target[k] = JSON.parse(JSON.stringify(b));
  }
}

afterEach(() => {
  if (JSON.stringify(CLASSIC) !== snap) restore(CLASSIC as unknown as Record<string, unknown>, pristine as Record<string, unknown>);
});
