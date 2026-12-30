/** The GLSL the ground cover's cards and the blades at a walker's feet share (GroundCover.ts, NearGrass.ts). */
import { FIRE_DECL } from '../season/fireMask';
import { DOME_DECL, seaLocalGlsl, seaLocalize } from '../season/domeMask';

export const SEA_DECL = /* glsl */`
uniform vec4 uSeaA;
uniform vec4 uSeaB;
uniform vec4 uSeaC;
uniform vec4 uSeaD;
uniform vec4 uRuinG;
${DOME_DECL}
${FIRE_DECL}
`;

/** `gcG`: the color of a blade of grass, from the terrain's own live grass colors through the season (needs `aRand`, `gcDor`, and `seDk` from the dome mask). */
export const GRASS_TONE = /* glsl */`// color: the terrain's own grass colors through the season
float gcKk = clamp(dot(uGcGrass, vec3(0.2126, 0.7152, 0.0722)) / 0.09, 0.6, 1.5);
vec3 gcG = uGcGrass * (0.82 + 0.4 * aRand);
gcG = mix(gcG, uGcDry * (0.85 + 0.25 * aRand), clamp(uGcTerrDry * 0.55 * (0.3 + aRand), 0.0, 0.9));
gcG = mix(gcG, gcG * vec3(0.92, 1.16, 0.6), uSeaA.z * 0.6);
gcG = mix(gcG, vec3(0.30, 0.22, 0.095) * gcKk * (0.85 + 0.3 * aRand), uSeaB.z * (0.4 + 0.6 * aRand) * 0.9);
gcG = mix(gcG, uGcFlush.rgb * (0.85 + 0.3 * aRand), uGcFlush.w * ( 1.0 - seDk ));
gcG = mix(gcG, uGcStraw.rgb * (0.95 + 0.45 * aRand), uGcStraw.w * ( 1.0 - seDk ));   // (the blades cure with the meadow they stand on)
gcG = mix(gcG, vec3(0.22, 0.19, 0.115) * gcKk * (0.93 + 0.14 * aRand), gcDor * 0.9);
`;

/** The cover inside a climate-controlled dome follows the dome's own season (domeMask.ts): local season copies after the instance's base point. */
export function inDomeSeason(src: string): string {
  const k = src.indexOf('\n', src.indexOf('vec4 gcBase')) + 1;
  return src.slice(0, k) + seaLocalGlsl('gcBase.xyz') + seaLocalize(src.slice(k));
}

