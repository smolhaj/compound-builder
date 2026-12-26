/**
 * Terrain overlay (docs/DECISIONS.md, "Terrain has mechanics"): the analysis
 * of sim/terrain.ts painted on the ground so the player can see what the
 * land does: high ground (where a tower sees and shoots farther), the lanes
 * a crew would come by and the chokes on them, the water (floodplain, mud,
 * frost pockets, reservoir sites) and the sun. One translucent mesh draped on
 * the terrain with per-vertex colors, plus a few lines and rings; no per-frame
 * cost once built.
 */
import type { FireMark } from '../../sim/fireRisk';
import type { HazardGrid, RiskBand } from '../../sim/terrainHazards';

/** What the Hazards mode draws: the ground tint and a ring per building. */
/** `band` null: the building has no ground risk (it still gets a green ring, so every building is marked). */
export interface HazardView { grid: HazardGrid | null; rings: Array<{ x: number; z: number; band: RiskBand | null }> }
import * as THREE from 'three';
import type { ShadeGrid } from '../../sim/shade';
import { activePalette, PALETTES, type PaletteId } from '../../ui/palette';
import { T, type Lane, type SiteCandidate, type Terrain } from '../../sim/terrain';

export type TerrainMode = 'off' | 'high' | 'lanes' | 'water' | 'sun' | 'shade' | 'fire' | 'hazard';

/** What each mode shows, in plain words (the legend). */
export const TERRAIN_LEGEND: Record<Exclude<TerrainMode, 'off'>, { label: string; tip: string; legend: string }> = {
  high: { label: 'High ground', tip: 'Where the land stands above its surroundings', legend: 'Orange: ground above the land around it. A tower here sees farther and shoots farther (an extra 33 ft of view at the best). Blue-gray: hollows that hide a watcher.' },
  lanes: { label: 'Lanes', tip: 'The ways a crew would come at you', legend: 'Green: easy going. Amber: a scramble. Red: cliff (ladders needed). Blue: the creek (a ford). The bright line is the way a crew takes: the road and your drive, unless another way in is much easier; rings mark where it narrows to a choke. The road side counts as easy.' },
  water: { label: 'Water', tip: 'Floodplain, mud, frost pockets and reservoir sites', legend: 'Deep blue: the creek\'s floodplain (floods take what stands here; spring mud slows building). Light blue: wet flats and gullies. Pale lilac: frost pockets where cold air pools. Green ring: a bench that would feed the camp by gravity.' },
  fire: { label: 'Fire', tip: 'How likely each building is to burn in a wildfire', legend: 'A ring around each building: green, cleared or fire-safe walls; amber, trees close in; red, trees hard against it. The ring grows with the chance (the same number the fire front rolls). Cut the trees nearest the red ones.' },
  shade: { label: 'Shade', tip: 'What the low winter sun misses: noon on Dec 21', legend: 'Dark blue: shaded at noon on the winter solstice, when shadows are longest (hills, buildings, evergreens; bare oaks only dim). Clear: full sun. Site solar and beds in the clear; the list below says how much of each you have shaded.' },
  hazard: { label: 'Hazards', tip: 'Landslide, rockfall, avalanche, ice jam, flash flood, quake and sinkhole risk', legend: 'Green: ground a slide, rockfall, avalanche, ice jam or flash flood is unlikely to reach. Amber: ground they can reach (about 1 chance in 30 a year or worse, solid where it is worst). Red: 1 in 14 or worse. A ring on every building shows its worst ground risk (green: none); the note below names it and the price of the fix. Moving the pad is free.' },
  sun: { label: 'Sun', tip: 'Which slopes catch the sun', legend: 'Amber: south-facing ground (up to +25% solar and warmer beds). Slate blue: north-facing ground (down to -25%, frost lingers).' },
};

/** The legend for a mode in the live palette's color words (the standard text is TERRAIN_LEGEND; this only re-words Lanes and Fire when the color-blind set is on). */
export function terrainLegendText(mode: Exclude<TerrainMode, 'off'>, id?: PaletteId): string {
  const base = TERRAIN_LEGEND[mode].legend, w = (id ? PALETTES[id] : activePalette()).words;
  if (mode === 'lanes') return base.replace('Green: easy going. Amber: a scramble. Red: cliff (ladders needed). Blue: the creek (a ford).', `${w.easy}: easy going. ${w.scramble}: a scramble. ${w.cliff}: cliff (ladders needed). ${w.creek}: the creek (a ford).`);
  if (mode === 'fire') return base.replace('green, cleared or fire-safe walls; amber, trees close in; red, trees hard against it.', `${w.fireLow}, cleared or fire-safe walls; ${w.fireMid}, trees close in; ${w.fireHigh}, trees hard against it.`).replace('Cut the trees nearest the red ones.', `Cut the trees nearest the ${w.fireHigh} ones.`);
  return base;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Box-blur RGBA vertex colors in place, weighting colors by alpha so a clear neighbor does not tint the edge of a wash. */
export function smoothColors(col: Float32Array, nx: number, nz: number, passes: number): void {
  let src: Float32Array = col, dst: Float32Array = new Float32Array(col.length);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
        const q = (jj * nx + ii) * 4, w = src[q + 3];
        r += src[q] * w; g += src[q + 1] * w; b += src[q + 2] * w; a += w; n++;
      }
      const o = (j * nx + i) * 4;
      dst[o] = a > 1e-6 ? r / a : 0; dst[o + 1] = a > 1e-6 ? g / a : 0; dst[o + 2] = a > 1e-6 ? b / a : 0; dst[o + 3] = n ? a / n : 0;
    }
    [src, dst] = [dst, src];
  }
  if (src !== col) col.set(src);
}

export class TerrainOverlay {
  private readonly _scene: THREE.Scene;
  private readonly _ground: (x: number, z: number) => number;
  private _mesh: THREE.Mesh | null = null;
  private _marks: THREE.Group | null = null;
  private _mode: TerrainMode = 'off';
  private _t: Terrain | null = null;
  private _lanes: Lane[] = [];
  /** The way a crew takes when it is not one of the lanes: the drive (sim/terrainFx.ts `crewWay`). */
  private _way: ReadonlyArray<readonly [number, number]> | null = null;
  private _sites: SiteCandidate[] = [];
  private _fire: FireMark[] = [];
  private _shade: ShadeGrid | null = null;
  private _hz: HazardView | null = null;

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number) { this._scene = scene; this._ground = ground; }

  get mode(): TerrainMode { return this._mode; }

  /** Show a mode with the analysis it reads. */
  set(mode: TerrainMode, t: Terrain | null, lanes: Lane[] = [], sites: SiteCandidate[] = [], fire: FireMark[] = [], shade: ShadeGrid | null = null, hazard: HazardView | null = null, way: ReadonlyArray<readonly [number, number]> | null = null): void {
    this._way = way; this._hz = hazard; this._shade = shade; this._mode = mode; this._t = t; this._lanes = lanes; this._sites = sites; this._fire = fire;
    this.refresh();
  }

  refresh(): void {
    this._clear();
    const t = this._t;
    if (this._mode === 'off' || !t) return;
    const { nx, nz, x0, z0, step } = t.grid;
    const geo = new THREE.PlaneGeometry((nx - 1) * step, (nz - 1) * step, nx - 1, nz - 1).rotateX(-Math.PI / 2).translate(x0 + (nx - 1) * step / 2, 0, z0 + (nz - 1) * step / 2);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(nx * nz * 4);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const v = j * nx + i;
      pos.setY(v, this._ground(pos.getX(v), pos.getZ(v)) + 0.05);
      const c = this._paint(t, j * nx + i);
      col.set(c, v * 4);
    }
    // the analysis cells are about 12 ft; smooth the soft modes so the washes read as ground, not as stepped tiles
    if (this._mode === 'sun' || this._mode === 'water' || this._mode === 'high' || this._mode === 'shade' || this._mode === 'hazard') smoothColors(col, nx, nz, this._mode === 'sun' ? 5 : 2);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this._mesh = new THREE.Mesh(geo, mat);
    this._mesh.renderOrder = 4; this._mesh.frustumCulled = false;
    this._scene.add(this._mesh);
    this._marks = new THREE.Group();
    this._scene.add(this._marks);
    if (this._mode === 'lanes') this._laneMarks();
    if (this._mode === 'water') this._siteMarks(['reservoir', 'hydro']);
    if (this._mode === 'high') this._siteMarks(['tower_hill', 'keep_ridge']);
    if (this._mode === 'hazard' && this._hz) for (const r of this._hz.rings) this._marks.add(this._ring(r.x, r.z, r.band === 'high' ? 2.4 : r.band === 'moderate' ? 2.2 : 2, r.band === 'high' ? activePalette().fire.high : r.band === 'moderate' ? activePalette().fire.moderate : r.band === 'low' ? activePalette().fire.low : activePalette().fire.low));
    if (this._mode === 'fire') for (const f of this._fire) this._marks.add(this._ring(f.x, f.z, 1.0 + 1.6 * f.p, f.band === 'high' ? activePalette().fire.high : f.band === 'moderate' ? activePalette().fire.moderate : activePalette().fire.low));
  }

  /** RGBA for a cell. */
  private _paint(t: Terrain, k: number): [number, number, number, number] {
    switch (this._mode) {
      case 'high': {
        const h = Math.min(1, t.high[k] / T.HIGH_FULL);
        if (h > 0.05) return [1, lerp(0.75, 0.3, h), 0.1, 0.12 + 0.5 * h];
        // a hollow: how little it sees
        const blind = 1 - t.sight[k];
        return blind > 0.15 ? [0.35, 0.45, 0.65, Math.min(0.4, 0.1 + blind * 0.4)] : [0, 0, 0, 0];
      }
      case 'lanes': {
        const c = t.cost[k];
        const L = activePalette().lane;
        if (t.creek && c >= T.COST_WATER && t.slope[k] < T.EASY) return [...L.creek, 0.5];
        if (c < 1.6) return [...L.easy, 0.18];
        if (c < T.COST_HARD) return [...L.scramble, 0.3];
        return [...L.cliff, 0.5];
      }
      case 'water': {
        // one cool family, softly layered: floodplain deepest, wet flats lighter, frost a pale lilac wash (no white stripes)
        if (t.wet[k] === 2) return [0.16, 0.38, 0.72, 0.36];
        if (t.wet[k] === 1) return [0.34, 0.6, 0.82, 0.24];
        if (t.frost[k]) return [0.66, 0.7, 0.92, 0.16];
        return [0, 0, 0, 0];
      }
      case 'shade': {
        const sh = this._shade?.shade[k] ?? 0;
        return sh > 0.04 ? [0.1, 0.15, 0.6, Math.min(0.62, 0.15 + sh * 0.5)] : [1, 0.9, 0.4, 0.07];
      }
      case 'hazard': {
        const hg = this._hz?.grid;
        if (!hg) return [0, 0, 0, 0];
        const { nx, x0, z0, step } = t.grid, i = k % nx, j = Math.floor(k / nx);
        const gi = Math.round((x0 + i * step - hg.x0) / hg.step), gj = Math.round((z0 + j * step - hg.z0) / hg.step);
        if (gi < 0 || gj < 0 || gi >= hg.nx || gj >= hg.nz) return [0, 0, 0, 0];
        const p = hg.worst[gj * hg.nx + gi];
        // three clearly different grounds: a cool green for ground nothing can reach (about 1 in 100 a year or less), then amber that deepens with the
        // odds (faint at 1 in 33, strong at 1 in 14) and red from there. (It was one amber wash over everything above 1 in 33.)
        if (p < 0.03) { if (p <= 0) return [0, 0, 0, 0];
          const lo = new THREE.Color(activePalette().fire.low);
          return [lo.r, lo.g, lo.b, p < 0.01 ? 0.2 : 0.12];
        }
        return p >= 0.07 ? [0.92, 0.16, 0.1, Math.min(0.68, 0.5 + (p - 0.07) * 2)] : [1, 0.55, 0.05, 0.12 + (p - 0.03) * 7];
      }
      case 'sun': {
        // a few clear bands, not a gradient of speckle: the aspect is quantized to five steps (cool slate through a neutral gap to warm
        // amber), then box-blurred so the band edges are soft but each band is one flat tone. Neutral ground stays clear.
        const s = t.sun[k] - 1, u = Math.round(Math.max(0, Math.min(1, 0.5 + s * 3)) * 4) / 4, d = Math.abs(u - 0.5) * 2;
        return d < 0.01 ? [0, 0, 0, 0] : [lerp(0.30, 0.98, u), lerp(0.46, 0.72, u), lerp(0.78, 0.30, u), 0.3 + 0.14 * d];
      }
      default: return [0, 0, 0, 0];
    }
  }

  private _line(pts: ReadonlyArray<readonly [number, number]>, color: number, lift = 0.12): THREE.Line {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p[0], this._ground(p[0], p[1]) + lift, p[1])));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
    l.renderOrder = 6;
    return l;
  }

  private _ring(x: number, z: number, r: number, color: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
    m.position.set(x, this._ground(x, z) + 0.15, z);
    m.renderOrder = 6;
    return m;
  }

  private _laneMarks(): void {
    if (!this._marks) return;
    // the way a crew takes bright, the rest dim: the drive (they come by road) or the lane that is much easier than the road
    const best = this._way ? this._lanes.find(l => l.path === this._way) ?? null : this._lanes.reduce<Lane | null>((a, l) => (!a || l.cost < a.cost ? l : a), null);
    if (this._way && !best) this._marks.add(this._line(this._way.map(p => [p[0], p[1]] as [number, number]), 0xff3fb0, 0.2));
    for (const l of this._lanes) {
      this._marks.add(this._line(l.path, l === best ? 0xff3fb0 : 0x6a5a8a, l === best ? 0.2 : 0.14));
      if (l.choke) this._marks.add(this._ring(l.choke.at[0], l.choke.at[1], 1.6, l === best ? 0xff3fb0 : 0xb8a8d8));
    }
  }

  private _siteMarks(kinds: SiteCandidate['kind'][]): void {
    if (!this._marks) return;
    for (const s of this._sites) if (kinds.includes(s.kind)) this._marks.add(this._ring(s.x, s.z, 1.4, s.kind === 'reservoir' || s.kind === 'hydro' ? 0x38d070 : 0xffa020));
  }

  private _clear(): void {
    if (this._mesh) { this._mesh.removeFromParent(); this._mesh.geometry.dispose(); (this._mesh.material as THREE.Material).dispose(); this._mesh = null; }
    if (this._marks) { this._marks.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); this._marks.removeFromParent(); this._marks = null; }
  }

  dispose(): void { this._clear(); }
}
