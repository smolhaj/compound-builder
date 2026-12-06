import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { patchWear } from './weathering';

const defs = (name: string, cls: Parameters<typeof patchWear>[1]) => {
  const m = new THREE.MeshStandardMaterial(); m.name = name; patchWear(m, cls);
  return { defines: m.defines as Record<string, string>, key: m.customProgramCacheKey() };
};

describe('wear shader variants', () => {
  it('board-and-batten weathers per vertical board, not per lap row', () => {
    expect(defs('kit_board_batten', 'wood').defines).toHaveProperty('WEAR_VBOARD');
    expect(defs('kit_timber_lap', 'wood').defines).not.toHaveProperty('WEAR_VBOARD');
  });
  it('standing-seam roofs vary sheet by sheet; siding and steel do not', () => {
    for (const id of ['metal_roof', 'metal_roof_green', 'metal_roof_grey']) expect(defs(`kit_${id}`, 'metal').defines).toHaveProperty('WEAR_PANELS');
    expect(defs('kit_metal_siding', 'metal').defines).not.toHaveProperty('WEAR_PANELS');
  });
  it('each variant compiles its own program', () => {
    const keys = new Set([defs('kit_board_batten', 'wood').key, defs('kit_log_wall', 'wood').key, defs('kit_metal_roof', 'metal').key, defs('kit_steel', 'metal').key]);
    expect(keys.size).toBe(4);
  });
});
