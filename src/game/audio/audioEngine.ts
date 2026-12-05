/**
 * The sound layer's runtime: a lazily made AudioContext (started on the first click or key, as browsers require), a 4 Hz read of the
 * game that sets the layer levels (`audioMix.ts`), and the scheduled one-shots. A no-op where AudioContext is missing (SSR, tests,
 * headless). The sim is never touched; nothing here is saved except the volume settings (localStorage `cb.audio`, like `cb.quality`).
 */
import { create } from 'zustand';
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { useCutsceneView } from '../../store/cutsceneStore';
import { WEATHER_NOW, weatherSeasonFor } from '../../engine/world/weather/weatherState';
import { waveStatus } from '../../sim/waveStatus';
import {
  AUDIO_KEY, DEFAULT_AUDIO, LAYERS, busGains, drawCount, edgeEvents, eventRates, layerTargets, parseAudioSettings, serializeAudioSettings, volToGain,
  type AudioInputs, type AudioSettings, type CutPhase, type Season,
} from './audioMix';
import { alarm, chirp, click, createGraph, pop, shot, thump, warnTone, type Graph } from './audioSynth';

interface AudioStore extends AudioSettings { set: (p: Partial<AudioSettings>) => void; toggleMute: () => void }
const load = (): AudioSettings => { try { return parseAudioSettings(localStorage.getItem(AUDIO_KEY)); } catch { return { ...DEFAULT_AUDIO }; } };
const save = (s: AudioSettings): void => { try { localStorage.setItem(AUDIO_KEY, serializeAudioSettings(s)); } catch { /* private mode */ } };

export const useAudioSettings = create<AudioStore>((set, get) => ({
  ...load(),
  set: p => { set(p); const { master, ambience, effects, muted } = get(); save({ master, ambience, effects, muted }); },
  toggleMute: () => get().set({ muted: !get().muted }),
}));

const SEASON: Record<string, Season> = { spring: 'spring', summer: 'summer', fall: 'fall', winter: 'winter' };
const TICK_MS = 250, MAX_ONESHOTS = 14;

/** The game, read as the mixer's inputs. */
export function readInputs(): AudioInputs {
  const gs = useGameStore.getState(), w = useWorldStore.getState(), g = gs.game;
  const cs = gs.cutscene, view = useCutsceneView.getState().view;
  const cut: CutPhase = !cs ? 'none' : cs.phase === 'prompt' ? 'prompt' : cs.phase === 'aftermath' ? 'tail' : (view?.seg ?? 'lead');
  let fire = 0; for (const f of g.raidFires ?? []) if (f.intensity > fire) fire = f.intensity;
  return {
    region: g.site.region, season: SEASON[weatherSeasonFor(w.dayOfYear)] ?? 'summer', weather: WEATHER_NOW.kind,
    hour: w.timeOfDay, paused: g.clock.speed === 0, hidden: typeof document !== 'undefined' && document.hidden, cut, fire,
  };
}

class Engine {
  private graph: Graph | null = null;
  private ctx: AudioContext | null = null;
  private started = false;
  private alive = 0;
  private prev: { wave: string; cut: CutPhase } | null = null;
  private lastClick = 0;

  /** Attach the listeners and the tick. Safe to call twice, and a no-op without AudioContext. */
  start(): void {
    if (this.started || typeof window === 'undefined') return;
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.started = true;
    const wake = (): void => { this.ensure(AC); };
    window.addEventListener('pointerdown', wake, { capture: true, passive: true });
    window.addEventListener('keydown', wake, { capture: true, passive: true });
    window.addEventListener('keydown', this.onKey, true);
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('visibilitychange', this.onVis);
    setInterval(() => this.tick(), TICK_MS);
  }

  private ensure(AC: typeof AudioContext): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume().catch(() => undefined); return; }
    try { this.ctx = new AC({ latencyHint: 'playback' }); this.graph = createGraph(this.ctx); if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined); } catch { this.ctx = null; this.graph = null; }
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyM' || !e.shiftKey || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    useAudioSettings.getState().toggleMute();
  };
  private onClick = (e: MouseEvent): void => {
    const g = this.graph; if (!g || useAudioSettings.getState().muted) return;
    const el = e.target as HTMLElement | null;
    if (!el || !el.closest || !el.closest('button, [role=menuitem], [role=tab]')) return;
    const now = performance.now(); if (now - this.lastClick < 60) return; this.lastClick = now;
    this.oneShot(() => click(g, g.ctx.currentTime + 0.005));
  };
  private onVis = (): void => {
    const c = this.ctx; if (!c) return;
    if (document.hidden) void c.suspend().catch(() => undefined); else void c.resume().catch(() => undefined);
  };

  /** Run a one-shot unless too many are alive. `len` comes back from the synth fn. */
  private oneShot(fn: () => number): void {
    if (this.alive >= MAX_ONESHOTS) return;
    this.alive++; const len = fn(); setTimeout(() => { this.alive = Math.max(0, this.alive - 1); }, len * 1000 + 100);
  }

  private tick(): void {
    const g = this.graph, c = this.ctx; if (!g || !c || c.state !== 'running') return;
    const set = useAudioSettings.getState(), inp = readInputs();
    const t = layerTargets(inp), gains = busGains(t, set), now = c.currentTime;
    for (const k of LAYERS) g.bus[k].gain.setTargetAtTime(gains[k], now, k === 'ui' || k === 'warn' || k === 'alarm' ? 0.02 : 1.2);
    if (set.muted || inp.hidden) { this.prev = { wave: this.waveNow(), cut: inp.cut }; return; }
    const r = eventRates(t), dt = TICK_MS / 1000, rnd = Math.random;
    for (let i = drawCount(r.chirp, dt, rnd); i > 0; i--) this.oneShot(() => chirp(g, now + rnd() * 0.2, rnd));
    for (let i = drawCount(r.pop, dt, rnd); i > 0; i--) this.oneShot(() => pop(g, now + rnd() * 0.2, rnd));
    for (let i = drawCount(r.shot, dt, rnd); i > 0; i--) this.oneShot(() => shot(g, now + rnd() * 0.2, rnd));
    for (let i = drawCount(r.thump, dt, rnd); i > 0; i--) this.oneShot(() => thump(g, now + rnd() * 0.2));
    const next = { wave: this.waveNow(), cut: inp.cut };
    for (const ev of edgeEvents(this.prev, next)) this.oneShot(() => ev === 'alarm' ? alarm(g, now + 0.05) : warnTone(g, now + 0.05));
    this.prev = next;
  }
  private waveNow(): string { try { return waveStatus(useGameStore.getState().game)?.phase ?? 'off'; } catch { return 'off'; } }

  /** For tests and QA: the master gain actually applied right now. */
  masterGain(): number { const s = useAudioSettings.getState(); return s.muted ? 0 : volToGain(s.master); }
}

export const audioEngine = new Engine();
