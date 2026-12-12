import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
import { it } from 'vitest';
import { buildFigure } from './figureGeometry';
import { P } from './figureDims';
it('stats', () => {
  const names = Object.fromEntries(Object.entries(P).map(([k, v]) => [v, k]));
  for (const lod of ['near', 'mid', 'far'] as const) {
    const b = buildFigure(lod);
    require('fs').appendFileSync('/tmp/claude-0/people3/stats.txt', [lod, b.triangles, b.byPart.map((t, i) => t ? `${names[i]}:${t}` : '').filter(Boolean).join(' ')].join(' ') + '\n');
  }
});
