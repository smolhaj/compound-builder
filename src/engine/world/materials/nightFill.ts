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

/** The floor's linear RGB at `scale`, rounded to the five decimals the baked GLSL used (so a uniform draws what the literal did). */
export function nightFillRgb(scale = 1): THREE.Vector3 {
  const f = (n: number) => Number((n * scale).toFixed(5));
  return new THREE.Vector3(f(NIGHT_FILL[0]), f(NIGHT_FILL[1]), f(NIGHT_FILL[2]));
}

/** As `nightFillGlsl` but the floor is the `uNightFill` vec3 uniform, so every scale shares one program (the scale used to sit in the cache key: one program per scale). */
const NIGHT_FILL_UNIFORM_GLSL = 'totalEmissiveRadiance += uNightFill * (0.55 + 3.0 * min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.12)) * smoothstep(0.3, 0.85, uVegNight);';

/** Give a standard material the floor (it reads the shared night weight `night`, 0 by day, written once a frame by WorldScene). */
export function addNightFill(mat: THREE.MeshStandardMaterial, night: { value: number }, scale = 1, tint?: readonly [number, number, number]): THREE.MeshStandardMaterial {
  const prev = mat.onBeforeCompile;
  const rgb = nightFillRgb(scale);
  if (tint) rgb.multiply(new THREE.Vector3(tint[0], tint[1], tint[2]));   // (a warm floor for dirt and gravel: the cool one printed a gravel drive slate blue)
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms['uVegNight'] = night;
    shader.uniforms['uNightFill'] = { value: rgb };
    shader.fragmentShader = 'uniform float uVegNight;\nuniform vec3 uNightFill;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${NIGHT_FILL_UNIFORM_GLSL}`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${key()}-nfu`;
  return mat;
}

/** The unbuilt drive's two-track (a thin dark-brown ribbon, albedo about 0.05) takes a multiple of the floor so it reads as a dark-brown track at night, not a black line. */
export const TRACK_NIGHT_FILL = 4;
/** Warm multipliers (r, g, b) on the floor for ground surfaces made of dirt and gravel; the track's is stronger (it is darker). */
export const ROAD_NIGHT_TINT: readonly [number, number, number] = [1.7, 1.05, 0.55];
export const TRACK_NIGHT_TINT: readonly [number, number, number] = [2.2, 1.1, 0.4];
/** Road surfaces (gravel, caliche, asphalt, dirt): the floor at about the vegetation's own strength (3 times it printed a gravel drive pale blue), so a drive reads as a dark road under the moon, not a black cut. */
export const ROAD_NIGHT_FILL = 0.8;
