import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// V8 keeps a script's source as a one-byte string only when every character is below U+0100; a few hundred box-drawing characters, dashes and
// arrows in the bundle made the whole 6 MB of JS a two-byte string, 12 MB of heap (scripts/perfBudget.json heapMB). Escape them in the build output.
function latin1Output(): Plugin {
  return {
    name: 'latin1-output',
    apply: 'build',
    // generateBundle runs after minification (renderChunk runs before it, and the minifier writes the characters back out)
    generateBundle(_opts, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type !== 'chunk') continue;
        f.code = f.code.replace(/[\u0100-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), latin1Output()],
  build: {
    // three.js and react are stable vendor chunks (cached across deploys); the world, the sim data and the HUD split by import
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 20 },
      { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/, priority: 10 },
    ] } } },
    chunkSizeWarningLimit: 2300,
  },
  test: {
    // the sim tests loop over many seeded raids/years: several sit near the 5 s default and time out on a loaded CI runner
    // (they passed locally and on re-run). A generous default is not a skip: a hung test still fails, just later.
    testTimeout: 30_000,
    // CB_NOISO=1 (scripts/testChunks.sh, with --no-isolate): a worker keeps its modules from file to file, so the shared default site is put back after each test
    setupFiles: ['./src/threeGuard.ts', ...(process.env.CB_NOISO ? ['./src/testIsolation.ts'] : [])],
  },
})
