/**
 * Offline render of the sound layer: builds the same WebAudio graph as the game on an OfflineAudioContext, plays each layer alone
 * (and then everything at once at full volume) and prints peak and RMS per layer. Proves nothing is silent or clipping (peak < 0.95).
 * Cannot judge how it SOUNDS. Writes optional WAVs with --wav DIR so a person can listen.
 *   node scripts/audioRender.mjs [--port 5871] [--wav shots/audio]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const port = Number(opt('--port', 5871)), wavDir = opt('--wav', '');
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--config', 'scripts/vite.shots.config.ts', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok, fail) => { vite.stdout.on('data', d => { if (/localhost:\d+/.test(String(d).replace(/\x1b\[[0-9;]*m/g, ''))) ok(); }); vite.on('exit', c => fail(new Error(`vite exited ${c}`))); });
const browser = await chromium.launch();
let bad = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/src/game/audio/audioMix.ts`);
  const out = await page.evaluate(async () => {
    const synth = await import('/src/game/audio/audioSynth.ts'), mix = await import('/src/game/audio/audioMix.ts');
    const SR = 44100, LEN = 8;
    let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const cases = {
      wind: g => g.bus.wind.gain.value = 1,
      rain: g => g.bus.rain.gain.value = 1,
      hush: g => g.bus.hush.gain.value = 1,
      crickets: g => g.bus.crickets.gain.value = 1,
      birds: g => { g.bus.birds.gain.value = 1; for (let t = 0.2; t < LEN - 1; t += 0.9) synth.chirp(g, t, r); },
      fire: g => { g.bus.fire.gain.value = 1; for (let t = 0.1; t < LEN - 0.3; t += 0.15) synth.pop(g, t, r); },
      gun: g => { g.bus.gun.gain.value = 1; for (let t = 0.3; t < LEN - 1; t += 1.1) synth.shot(g, t, r); },
      impact: g => { g.bus.impact.gain.value = 1; for (let t = 0.3; t < LEN - 1; t += 1.7) synth.thump(g, t); },
      ui: g => { g.bus.ui.gain.value = 1; for (let t = 0.2; t < LEN - 0.3; t += 0.5) synth.click(g, t); },
      warn: g => { g.bus.warn.gain.value = 1; synth.warnTone(g, 0.2); },
      alarm: g => { g.bus.alarm.gain.value = 1; synth.alarm(g, 0.2, 4); },
    };
    cases.everything = g => { for (const k of mix.LAYERS) if (k !== 'everything') cases[k] && k in cases && cases[k](g); };
    const res = {}, wavs = {};
    for (const [name, fn] of Object.entries(cases)) {
      const ctx = new OfflineAudioContext(1, SR * LEN, SR), g = synth.createGraph(ctx);
      g.group.ambience.gain.value = 1; g.group.effects.gain.value = 1; g.master.gain.value = 1;   // worst case: sliders at full, mixer at full
      fn(g);
      const buf = await ctx.startRendering(), d = buf.getChannelData(0);
      let peak = 0, sum = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; }
      res[name] = { peak, rms: Math.sqrt(sum / d.length) };
      wavs[name] = Array.from(d.filter((_, i) => i % 2 === 0));
    }
    return { res, wavs };
  });
  console.log('layer       peak     rms      dBFS(rms)');
  for (const [k, v] of Object.entries(out.res)) {
    const db = v.rms > 0 ? (20 * Math.log10(v.rms)).toFixed(1) : '-inf';
    const flag = v.peak >= 0.95 ? '  CLIPPING' : v.rms < 0.0005 ? '  SILENT' : '';
    if (flag) bad++;
    console.log(`${k.padEnd(10)} ${v.peak.toFixed(3).padStart(7)} ${v.rms.toFixed(4).padStart(8)} ${db.padStart(9)}${flag}`);
  }
  if (wavDir) {
    mkdirSync(wavDir, { recursive: true });
    for (const [k, a] of Object.entries(out.wavs)) {
      const sr = 22050, b = Buffer.alloc(44 + a.length * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + a.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(a.length * 2, 40);
      a.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
      writeFileSync(`${wavDir}/${k}.wav`, b);
    }
  }
} finally { await browser.close(); vite.kill(); }
process.exit(bad ? 1 : 0);
