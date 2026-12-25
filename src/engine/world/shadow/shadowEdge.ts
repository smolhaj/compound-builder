/**
 * shadowEdge — the sun's shadows end softly. The shadow frustum is a square fitted round the view (WorldScene.setShadowFocus); past its side nothing is
 * shadowed, so from the air the shade under a wood stopped along a ruler line across the ground ("a hard-edged blue-gray patch"). The shadow now fades
 * out over the last tenth of the square. A string patch on three's PCF `getShadow`: no uniform, pass or draw call.
 */
import * as THREE from 'three';

export const SHADOW_EDGE_FADE = 0.1;
const FROM = 'return mix( 1.0, shadow, shadowIntensity );';
const TO = `vec2 seEdge = min( shadowCoord.xy, 1.0 - shadowCoord.xy );
			return mix( 1.0, shadow, shadowIntensity * smoothstep( 0.0, ${SHADOW_EDGE_FADE.toFixed(2)}, min( seEdge.x, seEdge.y ) ) );`;

/** Install the patch (idempotent; before any material compiles). Returns false when three's chunk no longer has the line it hooks. */
export function installShadowEdgeFade(): boolean {
  const SC = THREE.ShaderChunk as unknown as Record<string, string>, src = SC.shadowmap_pars_fragment;
  if (src.includes('seEdge')) return true;
  // (the PCF branch only: the first getShadow with a sampler2DShadow, up to its own return)
  const at = src.indexOf('float getShadow( sampler2DShadow'), ret = at < 0 ? -1 : src.indexOf(FROM, at);
  if (ret < 0) return false;
  SC.shadowmap_pars_fragment = src.slice(0, ret) + TO + src.slice(ret + FROM.length);
  return true;
}
