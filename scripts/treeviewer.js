// The woodland's trees (the real ForestRenderer and season uniforms) on a plain lawn, no game: see treeViewer.mjs.
import * as THREE from 'three';
import { ForestRenderer } from '/src/engine/world/trees/ForestRenderer.ts';
import { climateFor, seasonTargets } from '/src/engine/world/season/seasonState.ts';
import { installSeasonShaderPatch, writeSeasonUniforms } from '/src/engine/world/season/seasonShader.ts';
import { FigureLayer, FIG_POSE } from '/src/engine/world/people/figureKit.ts';
import { pickPersonaWear } from '/src/engine/world/people/crowdWear.ts';

installSeasonShaderPatch();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xa9c4d6);
scene.add(new THREE.HemisphereLight(0xdfeaf5, 0x6a6a50, 1.6));
const sun = new THREE.DirectionalLight(0xfff0d8, 3); sun.position.set(-9, 14, 10); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 }); sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.002; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x6f7f4a, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const fig = new FigureLayer(scene, 1, 'person');
let s = 7; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
fig.setWear(0, pickPersonaWear(rnd, 'resident', { season: 'fall', team: null }));
fig.setPose(0, { x: 0.75, y: 0, z: 0.9, rot: 0.4, scale: 1, pose: FIG_POSE.STAND, phase: 0, amp: 0 }); fig.commit(1, true);
const forest = new ForestRenderer(scene);
const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 600);
const dayOf = (c, day) => typeof day === 'number' ? day : day === 'early' ? c.leafOut - 6 : day === 'mid' ? c.leafOut : day === 'late' ? c.leafOut + 14 : day === 'summer' ? 190 : day === 'turn' ? c.peak : day === 'drop' ? Math.round((c.peak + c.dropEnd) / 2) : 22;
let built = '';
/** cells: { region, day, kind, d, fov, look, up } */
window.__sheet = (cells, cols, cw, ch, zoom = 1) => {
  const rows = Math.ceil(cells.length / cols);
  renderer.setSize(cols * cw, rows * ch); renderer.domElement.style.width = cols * cw * zoom + 'px'; renderer.domElement.style.height = rows * ch * zoom + 'px';
  renderer.setScissorTest(true);
  cells.forEach((q, i) => {
    const small = q.kind === 'mesquite' || q.kind === 'paloverde', c = climateFor(q.region);
    if (built !== q.kind) {
      built = q.kind;
      const at = [[0.11, 0.03], [-2.6, -2.2], [3.1, -2.8], [0.4, -5.5]];
      forest.build(at.map(([x, z], k) => ({ x: x + 40 * k * 0, y: 0, z, kind: q.kind, scale: 1.1, sx: 1, sy: q.kind === 'oval' ? 1.25 : 1, rotY: k * 1.7, cr: [0.2 + k * 0.2, 0.5, 0.5, 0.5] })), 'medium');
    }
    writeSeasonUniforms(seasonTargets(c, dayOf(c, q.day)), c);
    const h = small ? 0.7 : 1.6, d = q.d ?? 5;
    cam.fov = q.fov ?? 45; cam.aspect = cw / ch; cam.position.set(d * 0.25, q.up ?? 0.35, d); cam.lookAt(0, h * (q.look ?? 0.9), 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const x = (i % cols) * cw, y = (rows - 1 - Math.floor(i / cols)) * ch;
    renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw, ch); renderer.render(scene, cam);
  });
  return renderer.info.render.triangles;
};
window.__ready = true;
