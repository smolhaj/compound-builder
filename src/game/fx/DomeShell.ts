/**
 * Frost and heat bleaching on the dome shells' glazing (docs/design/climate_disasters.md section 6). The shells use their own shared materials
 * (`dome_glass`, `dome_polycarb`, `arcology`), so one write here changes every dome at once and touches no house window or greenhouse. A cold,
 * unheated shell goes milky white and rough; a heated one stays clear; a scorching sun bleaches the glass pale and a little hazy.
 *
 * No new meshes, no new uniforms: each call is a handful of colour, roughness and opacity writes, skipped unless the (quantized) inputs moved.
 * The inputs are plain 0-1 numbers, so the dome plant and the snow model can feed richer values later (sim/climateLook.shellFrostOf is the
 * simple one used now: outside air against inside air).
 */
import * as THREE from 'three';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';

interface Base { color: THREE.Color; rough: number; metal: number; opacity: number }
const IDS: readonly KitMaterialId[] = ['dome_glass', 'dome_polycarb', 'arcology'];
const MILK = new THREE.Color(0xc4d6e4), PALE = new THREE.Color(0xf3ecd3);
/** How far each shell material goes at full frost / full bleach: roughness target, opacity target. */
const FROST = { rough: 0.78, opacity: 0.82 }, BLEACH = { rough: 0.3, opacity: 0.42 };
const _base = new Map<KitMaterialId, Base>();
const _tmp = new THREE.Color();
let _frost = 0, _bleach = 0, _clear = 0;

const q = (x: number): number => Math.round(Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0)) * 64) / 64;

function baseOf(id: KitMaterialId): Base {
  let b = _base.get(id);
  if (!b) { const m = kitMaterial(id); b = { color: m.color.clone(), rough: m.roughness, metal: m.metalness, opacity: m.opacity }; _base.set(id, b); }
  return b;
}

/**
 * The inside surface of a double-sided shell (polycarbonate, the arcology's armor panels) stays CLEAR: frost and bleach are the weather on the OUTER
 * skin, and the inner skin of a heated dome is warm. Front faces (the outer skin) take the writes above; back faces (the inner skin, seen from inside or
 * through the near wall from outside) keep the material's base color, opacity, roughness and metalness. Patched once per material; nothing per frame.
 * (`dome_glass` is front-side only: its inner skin is not drawn at all, so it is clear already.)
 */
export const INNER_CLEAR_FRAG = {
  color: '#include <color_fragment>\nif ( !gl_FrontFacing ) diffuseColor = vec4( uShellIn.rgb, uShellIn.a );',
  rough: '#include <roughnessmap_fragment>\nif ( !gl_FrontFacing ) roughnessFactor = uShellInR.x;',
  metal: '#include <metalnessmap_fragment>\nif ( !gl_FrontFacing ) metalnessFactor = uShellInR.y;',
} as const;
const _patched = new Set<KitMaterialId>();
const _innerVec = new Map<KitMaterialId, THREE.Vector4>();
function keepInnerClear(id: KitMaterialId): void {
  if (_patched.has(id)) return;
  const m = kitMaterial(id);
  if (m.side !== THREE.DoubleSide) return;
  _patched.add(id);
  const b = baseOf(id);
  const inner = new THREE.Vector4(b.color.r, b.color.g, b.color.b, b.opacity);
  _innerVec.set(id, inner);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShellIn = { value: inner };
    sh.uniforms.uShellInR = { value: new THREE.Vector2(b.rough, b.metal) };
    sh.fragmentShader = 'uniform vec4 uShellIn;\nuniform vec2 uShellInR;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', INNER_CLEAR_FRAG.color)
      .replace('#include <roughnessmap_fragment>', INNER_CLEAR_FRAG.rough)
      .replace('#include <metalnessmap_fragment>', INNER_CLEAR_FRAG.metal);
  };
  m.customProgramCacheKey = () => 'shell-inner-clear';
  m.needsUpdate = true;
}

/** Set the shell look: `clear` 0-1 thins the glass so a ruined world outside shows through; `frost` 0 (clear) to 1 (milky), `bleach` 0 to 1 (pale, hazy). Cheap; call every frame. */
export function setShellClimate(frost: number, bleach: number, clear = 0): void {
  const f = q(frost), b = q(bleach), c = q(clear);
  for (const id of IDS) keepInnerClear(id);
  if (f === _frost && b === _bleach && c === _clear) return;
  _frost = f; _bleach = b; _clear = c;
  for (const id of IDS) {
    const m = kitMaterial(id), base = baseOf(id);
    _tmp.copy(base.color).lerp(PALE, 0.7 * b).lerp(MILK, f);
    m.color.copy(_tmp);
    const iv = _innerVec.get(id);
    if (iv) iv.w = base.opacity * (1 - 0.6 * c);
    m.roughness = base.rough + (BLEACH.rough - base.rough) * b * (1 - f) + (FROST.rough - base.rough) * f;
    m.metalness = base.metal * (1 - 0.8 * f);
    m.opacity = (base.opacity + (BLEACH.opacity - base.opacity) * b * (1 - f) + (FROST.opacity - base.opacity) * f) * (1 - 0.6 * c);   // (`clear`: the ruined world outside, seen through thinner glass)
  }
}

/** The values last written (tests and QA). */
export function shellClimateNow(): { frost: number; bleach: number } { return { frost: _frost, bleach: _bleach }; }
