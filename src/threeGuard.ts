/**
 * Vitest setup (vite.config.ts `test.setupFiles`): three reports a failed `mergeGeometries` only with `console.error` and returns null, so a builder
 * that mixes an indexed and a non-indexed part (or parts with different attributes) silently ships unmerged or empty geometry and spams the
 * player's console. Turn that report into a thrown error so every existing test that builds a mesh set is a console-hygiene guard.
 */
const real = console.error.bind(console);
console.error = (...a: unknown[]) => {
  const m = String(a[0] ?? '');
  if (m.startsWith('THREE.BufferGeometryUtils')) throw new Error(m + '\n' + (new Error().stack ?? '').split('\n').slice(2, 8).join('\n'));
  real(...a);
};
