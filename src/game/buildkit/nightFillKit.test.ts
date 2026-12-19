import { describe, expect, it } from 'vitest';
import { NIGHT_FILL_SCALE, kitMaterial, type KitMaterialId } from './materials';

describe('the kit materials that take the night moon fill', () => {
  const ids = Object.keys(NIGHT_FILL_SCALE) as KitMaterialId[];
  it('leaves out every glow, lamp, glass, pale-paint and snow material (they must never out-glow the ground)', () => {
    for (const id of ids) expect(id, id).not.toMatch(/^(glow|spill|lamp|glass|dome_glass|bulb|led_|screens|snow|trim$|lap_white|plaster|vinyl|stucco|enamel|linen|whitewash|hearth|arcology|polycarb|string)/);
  });
  it('keeps every scale small enough that the floor stays well under a lit surface', () => {
    for (const id of ids) { const s = NIGHT_FILL_SCALE[id] ?? 0; expect(s, id).toBeGreaterThan(0); expect(s, id).toBeLessThanOrEqual(2.5); }
  });
  it('compiles the floor into the material (a patched shader and its own program key)', () => {
    for (const id of ['frame', 'wood_dark', 'iron'] as const) {
      const m = kitMaterial(id), sh = { uniforms: {} as Record<string, unknown>, vertexShader: '', fragmentShader: '#include <emissivemap_fragment>' };
      m.onBeforeCompile(sh as never, undefined as never);
      expect(sh.fragmentShader, id).toContain('uVegNight');
      expect(m.customProgramCacheKey(), id).toContain('-nf');
    }
  });
});
