/**
 * Timeout for the few tests that are long by design (a seed sweep, a year of days, a whole audit world). The default stays 30 s
 * (vite.config.ts) so an ordinary test that hangs still fails fast; a long one says so explicitly and gets room for a loaded
 * machine (the shared box and CI runners run several times slower than a quiet one): `it('...', { timeout: LONG_TEST_MS }, () => { ... })`.
 */
export const LONG_TEST_MS = 180_000;
