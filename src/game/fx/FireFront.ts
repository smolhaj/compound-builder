/**
 * FireFront: the wildfire seen across the hills, day and night. A view-layer look (no sim state, no save): a broken line of flame tongues and
 * glowing embers along an arc in the direction the sky's fire glow lies (`collapseLook.az.fire`), drawn as two additive point layers (two draw
 * calls, no lights), unaffected by fog so it reads through the smoke at noon and is the brightest thing in the frame at night.
 * The plan and the intensity curve are pure (FireFront.test.ts); the class only holds the buffers.
 */
import * as THREE from 'three';

export interface FirePoint { x: number; z: number; h: number; size: number; phase: number; heat: number }

/** Bearing in the sky's convention (0 = south, +z; pi = north, -z) to a unit step on the ground. */
export const bearingDir = (az: number): [number, number] => [Math.sin(az), Math.cos(az)];

/** The tongues of the front: an arc of `n` clusters about `az`, `radius` from the camp, each a few flames tall (deterministic from the seed). */
export function fireFrontPlan(seed: number, az: number, cx: number, cz: number, radius = 44, n = 70): FirePoint[] {
  const r = (i: number) => { const v = Math.sin((seed + 3) * 91.7 + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const out: FirePoint[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    const a = az + (f - 0.5) * 1.05 + (r(i) - 0.5) * 0.05;
    const rad = radius * (0.9 + 0.22 * r(i + 40) + 0.12 * Math.sin(f * 6.1 + seed));
    const [dx, dz] = bearingDir(a);
    const body = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, f)));   // the middle of the front burns biggest
    const tongues = 2 + Math.floor(r(i + 80) * 3);
    for (let k = 0; k < tongues; k++) out.push({ x: cx + dx * rad + (r(i * 7 + k) - 0.5) * 2.2, z: cz + dz * rad + (r(i * 5 + k) - 0.5) * 2.2, h: k * 1.1 * body, size: (3.2 - k * 0.7) * (0.6 + 0.6 * body), phase: r(i * 3 + k) * 6.28, heat: 1 - k * 0.22 });
  }
  return out;
}

/**
 * How strong the front is: smoke and a far glow through the warning, the full line on the hit and the days after, then a fading burn scar with
 * a few smoldering lines. `days` = clock days since the hit (negative before it); `warnDays` = how many days before the hit the warning began.
 */
export function fireFrontLevel(days: number, warnDays = 14): number {
  if (days < -warnDays) return 0;
  if (days < 0) return 0.3 + 0.35 * (1 + days / warnDays);
  if (days < 4) return 1;
  return Math.max(0, 1 - (days - 4) / 20) * 0.9;
}

const spriteTex = (): THREE.Texture => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

export class FireFront {
  readonly group = new THREE.Group();
  private readonly tex = spriteTex();
  private readonly glow: THREE.Points;
  private readonly flame: THREE.Points;
  private pts: FirePoint[] = [];
  private key = '';

  constructor() {
    const mk = (size: number, opacity: number) => {
      const g = new THREE.BufferGeometry();
      const m = new THREE.PointsMaterial({ map: this.tex, size, sizeAttenuation: true, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 8; this.group.add(p); return p;
    };
    this.glow = mk(13, 0.6);
    this.flame = mk(5, 1);
    this.group.visible = false;
  }

  /** Lay the front out (only when the seed, bearing or camp change) and light it for this frame. `level` 0..1, `time` seconds, `ground` the terrain height. */
  update(seed: number, az: number, cx: number, cz: number, level: number, time: number, ground: (x: number, z: number) => number): void {
    this.group.visible = level > 0.02;
    if (!this.group.visible) return;
    const key = `${seed}|${az.toFixed(3)}|${Math.round(cx)}|${Math.round(cz)}`;
    if (key !== this.key) {
      this.key = key; this.pts = fireFrontPlan(seed, az, cx, cz);
      for (const p of [this.glow, this.flame]) { p.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pts.length * 3), 3)); p.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.pts.length * 3), 3)); }
    }
    const n = this.pts.length;
    const gp = this.glow.geometry.getAttribute('position') as THREE.BufferAttribute, gc = this.glow.geometry.getAttribute('color') as THREE.BufferAttribute;
    const fp = this.flame.geometry.getAttribute('position') as THREE.BufferAttribute, fc = this.flame.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      const p = this.pts[i], fl = 0.75 + 0.25 * Math.sin(time * 7.3 + p.phase) * Math.sin(time * 3.1 + p.phase * 2.1);
      const y = ground(p.x, p.z) + 0.6 + p.h * (0.9 + 0.15 * Math.sin(time * 5 + p.phase));
      gp.setXYZ(i, p.x, y + 1.2, p.z); fp.setXYZ(i, p.x, y, p.z);
      const g = level * 0.55 * fl, f = level * p.heat * fl;
      gc.setXYZ(i, 1.0 * g, 0.34 * g, 0.06 * g);
      fc.setXYZ(i, 1.0 * f, (0.45 + 0.4 * p.heat) * f, (0.08 + 0.25 * p.heat * p.heat) * f);
    }
    for (const a of [gp, gc, fp, fc]) a.needsUpdate = true;
    this.glow.geometry.setDrawRange(0, n); this.flame.geometry.setDrawRange(0, n);
  }

  dispose(): void {
    this.glow.geometry.dispose(); this.flame.geometry.dispose();
    (this.glow.material as THREE.Material).dispose(); (this.flame.material as THREE.Material).dispose(); this.tex.dispose();
  }
}
