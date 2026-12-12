import { it } from 'vitest';
import { buildFigure } from './engine/world/people/figureGeometry';
import { P } from './engine/world/people/figureDims';
it('census', () => {
  const names = Object.fromEntries(Object.entries(P).map(([k, v]) => [v, k]));
  for (const lod of ['near', 'mid', 'far'] as const) {
    const b = buildFigure(lod);
    process.stderr.write('\n' + [lod, b.triangles].join(' ') + ' ' + b.byPart.map((n, i) => `${names[i]}:${n}`).join(' ') + '\n');
  }
});
