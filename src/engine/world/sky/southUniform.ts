/**
 * Which way south is in the scene, for shaders that treat sunny and shaded faces differently (sun fade, moss, the snow line and the cool shade on snow). A place is laid out with
 * its road on the frame's +x whatever side of the compass that is (sim/compass.ts), so +z is south only where the road runs along the east line. `WorldScene.setCompass` writes it.
 * The value is a plain object on purpose: three clones vector uniforms but keeps a plain {x, y} by reference, so every material reads the live one.
 */
export const SOUTH = { value: { x: 0, y: 1 } };

/** Quarter turns from the frame's axes to the compass: 0 = +z is south. */
export function setSouth(quarterTurns: number): void {
  const q = quarterTurns & 3;
  SOUTH.value.x = [0, 1, 0, -1][q]; SOUTH.value.y = [1, 0, -1, 0][q];
}

/** GLSL: how far a scene direction leans north (1 = due north) and west (1 = due west). Guarded: the weather patch puts it in every lit material, and some patch it in themselves. */
export const SOUTH_PARS = /* glsl */`
#ifndef SOUTH_PARS
#define SOUTH_PARS
uniform vec2 uSouth;
float northOf( vec3 n ) { return - dot( n.xz, uSouth ); }
float westOf( vec3 n ) { return n.z * uSouth.x - n.x * uSouth.y; }
#endif
`;
