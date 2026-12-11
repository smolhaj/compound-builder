import * as THREE from 'three';

/**
 * A DataTexture whose texel array is built the first time three reads it (the upload), not at construction. A scene that never draws (the headless perf
 * scene, a tier that skips the layer, a tab that boots hidden) then never holds the array, and the usual `onUpdate` release drops it once the GPU has it.
 * `image.data` is an accessor: reading builds and caches, assigning replaces; assigning `null` (the release) forgets the array, and the NEXT read builds it
 * again and re-arms the release. That matters when the same texture is uploaded twice: a new game rebuilds the canvas and the GL context, and a texture kept
 * in a module cache (the grass detail, the lawn) is uploaded again to it; with the array gone for good that upload read `null` and logged
 * `INVALID_VALUE: texSubImage2D: no pixels` on the first frame of every new game. Pass the same format arguments as `DataTexture`.
 */
export function lazyDataTexture(width: number, height: number, build: () => Uint8Array, format: THREE.PixelFormat = THREE.RGBAFormat): THREE.DataTexture {
  const tex = new THREE.DataTexture(null as unknown as Uint8Array, width, height, format);
  let cur: Uint8Array | undefined;
  const release = (): void => { cur = undefined; tex.onUpdate = null; };
  Object.defineProperty(tex.image, 'data', {
    configurable: true, enumerable: true,
    get: () => { if (cur === undefined) { cur = build(); tex.onUpdate = release; } return cur; },   // (re-armed: the rebuilt array is dropped after its upload too)
    set: (v: Uint8Array | null) => { cur = v ?? undefined; },
  });
  return tex;
}
