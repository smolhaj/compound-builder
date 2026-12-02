/**
 * Shattered windows: the glass of a house with an open glass repair (sim/improvements.ts `crackGlass`, set by a raid in sim/raidDamage.ts) is swapped for one
 * shared material that draws a web of cracks (a Voronoi of shards in the plane of the wall, in the wall's own coordinates, so every window of every house
 * gets its own pattern) with a share of the shards gone and the dark room showing through. It is a material swap on the building's existing glass mesh:
 * no new mesh and no new draw call. Mended, the original comes back. Procedural, no textures.
 */
import * as THREE from 'three';

const VERT_PARS = /* glsl */`varying vec3 vBgP;\nvarying vec3 vBgN;\n`;
const VERT = /* glsl */`vBgP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvBgN = normalize( mat3( modelMatrix ) * objectNormal );\n`;
const FRAG_PARS = /* glsl */`
varying vec3 vBgP;
varying vec3 vBgN;
vec2 bgHash( vec2 p ) { p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ); return fract( sin( p ) * 43758.5453 ); }
`;
const FRAG = /* glsl */`
{
  vec2 q = vec2( abs( vBgN.x ) > abs( vBgN.z ) ? vBgP.z : vBgP.x, vBgP.y ) * 34.0;
  vec2 g = floor( q ), f = fract( q );
  float d1 = 8.0, d2 = 8.0; vec2 id = g;
  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {
    vec2 o = vec2( float( i ), float( j ) ), h = bgHash( g + o ), d = o + h - f;
    float dd = dot( d, d );
    if ( dd < d1 ) { d2 = d1; d1 = dd; id = g + o; } else if ( dd < d2 ) d2 = dd;
  }
  float crack = 1.0 - smoothstep( 0.0, 0.1, sqrt( d2 ) - sqrt( d1 ) );
  float gone = step( 0.58, bgHash( id + 7.7 ).x );
  float pane = floor( q.x / 9.0 ) * 3.0 + floor( q.y / 9.0 );
  gone = max( gone, step( 0.8, bgHash( vec2( pane, 2.0 ) ).x ) * step( 0.2, bgHash( id ).y ) );   // some panes are out nearly whole
  diffuseColor.rgb = mix( vec3( 0.05, 0.065, 0.075 ), vec3( 0.86, 0.92, 0.95 ), crack * 0.8 );
  diffuseColor.a = gone > 0.5 ? crack * 0.55 : mix( 0.5, 0.95, crack );
}
`;

let _mat: THREE.MeshStandardMaterial | null = null;
export function brokenGlassMaterial(): THREE.MeshStandardMaterial {
  if (_mat) return _mat;
  const m = new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.25, metalness: 0.1, transparent: true, depthWrite: false });
  m.name = 'kit_broken_glass';
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`).replace('#include <map_fragment>', `#include <map_fragment>\n${FRAG}`);
  };
  _mat = m;
  return m;
}

/** Swap the glass meshes of a building group to the shattered material, or back. Idempotent. */
export function setGlassBroken(group: THREE.Object3D, broken: boolean, isGlass: (m: THREE.Mesh) => boolean): void {
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !isGlass(m)) continue;
    const u = m.userData as { intactMat?: THREE.Material; baseMat?: THREE.Material };
    if (broken) {
      // (HomesteadWorld's view pass sets `material` from `userData.baseMat` every sync, so the swap goes there)
      if (!u.intactMat) u.intactMat = u.baseMat ?? (m.material as THREE.Material);
      u.baseMat = brokenGlassMaterial(); m.material = u.baseMat;
    } else if (u.intactMat) { u.baseMat = u.intactMat; m.material = u.intactMat; delete u.intactMat; }
  }
}

export function disposeBrokenGlass(): void { _mat?.dispose(); _mat = null; }
