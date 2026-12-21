// Skills depth: the School and learning card in the Family drawer.
//   flock /tmp/cb.lock node scripts/learningShots.mjs <outDir> [port=5947]
// (based on peopleShots.mjs) People depth: the Family tab (strain, mood, skills, how everyone is), the roster's "who should do what" and the Mentor
// hours, the next-step card for someone not coping, and the compound at eye level and from above (mentoring at the table).
//   flock $SP/render.lock node scripts/peopleShots.mjs <outDir> [port=5947] [only=ui|world|all]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const out = process.argv[2], port = Number(process.argv[3] || 5947), only = process.argv[4] || 'all';
mkdirSync(out, { recursive: true });
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error('vite ' + c))); });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const t0 = Date.now(); const lap = m => console.error(`[${Math.round((Date.now() - t0) / 1000)}s] ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(900000);
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/?seed=7&lowrender=0.7`);
  await page.waitForFunction(() => window.__cb?.qa?.lowrender, null, { timeout: 300000 });
  await page.evaluate(() => window.__cb.store.getState().setQuality('low'));
  const frames = async () => { await page.evaluate(() => window.__cb.qa.renderNow()); };
  await frames(); lap('loaded');
  const shot = async (name, o = {}) => { await frames(); await page.screenshot({ path: `${out}/${name}.png`, ...o }); lap(name); };

  await page.evaluate(async () => {
    const st = await import('/src/sim/state.ts');
    const Sk = await import('/src/sim/skills.ts');
    const Sc = await import('/src/sim/schooling.ts');
    const { freshNeeds } = await import('/src/sim/needs.ts');
    const cb = window.__cb, G = cb.game; G.getState().setSpeed(0);
    const g = structuredClone(G.getState().game);
    g.stock.manuals = 0; g.learning = Sk.newLearning();
    const base = g.people.find(p => !p.kid);
    const add = (o) => { const p = { ...structuredClone(base), ...o, skills: { ...base.skills, ...o.skills } }; delete p.job; delete p.partner; delete p.conditions; delete p.parents; g.people.push(p); g.personState.push({ id: p.id, task: 'idle', target: null, needs: freshNeeds(), fatigue: 0 }); return p; };
    for (const p of g.people) p.skills.teacher = 0;
    const elder = add({ id: 'p7', first: 'Walt', age: 71, elder: true, kin: true, skills: { gardener: 8, builder: 7, mechanic: 5, hunter: 4, teacher: 3 } });
    const teen = add({ id: 'p8', first: 'Jonah', age: 16, kid: true, kin: true, skills: { gardener: 1, builder: 1, mechanic: 1, hunter: 1 } });
    const kid = add({ id: 'p9', first: 'Maisie', age: 11, kid: true, kin: true });
    g.learning.school = { p9: 2 * Sc.GRADE_HOURS };
    Sc.takeApprentice(g, teen.id, elder.id, 'builder');
    Sk.practice(g, teen.id, 'builder', 140); Sc.tradeHours(g, teen.id, 210);
    Sk.practice(g, elder.id, 'mechanic', 30); Sk.practice(g, kid.id, 'gardener', 25);
    // a master with nobody to learn from
    const lone = g.people.find(p => !p.kid && !p.elder && p.id !== 'p7'); lone.skills.mechanic = 6; Sk.practice(g, lone.id, 'mechanic', 40);
    G.setState({ game: g });
    G.getState().advance(0.02);
  });
  await frames(); lap('built');
  await page.getByRole('button', { name: 'Family' }).first().click().catch(() => {});
  await frames();
  await page.getByRole('button', { name: 'School and learning' }).click();
  await page.evaluate(() => document.querySelector('[data-testid="learning-card"]')?.scrollIntoView({ block: 'start' }));
  await frames();
  await page.screenshot({ path: `${out}/01-learning-card.png` }); lap('01');
  await page.screenshot({ path: `${out}/02-learning-card-clip.png`, clip: { x: 880, y: 0, width: 400, height: 800 } }); lap('02');
} finally { await browser.close(); vite.kill(); setTimeout(() => process.exit(0), 200); }
