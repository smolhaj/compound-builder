/**
 * The WebAudio side: every sound is synthesized from noise and oscillators (no audio files). Works on any BaseAudioContext, so the
 * offline QA render (`scripts/audioRender.mjs`) builds the same graph. Nothing here runs unless a context exists; `audioEngine.ts`
 * guards that. Buffers are made once and reused; one-shots are short and the engine caps how many are alive.
 */
import { LAYERS, type LayerId } from './audioMix';

export interface Graph {
  ctx: BaseAudioContext;
  /** One gain per layer: the mixer sets these. */
  bus: Record<LayerId, GainNode>;
  /** Master gain (settings) and the group gains. */
  master: GainNode;
  group: { ambience: GainNode; effects: GainNode };
  noise: AudioBuffer;
  /** Stop the continuous sources. */
  stop: () => void;
}

/** Two seconds of soft (brownish-pink) noise, looped by every continuous layer. */
function makeNoise(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let seed = 12345, b0 = 0, b1 = 0, b2 = 0;
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  for (let i = 0; i < n; i++) { const w = rnd(); b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; }
  // cross-fade the seam so the loop does not tick
  const f = Math.floor(ctx.sampleRate * 0.05);
  for (let i = 0; i < f; i++) { const a = i / f; d[i] = d[i] * a + d[n - f + i] * (1 - a); }
  return buf;
}

function loopNoise(g: Graph | { ctx: BaseAudioContext; noise: AudioBuffer }, offset = 0): AudioBufferSourceNode {
  const s = g.ctx.createBufferSource(); s.buffer = g.noise; s.loop = true; s.start(0, offset); return s;
}

export function createGraph(ctx: BaseAudioContext): Graph {
  const noise = makeNoise(ctx);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.005; comp.release.value = 0.25;
  const master = ctx.createGain(); master.gain.value = 1;
  const ambience = ctx.createGain(), effects = ctx.createGain();
  ambience.connect(master); effects.connect(master); master.connect(comp); comp.connect(ctx.destination);
  const bus = {} as Record<LayerId, GainNode>;
  for (const k of LAYERS) { const g = ctx.createGain(); g.gain.value = 0; g.connect(k === 'wind' || k === 'rain' || k === 'hush' || k === 'crickets' || k === 'birds' ? ambience : effects); bus[k] = g; }
  const sources: AudioScheduledSourceNode[] = [];
  const graph: Graph = { ctx, bus, master, group: { ambience, effects }, noise, stop: () => { for (const s of sources) { try { s.stop(); } catch { /* already stopped */ } } } };

  // wind: low band-passed noise, its pitch and level drifting slowly
  { const s = loopNoise(graph, 0.3), f = ctx.createBiquadFilter(), v = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(), lf = ctx.createOscillator(), lfg = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.6; v.gain.value = 0.55;
    lfo.frequency.value = 0.09; lg.gain.value = 0.22; lfo.connect(lg); lg.connect(v.gain);
    lf.frequency.value = 0.063; lfg.gain.value = 140; lf.connect(lfg); lfg.connect(f.frequency);
    s.connect(f); f.connect(v); v.connect(bus.wind); sources.push(s, lfo, lf); lfo.start(); lf.start(); }
  // rain: hiss of high noise with a mid patter
  { const s = loopNoise(graph, 0.9), hp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter(), v = ctx.createGain(), s2 = loopNoise(graph, 1.4), lp = ctx.createBiquadFilter(), v2 = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 2200; v.gain.value = 0.5;
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8; lp.type = 'lowpass'; lp.frequency.value = 1400; v2.gain.value = 0.35;
    s.connect(hp); hp.connect(v); v.connect(bus.rain); s2.connect(bp); bp.connect(lp); lp.connect(v2); v2.connect(bus.rain); sources.push(s, s2); }
  // snow hush: the air gone soft, a very low breath
  { const s = loopNoise(graph, 1.1), lp = ctx.createBiquadFilter(), v = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 220; v.gain.value = 0.22; s.connect(lp); lp.connect(v); v.connect(bus.hush); sources.push(s); }
  // crickets: a high tone pulsed by a fast LFO, and a second slightly off so it does not sound like one machine
  for (const [freq, rate, depth] of [[4300, 7.3, 0.05], [4850, 5.9, 0.04]] as const) {
    const o = ctx.createOscillator(), v = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(), slow = ctx.createOscillator(), sg = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq; v.gain.value = 0; lfo.frequency.value = rate; lg.gain.value = depth; lfo.connect(lg); lg.connect(v.gain);
    // a slow wobble on the pulse rate so it breathes in bursts
    slow.frequency.value = 0.35; sg.gain.value = 1.2; slow.connect(sg); sg.connect(lfo.frequency);
    o.connect(v); v.connect(bus.crickets); sources.push(o, lfo, slow); o.start(); lfo.start(); slow.start();
  }
  // fire: a low rumble under the pops
  { const s = loopNoise(graph, 0.5), lp = ctx.createBiquadFilter(), v = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 160; v.gain.value = 0.45; s.connect(lp); lp.connect(v); v.connect(bus.fire); sources.push(s); }
  return graph;
}

const env = (g: GainNode, t: number, peak: number, attack: number, decay: number): void => {
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
};

/** Each returns its length in seconds. They connect straight to a layer bus and clean up when they end. */
export function chirp(g: Graph, t: number, r: () => number): number {
  const ctx = g.ctx, n = 2 + Math.floor(r() * 3), base = 2400 + r() * 1800, gap = 0.09 + r() * 0.05;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), v = ctx.createGain(), st = t + i * gap;
    o.type = 'sine'; o.frequency.setValueAtTime(base * (1 + 0.1 * i), st); o.frequency.exponentialRampToValueAtTime(base * (1.25 + 0.05 * i), st + 0.07);
    env(v, st, 0.18, 0.012, 0.06); o.connect(v); v.connect(g.bus.birds); o.start(st); o.stop(st + 0.1);
  }
  return n * gap + 0.1;
}

function burst(g: Graph, t: number, dest: AudioNode, o: { from: number; hp: number; lp: number; peak: number; attack: number; decay: number }): void {
  const ctx = g.ctx, s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), v = ctx.createGain();
  s.buffer = g.noise; hp.type = 'highpass'; hp.frequency.value = o.hp; lp.type = 'lowpass'; lp.frequency.value = o.lp;
  env(v, t, o.peak, o.attack, o.decay); s.connect(hp); hp.connect(lp); lp.connect(v); v.connect(dest); s.start(t, o.from); s.stop(t + o.attack + o.decay + 0.05);
}

export function pop(g: Graph, t: number, r: () => number): number {
  burst(g, t, g.bus.fire, { from: r() * 1.5, hp: 600 + r() * 1200, lp: 3500, peak: 0.12 + r() * 0.16, attack: 0.002, decay: 0.02 + r() * 0.05 });
  return 0.1;
}
/** A distant shot: a dull crack and a low tail, far away so mostly low frequencies. */
export function shot(g: Graph, t: number, r: () => number): number {
  burst(g, t, g.bus.gun, { from: r() * 1.5, hp: 120, lp: 1100 + r() * 400, peak: 0.5, attack: 0.003, decay: 0.16 });
  burst(g, t + 0.05, g.bus.gun, { from: r() * 1.5, hp: 60, lp: 380, peak: 0.3, attack: 0.02, decay: 0.55 });
  return 0.8;
}
/** A muffled impact: a low sine drop with a dull knock. */
export function thump(g: Graph, t: number): number {
  const ctx = g.ctx, o = ctx.createOscillator(), v = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.35); env(v, t, 0.5, 0.008, 0.45);
  o.connect(v); v.connect(g.bus.impact); o.start(t); o.stop(t + 0.5);
  burst(g, t, g.bus.impact, { from: 0.2, hp: 40, lp: 260, peak: 0.25, attack: 0.004, decay: 0.3 });
  return 0.6;
}
/** A calm interface click: a soft short tick. */
export function click(g: Graph, t: number): number {
  const ctx = g.ctx, o = ctx.createOscillator(), v = ctx.createGain(), lp = ctx.createBiquadFilter();
  o.type = 'triangle'; o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.04);
  lp.type = 'lowpass'; lp.frequency.value = 1800; env(v, t, 0.2, 0.003, 0.05); o.connect(lp); lp.connect(v); v.connect(g.bus.ui); o.start(t); o.stop(t + 0.07);
  return 0.08;
}
/** A threat warning: two low, rounded notes, falling. Not a beep. */
export function warnTone(g: Graph, t: number): number {
  const ctx = g.ctx;
  [[392, 0], [294, 0.45]].forEach(([f, d]) => {
    const o = ctx.createOscillator(), v = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 1100; env(v, t + d, 0.28, 0.04, 0.9);
    o.connect(lp); lp.connect(v); v.connect(g.bus.warn); o.start(t + d); o.stop(t + d + 1);
  });
  return 1.5;
}
/** The raid alarm: a slow two-tone siren, a few turns, then it stops. */
export function alarm(g: Graph, t: number, turns = 4): number {
  const ctx = g.ctx, o = ctx.createOscillator(), v = ctx.createGain(), lp = ctx.createBiquadFilter(), len = turns * 1.4;
  o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 900;
  for (let i = 0; i < turns; i++) { o.frequency.setValueAtTime(466, t + i * 1.4); o.frequency.linearRampToValueAtTime(466, t + i * 1.4 + 0.65); o.frequency.setValueAtTime(349, t + i * 1.4 + 0.7); }
  v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.22, t + 0.15); v.gain.setValueAtTime(0.22, t + len - 0.4); v.gain.linearRampToValueAtTime(0.0001, t + len);
  o.connect(lp); lp.connect(v); v.connect(g.bus.alarm); o.start(t); o.stop(t + len + 0.05);
  return len;
}
