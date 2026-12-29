/**
 * Build-kit materials — procedural canvas textures (no external assets) with
 * normal maps derived by UE's Sobel generator (engine/world/materials/normalMapGen).
 *
 * Textures are painted at a fixed world size (TEX_WORLD units per repeat) and
 * the kit's geometry carries world-scaled UVs, so boards, stones and seams
 * keep their real size on any wall. Scale: 1 world unit ≈ 6 m.
 *
 * GDS §2.3: each material will carry stats (cost, build time, protection …);
 * this module is only the look. Weathering (age → bleaching, moss, rust) is a
 * later layer on top of these.
 */
import { LINING_FLOOR_V, LINING_WALL_V } from '../perimeter/walkTube';
import { applyNightDimmed } from './nightDim';
import { addNightFill } from '../../engine/world/materials/nightFill';
import { VEG_NIGHT } from '../../engine/world/trees/treeGeometry';
import * as THREE from 'three';
import { patchWaterMaterial, WATER_LOOKS } from '../../engine/world/water/waterShading';
import { generateNormalMap } from '../../engine/world/materials/normalMapGen';
import { patchWear, patchSnowSlab, WEAR_CLASS } from '../atmosphere/weathering';
import { glowAtlas } from './buildingDetail';
import { screenTexture, siteMapTexture } from './screenFeeds';
import { noteIntegrity } from '../integrity/integrity';

export type KitMaterialId = 'snow' | 'timber_lap' | 'trim' | 'fieldstone' | 'metal_roof' | 'deck' | 'door' | 'glass' | 'chimney_cap' | 'frame' | 'scaffold' | 'string'
  // interior finishes and furnishings
  | 'pine_panel' | 'wood_dark' | 'wood_mid' | 'iron' | 'steel_galv' | 'enamel' | 'quilt_red' | 'quilt_blue' | 'linen' | 'rug' | 'books' | 'lamp' | 'cutcap' | 'crockery'
  // more buildings
  | 'concrete' | 'metal_siding' | 'log_wall' | 'log_end' | 'board_batten' | 'wire_mesh' | 'straw' | 'soil' | 'plowed' | 'crop' | 'grain' | 'earth' | 'packed_earth' | 'pegboard' | 'steel' | 'paint_red' | 'paint_green' | 'paint_yellow' | 'paint_bunker' | 'paint_dado' | 'bulkhead' | 'glow' | 'glow_oil' | 'glow_electric' | 'glow_curtain' | 'glow_off' | 'whitewash' | 'wet_concrete' | 'bulb' | 'copper' | 'lead' | 'rubber' | 'gauge'
  // perimeter
  | 'hedge' | 'hedge2' | 'hedge_berry' | 'container_red' | 'container_blue' | 'container_green' | 'container_tan' | 'container_black' | 'container_rust'
  // homey decor (procedural art)
  | 'solar_cell' | 'poly_tank' | 'blue_tank' |
  'lap_white' | 'vinyl' | 'shingle' | 'stucco' | 'sod' | 'shake' |
  'art_mountains' | 'art_sunset' | 'art_lake' | 'photo_family' | 'photo_couple' | 'poster_map' | 'poster_seeds' | 'sampler' | 'curtain' | 'curtain_red' | 'flowers'
  // greenhouse and orchard
  | 'polycarb' | 'aluminum' | 'fruit' | 'boat_paint'
  // the dome shells' own glazing (a copy of glass and polycarb, so frost and bleaching in game/fx/DomeShell.ts leave a house's windows and the greenhouses alone)
  | 'dome_glass' | 'dome_polycarb'
  // the entrance complex's cool painted steel (airlock lining, gates): matte, low metalness, so it reads grey and never picks up the warm cast or the planks' brown
  | 'panel_steel' | 'panel_dark' | 'panel_light'
  // the arcology's clear polycarbonate-composite armor panel (sim/dome/): faintly blue, lit from within at night
  | 'arcology'
  // the orchard's other fruit and its blossom (sim/orchard.ts: each kind blooms and ripens in its own weeks)
  | 'fruit_cherry' | 'fruit_plum' | 'blossom_apple' | 'blossom_pear' | 'blossom_cherry' | 'blossom_plum'
  // the pond, its fish and crayfish, the flock
  | 'pond_water' | 'moat_water' | 'fish' | 'crayfish' | 'sheepwool'
  // the barnyard's animals and the apiary
  | 'hide_tan' | 'hide_pink' | 'hide_black' | 'hive_white' | 'bee_gold'
  // interior floors (greenhouse gravel + paver aisle, cottage boards, the garage's oil drips)
  | 'gravel' | 'pavers' | 'floorboards' | 'oil_stain' | 'age_wear'
  // not drawn: marks a shelf board / pallet where the stored food goes (interior.ts foodSlot; Parts keeps it as a slot)
  | 'food_slot'
  // the control room: the live screens (emissive atlas), the corkboard's paper site plan, panel lamps
  | 'screens' | 'sitemap' | 'led_green' | 'led_red' | 'led_amber'
  // not drawn: marks the mattress of a bed the sick are put in (interior.ts sickSlot; Parts keeps it as a slot)
  | 'sick_slot'
  // a dig site: rusted steel (rebar, a delivered culvert tube)
  | 'rust'
  // housing styles (sim/housingStyles.ts): painted standing-seam roofs, rammed earth, lime plaster
  | 'metal_roof_green' | 'metal_roof_grey' | 'adobe' | 'plaster'
  // the plastered ceiling of a lit dome walkway: it carries the bulbs' own bounce light, since nothing else in the scene lights a downward face
  | 'link_ceiling' | 'link_lining'
  // the same for a glazed walkway: its steelwork as the bulbs light it, and the lamplight standing in its glass at night
  | 'link_frame' | 'link_haze'
  // kit variants (buildkit/variants.ts): painted lap siding, brick, a red metal roof, trim and door colors
  | 'lap_sage' | 'lap_blue' | 'lap_butter' | 'lap_red' | 'lap_grey' | 'brick' | 'metal_roof_red' | 'trim_dark' | 'trim_green' | 'trim_red' | 'trim_blue' | 'door_blue'
  // a house's shipping container, painted (less metal sheen than the perimeter's)
  | 'shell_blue' | 'shell_rust' | 'shell_tan' | 'shell_green' | 'shell_forest' | 'shell_navy' | 'shell_grey'
  // warm interiors (game/atmosphere/hearth.ts): per-room colour temperatures of the lit window, the light a lamp or a window
  // throws on the floor, porch and yard (additive, soft-edged, per building), and the fire's glow and its pool on the floor
  | 'glow_dim' | 'glow_oil_b' | 'glow_oil_c' | 'glow_electric_b' | 'glow_electric_c'
  | 'spill_glow' | 'spill_oil' | 'spill_oil_b' | 'spill_oil_c' | 'spill_electric' | 'spill_electric_b' | 'spill_electric_c' | 'spill_off'
  | 'hearth_glow'
  // cosy decor: a woollen throw, dried herbs, a braid of garlic, a pot of tea
  | 'wool_grey' | 'herb_green' | 'herb_dry' | 'garlic'
  // the legacy works (buildkit/legacyBuildings.ts): cut limestone, a dome's copper as it ages, bell bronze, instrument brass, colored glass
  | 'ashlar' | 'copper_roof' | 'copper_brown' | 'verdigris' | 'bronze' | 'brass' | 'stained' | 'stained_lit';

/** World units covered by one texture repeat. Fieldstone: 0.25 u (1.5 m) a repeat, so a stone reads 9-21 cm (0.14 gave pebbles on a cottage). */
const TEX_WORLD: Partial<Record<KitMaterialId, number>> = {
  timber_lap: 0.5, fieldstone: 0.25, ashlar: 0.36, copper_roof: 0.4, copper_brown: 0.4, verdigris: 0.4, metal_roof: 0.5, metal_roof_green: 0.5, metal_roof_grey: 0.5, adobe: 0.9, plaster: 0.5, link_ceiling: 0.5, link_lining: 1, link_frame: 1, link_haze: 1, deck: 0.5, door: 0.2,
  curtain: 0.15, curtain_red: 0.15, hedge: 0.25, hedge2: 0.25,
  pine_panel: 0.5, quilt_red: 0.12, quilt_blue: 0.12, rug: 0.3, books: 0.1,
  lap_white: 0.5, lap_sage: 0.5, lap_blue: 0.5, lap_butter: 0.5, lap_red: 0.5, lap_grey: 0.5, brick: 0.3, metal_roof_red: 0.5, vinyl: 0.5, shingle: 0.5, stucco: 0.6, sod: 0.5, shake: 0.45,
  panel_steel: 0.36, panel_dark: 0.36, panel_light: 0.36, concrete: 0.6, whitewash: 0.5, wet_concrete: 0.6, metal_siding: 0.5, container_red: 0.4, container_blue: 0.4, container_green: 0.4, container_tan: 0.4, container_black: 0.4, container_rust: 0.4, shell_blue: 0.4, shell_rust: 0.4, shell_tan: 0.4, shell_green: 0.4, shell_forest: 0.4, shell_navy: 0.4, shell_grey: 0.4, log_wall: 0.5, board_batten: 0.5, packed_earth: 0.6, wire_mesh: 0.15, straw: 0.3, soil: 0.4, plowed: 1.2, earth: 0.8, pegboard: 0.2,
  // 1 repeat: a 1.5 × 1.5 m patch of pea gravel; 2 × 2 pavers of 45 cm; 1.8 m of 13 cm floorboards
  gravel: 0.25, pavers: 0.15, floorboards: 0.3,
};

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function canvas(n: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

const rgb = (r: number, g: number, b: number) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;


/**
 * Armored steel plating, as a 2 x 2 sheet of plates: panel seams with a bevel highlight, rows of rivets with rust-free streaks beneath them, brushed grain, scuffs and
 * edge wear, grime pooled at each plate's foot. Painted near-white so the material color tints it; `tone` shifts the base brightness (the kit's light, mid and dark panels).
 */
function paintPanelSteel(seed: number, tone: number): () => HTMLCanvasElement {
  return () => {
    const N = 256, h = N / 2, [c, g] = canvas(N), r = lcg(seed);
    for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) {
      const x0 = px * h, y0 = py * h, t = tone * (0.93 + r() * 0.07);
      g.fillStyle = rgb(236 * t, 238 * t, 241 * t); g.fillRect(x0, y0, h, h);
      for (let k = 0; k < 90; k++) { const yy = y0 + r() * h, a = 0.05 + r() * 0.08; g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(20,26,34,${a})`; g.fillRect(x0 + r() * h * 0.3, yy, h * (0.4 + r() * 0.6), 0.7); }   // brushed grain
      const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(30,26,22,0.30)');
      g.fillStyle = gr; g.fillRect(x0, y0, h, h);                                                                                          // grime at the plate's foot
      for (let i = 0; i < 4; i++) for (const [rx, ry] of [[x0 + 8 + i * (h - 16) / 3, y0 + 7], [x0 + 8 + i * (h - 16) / 3, y0 + h - 7]] as const) {
        g.fillStyle = 'rgba(25,30,38,0.75)'; g.beginPath(); g.arc(rx, ry, 2.1, 0, Math.PI * 2); g.fill();                                   // rivet
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(rx - 0.6, ry - 0.7, 0.9, 0, Math.PI * 2); g.fill();
        if (r() < 0.5) { g.fillStyle = 'rgba(40,34,28,0.22)'; g.fillRect(rx - 0.8, ry + 2, 1.6, 6 + r() * 16); }                              // a streak below it
      }
      for (let k = 0; k < 5; k++) { g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.25})`; g.lineWidth = 0.7; g.beginPath(); const sx = x0 + r() * h, sy = y0 + r() * h; g.moveTo(sx, sy); g.lineTo(sx + 6 + r() * 14, sy + (r() - 0.5) * 6); g.stroke(); }  // scuffs
      g.fillStyle = 'rgba(15,20,28,0.8)'; g.fillRect(x0, y0, h, 1.6); g.fillRect(x0, y0, 1.6, h);                                          // the seam
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x0 + 1.6, y0 + 1.6, h - 1.6, 1); g.fillRect(x0 + 1.6, y0 + 1.6, 1, h - 1.6);     // its bevel
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x0 + h - 2.2, y0, 1.6, h); g.fillRect(x0, y0 + h - 2.2, h, 1.6);                  // edge wear
    }
    return c;
  };
}

/**
 * Lap siding: horizontal boards ~20 cm exposure (0.033 u → 15 boards per
 * 0.5 u repeat), weathered brown with grain streaks, a dark shadow line under
 * each lap.
 */
function paintLapSiding(): HTMLCanvasElement {
  const N = 512, boards = 15, bh = N / boards;
  const [c, g] = canvas(N);
  const r = lcg(11);
  for (let i = 0; i < boards; i++) {
    const tone = 0.85 + r() * 0.25;
    const base = [128 * tone, 96 * tone, 66 * tone];
    g.fillStyle = rgb(base[0], base[1], base[2]);
    g.fillRect(0, i * bh, N, bh);
    // grain streaks
    for (let k = 0; k < 40; k++) {
      const y = i * bh + r() * bh, x = r() * N, l = 40 + r() * 160;
      const d = (r() - 0.5) * 30;
      g.fillStyle = rgb(base[0] + d, base[1] + d * 0.8, base[2] + d * 0.6);
      g.fillRect(x, y, l, 1 + r() * 1.5);
    }
    // butt joints
    for (let x = r() * 200; x < N; x += 180 + r() * 160) { g.fillStyle = 'rgba(40,28,18,0.6)'; g.fillRect(x, i * bh, 2, bh); }
    // lap shadow (the board above overhangs this one)
    const grd = g.createLinearGradient(0, i * bh, 0, i * bh + bh * 0.35);
    grd.addColorStop(0, 'rgba(25,16,10,0.75)');
    grd.addColorStop(1, 'rgba(25,16,10,0)');
    g.fillStyle = grd;
    g.fillRect(0, i * bh, N, bh * 0.35);
  }
  return c;
}

/** Fieldstone: rounded irregular stones in gray-buff tones with dark mortar. */
function paintFieldstone(): HTMLCanvasElement {
  const N = 512;
  const [c, g] = canvas(N);
  g.fillStyle = rgb(70, 66, 58);
  g.fillRect(0, 0, N, N);
  const r = lcg(23);
  let y = 0;
  while (y < N) {
    const rowH = 38 + r() * 34;
    let x = -r() * 40;
    while (x < N) {
      const w = 50 + r() * 70;
      const t = 0.75 + r() * 0.4;
      const hue = r();
      const col = hue < 0.3 ? [150, 140, 122] : hue < 0.6 ? [128, 124, 116] : hue < 0.85 ? [160, 146, 118] : [112, 100, 86];
      // draw with wrap so the texture tiles
      for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) {
        g.fillStyle = rgb(col[0] * t, col[1] * t, col[2] * t);
        g.beginPath();
        g.ellipse(x + w / 2 + ox, y + rowH / 2 + oy, w / 2 - 3, rowH / 2 - 3, (r() - 0.5) * 0.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.beginPath();
        g.ellipse(x + w / 2 + ox - w * 0.08, y + rowH / 2 + oy - rowH * 0.12, w / 3, rowH / 4, 0, 0, Math.PI * 2);
        g.fill();
      }
      x += w;
    }
    y += rowH;
  }
  return c;
}

/** Cut limestone: six courses a repeat of squared blocks, each its own pale tone, fine joints, tool marks and a few rust weeps. */
function paintAshlar(): HTMLCanvasElement {
  const N = 256, rows = 6, rh = N / rows, [c, g] = canvas(N), r = lcg(411);
  g.fillStyle = rgb(128, 120, 104); g.fillRect(0, 0, N, N);
  for (let i = 0; i < rows; i++) {
    // two to three blocks a course, the joints staggered from one course to the next
    const off = (i % 2 ? 0.27 : 0.02) * N, cuts = [0, 0.3 + r() * 0.1, 0.64 + r() * 0.08, 1];
    for (let k = 0; k < 3; k++) {
      const x = off + cuts[k] * N, w = (cuts[k + 1] - cuts[k]) * N, t = 0.9 + r() * 0.16, warm = r() * 10;
      for (const o of [0, -N]) {
        g.fillStyle = rgb((190 + warm) * t, 180 * t, (156 - warm) * t); g.fillRect(x + o + 1.6, i * rh + 1.6, w - 3.2, rh - 3.2);
        g.fillStyle = 'rgba(255,250,236,0.22)'; g.fillRect(x + o + 1.6, i * rh + 1.6, w - 3.2, 2);
        g.fillStyle = 'rgba(60,52,40,0.16)'; g.fillRect(x + o + 1.6, (i + 1) * rh - 4, w - 3.2, 2.4);
      }
    }
  }
  for (let k = 0; k < 900; k++) { g.fillStyle = r() < 0.5 ? 'rgba(96,86,68,0.14)' : 'rgba(236,228,206,0.16)'; g.fillRect(r() * N, r() * N, 1 + r() * 4, 1 + r() * 1.5); }
  for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(120,88,52,0.10)'; g.fillRect(r() * N, r() * N, 4 + r() * 8, 30 + r() * 40); }
  return c;
}
/** Sheet copper at an age: 0 new (a warm penny with a sheen), 1 brown, 2 green with brown runs. Cloudy blotches and drip runs, so a dome does not read as plastic. */
function paintCopper(age: 0 | 1 | 2): HTMLCanvasElement {
  const N = 128, [c, g] = canvas(N), r = lcg(97 + age * 7);
  const base = ([[176, 106, 66], [108, 72, 52], [104, 148, 128]] as const)[age], blot = ([[206, 138, 92], [140, 92, 60], [142, 182, 160]] as const)[age], dark = ([[132, 74, 48], [74, 52, 42], [70, 84, 70]] as const)[age];
  g.fillStyle = rgb(base[0], base[1], base[2]); g.fillRect(0, 0, N, N);
  for (let k = 0; k < 46; k++) { const q = r() < 0.55 ? blot : dark; g.fillStyle = `rgba(${q.join(',')},${0.1 + r() * 0.14})`; g.beginPath(); g.ellipse(r() * N, r() * N, 5 + r() * 18, 4 + r() * 12, r() * 3, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(${(r() < 0.5 ? dark : blot).join(',')},${0.12 + r() * 0.12})`; g.fillRect(r() * N, r() * N, 1 + r() * 2, 14 + r() * 50); }
  return c;
}
/** Colored glass in lead: a ring of petals round a boss (a rose window takes the whole of it; a lancet's head a part). */
function paintStained(): HTMLCanvasElement {
  const N = 128, [c, g] = canvas(N), cols = ['#2f5fa8', '#a8322f', '#d79a2c', '#2f7d5a', '#6a3f8f', '#c65a2a'], m = N / 2;
  g.fillStyle = '#17171a'; g.fillRect(0, 0, N, N);
  const petal = (r0: number, r1: number, n: number, off: number, shift: number) => { for (let i = 0; i < n; i++) { const a = (i + off) * 2 * Math.PI / n, b = 2 * Math.PI / n * 0.86; g.fillStyle = cols[(i + shift) % cols.length]; g.beginPath(); g.arc(m, m, r1 * m, a, a + b); g.arc(m, m, r0 * m, a + b, a, true); g.closePath(); g.fill(); } };
  petal(0.7, 1.4, 16, 0, 0); petal(0.36, 0.66, 8, 0.2, 2); petal(0.14, 0.32, 6, 0, 1);
  g.fillStyle = '#e8c868'; g.beginPath(); g.arc(m, m, 0.11 * m, 0, 7); g.fill();
  return c;
}

/** Standing-seam metal roof: ribs every ~45 cm, faded barn red (or a painted colour) with streaks. */
function paintMetalRoof(base: [number, number, number] = [122, 52, 40]): HTMLCanvasElement {
  const N = 256, ribs = 7, pw = N / ribs;
  const [c, g] = canvas(N);
  const r = lcg(37);
  for (let i = 0; i < ribs; i++) {
    const t = 0.92 + r() * 0.12;
    g.fillStyle = rgb(base[0] * t, base[1] * t, base[2] * t);
    g.fillRect(i * pw, 0, pw, N);
    for (let k = 0; k < 14; k++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '90,60,50' : '170,120,100'},${0.08 + r() * 0.1})`;
      g.fillRect(i * pw + r() * pw, 0, 1 + r() * 3, N);
    }
    g.fillStyle = 'rgba(230,200,190,0.55)';
    g.fillRect(i * pw, 0, 2, N);
    g.fillStyle = 'rgba(40,15,10,0.6)';
    g.fillRect(i * pw + 2, 0, 3, N);
    // the clip screws along each seam (a head every ~35 cm of run: 3 mm washers on a 43 cm panel)
    for (let y = 18 + (i % 2) * 20; y < N; y += 64) {
      g.fillStyle = 'rgba(25,20,18,0.8)'; g.beginPath(); g.arc(i * pw + pw * 0.5, y, 2.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(235,225,215,0.5)'; g.fillRect(i * pw + pw * 0.5 - 1, y - 1.5, 1.2, 1.2);
    }
  }
  // a lap where two sheets overlap, a thin shadow line with a bright lip
  g.fillStyle = 'rgba(20,10,8,0.45)'; g.fillRect(0, 128, N, 1.5);
  g.fillStyle = 'rgba(235,215,205,0.3)'; g.fillRect(0, 129.5, N, 1);
  return c;
}

/** Rammed earth / adobe: warm sandy plaster with faint horizontal lifts (about 30 cm), soft mottling, hairline cracks and chalky patches. */
function paintAdobe(): HTMLCanvasElement {
  const N = 512, lifts = 5, lh = N / lifts;
  const [c, g] = canvas(N);
  const r = lcg(149);
  g.fillStyle = rgb(196, 166, 128); g.fillRect(0, 0, N, N);
  for (let i = 0; i < lifts; i++) {
    const t = 0.95 + r() * 0.1;
    g.fillStyle = rgb(196 * t, 164 * t, 124 * t);
    g.fillRect(0, i * lh, N, lh);
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '150,118,84' : '222,196,158'},${0.04 + r() * 0.08})`; g.fillRect(r() * N, i * lh + r() * lh, 10 + r() * 60, 1 + r() * 3); }
    g.fillStyle = 'rgba(140,108,76,0.22)'; g.fillRect(0, i * lh, N, 2);           // the faint seam between lifts
  }
  for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '160,126,92' : '228,204,168'},${0.04 + r() * 0.08})`; g.beginPath(); g.arc(r() * N, r() * N, 4 + r() * 18, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,92,64' : '236,214,180'},${0.1 + r() * 0.15})`; g.fillRect(r() * N, r() * N, 1, 1); }   // sand grain
  g.strokeStyle = 'rgba(110,84,58,0.3)';
  for (let k = 0; k < 3; k++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let i = 0; i < 5; i++) { x += (r() - 0.5) * 24; y += 10 + r() * 22; g.lineTo(x, y); } g.stroke(); }
  return c;
}

/** Lime plaster between timbers: cream, with trowel sweeps and a little hairline crazing. */
function paintPlaster(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(151);
  g.fillStyle = rgb(228, 220, 200); g.fillRect(0, 0, N, N);
  for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '190,178,150' : '244,238,222'},${0.06 + r() * 0.12})`; g.beginPath(); g.ellipse(r() * N, r() * N, 8 + r() * 26, 3 + r() * 9, (r() - 0.5) * 1.2, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = 'rgba(120,108,84,0.3)';
  for (let k = 0; k < 6; k++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let i = 0; i < 5; i++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  return c;
}

/** Deck planks: 14 cm boards along u with gaps, gray-brown. */
function paintDeck(): HTMLCanvasElement {
  const N = 256, n = 21, pw = N / n;
  const [c, g] = canvas(N);
  const r = lcg(41);
  for (let i = 0; i < n; i++) {
    // each board is two or three lengths butted end to end at a staggered joint, every length its own tone and cup
    const cuts = [0, ...(r() < 0.8 ? [r() * N * 0.7 + N * 0.15] : []), N].sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      const x0 = cuts[k - 1], x1 = cuts[k], t = 0.82 + r() * 0.3, w = x1 - x0;
      const gr = g.createLinearGradient(0, i * pw, 0, (i + 1) * pw);                      // a slightly cupped board: darker toward the edges
      gr.addColorStop(0, rgb(104 * t, 85 * t, 64 * t)); gr.addColorStop(0.35, rgb(126 * t, 104 * t, 80 * t)); gr.addColorStop(0.7, rgb(120 * t, 99 * t, 76 * t)); gr.addColorStop(1, rgb(96 * t, 78 * t, 58 * t));
      g.fillStyle = gr; g.fillRect(x0, i * pw, w, pw);
      for (let q = 0; q < 12; q++) { g.fillStyle = `rgba(${r() < 0.6 ? '58,42,28' : '170,146,114'},${0.1 + r() * 0.16})`; g.fillRect(x0 + r() * w, i * pw + 1 + r() * (pw - 2), 20 + r() * 90, 1); }   // long grain
      if (r() < 0.22) { const kx = x0 + w * (0.2 + r() * 0.6), ky = i * pw + pw * (0.3 + r() * 0.4); g.fillStyle = 'rgba(40,28,18,0.55)'; g.beginPath(); g.ellipse(kx, ky, 2.2 + r() * 1.5, 1.4, 0, 0, Math.PI * 2); g.fill(); }   // a knot
      g.fillStyle = 'rgba(24,16,10,0.85)'; g.fillRect(x0, i * pw, 1.2, pw);               // the butt joint
      for (const jx of [x0 + 4, x1 - 5]) for (const jy of [i * pw + pw * 0.28, i * pw + pw * 0.72]) { g.fillStyle = 'rgba(30,26,24,0.8)'; g.fillRect(jx, jy, 1.4, 1.4); }   // nail heads at the joists
    }
    g.fillStyle = 'rgba(22,15,9,0.9)'; g.fillRect(0, i * pw, N, 1.6);                      // the gap between boards
    g.fillStyle = 'rgba(210,186,150,0.16)'; g.fillRect(0, i * pw + 1.6, N, 1);            // the sun-caught edge
  }
  return c;
}

/** Plank door: vertical boards with a Z brace. */
function paintDoor(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(53);
  for (let i = 0; i < 6; i++) {
    const t = 0.85 + r() * 0.2;
    g.fillStyle = rgb(82 * t, 56 * t, 36 * t);
    g.fillRect(i * N / 6, 0, N / 6, N);
    g.fillStyle = 'rgba(20,12,6,0.8)';
    g.fillRect(i * N / 6, 0, 1.5, N);
  }
  g.fillStyle = 'rgba(30,18,10,0.55)';
  g.fillRect(0, N * 0.18, N, 10);
  g.fillRect(0, N * 0.78, N, 10);
  return c;
}

/** Knotty pine tongue-and-groove: vertical 10 cm boards, honey tone, knots and V-groove shadows. */
function paintPinePanel(): HTMLCanvasElement {
  const N = 512, n = 30, bw = N / n;
  const [c, g] = canvas(N);
  const r = lcg(61);
  for (let i = 0; i < n; i++) {
    const t = 0.88 + r() * 0.2;
    g.fillStyle = rgb(196 * t, 150 * t, 96 * t);
    g.fillRect(i * bw, 0, bw, N);
    for (let k = 0; k < 18; k++) {
      g.fillStyle = `rgba(150,100,55,${0.08 + r() * 0.14})`;
      g.fillRect(i * bw + r() * bw, r() * N, 1, 30 + r() * 140);
    }
    if (r() < 0.55) {
      const ky = r() * N, kx = i * bw + bw * (0.3 + r() * 0.4);
      g.fillStyle = 'rgba(95,55,25,0.75)';
      g.beginPath(); g.ellipse(kx, ky, 2.2 + r() * 2, 3 + r() * 3, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(70,42,20,0.7)';
    g.fillRect(i * bw, 0, 1.5, N);
  }
  return c;
}

/** Patchwork / plaid quilt in a base color. */
function paintQuilt(base: [number, number, number], seed: number): () => HTMLCanvasElement {
  return () => {
    const N = 128, k = 8, s = N / k;
    const [c, g] = canvas(N);
    const r = lcg(seed);
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const t = (i + j) % 2 ? 0.75 + r() * 0.15 : 1 + r() * 0.1;
      g.fillStyle = rgb(base[0] * t, base[1] * t, base[2] * t);
      g.fillRect(i * s, j * s, s, s);
    }
    g.fillStyle = 'rgba(240,230,210,0.35)';
    for (let i = 0; i < k; i++) { g.fillRect(i * s + s / 2 - 1, 0, 2, N); g.fillRect(0, i * s + s / 2 - 1, N, 2); }
    return c;
  };
}

/** Braided rag rug: concentric bands of muted colors. */
function paintRug(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const cols = ['#8a3b2c', '#c49a5a', '#4f5f6e', '#7b6a4e', '#a65a3a', '#5d6b4a'];
  for (let i = 0; i < 12; i++) {
    g.fillStyle = cols[i % cols.length];
    const m = i * 5;
    g.fillRect(m, m, N - 2 * m, N - 2 * m);
  }
  return c;
}

/** Book spines: varied colors and heights along u. */
function paintBooks(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(71);
  g.fillStyle = '#3a2a1c';
  g.fillRect(0, 0, N, N);
  const cols = [[120, 40, 35], [40, 60, 90], [50, 80, 50], [150, 120, 70], [90, 50, 80], [30, 30, 30], [170, 150, 120]];
  for (let x = 0; x < N;) {
    const w = 3 + r() * 6, col = cols[Math.floor(r() * cols.length)], h = N * (0.7 + r() * 0.3);
    g.fillStyle = rgb(col[0], col[1], col[2]);
    g.fillRect(x, N - h, w - 0.6, h);
    g.fillStyle = 'rgba(230,210,150,0.5)';
    g.fillRect(x + 0.5, N - h + h * 0.2, w - 1.6, 1.5);
    x += w;
  }
  return c;
}

/** Poured concrete: gray with mottling, trowel swirls and a few cracks. */
function paintConcrete(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(91);
  g.fillStyle = rgb(150, 148, 142);
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 40; k++) { const t = r(); g.fillStyle = `rgba(${t < 0.5 ? '120,118,112' : '176,174,168'},${0.07 + r() * 0.09})`; g.beginPath(); g.ellipse(r() * N, r() * N, 14 + r() * 40, 10 + r() * 28, r() * 3, 0, Math.PI * 2); g.fill(); }   // trowel and pour clouds
  for (let k = 0; k < 900; k++) {
    const t = r();
    g.fillStyle = `rgba(${t < 0.5 ? '110,108,104' : '185,182,176'},${0.05 + r() * 0.12})`;
    g.fillRect(r() * N, r() * N, 2 + r() * 10, 2 + r() * 10);
  }
  for (let k = 0; k < 500; k++) { g.fillStyle = r() < 0.5 ? 'rgba(70,68,64,0.4)' : 'rgba(205,200,190,0.35)'; g.fillRect(r() * N, r() * N, 1, 1); }   // aggregate flecks
  for (let k = 0; k < 26; k++) { g.fillStyle = 'rgba(52,50,48,0.55)'; g.beginPath(); g.arc(r() * N, r() * N, 0.7 + r() * 1.3, 0, Math.PI * 2); g.fill(); }   // air bubbles and pits
  g.strokeStyle = 'rgba(80,78,74,0.5)';
  for (let k = 0; k < 3; k++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (r() - 0.5) * 40; y += (r() - 0.3) * 30; g.lineTo(x, y); } g.stroke(); }
  // a saw-cut control joint down one edge of the repeat, the lip of a pour along the other, and a rust-brown weep from the joint
  g.fillStyle = 'rgba(40,38,36,0.7)'; g.fillRect(0, 0, N, 1.6); g.fillRect(0, 0, 1.6, N);
  g.fillStyle = 'rgba(210,206,198,0.35)'; g.fillRect(0, 1.6, N, 1); g.fillRect(1.6, 0, 1, N);
  for (let k = 0; k < 3; k++) { const x = r() * N; const gr = g.createLinearGradient(0, 2, 0, 40 + r() * 40); gr.addColorStop(0, 'rgba(110,84,60,0.28)'); gr.addColorStop(1, 'rgba(110,84,60,0)'); g.fillStyle = gr; g.fillRect(x, 2, 3 + r() * 5, 90); }
  return c;
}

/** Pea gravel: rounded stones in buff, gray and rust, dark gaps between them. */
function paintGravel(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(57);
  g.fillStyle = rgb(70, 64, 56); g.fillRect(0, 0, N, N);
  const tones: Array<[number, number, number]> = [[176, 164, 142], [150, 146, 138], [190, 178, 156], [138, 112, 88], [118, 114, 108]];
  for (let i = 0; i < 2200; i++) {
    const [R, G, B] = tones[Math.floor(r() * tones.length)], t = 0.8 + r() * 0.35, x = r() * N, y = r() * N, rr = 2 + r() * 2.6;
    g.fillStyle = rgb(R * t, G * t, B * t);
    g.beginPath(); g.ellipse(x, y, rr, rr * (0.65 + r() * 0.35), r() * Math.PI, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,250,235,0.25)';
    g.beginPath(); g.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.35, 0, Math.PI * 2); g.fill();
  }
  return c;
}

/** Concrete pavers, 2 × 2 per repeat with sanded joints (joints at 0 and ½ so a path's edges land on them). */
function paintPavers(): HTMLCanvasElement {
  const N = 256, h = N / 2;
  const [c, g] = canvas(N);
  const r = lcg(63);
  g.fillStyle = rgb(118, 110, 98); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const t = 0.9 + r() * 0.18;
    g.fillStyle = rgb(172 * t, 166 * t, 156 * t);
    g.fillRect(i * h + 3, j * h + 3, h - 6, h - 6);
    for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,116,108' : '205,200,190'},${0.08 + r() * 0.14})`; g.fillRect(i * h + 3 + r() * (h - 10), j * h + 3 + r() * (h - 10), 2 + r() * 6, 2 + r() * 6); }
    g.fillStyle = 'rgba(90,110,60,0.35)';   // moss in a corner
    g.fillRect(i * h + 3, j * h + h - 8, 10 + r() * 20, 4);
  }
  return c;
}

/** Interior pine floorboards: narrow honey-colored boards, staggered end joints, grain. */
function paintFloorboards(): HTMLCanvasElement {
  const N = 256, n = 14, pw = N / n;
  const [c, g] = canvas(N);
  const r = lcg(77);
  for (let i = 0; i < n; i++) {
    const t = 0.82 + r() * 0.28;
    g.fillStyle = rgb(176 * t, 128 * t, 78 * t);
    g.fillRect(0, i * pw, N, pw);
    for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(110,70,36,${0.12 + r() * 0.2})`; g.fillRect(r() * N, i * pw + r() * pw, 40 + r() * 90, 1); }
    g.fillStyle = 'rgba(48,30,16,0.85)';
    g.fillRect(0, i * pw, N, 1.4);
    const j = r() * N;
    g.fillRect(j, i * pw, 1.4, pw);
    if (r() < 0.6) g.fillRect((j + N / 2) % N, i * pw, 1.4, pw);
    if (r() < 0.3) { g.fillStyle = 'rgba(70,40,20,0.6)'; g.beginPath(); g.ellipse(r() * N, i * pw + pw / 2, 3, 2, 0, 0, Math.PI * 2); g.fill(); }   // a knot
  }
  return c;
}

/**
 * Whitewashed board-formed concrete (the tunnel vault, after the user's
 * photo): cream limewash over the imprint of horizontal form boards
 * (≈ 15 cm), with tie-hole dots, a few hairline cracks and grubby patches.
 */
function paintWhitewash(): HTMLCanvasElement {
  const N = 512, boards = 20, bh = N / boards;
  const [c, g] = canvas(N);
  const r = lcg(131);
  g.fillStyle = rgb(226, 221, 204);
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < boards; i++) {
    const t = r();
    g.fillStyle = rgb(218 + t * 16, 212 + t * 15, 192 + t * 14);
    g.fillRect(0, i * bh + 1, N, bh - 2);
    g.fillStyle = 'rgba(120,108,84,0.45)';
    g.fillRect(0, i * bh, N, 1.5);                                   // board joint
    if (i % 4 === 2) for (let x = r() * 60; x < N; x += 90 + r() * 30) { g.fillStyle = 'rgba(90,80,62,0.55)'; g.beginPath(); g.arc(x, i * bh + bh / 2, 2.2, 0, Math.PI * 2); g.fill(); }   // tie holes
  }
  for (let k = 0; k < 500; k++) {
    g.fillStyle = `rgba(${r() < 0.6 ? '150,136,106' : '226,218,196'},${0.04 + r() * 0.1})`;
    g.fillRect(r() * N, r() * N, 3 + r() * 20, 2 + r() * 8);
  }
  g.strokeStyle = 'rgba(96,86,66,0.45)';
  for (let k = 0; k < 4; k++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let i = 0; i < 7; i++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 18; g.lineTo(x, y); } g.stroke(); }
  return c;
}

/** Corrugated / ribbed steel siding: vertical ribs, galvanised gray-green with streaks. */
function paintMetalSiding(): HTMLCanvasElement {
  const N = 256, ribs = 12, pw = N / ribs;
  const [c, g] = canvas(N);
  const r = lcg(97);
  for (let i = 0; i < ribs; i++) {
    const grd = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
    grd.addColorStop(0, rgb(70, 82, 74)); grd.addColorStop(0.5, rgb(112, 126, 116)); grd.addColorStop(1, rgb(64, 74, 68));
    g.fillStyle = grd;
    g.fillRect(i * pw, 0, pw, N);
  }
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(120,90,60,${0.04 + r() * 0.08})`; g.fillRect(r() * N, r() * N * 0.5 + N * 0.5, 1 + r() * 3, 20 + r() * 60); }
  return c;
}

/** Painted container steel for a house: pale ribbed paint (the tint multiplies it, so it stays the colour it names instead of going near-black). */
function paintShellSteel(): HTMLCanvasElement {
  const N = 256, ribs = 12, pw = N / ribs;
  const [c, g] = canvas(N);
  const r = lcg(97);
  for (let i = 0; i < ribs; i++) {
    const grd = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
    grd.addColorStop(0, rgb(196, 196, 192)); grd.addColorStop(0.35, rgb(244, 244, 240)); grd.addColorStop(0.5, rgb(252, 252, 248)); grd.addColorStop(1, rgb(150, 150, 146));
    g.fillStyle = grd;
    g.fillRect(i * pw, 0, pw, N);
  }
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(120,90,60,${0.03 + r() * 0.06})`; g.fillRect(r() * N, r() * N * 0.5 + N * 0.5, 1 + r() * 3, 20 + r() * 60); }
  return c;
}

/** Log wall: horizontal round logs (~30 cm) with pale chinking between. */
function paintLogWall(): HTMLCanvasElement {
  const N = 512, n = 10, lh = N / n;
  const [c, g] = canvas(N);
  const r = lcg(103);
  for (let i = 0; i < n; i++) {
    const t = 0.85 + r() * 0.25;
    const grd = g.createLinearGradient(0, i * lh, 0, (i + 1) * lh);
    grd.addColorStop(0, rgb(70 * t, 46 * t, 26 * t));
    grd.addColorStop(0.35, rgb(150 * t, 102 * t, 58 * t));
    grd.addColorStop(0.7, rgb(128 * t, 86 * t, 48 * t));
    grd.addColorStop(1, rgb(58 * t, 38 * t, 22 * t));
    g.fillStyle = grd;
    g.fillRect(0, i * lh, N, lh);
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(60,38,20,${0.1 + r() * 0.2})`; g.fillRect(r() * N, i * lh + lh * (0.2 + r() * 0.6), 30 + r() * 120, 1); }
    g.fillStyle = 'rgba(214,200,170,0.9)';
    g.fillRect(0, i * lh - 2, N, 4);
  }
  return c;
}

/** Board-and-batten: vertical boards with raised battens, barn red or weathered gray. */
function paintBoardBatten(): HTMLCanvasElement {
  const N = 256, n = 8, bw = N / n;
  const [c, g] = canvas(N);
  const r = lcg(107);
  for (let i = 0; i < n; i++) {
    const t = 0.88 + r() * 0.18;
    g.fillStyle = rgb(126 * t, 58 * t, 44 * t);
    g.fillRect(i * bw, 0, bw, N);
    for (let k = 0; k < 10; k++) { g.fillStyle = `rgba(80,40,30,${0.08 + r() * 0.12})`; g.fillRect(i * bw + r() * bw, r() * N, 1, 40 + r() * 100); }
    g.fillStyle = 'rgba(40,18,12,0.55)'; g.fillRect(i * bw - 3, 0, 2, N);
    g.fillStyle = rgb(142, 68, 52); g.fillRect(i * bw - 1, 0, 5, N);
  }
  return c;
}

/** Painted clapboard on an old farmhouse: white lap boards, paint chalking and peeling to gray wood. */
function paintLapWhite(): HTMLCanvasElement {
  const N = 512, boards = 18, bh = N / boards;
  const [c, g] = canvas(N);
  const r = lcg(211);
  for (let i = 0; i < boards; i++) {
    const t = 0.9 + r() * 0.08;
    g.fillStyle = rgb(232 * t, 228 * t, 214 * t);
    g.fillRect(0, i * bh, N, bh);
    // peeling: patches of bare gray wood
    for (let k = 0; k < 5; k++) if (r() < 0.6) { g.fillStyle = rgb(138 + r() * 20, 130 + r() * 18, 116 + r() * 14); g.fillRect(r() * N, i * bh + bh * 0.3 + r() * bh * 0.4, 6 + r() * 40, 2 + r() * 4); }
    for (let k = 0; k < 20; k++) { g.fillStyle = `rgba(150,140,120,${0.06 + r() * 0.08})`; g.fillRect(r() * N, i * bh + r() * bh, 30 + r() * 120, 1); }
    const grd = g.createLinearGradient(0, i * bh, 0, i * bh + bh * 0.3);
    grd.addColorStop(0, 'rgba(60,55,45,0.6)'); grd.addColorStop(1, 'rgba(60,55,45,0)');
    g.fillStyle = grd; g.fillRect(0, i * bh, N, bh * 0.3);
  }
  return c;
}

/** Vinyl lap siding on a manufactured home: pale tan, crisp, a faint mildew line along the bottom laps. */
function paintVinyl(): HTMLCanvasElement {
  const N = 256, boards = 12, bh = N / boards;
  const [c, g] = canvas(N);
  const r = lcg(223);
  for (let i = 0; i < boards; i++) {
    g.fillStyle = rgb(206, 196, 172);
    g.fillRect(0, i * bh, N, bh);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, i * bh + bh * 0.55, N, bh * 0.2);
    g.fillStyle = 'rgba(70,64,50,0.45)'; g.fillRect(0, i * bh, N, 2);
    for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(90,96,70,${0.04 + r() * 0.06})`; g.fillRect(r() * N, i * bh + bh - 3, 20 + r() * 60, 3); }
  }
  return c;
}

/** Asphalt shingles: staggered tabs in charcoal, a little moss and streaking. */
function paintShingle(): HTMLCanvasElement {
  const N = 256, rows = 16, rh = N / rows, tw = N / 8;
  const [c, g] = canvas(N);
  const r = lcg(233);
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < 9; i++) {
      const t = 0.8 + r() * 0.3;
      g.fillStyle = rgb(72 * t, 70 * t, 68 * t);
      g.fillRect(i * tw + (j % 2) * tw / 2, j * rh, tw - 2, rh);
    }
    g.fillStyle = 'rgba(15,15,15,0.6)'; g.fillRect(0, j * rh + rh - 2, N, 2);
    for (let k = 0; k < 3; k++) if (r() < 0.4) { g.fillStyle = 'rgba(90,110,60,0.3)'; g.fillRect(r() * N, j * rh, 10 + r() * 20, rh); }
    // the slots that split each course into tabs, and a few nail heads in the course above
    g.fillStyle = 'rgba(12,12,12,0.55)';
    for (let i = -1; i < 9; i++) for (const f of [1 / 3, 2 / 3]) g.fillRect(i * tw + (j % 2) * tw / 2 + tw * f, j * rh + rh * 0.38, 1.4, rh * 0.62);
  }
  // granules: grit in the asphalt, fine enough that the normal map reads it as a rough surface
  for (let k = 0; k < 2600; k++) { const v = 40 + r() * 70; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.fillRect(r() * N, r() * N, 1, 1); }
  return c;
}

/** Common-bond brick: courses of 6 cm, running bond, mortar lines, per-brick tone drift. */
function paintBrick(): HTMLCanvasElement {
  const N = 256, rows = 20, rh = N / rows, bw = N / 6;
  const [c, g] = canvas(N);
  const r = lcg(311);
  g.fillStyle = 'rgb(176,168,154)'; g.fillRect(0, 0, N, N);
  for (let j = 0; j < rows; j++) for (let i = -1; i < 7; i++) {
    const t = 0.8 + r() * 0.4;
    g.fillStyle = rgb(150 * t, 72 * t, 52 * t);
    g.fillRect(i * bw + (j % 2) * bw / 2 + 1, j * rh + 1, bw - 2, rh - 2);
  }
  for (let k = 0; k < 1800; k++) { const v = 60 + r() * 60; g.fillStyle = `rgba(${v},${v * 0.6},${v * 0.5},0.18)`; g.fillRect(r() * N, r() * N, 1, 1); }
  return c;
}

/** Stucco: sandy cream render, a trowelled mottle, hairline cracks, a damp stain at the foot of each panel, a few chipped patches showing the lath. */
function paintStucco(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(241);
  g.fillStyle = rgb(222, 205, 170); g.fillRect(0, 0, N, N);
  for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '196,176,140' : '240,228,200'},${0.05 + r() * 0.1})`; g.beginPath(); g.ellipse(r() * N, r() * N, 5 + r() * 22, 3 + r() * 12, r() * Math.PI, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 5200; k++) { const v = r() < 0.5 ? 150 : 250; g.fillStyle = `rgba(${v},${v - 12},${v - 40},0.22)`; g.fillRect(r() * N, r() * N, 1, 1); }   // sand grain
  g.strokeStyle = 'rgba(96,84,62,0.35)'; g.lineWidth = 0.8;
  for (let k = 0; k < 5; k++) { g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (r() - 0.5) * 26; y += 6 + r() * 14; g.lineTo(x, y); } g.stroke(); }
  const gr = g.createLinearGradient(0, N * 0.82, 0, N); gr.addColorStop(0, 'rgba(90,76,52,0)'); gr.addColorStop(1, 'rgba(90,76,52,0.28)'); g.fillStyle = gr; g.fillRect(0, N * 0.82, N, N * 0.18);
  return c;
}

/** Turf: a mat of grass with clover and bare earth showing between the tufts. */
function paintSod(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(251);
  g.fillStyle = rgb(70, 92, 44); g.fillRect(0, 0, N, N);
  for (let k = 0; k < 110; k++) { g.fillStyle = `rgba(${r() < 0.3 ? '96,74,48' : '52,72,34'},${0.25 + r() * 0.3})`; g.beginPath(); g.ellipse(r() * N, r() * N, 6 + r() * 20, 4 + r() * 12, r() * Math.PI, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 2600; k++) {
    const x = r() * N, y = r() * N, l = 3 + r() * 7, lean = (r() - 0.5) * 4, tone = r();
    g.strokeStyle = tone < 0.5 ? rgba(88 + r() * 30, 124 + r() * 34, 52 + r() * 20, 0.85) : tone < 0.85 ? rgba(62 + r() * 24, 92 + r() * 24, 40, 0.85) : rgba(150 + r() * 40, 150 + r() * 30, 80, 0.7);
    g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - l); g.stroke();
  }
  for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(210,214,200,0.7)'; g.fillRect(r() * N, r() * N, 2, 2); }   // clover and small flowers
  return c;
}

/** Cedar shingles in staggered rows: honey brown with silvered, weathered tabs. */
function paintShake(): HTMLCanvasElement {
  const N = 256, rows = 12, rh = N / rows, tw = N / 9;
  const [c, g] = canvas(N);
  const r = lcg(263);
  g.fillStyle = 'rgb(40,28,18)'; g.fillRect(0, 0, N, N);
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < 10; i++) {
      const silver = r() < 0.5, t = 0.78 + r() * 0.34, w = tw * (0.82 + r() * 0.2);
      const x = i * tw + (j % 2) * tw * 0.5 + (r() - 0.5) * 3, y = j * rh;
      g.fillStyle = silver ? rgb(128 * t, 116 * t, 100 * t) : rgb(138 * t, 108 * t, 80 * t);
      g.fillRect(x, y, w - 1.4, rh + 1);
      g.fillStyle = 'rgba(20,12,6,0.5)'; g.fillRect(x, y + rh - 3, w - 1.4, 3);   // each tab's butt shadow
      for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(60,38,20,${0.12 + r() * 0.15})`; g.fillRect(x + r() * w, y, 0.8, rh); }   // grain
    }
  }
  return c;
}
const rgba = (r: number, g: number, b: number, a: number) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

/** Welded wire / chicken wire mesh (alpha). */
function paintMesh(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  g.clearRect(0, 0, N, N);
  g.strokeStyle = 'rgba(170,175,170,1)';
  g.lineWidth = 2;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, N); g.stroke(); g.beginPath(); g.moveTo(0, i * 16); g.lineTo(N, i * 16); g.stroke(); }
  return c;
}

/** Straw bedding: tangled pale stalks. */
function paintStraw(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(109);
  g.fillStyle = rgb(196, 168, 98);
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 400; k++) {
    g.strokeStyle = `rgba(${r() < 0.5 ? '230,205,130' : '150,120,60'},0.7)`;
    g.beginPath(); const x = r() * N, y = r() * N, a = r() * Math.PI; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 12, y + Math.sin(a) * 12); g.stroke();
  }
  return c;
}

/**
 * The plowed ground of a field or garden before anything is planted (the foundation layer). Playthru 92: a field that waited years for its crop stage
 * was a flat near-black slab beside the compound (the dark loam of `soil` has no rows and, seen from above in snow or at dusk, reads as a hole).
 * Lighter loam with ridges and furrows running front to back, so an unplanted plot reads as plowed ground. Colors are RGB triples (tested).
 */
export const PLOWED = { base: [112, 88, 62], ridge: [138, 110, 78], furrow: [78, 58, 40] } as const;
const luma = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const SOIL_BASE = [72, 52, 36] as const;
/** How much lighter the plowed base is than the garden loam (a test holds it above 1.4). */
export const plowedLift = (): number => luma(PLOWED.base) / luma(SOIL_BASE);

function paintPlowed(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(211);
  g.fillStyle = rgb(...PLOWED.base);
  g.fillRect(0, 0, N, N);
  // furrows run down the texture's y axis, eight to a tile: a ridge, then a furrow
  for (let i = 0; i < 8; i++) {
    const x = i * N / 8;
    g.fillStyle = rgb(...PLOWED.ridge); g.fillRect(x + N / 32, 0, N / 16, N);
    g.fillStyle = rgb(...PLOWED.furrow); g.fillRect(x + N / 8 * 0.62, 0, N / 24, N);
  }
  for (let k = 0; k < 420; k++) { const t = r(); g.fillStyle = `rgba(${t < 0.5 ? '60,44,30' : '150,122,90'},${0.25 + r() * 0.35})`; g.fillRect(r() * N, r() * N, 1 + r() * 3, 1 + r() * 3); }
  return c;
}

/** Tilled garden soil: dark loam with clods. */
function paintSoil(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(113);
  g.fillStyle = rgb(72, 52, 36);
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 500; k++) { const t = r(); g.fillStyle = `rgba(${t < 0.5 ? '40,28,18' : '110,84,60'},${0.3 + r() * 0.4})`; g.fillRect(r() * N, r() * N, 1 + r() * 4, 1 + r() * 3); }
  return c;
}

/** Sod over an earth-bermed roof: grass with patches of soil. */
function paintEarth(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  const r = lcg(127);
  g.fillStyle = rgb(76, 100, 52);   // (the meadow's own green: the old yellow-green read as a pale wedge beside the terrain)
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 600; k++) { const t = r(); g.fillStyle = `rgba(${t < 0.25 ? '84,68,46' : t < 0.7 ? '82,104,56' : '50,68,36'},${0.3 + r() * 0.4})`; g.fillRect(r() * N, r() * N, 1 + r() * 3, 2 + r() * 4); }
  return c;
}

/** Packed barn-floor earth: dry trodden clay with scuffed hoof tracks, pale chaff and a few dark damp patches (a floor, not a lawn). */
function paintPackedEarth(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  const r = lcg(131);
  g.fillStyle = rgb(112, 88, 62); g.fillRect(0, 0, N, N);
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '78,58,40' : '140,112,80'},${0.08 + r() * 0.12})`; g.beginPath(); g.ellipse(r() * N, r() * N, 10 + r() * 34, 6 + r() * 18, r() * 3, 0, Math.PI * 2); g.fill(); }
  for (let k = 0; k < 900; k++) { const t = r(); g.fillStyle = t < 0.35 ? `rgba(70,52,36,${0.25 + r() * 0.3})` : t < 0.8 ? `rgba(150,122,88,${0.25 + r() * 0.3})` : `rgba(206,184,120,${0.35 + r() * 0.3})`; g.fillRect(r() * N, r() * N, 1 + r() * 3, 1 + r() * (t > 0.8 ? 7 : 3)); }
  for (let k = 0; k < 14; k++) { g.strokeStyle = 'rgba(56,40,28,0.28)'; g.lineWidth = 1.4; g.beginPath(); const x = r() * N, y = r() * N; g.moveTo(x, y); g.quadraticCurveTo(x + 8, y + 4, x + 14 + r() * 10, y + (r() - 0.5) * 8); g.stroke(); }
  return c;
}

/** Pegboard: brown hardboard with a hole grid. */
function paintPegboard(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  g.fillStyle = rgb(150, 112, 74);
  g.fillRect(0, 0, N, N);
  g.fillStyle = 'rgba(40,26,16,0.85)';
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.beginPath(); g.arc(8 + i * 16, 8 + j * 16, 2.2, 0, Math.PI * 2); g.fill(); }
  return c;
}

/** Oil painting: mountains over a valley, a band of pines, a sky gradient; brushy. */
function paintLandscape(seed: number, sky: [string, string], hills: string[], water = false): () => HTMLCanvasElement {
  return () => {
    const N = 256;
    const [c, g] = canvas(N);
    const r = lcg(seed);
    const grd = g.createLinearGradient(0, 0, 0, N * 0.6);
    grd.addColorStop(0, sky[0]); grd.addColorStop(1, sky[1]);
    g.fillStyle = grd; g.fillRect(0, 0, N, N);
    if (sky[1].includes('230')) { g.fillStyle = 'rgba(255,220,140,0.9)'; g.beginPath(); g.arc(N * 0.7, N * 0.45, 18, 0, Math.PI * 2); g.fill(); }
    hills.forEach((col, k) => {
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, N);
      const base = N * (0.38 + k * 0.13);
      for (let x = 0; x <= N; x += 8) g.lineTo(x, base - (k === 0 ? 60 : 25) * Math.abs(Math.sin(x / (k === 0 ? 40 : 22) + seed)) - r() * 6);
      g.lineTo(N, N); g.fill();
      if (k === 0) { g.fillStyle = 'rgba(255,255,255,0.75)'; for (let x = 20; x < N; x += 60) { g.beginPath(); g.moveTo(x - 10, base - 38); g.lineTo(x + 6, base - 58); g.lineTo(x + 22, base - 38); g.fill(); } }
    });
    if (water) { g.fillStyle = 'rgba(90,130,170,0.85)'; g.fillRect(0, N * 0.72, N, N * 0.12); g.fillStyle = 'rgba(255,255,255,0.3)'; for (let i = 0; i < 20; i++) g.fillRect(r() * N, N * 0.72 + r() * N * 0.12, 10 + r() * 20, 1); }
    // pines in the foreground
    for (let i = 0; i < 14; i++) { const x = r() * N, y = N * (0.8 + r() * 0.2), h = 30 + r() * 40; g.fillStyle = 'rgba(25,45,30,0.9)'; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - h * 0.25, y); g.lineTo(x + h * 0.25, y); g.fill(); }
    // brush texture
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`; g.fillRect(r() * N, r() * N, 2 + r() * 6, 1 + r() * 2); }
    return c;
  };
}

/** A family photo: faded print, a few figures in front of a house / trees, white border. */
function paintPhoto(seed: number, people: number): () => HTMLCanvasElement {
  return () => {
    const N = 128;
    const [c, g] = canvas(N);
    const r = lcg(seed);
    g.fillStyle = '#eee8da'; g.fillRect(0, 0, N, N);
    const grd = g.createLinearGradient(0, 8, 0, N - 8);
    grd.addColorStop(0, '#9fb7c7'); grd.addColorStop(0.55, '#c8c2a2'); grd.addColorStop(1, '#6e7a4e');
    g.fillStyle = grd; g.fillRect(8, 8, N - 16, N - 22);
    g.fillStyle = 'rgba(80,60,40,0.8)'; g.fillRect(14, 40, 40, 34);
    g.fillStyle = 'rgba(60,40,30,0.9)'; g.beginPath(); g.moveTo(10, 42); g.lineTo(34, 24); g.lineTo(58, 42); g.fill();
    const cols = ['#7a2b22', '#2b4a7a', '#d0c090', '#3d5a3a', '#6a4a7a'];
    for (let i = 0; i < people; i++) {
      const x = 30 + i * (70 / people) + r() * 6, h = i >= 2 ? 30 : 46;
      g.fillStyle = cols[(i + seed) % cols.length]; g.fillRect(x - 6, N - 18 - h * 0.7, 12, h * 0.7);
      g.fillStyle = '#d8b090'; g.beginPath(); g.arc(x, N - 18 - h * 0.7 - 6, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(60,40,25,0.9)'; g.fillRect(x - 6, N - 18 - h * 0.7 - 12, 12, 4);
    }
    g.fillStyle = 'rgba(255,240,200,0.12)'; g.fillRect(0, 0, N, N);
    return c;
  };
}

/** A topographic quad map (contours, the creek in blue, a red route). */
function paintMap(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  g.fillStyle = '#e9e1c8'; g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(150,100,60,0.55)'; g.lineWidth = 1;
  for (let k = 0; k < 14; k++) { g.beginPath(); for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2, rr = 20 + k * 9 + 6 * Math.sin(t * 3 + k); const x = 110 + Math.cos(t) * rr, y = 120 + Math.sin(t) * rr * 0.8; if (a) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  g.strokeStyle = '#3d6fa8'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 200); g.bezierCurveTo(80, 170, 150, 230, N, 190); g.stroke();
  g.strokeStyle = '#b02a20'; g.setLineDash([6, 4]); g.lineWidth = 2; g.beginPath(); g.moveTo(30, 40); g.lineTo(110, 120); g.lineTo(220, 90); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#b02a20'; g.beginPath(); g.arc(110, 120, 5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(40,30,20,0.8)'; g.lineWidth = 4; g.strokeRect(2, 2, N - 4, N - 4);
  g.fillStyle = 'rgba(40,30,20,0.85)'; g.fillRect(10, N - 30, 90, 16);
  return c;
}

/** Vintage seed-catalogue poster: a big tomato and corn on a cream ground, a red title band. */
function paintSeedPoster(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  g.fillStyle = '#efe3c2'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#9c2f26'; g.fillRect(0, 0, N, 50);
  g.fillStyle = '#efe3c2'; for (let i = 0; i < 6; i++) g.fillRect(24 + i * 36, 16, 24, 18);
  g.fillStyle = '#c8392c'; g.beginPath(); g.arc(90, 150, 50, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4f8a34'; g.beginPath(); g.moveTo(70, 100); g.lineTo(90, 112); g.lineTo(110, 100); g.lineTo(90, 106); g.fill();
  g.fillStyle = '#e8c04a'; for (let y = 90; y < 230; y += 10) for (let x = 170; x < 200; x += 10) { g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#6f9a3c'; g.beginPath(); g.moveTo(160, 230); g.lineTo(185, 70); g.lineTo(165, 235); g.fill();
  g.fillStyle = 'rgba(60,40,20,0.8)'; g.fillRect(30, 215, 110, 10);
  return c;
}

/** Cross-stitch sampler: a border of hearts around a blocky HOME. */
function paintSampler(): HTMLCanvasElement {
  const N = 128;
  const [c, g] = canvas(N);
  g.fillStyle = '#f2ead6'; g.fillRect(0, 0, N, N);
  const st = (x: number, y: number, col: string) => { g.fillStyle = col; g.fillRect(x * 4, y * 4, 3, 3); };
  for (let i = 1; i < 31; i++) { st(i, 1, '#4a6a3a'); st(i, 30, '#4a6a3a'); st(1, i, '#4a6a3a'); st(30, i, '#4a6a3a'); }
  const H = ['10001', '10001', '11111', '10001', '10001'], O = ['01110', '10001', '10001', '10001', '01110'], Mm = ['10001', '11011', '10101', '10001', '10001'], E = ['11111', '10000', '11110', '10000', '11111'];
  [H, O, Mm, E].forEach((L, k) => L.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '1') st(5 + k * 6 + x, 13 + y, '#9c2f26'); })));
  for (const [hx, hy] of [[8, 6], [22, 6], [8, 23], [22, 23]]) for (const [dx, dy] of [[0, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [1, 3]]) st(hx + dx, hy + dy, '#c8392c');
  return c;
}

/** Gingham curtain fabric. */
function paintGingham(col: [number, number, number]): () => HTMLCanvasElement {
  return () => {
    const N = 64, k = 8, s = N / k;
    const [c, g] = canvas(N);
    g.fillStyle = '#f4efe2'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < k; i++) { g.fillStyle = rgb(col[0], col[1], col[2]).replace('rgb', 'rgba').replace(')', ',0.45)'); g.fillRect(i * s, 0, s / 2, N); g.fillRect(0, i * s, N, s / 2); }
    return c;
  };
}

/** Dense small-leaved foliage (hawthorn / rose hedge): layered leaf flecks with dark gaps. */
function paintLeaves(base: [number, number, number], seed: number): () => HTMLCanvasElement {
  return () => {
    const N = 256;
    const [c, g] = canvas(N);
    const r = lcg(seed);
    g.fillStyle = rgb(base[0] * 0.45, base[1] * 0.45, base[2] * 0.45); g.fillRect(0, 0, N, N);
    for (let i = 0; i < 2600; i++) {
      const t = 0.6 + r() * 0.75, x = r() * N, y = r() * N, a = r() * Math.PI;
      g.fillStyle = rgb(base[0] * t, base[1] * t, base[2] * t);
      g.beginPath(); g.ellipse(x, y, 2.2 + r() * 2.5, 1.2 + r() * 1.2, a, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(240,235,220,0.8)'; g.beginPath(); g.arc(r() * N, r() * N, 1.4, 0, Math.PI * 2); g.fill(); }
    return c;
  };
}

/**
 * Cap the sun's glint on a material: a flat field of glass at the mirror angle (a solar farm facing the noon sun, seen from the air) sent the whole highlight to the camera and drew as
 * flat white, like snow. The highlight now rises softly to `cap` and stops, so the glass keeps its blue with a sheen on it.
 */
function capGlint(m: THREE.MeshStandardMaterial, cap: number): THREE.MeshStandardMaterial {
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { vec3 gs = reflectedLight.directSpecular; reflectedLight.directSpecular = gs / ( 1.0 + max( gs.r, max( gs.g, gs.b ) ) / ${cap.toFixed(3)} ); }`);
  };
  m.customProgramCacheKey = () => `glint${cap}`;
  return m;
}

/** Solar panel face: dark blue cells with silver busbars and a frame line. */
function paintSolar(): HTMLCanvasElement {
  const N = 256;
  const [c, g] = canvas(N);
  g.fillStyle = '#1b2a4a'; g.fillRect(0, 0, N, N);
  const n = 6, m = 10, cw = N / n, ch = N / m;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const grd = g.createLinearGradient(i * cw, j * ch, (i + 1) * cw, (j + 1) * ch);
    grd.addColorStop(0, '#22375e'); grd.addColorStop(1, '#16243f');
    g.fillStyle = grd; g.fillRect(i * cw + 1.5, j * ch + 1.5, cw - 3, ch - 3);
  }
  g.fillStyle = 'rgba(200,205,215,0.55)';
  for (let i = 0; i < n; i++) for (const f of [0.33, 0.66]) g.fillRect(i * cw + cw * f, 0, 1, N);
  g.strokeStyle = '#b8bcc4'; g.lineWidth = 4; g.strokeRect(2, 2, N - 4, N - 4);
  return c;
}

const _cache = new Map<KitMaterialId, THREE.MeshStandardMaterial>();

/** Colours of the lit window by room (the three colour temperatures of game/atmosphere/hearth.ts `roomVariant`). */
const GLOW_COLOR: Partial<Record<KitMaterialId, THREE.Color>> = {
  glow_oil_b: new THREE.Color(1.0, 0.5, 0.2), glow_oil_c: new THREE.Color(1.0, 0.68, 0.33),
  glow_electric_b: new THREE.Color(1.0, 0.7, 0.42), glow_electric_c: new THREE.Color(1.0, 0.8, 0.58),
};
const SPILL_COLOR: Partial<Record<KitMaterialId, THREE.Color>> = {
  spill_oil: new THREE.Color(1.0, 0.6, 0.27), spill_oil_b: new THREE.Color(1.0, 0.5, 0.2), spill_oil_c: new THREE.Color(1.0, 0.68, 0.33),
  spill_electric: new THREE.Color(1.0, 0.78, 0.5), spill_electric_b: new THREE.Color(1.0, 0.7, 0.42), spill_electric_c: new THREE.Color(1.0, 0.8, 0.58),
};

let _pool: THREE.CanvasTexture | null = null;
/** A soft round pool of light (white centre to nothing at the edge, smooth falloff): the emissive map of every spill and hearth pool. */
function poolTexture(): THREE.CanvasTexture {
  if (_pool) return _pool;
  const n = 64, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d')!, g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [t, a] of [[0, 1], [0.25, 0.7], [0.55, 0.28], [0.8, 0.07], [1, 0]] as const) g.addColorStop(t, `rgba(255,255,255,${a})`);
  x.fillStyle = '#000'; x.fillRect(0, 0, n, n);   // (the emissive map reads colour, not alpha: black outside, the falloff as grey)
  x.fillStyle = g; x.fillRect(0, 0, n, n);
  _pool = new THREE.CanvasTexture(c);
  _pool.colorSpace = THREE.SRGBColorSpace;
  return _pool;
}

/** Shared flicker clock for the hearth materials (seconds), set by setWindowGlow. */
const HEARTH_T = { value: 0 };
/** Fire light that moves: the emissive is modulated by a few travelling sines of the position, so the glow licks instead of pulsing flat. */
function patchFlicker(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = sh => {
    sh.uniforms.uHearthT = HEARTH_T;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHearthP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHearthP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHearthT;\nvarying vec3 vHearthP;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float fl = 0.80 + 0.12 * sin(uHearthT * 9.0 + vHearthP.x * 55.0 + vHearthP.z * 40.0) + 0.08 * sin(uHearthT * 23.0 + vHearthP.y * 90.0 + vHearthP.x * 30.0); totalEmissiveRadiance *= fl; }');
  };
  m.customProgramCacheKey = () => 'hearth_flicker';
}


/**
 * Kit materials that get the cool night floor (engine/world/materials/nightFill.ts) and the multiple of the vegetation floor each takes: dark woods, iron and
 * paints read black in moonlight without it. Pale finishes (trim, lap_white, plaster, vinyl, stucco, enamel, linen, snow), glass, lamps and every glow
 * material are left out on purpose: they already out-shine the ground at night, and the fill is weighted by albedo and capped so it never beats them.
 */
export const NIGHT_FILL_SCALE: Partial<Record<KitMaterialId, number>> = {
  // furniture and fittings (no wall to keep the hue of): the strongest floor
  frame: 1.5, wood_dark: 2.2, wood_mid: 1.8, iron: 3, rubber: 3, steel: 1.8, steel_galv: 1.6, scaffold: 1.6, chimney_cap: 2.4, wire_mesh: 1.6, poly_tank: 2.4, blue_tank: 1.8, hide_black: 3,
  // walls, doors and decks: a lighter floor, since a cool fill on a red barn or a brown log wall turns it gray-lilac (the barn did at 2.7)
  timber_lap: 1.3, board_batten: 1.2, log_wall: 1.5, log_end: 1.5, deck: 1.8, door: 1.5, metal_siding: 1.4, fieldstone: 1.8, concrete: 1.4,
  // painted and colored finishes: barely more than the ground's own fill so they keep their color
  paint_red: 1.1, paint_green: 1.1, paint_yellow: 0.9, paint_bunker: 1.5, trim_dark: 2, trim_green: 1.4, trim_red: 1.4, trim_blue: 1.4, door_blue: 1.4,
  lap_sage: 1.1, lap_blue: 1.1, lap_butter: 0.9, lap_red: 1.1, lap_grey: 1.2, brick: 1.1,
  container_red: 0.9, container_blue: 0.9, container_green: 0.9, container_tan: 0.8, container_black: 2.4, container_rust: 1,
  shell_blue: 0.9, shell_rust: 0.9, shell_tan: 0.8, shell_green: 0.9, shell_forest: 1.2, shell_navy: 1.4, shell_grey: 0.8,
};

function texMat(id: KitMaterialId, paint: () => HTMLCanvasElement, strength: number, roughness: number, metalness = 0, ns = 1): THREE.MeshStandardMaterial {
  const cv = paint();
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const k = 1 / (TEX_WORLD[id] ?? 1);
  map.repeat.set(k, k);
  const nm = generateNormalMap(cv, strength);
  nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
  nm.repeat.set(k, k);
  return new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(ns, ns), roughness, metalness });
}

/** A material made outside the kit that takes the same albedo-weighted moon-fill floor (0 by day). `scale` multiplies the floor. */
export function nightFilled<T extends THREE.MeshStandardMaterial>(mat: T, scale = 1.6): T { addNightFill(mat, VEG_NIGHT, scale); return mat; }

/** Self-light of a lit walkway's ceiling (the bulbs' bounce) by day and at night, when the eye is open wider. */
const STAINED_DAY = 0.12;
/** How hard lamplight shows through colored glass at night: strong enough to read across the yard, below where the tone curve bleaches it. */
const STAINED_LIT = 0.42;
const LINK_CEILING_DAY = 0.3, LINK_CEILING_NIGHT = 0.24;
/** The same for its walls and floor (`link_lining`): brightest beside each bulb, so by day it hardly shows and at night it is the light in there. */
const LINK_LINING_DAY = 0.12, LINK_LINING_NIGHT = 0.5;
/**
 * How strongly the bulb over the middle of each bay lights a point of the bay's wall or floor (0..1 of the brightest wall point), with its neighbors two bays
 * either way. `s` 0..1 along the bay; `t` 0..1 up the wall, or across the floor. Distances are in bays (a bay is 3 m: walls 2.3 m apart, bulb 2.7 m up).
 */
export function linkLight(part: 'wall' | 'floor', s: number, t: number): number {
  const lampH = 0.9, half = 0.33; let e = 0;
  for (let k = -2; k <= 2; k++) {
    const dx = s - 0.5 - k, dy = part === 'wall' ? lampH - t * 0.97 : lampH, dz = part === 'wall' ? half : (t - 0.5) * 2 * half;
    const r2 = dx * dx + dy * dy + dz * dz, n = part === 'wall' ? half : lampH * 2;   // (the floor is dark planks: twice its share, or it stays a black strip)
    e += n / Math.pow(r2, 1.5);
  }
  return Math.min(1, 0.1 + 0.9 * e * half * half);   // (a tenth is bounce from the plaster ceiling)
}
/** One bay of a lit walkway's inside: rammed earth over a plank floor, plain, or as the bulbs light it (the emissive map; no real light is added). */
function paintLinkLining(lit: boolean): HTMLCanvasElement {
  const N = 256, [c, g] = canvas(N), fh = Math.round(N * LINING_FLOOR_V), wh = Math.round(N * (1 - LINING_WALL_V));
  const ad = paintAdobe(), dk = paintDeck();
  g.drawImage(ad, 0, 0, ad.width * 0.55, ad.height * 0.53, 0, 0, N, N - fh);
  g.drawImage(dk, 0, 0, dk.width, dk.height * 0.76, 0, N - fh, N, fh);
  if (!lit) return c;
  const img = g.getImageData(0, 0, N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wall = y < N - fh, l = wall ? linkLight('wall', (x + 0.5) / N, Math.max(0, 1 - y / wh)) : linkLight('floor', (x + 0.5) / N, (N - y - 0.5) / fh), m = Math.pow(l, 1 / 2.2), q = (y * N + x) * 4;
    for (let k = 0; k < 3; k++) img.data[q + k] *= m;
  }
  g.putImageData(img, 0, 0);
  return c;
}
/** One bay of a glazed walkway's wall as the bulbs light it (u along the bay, v up the wall): light only, tinted by the material. */
function paintLinkGlow(): HTMLCanvasElement {
  const N = 32, [c, g] = canvas(N), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = 255 * Math.pow(linkLight('wall', (x + 0.5) / N, 1 - (y + 0.5) / N), 1 / 2.2), q = (y * N + x) * 4; img.data[q] = img.data[q + 1] = img.data[q + 2] = v; img.data[q + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
/**
 * What the lamps of a walkway throw at night (`link_haze`, added over what is there): the lower half of v is the plank floor with a pool under the bay's bulb, the upper half the
 * faint light standing in the glass (`LINK_HAZE_WALL` of the pool's strength).
 */
function paintLinkHaze(): HTMLCanvasElement {
  const N = 128, [c, g] = canvas(N), dk = paintDeck();
  g.drawImage(dk, 0, 0, dk.width, dk.height * 0.76, 0, N / 2, N, N / 2);
  const img = g.getImageData(0, 0, N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = (y * N + x) * 4, s = (x + 0.5) / N;
    if (y < N / 2) { const v = 255 * Math.pow(LINK_HAZE_WALL * linkLight('wall', s, 1 - (y + 0.5) / (N / 2)), 1 / 2.2); img.data[q] = img.data[q + 1] = img.data[q + 2] = v; continue; }
    const m = Math.pow(linkPool(s, (y + 0.5 - N / 2) / (N / 2)), 1 / 2.2);   // (the boards' own grain, lifted: a flat veil over them read as fog)
    for (let k = 0; k < 3; k++) img.data[q + k] = Math.min(255, 60 + img.data[q + k] * 1.6) * m;
  }
  g.putImageData(img, 0, 0);
  return c;
}
const LINK_HAZE_WALL = 0.4;
/** The pool one bulb throws on the boards (`s` 0..1 along the bay, `t` 0..1 across): bright under the lamp, a third of it halfway to the next, so each lamp has its own pool. */
export function linkPool(s: number, t: number): number {
  const dx = (s - 0.5) / 0.3, dz = (t - 0.5) / 0.55;
  return 0.16 + 0.84 * Math.exp(-(dx * dx + dz * dz));
}
const LINK_FRAME_DAY = 0.05, LINK_FRAME_NIGHT = 0.62, LINK_HAZE_NIGHT = 0.5;

/** Shared kit material (cached; never dispose these per building). */
export function kitMaterial(id: KitMaterialId): THREE.MeshStandardMaterial {
  let m = _cache.get(id);
  if (m) return m;
  switch (id) {
    case 'timber_lap': m = texMat(id, paintLapSiding, 2.2, 0.86, 0, 0.8); break;
    case 'fieldstone': m = texMat(id, paintFieldstone, 3.5, 0.92, 0, 1.2); break;
    case 'ashlar': m = texMat(id, paintAshlar, 2.4, 0.9, 0, 1); break;
    case 'copper_roof': m = texMat(id, () => paintCopper(0), 0.8, 0.42, 0.55, 0.5); break;
    case 'copper_brown': m = texMat(id, () => paintCopper(1), 0.9, 0.55, 0.4, 0.5); break;
    case 'verdigris': m = texMat(id, () => paintCopper(2), 1.0, 0.78, 0.12, 0.6); break;
    case 'bronze': m = new THREE.MeshStandardMaterial({ color: 0x8a6434, roughness: 0.42, metalness: 0.7 }); break;
    case 'brass': m = new THREE.MeshStandardMaterial({ color: 0xc79a45, roughness: 0.3, metalness: 0.75 }); break;
    // colored glass: 'stained' is a dark window; 'stained_lit' the same glass with lamps behind it (Atmosphere swaps them with the building's lamp)
    case 'stained': case 'stained_lit': { const t = id === 'stained_lit' ? kitMaterial('stained').map! : new THREE.CanvasTexture(paintStained()); t.colorSpace = THREE.SRGBColorSpace; m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.25, metalness: 0.1, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: STAINED_DAY }); break; }
    case 'metal_roof': m = texMat(id, paintMetalRoof, 2.0, 0.55, 0.35, 0.9); break;
    case 'metal_roof_green': m = texMat(id, () => paintMetalRoof([46, 84, 62]), 2.0, 0.5, 0.4, 0.9); break;
    case 'metal_roof_grey': m = texMat(id, () => paintMetalRoof([104, 110, 116]), 2.0, 0.5, 0.45, 0.9); break;
    case 'adobe': m = texMat(id, paintAdobe, 1.2, 0.97, 0, 0.8); break;
    case 'plaster': m = texMat(id, paintPlaster, 1.2, 0.9, 0, 0.8); break;
    case 'link_ceiling': { m = texMat(id, paintPlaster, 1.2, 0.9, 0, 0.8); m.emissive.set(0xffeedd); m.emissiveMap = m.map; m.emissiveIntensity = LINK_CEILING_DAY; break; }
    case 'link_lining': { const cv = paintLinkLining(false); m = texMat(id, () => cv, 1.2, 0.95, 0, 0.8); const lit = new THREE.CanvasTexture(paintLinkLining(true)); lit.colorSpace = THREE.SRGBColorSpace; m.emissive.set(0xffe6c4); m.emissiveMap = lit; m.emissiveIntensity = LINK_LINING_DAY; break; }
    case 'link_frame': case 'link_haze': {
      const glow = new THREE.CanvasTexture(id === 'link_frame' ? paintLinkGlow() : paintLinkHaze()); glow.wrapS = THREE.RepeatWrapping; glow.colorSpace = THREE.SRGBColorSpace;
      m = id === 'link_frame' ? new THREE.MeshStandardMaterial({ color: 0x6f757b, roughness: 0.7, metalness: 0.1, emissive: 0xc8a878, emissiveMap: glow, emissiveIntensity: LINK_FRAME_DAY })
        : new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, emissive: 0xffd9a8, emissiveMap: glow, emissiveIntensity: 0 });
      if (id === 'link_haze') m.visible = false;
      break;
    }
    case 'deck': m = texMat(id, paintDeck, 1.6, 0.85); break;
    case 'door': m = texMat(id, paintDoor, 1.5, 0.75); break;
    case 'trim': m = new THREE.MeshStandardMaterial({ color: 0xcdc5b0, roughness: 0.78 }); break;   // (was 0xe9e2cf: cream trim against dark walls in moonlight read as a bright outline around every roof and corner at night; a static albedo trim-down, a night dim like VEG_NIGHT would be the full fix)
    case 'frame': m = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.8 }); break;   // fresh-sawn studs
    case 'scaffold': m = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.45, metalness: 0.6 }); break;
    case 'string': m = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6, emissive: new THREE.Color(0.3, 0.08, 0) }); break;
    case 'chimney_cap': m = new THREE.MeshStandardMaterial({ color: 0x5a5650, roughness: 0.6, metalness: 0.3 }); break;
    // see-through (rooms are furnished); a little reflection, warm glow from the lamps at night
    case 'glass': {
      const gm = new THREE.MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false });
      // (three scales the scene's reflection with scene.environmentIntensity and ignores material.envMapIntensity unless the material owns an envMap: so the pane scales its own indirect specular, 1 by day, 0.2 at night, driven by setWindowGlow)
      const env = { value: 1 };
      gm.userData.glassEnv = env;
      gm.userData.uvFree = true;   // (the patch reads no uv: the pane's geometry still drops its UV set and still shares with the other panes, engine/world/geometry/compactGeometry)
      gm.onBeforeCompile = sh => { sh.uniforms['uGlassEnv'] = env; sh.fragmentShader = 'uniform float uGlassEnv;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.indirectSpecular *= uGlassEnv;'); };
      gm.customProgramCacheKey = () => 'glass_env';
      m = gm; break;
    }
    // lit windows from outside: one-sided (faces out), invisible by day
    case 'glow': m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, emissive: new THREE.Color(1.0, 0.72, 0.42), emissiveMap: glowAtlas(), emissiveIntensity: 0, side: THREE.FrontSide }); m.visible = false; break;
    // per-building window light (atmosphere/nightLife): oil lamp, electric light, blackout curtain, dark
    case 'glow_oil': case 'glow_electric': case 'glow_curtain': case 'glow_off': {
      const e = id === 'glow_oil' ? new THREE.Color(1.0, 0.6, 0.27) : id === 'glow_electric' ? new THREE.Color(1.0, 0.78, 0.5) : new THREE.Color(0.32, 0.12, 0.05);
      m = new THREE.MeshStandardMaterial({ color: id === 'glow_curtain' ? 0x1a1512 : 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, emissive: e, emissiveMap: glowAtlas(), emissiveIntensity: 0, side: THREE.FrontSide });
      m.visible = false; break;
    }
    // the light a lit room throws outside and on its floor: a soft additive pool, invisible until the building's lamp is lit
    // (Atmosphere swaps the per-building variants); 'spill_glow' is what a building is built with
    case 'spill_glow': case 'spill_off': case 'spill_oil': case 'spill_oil_b': case 'spill_oil_c': case 'spill_electric': case 'spill_electric_b': case 'spill_electric_c': {
      m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, emissive: SPILL_COLOR[id] ?? new THREE.Color(1, 0.6, 0.27), emissiveMap: poolTexture(), emissiveIntensity: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      // (the fragment stage sees an instance color as USE_COLOR, not USE_INSTANCING_COLOR; an instance color tints the pool's light: the arcology's purple-white grow-light pool; other pools have no instance color and are unchanged)
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= vColor.rgb;\n#endif'); };
      m.customProgramCacheKey = () => 'spillTint2';
      m.visible = false; break;
    }
    // per-room colour temperature of the lit window (oil 2000-2400 K, electric 2700-3300 K)
    case 'glow_dim': {
      m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, emissive: new THREE.Color(1.0, 0.55, 0.22), emissiveMap: glowAtlas(), emissiveIntensity: 0, side: THREE.FrontSide });
      m.visible = false; break;
    }
    case 'glow_oil_b': case 'glow_oil_c': case 'glow_electric_b': case 'glow_electric_c': {
      m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, emissive: GLOW_COLOR[id], emissiveMap: glowAtlas(), emissiveIntensity: 0, side: THREE.FrontSide });
      m.visible = false; break;
    }
    // the fire: the glow in the stove door and the pool it throws on the floor (one additive, flickering mesh per home); lit by the hearth's fire level, not the lamp
    case 'hearth_glow': { m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, emissive: new THREE.Color(1.0, 0.3, 0.05), emissiveMap: poolTexture(), emissiveIntensity: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); patchFlicker(m); m.visible = false; break; }
    case 'wool_grey': m = new THREE.MeshStandardMaterial({ color: 0x8a8782, roughness: 1 }); break;
    case 'herb_green': m = new THREE.MeshStandardMaterial({ color: 0x5f7a45, roughness: 0.95 }); break;
    case 'herb_dry': m = new THREE.MeshStandardMaterial({ color: 0x9a8a55, roughness: 0.95 }); break;
    case 'garlic': m = new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.85 }); break;
    // the winter roof: snow slabs that rise with the snow and icicles on the gutters; not drawn (material.visible) until it snows
    case 'snow': { const mm = new THREE.MeshStandardMaterial({ color: 0xe9eff7, roughness: 0.92 }); mm.visible = false; patchSnowSlab(mm); m = mm; break; }
    case 'pine_panel': m = texMat(id, paintPinePanel, 1.2, 0.7); break;
    case 'wood_dark': m = new THREE.MeshStandardMaterial({ color: 0x5a3b24, roughness: 0.6 }); break;
    case 'wood_mid': m = new THREE.MeshStandardMaterial({ color: 0x9a6a3e, roughness: 0.65 }); break;
    case 'iron': m = new THREE.MeshStandardMaterial({ color: 0x1e1e1f, roughness: 0.55, metalness: 0.7 }); break;
    case 'enamel': m = new THREE.MeshStandardMaterial({ color: 0xdcd8ce, roughness: 0.35 }); break;
    case 'crockery': m = new THREE.MeshStandardMaterial({ color: 0x8fa6b6, roughness: 0.35 }); break;
    case 'linen': m = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.9 }); break;
    case 'quilt_red': m = texMat(id, paintQuilt([168, 52, 44], 81), 0.6, 0.95); break;
    case 'quilt_blue': m = texMat(id, paintQuilt([52, 78, 128], 83), 0.6, 0.95); break;
    case 'rug': m = texMat(id, paintRug, 0.8, 0.95); break;
    case 'books': m = texMat(id, paintBooks, 0.8, 0.8); break;
    case 'lamp': m = new THREE.MeshStandardMaterial({ color: 0xffe6b0, roughness: 0.3, emissive: new THREE.Color(1.0, 0.75, 0.4), emissiveIntensity: 0.4, transparent: true, opacity: 0.85 }); break;
    case 'cutcap': m = new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.9 }); break;
    case 'concrete': m = texMat(id, paintConcrete, 1.2, 0.92); break;
    case 'metal_siding': m = texMat(id, paintMetalSiding, 2.5, 0.5, 0.5); break;
    case 'log_wall': m = texMat(id, paintLogWall, 4, 0.85, 0, 1.4); break;
    case 'log_end': m = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.85 }); break;
    case 'board_batten': m = texMat(id, paintBoardBatten, 2, 0.85); break;
    case 'lap_white': m = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); break;
    case 'lap_sage': { const mm = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); mm.color.setRGB(0.55, 0.67, 0.52); m = mm; break; }
    case 'lap_blue': { const mm = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); mm.color.setRGB(0.46, 0.60, 0.80); m = mm; break; }
    case 'lap_butter': { const mm = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); mm.color.setRGB(0.88, 0.74, 0.42); m = mm; break; }
    case 'lap_red': { const mm = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); mm.color.setRGB(0.62, 0.22, 0.18); m = mm; break; }
    case 'lap_grey': { const mm = texMat(id, paintLapWhite, 2.0, 0.85, 0, 0.7); mm.color.setRGB(0.48, 0.51, 0.54); m = mm; break; }
    case 'brick': m = texMat(id, paintBrick, 2.0, 0.9, 0, 1.0); break;
    case 'metal_roof_red': m = texMat(id, () => paintMetalRoof([128, 52, 40]), 2.0, 0.5, 0.4, 0.9); break;
    case 'trim_dark': m = new THREE.MeshStandardMaterial({ color: 0x3b3a36, roughness: 0.7 }); break;
    case 'trim_green': m = new THREE.MeshStandardMaterial({ color: 0x3d5a45, roughness: 0.65 }); break;
    case 'trim_red': m = new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.65 }); break;
    case 'trim_blue': m = new THREE.MeshStandardMaterial({ color: 0x3f6a8c, roughness: 0.65 }); break;
    case 'door_blue': m = new THREE.MeshStandardMaterial({ color: 0x2f5f86, roughness: 0.6 }); break;
    case 'vinyl': m = texMat(id, paintVinyl, 1.2, 0.55, 0, 0.5); break;
    case 'shingle': m = texMat(id, paintShingle, 2.2, 0.9, 0, 0.9); break;
    case 'stucco': m = texMat(id, paintStucco, 1.6, 0.93, 0, 0.8); break;
    case 'sod': m = texMat(id, paintSod, 2.4, 0.98, 0, 1.0); break;
    case 'shake': m = texMat(id, paintShake, 3.0, 0.9, 0, 1.1); break;
    case 'wire_mesh': {
      const mm = texMat(id, paintMesh, 0.5, 0.5, 0.6);
      mm.transparent = true; mm.alphaTest = 0.3; mm.side = THREE.DoubleSide; mm.normalMap = null;
      m = mm; break;
    }
    case 'straw': m = texMat(id, paintStraw, 1, 0.95); break;
    case 'plowed': { const pm = texMat(id, paintPlowed, 1.6, 0.97); pm.emissive.set(0x3a342c); pm.emissiveIntensity = 0; m = pm; break; }
    case 'soil': { const sm = texMat(id, paintSoil, 2, 0.98); sm.emissive.set(0x2c2822); sm.emissiveIntensity = 0; m = sm; break; }
    case 'earth': { const em = texMat(id, paintEarth, 1.5, 0.97); em.emissive.set(0x24352a); em.emissiveIntensity = 0; m = em; break; }   // (the sod of a berm or a mound keeps a little moon value: a root cellar printed as a black ball at night)
    case 'packed_earth': m = texMat(id, paintPackedEarth, 1.8, 0.98); break;
    case 'pegboard': m = texMat(id, paintPegboard, 1, 0.8); break;
    case 'crop': m = new THREE.MeshStandardMaterial({ color: 0x4f8a34, roughness: 0.85 }); break;
    case 'grain': m = new THREE.MeshStandardMaterial({ color: 0xb8913f, roughness: 0.9 }); break;
    case 'panel_steel': m = texMat(id, paintPanelSteel(201, 1), 1.6, 0.55, 0.2, 0.9); (m as THREE.MeshStandardMaterial).color.set(0x6a7c90); (m as THREE.MeshStandardMaterial).emissive.set(0x546474); break;
    case 'panel_dark': m = texMat(id, paintPanelSteel(202, 0.9), 1.6, 0.6, 0.2, 0.9); (m as THREE.MeshStandardMaterial).color.set(0x3e4a5a); (m as THREE.MeshStandardMaterial).emissive.set(0x40505f); break;
    case 'panel_light': m = texMat(id, paintPanelSteel(203, 1), 1.4, 0.45, 0.25, 0.8); (m as THREE.MeshStandardMaterial).color.set(0xb4c2d0); (m as THREE.MeshStandardMaterial).emissive.set(0x606e7c); break;
    case 'steel': m = new THREE.MeshStandardMaterial({ color: 0x7c8186, roughness: 0.4, metalness: 0.75 }); break;
    // galvanized, painted-over panel steel: a big sally-port wall at metalness 0.75 mirrored only the dark sky and read as a navy slab
    // (a painted sage-khaki: the cool-gray tint read bluish in shade, where the sky is the only light; a warm base keeps it neutral there)
    case 'steel_galv': m = new THREE.MeshStandardMaterial({ color: 0x978f6c, roughness: 0.78, metalness: 0 }); break;
    case 'copper': m = new THREE.MeshStandardMaterial({ color: 0xb8734a, roughness: 0.35, metalness: 0.85 }); break;
    case 'lead': m = new THREE.MeshStandardMaterial({ color: 0x4f5659, roughness: 0.55, metalness: 0.5 }); break;
    case 'rubber': m = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.9 }); break;
    case 'gauge': m = new THREE.MeshStandardMaterial({ color: 0xeeeadc, roughness: 0.4, emissive: new THREE.Color(0.05, 0.05, 0.04) }); break;
    case 'paint_red': m = new THREE.MeshStandardMaterial({ color: 0x9c2f26, roughness: 0.6 }); break;
    case 'whitewash': m = texMat(id, paintWhitewash, 1.0, 0.9); break;
    // damp poured floor: darker, a little shine where the light catches the wet
    case 'wet_concrete': { const mm = texMat(id, paintConcrete, 1.0, 0.32, 0.15); mm.color.setRGB(0.62, 0.6, 0.56); m = mm; break; }
    case 'bulb': m = new THREE.MeshStandardMaterial({ color: 0xfff0d0, roughness: 0.2, emissive: new THREE.Color(1.0, 0.78, 0.5), emissiveIntensity: 1.6 }); break;
    case 'paint_dado': m = new THREE.MeshStandardMaterial({ color: 0x6b7a58, roughness: 0.75 }); break;
    case 'paint_bunker': m = new THREE.MeshStandardMaterial({ color: 0xcfc9b2, roughness: 0.85 }); break;
    case 'bulkhead': m = new THREE.MeshStandardMaterial({ color: 0xffe2b0, roughness: 0.4, emissive: new THREE.Color(1.0, 0.8, 0.55), emissiveIntensity: 0.45 }); break;
    case 'paint_yellow': m = new THREE.MeshStandardMaterial({ color: 0xd9a92a, roughness: 0.55 }); break;
    case 'paint_green': m = new THREE.MeshStandardMaterial({ color: 0x3f5f3a, roughness: 0.6 }); break;
    case 'art_mountains': m = texMat(id, paintLandscape(3, ['rgb(120,160,200)', 'rgb(200,215,225)'], ['rgb(110,120,140)', 'rgb(70,100,70)', 'rgb(90,120,60)']), 0.4, 0.6); break;
    case 'art_sunset': m = texMat(id, paintLandscape(7, ['rgb(90,70,120)', 'rgb(240,170,90)'], ['rgb(70,60,90)', 'rgb(60,70,60)']), 0.4, 0.6); break;
    case 'art_lake': m = texMat(id, paintLandscape(11, ['rgb(150,190,220)', 'rgb(230,230,215)'], ['rgb(120,130,150)', 'rgb(80,110,80)'], true), 0.4, 0.6); break;
    case 'photo_family': m = texMat(id, paintPhoto(5, 4), 0.2, 0.35); break;
    case 'photo_couple': m = texMat(id, paintPhoto(9, 2), 0.2, 0.35); break;
    case 'poster_map': m = texMat(id, paintMap, 0.3, 0.8); break;
    case 'poster_seeds': m = texMat(id, paintSeedPoster, 0.3, 0.8); break;
    case 'sampler': m = texMat(id, paintSampler, 0.8, 0.95); break;
    case 'curtain': m = texMat(id, paintGingham([60, 90, 140]), 0.6, 0.95); (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide; break;
    case 'curtain_red': m = texMat(id, paintGingham([170, 50, 40]), 0.6, 0.95); (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide; break;
    case 'solar_cell': m = capGlint(texMat(id, paintSolar, 0.3, 0.32, 0.1), 0.12); break;
    case 'poly_tank': m = new THREE.MeshStandardMaterial({ color: 0x3b4a32, roughness: 0.55 }); break;
    case 'blue_tank': m = new THREE.MeshStandardMaterial({ color: 0x3a63a0, roughness: 0.4, metalness: 0.2 }); break;
    case 'flowers': m = new THREE.MeshStandardMaterial({ color: 0xe0a33a, roughness: 0.6, emissive: new THREE.Color(0.12, 0.06, 0) }); break;
    case 'hedge': m = texMat(id, paintLeaves([52, 84, 44], 131), 3.5, 0.9, 0, 1.6); break;
    case 'hedge2': m = texMat(id, paintLeaves([70, 96, 48], 137), 3.5, 0.9, 0, 1.6); break;
    // twin-wall polycarbonate: milky, lets the light through, seen from both sides
    case 'arcology': m = new THREE.MeshStandardMaterial({ color: 0xc4e8f4, roughness: 0.4, metalness: 0.3, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color(0.18, 0.5, 0.62), emissiveIntensity: 0.12 }); break;
    case 'dome_glass': m = new THREE.MeshStandardMaterial({ color: 0x9fb4c0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false }); break;
    case 'dome_polycarb': m = new THREE.MeshStandardMaterial({ color: 0xdfeef0, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }); break;
    case 'polycarb': m = new THREE.MeshStandardMaterial({ color: 0xdfeef0, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }); break;
    case 'aluminum': m = new THREE.MeshStandardMaterial({ color: 0xc4c8cc, roughness: 0.35, metalness: 0.7 }); break;
    case 'boat_paint': m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.05 }); break;
    case 'fruit': m = new THREE.MeshStandardMaterial({ color: 0xc23a22, roughness: 0.45 }); break;
    case 'fruit_cherry': m = new THREE.MeshStandardMaterial({ color: 0x7a0f1c, roughness: 0.3 }); break;
    case 'fruit_plum': m = new THREE.MeshStandardMaterial({ color: 0x4a2a5e, roughness: 0.4 }); break;
    // blossom: soft, a little emissive so a spring morning's white reads against the leaf (pink-white apple, white pear and plum, the cherry's pinker white)
    case 'blossom_apple': m = new THREE.MeshStandardMaterial({ color: 0xf6d6df, roughness: 0.85, emissive: new THREE.Color(0.16, 0.1, 0.12) }); break;
    case 'blossom_pear': m = new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.85, emissive: new THREE.Color(0.14, 0.14, 0.13) }); break;
    case 'blossom_cherry': m = new THREE.MeshStandardMaterial({ color: 0xfbe9ee, roughness: 0.85, emissive: new THREE.Color(0.15, 0.11, 0.12) }); break;
    case 'blossom_plum': m = new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.85, emissive: new THREE.Color(0.13, 0.13, 0.12) }); break;
    // a dark green-brown pond: glossy, a little clear so the fish show through, doubled-sided for the reservoir edge
    case 'pond_water': m = new THREE.MeshStandardMaterial({ color: 0x2f5a52, roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); break;
    // a moat: the shared still-water shader (dark, fresnel sky reflection, ripples) with a muddy bank and a faint foam line; the ribbon carries aSide (0..1 across)
    case 'moat_water': {
      const mm = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      patchWaterMaterial(mm, {
        key: 'moat', look: WATER_LOOKS.moat, attributes: { aSide: 'float' },
        depthGLSL: 'float mD = abs(v_aSide * 2.0 - 1.0); wDepth = 1.0 - smoothstep(0.3, 1.0, mD) * 0.85; wEdge = smoothstep(0.78, 1.0, mD);',
        rippleScale: 0.5, detailFade: [20, 90],
      });
      m = mm; break;
    }
    case 'fish': m = new THREE.MeshStandardMaterial({ color: 0x9aa8a0, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }); break;
    case 'crayfish': m = new THREE.MeshStandardMaterial({ color: 0x8a3a24, roughness: 0.6 }); break;
    case 'sheepwool': m = new THREE.MeshStandardMaterial({ color: 0xe9e4d4, roughness: 0.95 }); break;
    case 'hide_tan': m = new THREE.MeshStandardMaterial({ color: 0xb98a58, roughness: 0.9 }); break;
    case 'hide_pink': m = new THREE.MeshStandardMaterial({ color: 0xe3b0a4, roughness: 0.85 }); break;
    case 'hide_black': m = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.9 }); break;
    case 'hive_white': m = new THREE.MeshStandardMaterial({ color: 0xece8dc, roughness: 0.7 }); break;
    case 'bee_gold': m = new THREE.MeshStandardMaterial({ color: 0xd9a21c, roughness: 0.6 }); break;
    case 'gravel': m = texMat(id, paintGravel, 3.0, 0.95, 0, 1.3); break;
    case 'pavers': m = texMat(id, paintPavers, 2.0, 0.9); break;
    case 'floorboards': m = texMat(id, paintFloorboards, 1.4, 0.6); break;
    // an oil drip on the slab: dark, a little sheen, laid just above the floor
    case 'age_wear': m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); break;
    case 'oil_stain': m = new THREE.MeshStandardMaterial({ color: 0x1d1a16, roughness: 0.3, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); break;
    case 'hedge_berry': m = new THREE.MeshStandardMaterial({ color: 0xa3261e, roughness: 0.5 }); break;
    case 'food_slot': case 'sick_slot': m = new THREE.MeshStandardMaterial({ visible: false }); break;
    // the wall of screens: one shared atlas the painter redraws (buildkit/screenFeeds.ts); it glows in the dark bunker
    case 'screens': { const tex = screenTexture(); m = new THREE.MeshStandardMaterial({ color: 0x000000, map: tex, emissive: new THREE.Color(1, 1, 1), emissiveMap: tex, emissiveIntensity: 0.95, roughness: 0.3, metalness: 0.1 }); break; }
    case 'sitemap': m = new THREE.MeshStandardMaterial({ map: siteMapTexture(), roughness: 0.9 }); break;
    case 'led_green': m = new THREE.MeshStandardMaterial({ color: 0x103a18, roughness: 0.4, emissive: new THREE.Color(0.2, 1, 0.3), emissiveIntensity: 1.6 }); break;
    case 'led_red': m = new THREE.MeshStandardMaterial({ color: 0x3a1010, roughness: 0.4, emissive: new THREE.Color(1, 0.15, 0.1), emissiveIntensity: 1.6 }); break;
    case 'rust': m = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 0.85, metalness: 0.45 }); break;
    case 'led_amber': m = new THREE.MeshStandardMaterial({ color: 0x3a2a08, roughness: 0.4, emissive: new THREE.Color(1, 0.65, 0.1), emissiveIntensity: 1.4 }); break;
    case 'shell_blue': case 'shell_rust': case 'shell_tan': case 'shell_green': case 'shell_forest': case 'shell_navy': case 'shell_grey': {
      const tint = { shell_blue: 0x4f78a8, shell_rust: 0xc4724a, shell_tan: 0xc9ad80, shell_green: 0x5f8a5a, shell_forest: 0x5a9a70, shell_navy: 0x5478b0, shell_grey: 0xaeb3b6 }[id];
      const mm = texMat(id, paintShellSteel, 1.4, 0.55, 0.04);
      mm.color.set(tint);
      m = mm; break;
    }
    case 'container_red': case 'container_blue': case 'container_green': case 'container_tan': case 'container_black': case 'container_rust': {
      const tint = { container_red: 0xb0473a, container_blue: 0x4a6f9a, container_green: 0x6f8f62, container_tan: 0xc7aa7c, container_black: 0x2a2c30, container_rust: 0xa8663c }[id];
      const mm = texMat(id, paintMetalSiding, 2.5, 0.6, 0.4);
      mm.color.set(tint).multiplyScalar(1.6);
      m = mm; break;
    }
  }
  if (!m) { noteIntegrity('unknown-material', String(id), 'fell back to the neutral kit material'); m = new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 0.9 }); }   // (a missing id is a plain gray-brown, never a crash)
  m.name = `kit_${id}`;
  const wc = WEAR_CLASS[id];
  if (wc) patchWear(m, wc);
  const nf = NIGHT_FILL_SCALE[id];
  if (nf) addNightFill(m, VEG_NIGHT, nf);   // (the moon-fill floor: a dark prop or wall in the lee of the moon printed pure black at night; albedo-weighted and capped, 0 by day)
  _cache.set(id, m);
  return m;
}

/** Light materials that take a night dim (see setWindowGlow), and how much albedo they lose at full night. */
const NIGHT_DIM_IDS: readonly KitMaterialId[] = ['trim', 'frame', 'lap_white', 'plaster', 'vinyl', 'stucco'];
/** Trim and framing dim with a warm bias at night (moonlight on cream paint printed cold white). */
const NIGHT_TRIM_WARM: readonly [number, number, number] = [1.1, 0.98, 0.62];
/** Roofs keep their color at night: a red or brown roof under blue moonlight and a sky reflection printed purple, so the blue channel drops and the reflection fades. */
const NIGHT_ROOF_IDS: readonly KitMaterialId[] = ['metal_roof', 'metal_roof_red', 'metal_roof_green', 'metal_roof_grey', 'shingle', 'shake'];
const NIGHT_DIM = 0.5;
/** Ripe wheat (stalks and heads), and how much albedo it loses at full night (gfx116). */
export const NIGHT_GRAIN_IDS: readonly KitMaterialId[] = ['straw', 'grain'];
export const NIGHT_GRAIN_DIM = 0.6;
/**
 * A roof's albedo at night weight `k` (0 day, 1 full night), linear RGB. The blue is cut so the sky reflection and the blue moon do not print a red or brown roof purple, but a flat
 * 80 percent cut with the green up a tenth turned rust-red sheet metal into a flat orange-brown and a gray roof into olive yellow. Now the cut follows how red the sheet is (45 percent
 * on a rust-red one, 12 percent on a gray one), the green and red ease down by a quarter to a third (a rust sheet at night is dark, not a lit orange), so the roof keeps its own hue, only darker and duller.
 */
export function nightRoofRgb(base: readonly [number, number, number], k: number): [number, number, number] {
  const kc = Math.max(0, Math.min(1, k)), redness = Math.max(0, Math.min(1, (base[0] / Math.max(base[2], 1e-4) - 1) / 2));
  return [base[0] * (1 - 0.3 * kc), base[1] * (1 - 0.24 * kc), base[2] * (1 - (0.12 + 0.33 * redness) * kc)];
}
/** Bare metal that glints white under the moon (see setWindowGlow), and the albedo it loses at full night. */
const NIGHT_METAL_IDS: readonly KitMaterialId[] = ['steel', 'aluminum', 'wire_mesh'];
const NIGHT_METAL_DIM = 0.4;

/** The big pale wall finishes dim less than trim (a whole wall at half value reads as a different paint, not as night). */
const NIGHT_DIM_WALL = 0.3;

/**
 * Interior lights behind the glass (0 = off … 1 = a warm lit room at night).
 * `warmth` 0–1 is the compound's sense of safety (atmosphere/hearth.ts): lamps dim and the fire sinks as it falls.
 * `fire` 0–1 is how hard the stoves and hearths burn (hearth.ts `fireLevel`).
 */
export function setWindowGlow(k: number, time = 0, warmth = 1, fire = 0, far = 1): void {
  // far: the farGlowBoost of a high night camera (engine/world/sky/nightAerial.ts), 1 at eye level; lit panes, lamps and the pools they throw carry from above
  const lw = 0.3 + 0.7 * Math.max(0, Math.min(1, warmth));
  const kk = k * lw;
  // pale trim and fresh framing lose value at night (a darker albedo, like the trees' VEG_NIGHT): in moonlight they otherwise print as bright wireframe outlines
  for (const id of NIGHT_DIM_IDS) {
    const tm = _cache.get(id);
    if (!tm) continue;
    const base = (tm.userData.baseColor ??= tm.color.clone()) as THREE.Color;
    const kc = Math.max(0, Math.min(1, k)), trimLike = id === 'trim' || id === 'frame';
    tm.color.copy(base).multiplyScalar(1 - (trimLike ? NIGHT_DIM : NIGHT_DIM_WALL) * kc);
    if (trimLike) tm.color.setRGB(tm.color.r * (1 + (NIGHT_TRIM_WARM[0] - 1) * kc), tm.color.g * (1 + (NIGHT_TRIM_WARM[1] - 1) * kc), tm.color.b * (1 + (NIGHT_TRIM_WARM[2] - 1) * kc));
  }
  // gfx116: ripe wheat (straw stalks under grain heads) printed as the brightest thing on a night field, a self-lit gold strip beside its green neighbors: it loses albedo like the pale trim
  for (const id of NIGHT_GRAIN_IDS) {
    const tm = _cache.get(id) as THREE.MeshStandardMaterial | undefined;
    if (!tm) continue;
    const base = (tm.userData.baseColor ??= tm.color.clone()) as THREE.Color;
    tm.color.copy(base).multiplyScalar(1 - NIGHT_GRAIN_DIM * Math.max(0, Math.min(1, k)));
  }
  applyNightDimmed(k);
  for (const id of NIGHT_ROOF_IDS) {
    const tm = _cache.get(id) as THREE.MeshStandardMaterial | undefined;
    if (!tm) continue;
    const kc = Math.max(0, Math.min(1, k)), base = (tm.userData.baseColor ??= tm.color.clone()) as THREE.Color;
    const nc = nightRoofRgb([base.r, base.g, base.b], kc);
    tm.color.setRGB(nc[0], nc[1], nc[2]);
    // (the scene's sky reflection is what printed purple on a red or brown metal roof: a night roof is a matte, dull one; material.envMapIntensity does not scale the scene environment)
    const bm = (tm.userData.baseMetal ??= tm.metalness) as number, br = (tm.userData.baseRough ??= tm.roughness) as number;
    tm.metalness = bm * (1 - 0.85 * kc); tm.roughness = Math.min(1, br + 0.3 * kc);
  }
  // plate steel and wire mesh facing the moon printed as a saturated white band (the deck's kick plates and mesh panels beside the cabin pad: metal at roughness 0.4 mirrors the
  // directional moon at full strength): at night they lose 40 percent of their value, half their metalness and gain roughness, so the glint spreads into a pale sheen
  for (const id of NIGHT_METAL_IDS) {
    const tm = _cache.get(id) as THREE.MeshStandardMaterial | undefined;
    if (!tm) continue;
    const kc = Math.max(0, Math.min(1, k)), base = (tm.userData.baseColor ??= tm.color.clone()) as THREE.Color;
    tm.color.copy(base).multiplyScalar(1 - NIGHT_METAL_DIM * kc);
    const bm = (tm.userData.baseMetal ??= tm.metalness) as number, br = (tm.userData.baseRough ??= tm.roughness) as number;
    tm.metalness = bm * (1 - 0.5 * kc); tm.roughness = Math.min(1, br + 0.3 * kc);
  }
  // unlit panes read as pale cold white at night (the sky reflection on near-clear glass at roughness 0.05, and a light tint): the pane darkens and stops mirroring the sky, so a lit room's warm glow is the only bright window
  { const gl = _cache.get('glass') as THREE.MeshStandardMaterial | undefined; if (gl) { const kc = Math.max(0, Math.min(1, k)); const base = (gl.userData.baseColor ??= gl.color.clone()) as THREE.Color; gl.color.copy(base).multiplyScalar(1 - 0.55 * kc); (gl.userData.glassEnv as { value: number }).value = 1 - 0.8 * kc; } }
  const g = _cache.get('glow');
  if (g) { g.emissiveIntensity = 1.1 * kk * far; g.opacity = Math.min(0.9, kk * 1.2); g.visible = kk > 0.02; }
  // colored glass: dull by day; at night it loses its shine (the moon's glint washed the rose window to pale pastel) and glows only with lamps behind it, never so hard that the colors bleach
  for (const id of ['stained', 'stained_lit'] as const) {
    const sg = _cache.get(id) as THREE.MeshStandardMaterial | undefined;
    if (!sg) continue;
    const kc = Math.max(0, Math.min(1, k));
    sg.roughness = 0.25 + 0.7 * kc; sg.metalness = 0.1 * (1 - kc); sg.color.setScalar(1 - 0.6 * kc);
    sg.emissiveIntensity = id === 'stained' ? STAINED_DAY * (1 - kc) : STAINED_DAY + STAINED_LIT * kk;
  }
  const l = _cache.get('lamp');
  if (l) l.emissiveIntensity = 0.18 + 2.82 * kk * far;      // (a dim lens by day: a cream head under glass was the brightest thing in an eye-level frame)
  // the lifted self-light of the painted panel steel (so shaded gates read by day) fades with the daylight: a dim blue-gray at night, never glowing
  for (const id of ['panel_steel', 'panel_dark', 'panel_light'] as const) { const ps = _cache.get(id) as THREE.MeshStandardMaterial | undefined; if (ps) ps.emissiveIntensity = 0.1 + 0.9 * (1 - Math.max(0, Math.min(1, k))); }
  // tilled soil and crops keep a little moon value (a dark brown plot would otherwise print as a black hole beside the grass)
  { const pl = _cache.get('plowed') as THREE.MeshStandardMaterial | undefined; if (pl) pl.emissiveIntensity = 0.8 * Math.max(0, Math.min(1, k)); }
  { const ea = _cache.get('earth') as THREE.MeshStandardMaterial | undefined; if (ea) ea.emissiveIntensity = 0.7 * Math.max(0, Math.min(1, k)); }
  { const so = _cache.get('soil') as THREE.MeshStandardMaterial | undefined; if (so) so.emissiveIntensity = 1.0 * Math.max(0, Math.min(1, k)); }
  { const cr = _cache.get('crop') as THREE.MeshStandardMaterial | undefined; if (cr) { cr.emissive.set(0x142a3a); cr.emissiveIntensity = 0.8 * Math.max(0, Math.min(1, k)); } }
  { const lc = _cache.get('link_ceiling'); if (lc) lc.emissiveIntensity = LINK_CEILING_DAY + (LINK_CEILING_NIGHT - LINK_CEILING_DAY) * Math.max(0, Math.min(1, k)); }
  { const ll = _cache.get('link_lining'); if (ll) ll.emissiveIntensity = LINK_LINING_DAY + (LINK_LINING_NIGHT - LINK_LINING_DAY) * Math.max(0, Math.min(1, k)); }
  { const kn = Math.max(0, Math.min(1, k)), fr = _cache.get('link_frame'), hz = _cache.get('link_haze');
    if (fr) fr.emissiveIntensity = LINK_FRAME_DAY + (LINK_FRAME_NIGHT - LINK_FRAME_DAY) * kn;
    if (hz) { hz.emissiveIntensity = LINK_HAZE_NIGHT * kn; hz.visible = kn > 0.02; } }
  const ar = _cache.get('arcology');
  if (ar) ar.emissiveIntensity = 0.12 + 0.3 * kk;
  // an oil lamp's flame breathes; electric light holds steady; a blackout curtain lets a glimmer around its edges
  const flick = 0.9 + 0.06 * Math.sin(time * 7.1) + 0.04 * Math.sin(time * 17.3 + 1.3);
  for (const id of ['glow_oil', 'glow_oil_b', 'glow_oil_c'] as const) {
    const o = _cache.get(id);
    if (o) { o.emissiveIntensity = 1.5 * kk * flick * far; o.opacity = Math.min(0.88, kk * 1.2); o.visible = kk > 0.02; }
  }
  for (const id of ['glow_electric', 'glow_electric_b', 'glow_electric_c'] as const) {
    const e = _cache.get(id);
    if (e) { e.emissiveIntensity = 1.8 * kk * far; e.opacity = Math.min(0.92, kk * 1.3); e.visible = kk > 0.02; }
  }
  // a faint lamp left on in a furnished home with nobody in it: one warm, low, steady window
  const dm = _cache.get('glow_dim');
  if (dm) { dm.emissiveIntensity = 0.75 * kk * far; dm.opacity = Math.min(0.6, kk * 0.8); dm.visible = kk > 0.02; }
  const c = _cache.get('glow_curtain');
  if (c) { c.emissiveIntensity = 0.05 * k; c.opacity = Math.min(0.97, k * 2); c.visible = k > 0.02; }
  // the light on the porch, the yard and the floor: oil breathes with the lamp, electric holds
  for (const id of ['spill_oil', 'spill_oil_b', 'spill_oil_c'] as const) {
    const o = _cache.get(id);
    if (o) { o.opacity = Math.min(0.55, kk * 0.5 * far) * flick; o.visible = kk > 0.02; }
  }
  for (const id of ['spill_electric', 'spill_electric_b', 'spill_electric_c'] as const) {
    const e = _cache.get(id);
    if (e) { e.opacity = Math.min(0.55, kk * 0.55 * far); e.visible = kk > 0.02; }
  }
  // the fire: flickers in place (shader), sinks faster than the lamps as safety falls
  HEARTH_T.value = time;
  const h = _cache.get('hearth_glow');
  if (h) { h.opacity = Math.min(0.7, 0.7 * fire); h.emissiveIntensity = 1.0; h.visible = fire > 0.03; }
}
