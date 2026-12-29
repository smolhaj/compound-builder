/**
 * FL2: the flood (docs/FELT_LAYER.md 5.2): ONE low-resolution plane over the parcel, drawn only while there is water. The plane is flat in the
 * mesh and shaped in the shader: a half-float texture holds, per ground sample, the ground's height above the creek's water at that x and the
 * creek's water height; the vertex shader lifts the surface to creek + level and the fragment shader discards every texel the ground stands
 * above the level at (so the water stops at the bank and shows the lowland under it, no mesh rebuild). `uLevel` animates toward the sim's level.
 * On Low the plane is a flat translucent color (no shore softening).
 *
 * Look (gfx-disaster-1): turbid brown water with moving ripples in the normal, a sky-colored fresnel sheen so it reads at a grazing eye-level angle,
 * a foam line with a few streaks along the bank, and a few drifting logs (`FloodDebris`, one instanced draw) carried downstream on the current.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const RES = 128;

/** Pure: where drifting log `i` of `n` is at time `t` (seconds): a fraction along the creek (0..1, wraps), a lateral offset in -1..1 of the flooded band, a yaw and a bob. */
export function debrisAt(i: number, n: number, t: number, speed = 0.018): { along: number; lateral: number; yaw: number; bob: number } {
  const h = (k: number): number => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const along = ((i + 0.5) / n + h(1) * 0.3 + t * speed * (0.7 + 0.6 * h(2))) % 1;
  return { along, lateral: (h(3) - 0.5) * 2, yaw: (h(4) - 0.5) * 1.3 + 0.2 * Math.sin(t * 0.4 + i), bob: 0.012 * Math.sin(t * 1.7 + i * 2.1) };
}

const N_LOGS = 30;

export interface FloodHost { size: number; groundAt(x: number, z: number): number; creekWaterY(x: number, z: number): number; creekPt(u: number, lat?: number): [number, number]; /** Distance to a creek that may have lower dry land beyond its bank (the flood then thins with the distance); absent: the land falls with the water. */ creekFar?(x: number, z: number): number }

export class FloodPlane {
  readonly mesh: THREE.Mesh;
  private readonly _u = { uRise: { value: null as THREE.DataTexture | null }, uLevel: { value: 0 }, uSize: { value: 67 }, uTime: { value: 0 }, uSoft: { value: 1 }, uSky: { value: new THREE.Color(0.6, 0.65, 0.75) } };
  private _built = '';
  private _target = 0;
  private _host: FloodHost | null = null;
  private readonly _scene: THREE.Scene;
  private _logs: THREE.InstancedMesh | null = null;
  constructor(scene: THREE.Scene) {
    this._scene = scene;
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b5a3c, transparent: true, opacity: 0.94, roughness: 0.16, metalness: 0, depthWrite: false, envMapIntensity: 0.6 });   // (roughness under 0.18 is how the global weather patch (WeatherRenderer wxPorous) knows water: above it the flood took the wet-ground sheen and puddle boost, and read pale beige)
    const u = this._u;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRise; uniform float uLevel; uniform float uSize; uniform float uTime; varying vec2 vFl; varying vec2 vWxz;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFl = position.xz / uSize; vWxz = position.xz;
          float cy = texture2D(uRise, vFl).g;
          transformed.y = cy + uLevel + 0.004 * sin(uTime * 1.3 + position.x * 0.9 + position.z * 0.7);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRise; uniform float uLevel; uniform float uSize; uniform float uTime; uniform float uSoft; uniform vec3 uSky; varying vec2 vFl; varying vec2 vWxz; float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y); }\nfloat fRise = 0.0; float fDepth = 0.0; float fShore = 1.0;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rise = texture2D(uRise, vFl).r;
          // how far the bank is (u), from the depth and the ground's own fall: the edge look keeps one width on a flat field and on a steep bank (by depth alone a flat field was all edge: a pale, still sheet that read as sand)
          vec2 rt = vec2(1.0 / 128.0, 0.0);
          float fall = length(vec2(texture2D(uRise, vFl + rt.xy).r - texture2D(uRise, vFl - rt.xy).r, texture2D(uRise, vFl + rt.yx).r - texture2D(uRise, vFl - rt.yx).r)) * 128.0 / (2.0 * uSize);
          float shoreD = (uLevel - rise) / max(fall, 0.004);
          if (rise > uLevel || uLevel < 0.004) discard;
          float depth = uLevel - rise; fDepth = depth;
          diffuseColor.rgb = mix(vec3(0.29, 0.18, 0.075), vec3(0.235, 0.135, 0.052), clamp(depth * 14.0, 0.0, 1.0)) * mix(1.0, 0.72, smoothstep(0.02, 0.3, depth)) * (0.92 + 0.08 * sin(uTime * 0.7 + vFl.x * 61.0 + vFl.y * 47.0)) * 0.66;
          // foam: a bright, broken line where the water meets the bank, and streaks that ride the current a little way out
          float fn = fNoise(vWxz * 9.0 + vec2(uTime * 0.5, 0.0)) * 0.6 + fNoise(vWxz * 23.0 - vec2(uTime * 0.8, uTime * 0.2)) * 0.4;
          float foam = smoothstep(0.22, 0.05, shoreD) * smoothstep(0.3, 0.62, fn + 0.1) + smoothstep(0.62, 0.86, fNoise(vWxz * vec2(4.0, 14.0) + vec2(uTime * 0.7, 0.0))) * 0.3 * smoothstep(0.0, 0.2, depth);
          foam = clamp(foam, 0.0, 1.0) * uSoft;
          diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(0.7, 0.1, shoreD) * uSoft);   // (the wet dark line where the water works at the bank)
          fShore = smoothstep(0.1, 0.9, shoreD);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.44, 0.30), foam * 0.7);   // (a tan, silty foam: the old near-white one painted the whole shallow rim pale grey)
          diffuseColor.a = mix(diffuseColor.a, 1.0, foam);
          diffuseColor.a *= mix(1.0, mix(0.78, 1.0, smoothstep(0.0, 0.05, depth)), uSoft);   // (shallows keep most of their body: through a see-through rim the pale wet ground read as grey water)`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            // ripples: two crossing scales of noise tilt the normal in view space, so the sheen breaks up into moving glints
            vec2 rp = vWxz * 7.0; float e = 0.35;
            vec2 g = vec2(fNoise(rp + vec2(e, 0.0) + uTime * vec2(0.6, 0.2)) - fNoise(rp - vec2(e, 0.0) + uTime * vec2(0.6, 0.2)), fNoise(rp + vec2(0.0, e) + uTime * vec2(0.6, 0.2)) - fNoise(rp - vec2(0.0, e) + uTime * vec2(0.6, 0.2)));
            vec2 rp2 = vWxz * 19.0; g += 0.5 * vec2(fNoise(rp2 + vec2(e, 0.0) - uTime * vec2(0.9, 0.3)) - fNoise(rp2 - vec2(e, 0.0) - uTime * vec2(0.9, 0.3)), fNoise(rp2 + vec2(0.0, e) - uTime * vec2(0.9, 0.3)) - fNoise(rp2 - vec2(0.0, e) - uTime * vec2(0.9, 0.3)));
            vec3 upv = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), tx = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz), tz = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
            normal = normalize(upv + (tx * g.x + tz * g.y) * 0.4 * uSoft);
          }`)
        // (the scene IBL mirrors the pale rain sky at a grazing angle with full strength; material.envMapIntensity does not scale the scene environment, so the flood takes the reflection down in the shader and the silt's brown shows; the sun's glint goes down with it: hard white sparks on a rain-gray day)
        .replace('#include <lights_fragment_end>', 'radiance *= mix(1.0, 0.3, uSoft);\n#include <lights_fragment_end>\nreflectedLight.directSpecular *= mix(1.0, 0.3, uSoft);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            // One even sheet that mirrors what stands beyond it: a ray that meets the water at a low angle leaves it at the same angle, so far off it shows the tree line (dark, ragged, a little
            // green) and nearer the bank the open cloud. The ripples only tilt that ray a little. (Patches of sheen on brown read as wet mud, one flat brown as sand.) The mirror never takes
            // more than about half, so the silt still colors the water; it fades at the wet edge.
            vec3 vd = normalize(vViewPosition), upw = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            float el = clamp(dot(vd, upw), 0.0, 1.0), rip = dot(normal - upw, vd);
            float mir = clamp(0.03 + 0.97 * pow(1.0 - el, 4.0), 0.0, 1.0) * 0.52 * uSoft * fShore;
            vec3 wd = normalize(cameraPosition - vec3(vWxz.x, cameraPosition.y, vWxz.y));
            float az = atan(wd.z, wd.x);
            float crowns = 0.05 + 0.05 * fNoise(vec2(az * 14.0, 1.0)) + 0.03 * fNoise(vec2(az * 47.0, 5.0));
            float trees = smoothstep(crowns + 0.05, crowns - 0.02, el + rip * 0.12) * 0.62;
            vec3 seen = mix(uSky * vec3(0.92, 0.95, 0.98), uSky * vec3(0.13, 0.17, 0.12), trees);
            totalEmissiveRadiance += seen * mir;
            diffuseColor.rgb *= 1.0 - mir;
            // (the deep channel too: at a third of the shallows' glow the gray sky won over it and the flood read slate; the glow is daylight in the silt, so it follows the sky down at night)
            float skyLum = clamp(dot(uSky, vec3(0.2126, 0.7152, 0.0722)) * 2.4, 0.08, 1.0);
            totalEmissiveRadiance += mix(vec3(0.08, 0.043, 0.013), vec3(0.066, 0.034, 0.009), smoothstep(0.0, 0.3, fDepth)) * mix(0.55, 1.0, fShore) * uSoft * skyLum * (1.0 - mir);
          }`);
    };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), mat);
    this.mesh.name = 'felt_flood'; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 3; this.mesh.userData = { type: 'feltFlood', noSSAO: true };
    scene.add(this.mesh);
  }
  get level(): number { return this._u.uLevel.value; }
  get logsVisible(): boolean { return !!this._logs?.visible; }
  private _build(h: FloodHost, key: string): void {
    this._built = key;
    const data = new Uint16Array(RES * RES * 2), toH = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = (i + 0.5) / RES * h.size, z = (j + 0.5) / RES * h.size, cy = h.creekWaterY(x, z);
      data[(j * RES + i) * 2] = toH(h.creekFar ? Math.max(h.groundAt(x, z) - cy, 0.12 * (h.creekFar(x, z) - 8)) : h.groundAt(x, z) - cy); data[(j * RES + i) * 2 + 1] = toH(cy);
    }
    const t = new THREE.DataTexture(data, RES, RES, THREE.RGFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    this._u.uRise.value?.dispose(); this._u.uRise.value = t; this._u.uSize.value = h.size;
    const seg = 48;
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.PlaneGeometry(h.size, h.size, seg, seg).rotateX(-Math.PI / 2).translate(h.size / 2, 0, h.size / 2);
  }
  /** Set the water's height over the creek in feet-as-units (0 = none). `now` jumps there instead of rising (a loaded save, a QA jump). */
  set(units: number, host: FloodHost, o: { flat?: boolean; now?: boolean } = {}): void {
    this._target = Math.max(0, units); this._host = host;
    this._u.uSoft.value = o.flat ? 0 : 1;
    if (this._target > 0.004 && this._built !== `${host.size}`) this._build(host, `${host.size}`);
    if (o.now) this._u.uLevel.value = this._target;
  }
  frame(dt: number): void {
    const u = this._u; u.uTime.value += dt;
    const d = this._target - u.uLevel.value;
    // the wave rises about a unit (20 ft) in 12 s of view time, and drains more slowly
    u.uLevel.value += Math.sign(d) * Math.min(Math.abs(d), dt * (d > 0 ? 0.09 : 0.03));
    this.mesh.visible = u.uLevel.value > 0.004 && !!u.uRise.value;
    this._frameLogs();
  }
  /** Drifting wreckage (logs, boards, snags): thirty pieces on the current, hidden where the ground stands above the water. One instanced draw, built on the first flood. */
  private _frameLogs(): void {
    const h = this._host, lvl = this._u.uLevel.value;
    if (!h || lvl < 0.05 || !this.mesh.visible) { if (this._logs) this._logs.visible = false; return; }
    if (!this._logs) {
      // a piece of wreckage: a log with a board and a snag of branches lashed across it (merged into one geometry, so thirty of them are still one instanced draw);
      // each instance gets its own scale, turn and a bark / board / wet-wood color
      const log = new THREE.CylinderGeometry(0.05, 0.065, 1, 6).rotateZ(Math.PI / 2);
      const board = new THREE.BoxGeometry(0.62, 0.02, 0.12).rotateY(0.3).translate(0.1, 0.012, 0.075);
      const snag = [0.5, -0.4, 1.2].map((a, k) => new THREE.CylinderGeometry(0.006, 0.012, 0.42, 4).rotateZ(Math.PI / 2 - 0.5 + k * 0.5).rotateY(a).translate(-0.25 + k * 0.22, 0.03 + k * 0.012, -0.05));
      const g = mergeGeometries([log, board, ...snag].map(x => x.index ? x.toNonIndexed() : x), false)!;
      for (const x of [log, board, ...snag]) x.dispose();
      const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), N_LOGS);
      const wood = [0x4d3b27, 0x6a5538, 0x3a2d1d, 0x7b6a4c, 0x55452f];
      for (let i = 0; i < N_LOGS; i++) m.setColorAt(i, new THREE.Color(wood[i % wood.length]));
      m.name = 'felt_flood_logs'; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.userData = { type: 'feltFloodLogs', noSSAO: true };
      this._scene.add(m); this._logs = m;
    }
    const L = this._logs, t = this._u.uTime.value, M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < N_LOGS; i++) {
      const d = debrisAt(i, N_LOGS, t), [x, z] = h.creekPt(d.along * h.size, d.lateral * Math.min(7, 0.8 + lvl * 9)), cy = h.creekWaterY(x, z);
      // the band the flood fills across the creek: wider as the water climbs (a unit of level reaches several units out on a flat bank)
      const rise = h.groundAt(x, z) - cy, wet = rise < lvl - 0.03;
      const len = 0.5 + 0.9 * ((i * 37) % 11) / 11;
      p.set(x, cy + lvl + d.bob, z); e.set(0.08 * Math.sin(t * 0.9 + i), d.yaw, 0.1 * Math.sin(t * 1.3 + i * 1.7)); q.setFromEuler(e); sc.set(wet ? len : 0.0001, 1, 1);
      L.setMatrixAt(i, M.compose(p, q, sc));
    }
    L.instanceMatrix.needsUpdate = true; L.visible = true;
  }
  /** Sky color the surface mirrors (the scene fog color, set by the frame loop). */
  setSky(c: THREE.Color): void { this._u.uSky.value.copy(c); }
  dispose(): void { if (this._logs) { this._logs.geometry.dispose(); (this._logs.material as THREE.Material).dispose(); this._logs.removeFromParent(); } this.mesh.geometry.dispose(); this._u.uRise.value?.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
