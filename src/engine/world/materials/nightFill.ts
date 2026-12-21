/**
 * nightFill.ts — the cool moon-fill floor that keeps dark things at night separable from black.
 *
 * A moonless night is lit by a thin sky fill and the grade's Purkinje shift, and anything with a dark albedo that the moon does not reach (shaded crowns,
 * trunks, the face of a retaining wall in the lee of the moon) printed pure black, so a forest or a pad's cut read as a hole. This is a faint flat
 * emissive of cool sky-bounce, scaled by the surface's own albedo so a crown still sits above a trunk. It is not a light: no pass, no shadow, no draw call.
 * Zero by day (it follows the shared night weight).
 */
import * as THREE from 'three';

/** Linear RGB of the floor at full night on an albedo of about 0.1 (the vegetation's own value; walls use a multiple). */
export const NIGHT_FILL: readonly [number, number, number] = [0.0046, 0.0080, 0.0158];

/** GLSL added after `#include <emissivemap_fragment>`: needs `uniform float uVegNight;` and `diffuseColor` in scope. `scale` multiplies the floor. */
export function nightFillGlsl(scale = 1): string {
  const f = (n: number) => (n * scale).toFixed(5);
  return `totalEmissiveRadiance += vec3(${f(NIGHT_FILL[0])}, ${f(NIGHT_FILL[1])}, ${f(NIGHT_FILL[2])}) * (0.55 + 3.0 * min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.12)) * smoothstep(0.3, 0.85, uVegNight);`;
}

/** Give a standard material the floor (it reads the shared night weight `night`, 0 by day, written once a frame by WorldScene). */
export function addNightFill(mat: THREE.MeshStandardMaterial, night: { value: number }, scale = 1): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms['uVegNight'] = night;
    shader.fragmentShader = 'uniform float uVegNight;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${nightFillGlsl(scale)}`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}-nf${scale}`;
  return mat;
}
