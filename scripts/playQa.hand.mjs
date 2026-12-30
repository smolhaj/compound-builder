/**
 * Play by hand: the page stays open and takes one step at a time, so that a frame can be opened before the next click.
 * Write a step (the body of an async function with the harness in scope) to <outDir>/cmd/<n>.js; what it returns goes to <outDir>/cmd/<n>.out.
 *   BUDGET=840 flock /tmp/cb.lock timeout 900 node scripts/playQa.mjs hand <outDir> [port]
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export async function play(A) {
  const dir = `${A.out}/cmd`, T0 = Date.now(), keep = {};
  mkdirSync(dir, { recursive: true });
  for (let n = Number(process.env.FROM ?? 1); (Date.now() - T0) / 1000 < Number(process.env.BUDGET ?? 840); ) {
    const f = `${dir}/${n}.js`;
    if (!existsSync(f)) { await new Promise(r => setTimeout(r, 100)); continue; }
    let out;
    try { out = await new Function('A', 'keep', `const { page, st, shot, note, wizard, stake, handleGate, run, click, frameCamp } = A; return (async () => { ${readFileSync(f, 'utf8')} })()`)(A, keep); }
    catch (e) { out = 'ERR ' + String(e.stack ?? e).slice(0, 900); }
    writeFileSync(`${dir}/${n}.tmp`, typeof out === 'string' ? out : JSON.stringify(out, null, 1) ?? ''); renameSync(`${dir}/${n}.tmp`, `${dir}/${n}.out`);
    n++;
    if (keep.quit) return;
  }
}
