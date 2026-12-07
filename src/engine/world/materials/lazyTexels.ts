import * as THREE from 'three';

/**
 * A DataTexture whose texel array is built the first time three reads it (the upload), not at construction. A scene that never draws (the headless perf
 * scene, a tier that skips the layer, a tab that boots hidden) then never holds the array, and the usual `onUpdate` release drops it once the GPU has it.
 * `image.data` is an accessor: reading builds and caches, assigning (the release writes `null`) replaces. Pass the same format arguments as `DataTexture`.
 */
export function lazyDataTexture(width: number, height: number, build: () => Uint8Array, format: THREE.PixelFormat = THREE.RGBAFormat): THREE.DataTexture {
  const tex = new THREE.DataTexture(null as unknown as Uint8Array, width, height, format);
  let cur: Uint8Array | null | undefined;
  Object.defineProperty(tex.image, 'data', {
    configurable: true, enumerable: true,
    get: () => { if (cur === undefined) cur = build(); return cur; },
    set: (v: Uint8Array | null) => { cur = v; },
  });
  return tex;
}
