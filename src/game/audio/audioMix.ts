/**
 * Pure mixing decisions for the sound layer: what is audible, how loud, and what happens at the edges (a warning, an alarm).
 * No WebAudio and no DOM here: `audioEngine.ts` reads the game, calls these, and drives `audioSynth.ts`. Everything is synthesized;
 * there are no audio files (procedural only).
 */

export type LayerId = 'wind' | 'rain' | 'hush' | 'crickets' | 'birds' | 'fire' | 'gun' | 'impact' | 'ui' | 'warn' | 'alarm';
export const LAYERS: readonly LayerId[] = ['wind', 'rain', 'hush', 'crickets', 'birds', 'fire', 'gun', 'impact', 'ui', 'warn', 'alarm'];
/** Ambience: the world bed. Effects: everything the player's play makes happen. */
export const GROUP_OF: Record<LayerId, 'ambience' | 'effects'> = {
  wind: 'ambience', rain: 'ambience', hush: 'ambience', crickets: 'ambience', birds: 'ambience',
  fire: 'effects', gun: 'effects', impact: 'effects', ui: 'effects', warn: 'effects', alarm: 'effects',
};

export type Weather = 'clear' | 'partly' | 'overcast' | 'rain' | 'storm' | 'fog' | 'snow';
export type Season = 'spring' | 'summer' | 'fall' | 'winter';
/** Where the raid cutscene is: nothing, the gate card is up, or one of the playing segments (sim/siege.ts SegmentKind). */
export type CutPhase = 'none' | 'prompt' | 'lead' | 'fight' | 'gap' | 'tail';

export interface AudioInputs {
  region: string;
  season: Season;
  weather: Weather;
  /** 0 to 24. */
  hour: number;
  /** The game clock is paused. */
  paused: boolean;
  /** The tab is hidden. */
  hidden: boolean;
  cut: CutPhase;
  /** 0 to 1: how much is burning (the biggest raid fire). */
  fire: number;
}

export interface AudioSettings { master: number; ambience: number; effects: number; muted: boolean }
export const DEFAULT_AUDIO: AudioSettings = { master: 0.6, ambience: 0.7, effects: 0.8, muted: false };
export const AUDIO_KEY = 'cb.audio';

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** A slider position to an amplitude: a square law so the low end of the slider is usable and nothing is loud at the top. */
export const volToGain = (v: number): number => { const c = clamp01(v); return c * c * 0.85; };

export function parseAudioSettings(raw: string | null | undefined): AudioSettings {
  if (!raw) return { ...DEFAULT_AUDIO };
  try {
    const o = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      master: typeof o.master === 'number' ? clamp01(o.master) : DEFAULT_AUDIO.master,
      ambience: typeof o.ambience === 'number' ? clamp01(o.ambience) : DEFAULT_AUDIO.ambience,
      effects: typeof o.effects === 'number' ? clamp01(o.effects) : DEFAULT_AUDIO.effects,
      muted: o.muted === true,
    };
  } catch { return { ...DEFAULT_AUDIO }; }
}
export const serializeAudioSettings = (s: AudioSettings): string => JSON.stringify({ master: clamp01(s.master), ambience: clamp01(s.ambience), effects: clamp01(s.effects), muted: s.muted });

/** Open country gets more wind, sheltered woods less. */
const REGION_WIND: Record<string, number> = { plains: 1.3, desert: 1.1, mountain_west: 1.2, upper_midwest: 1.1, hill_country: 1, ozarks: 0.8, appalachia: 0.75, north_woods: 0.7, pnw: 0.85, new_england: 0.85, rust_belt: 0.9 };
/** Birds thin out in the desert and the cold north. */
const REGION_BIRDS: Record<string, number> = { desert: 0.5, plains: 0.8, mountain_west: 0.8, north_woods: 1, appalachia: 1.1, ozarks: 1.1, pnw: 1, new_england: 1, hill_country: 0.9, upper_midwest: 0.9, rust_belt: 0.8 };

/** How much daylight bird song there is: a dawn peak, a quieter day, gone by dusk. */
export function birdDaylight(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const up = smooth(4.5, 6.5, h), down = 1 - smooth(18, 20.5, h);
  const dawn = 1 + 0.5 * Math.exp(-Math.pow((h - 6.8) / 1.6, 2));
  return clamp01(up * down) * dawn;
}
/** Night insects: after dusk to before dawn. */
export function nightness(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return h < 12 ? 1 - smooth(4.5, 6.5, h) : smooth(18.5, 21, h);
}

/** The level (0 to 1, before the volume sliders) each layer wants from the state. One-shot layers (birds, fire, gun, impact) get their level as a bus gain; `eventRates` says how often they trigger. */
export function layerTargets(i: AudioInputs): Record<LayerId, number> {
  const wet = i.weather === 'rain' ? 1 : i.weather === 'storm' ? 1.4 : 0;
  const snowy = i.weather === 'snow' ? 1 : 0;
  const windBase = { clear: 0.35, partly: 0.4, overcast: 0.5, rain: 0.55, storm: 1, fog: 0.2, snow: 0.35 }[i.weather];
  const wind = clamp01(windBase * (REGION_WIND[i.region] ?? 1));
  const calmDay = i.weather === 'clear' || i.weather === 'partly' ? 1 : i.weather === 'overcast' ? 0.6 : i.weather === 'fog' ? 0.5 : 0;
  const birds = clamp01(birdDaylight(i.hour) * calmDay * (REGION_BIRDS[i.region] ?? 1) * (i.season === 'winter' ? 0.35 : i.season === 'summer' ? 0.85 : 1));
  const warm = i.season === 'winter' ? 0 : i.season === 'summer' ? 1 : 0.7;
  const crickets = clamp01(nightness(i.hour) * warm * (wet > 0 ? 0.15 : 1) * (snowy ? 0 : 1) * (i.region === 'desert' ? 0.8 : 1));
  const raid = i.cut === 'fight' ? 1 : i.cut === 'lead' ? 0.35 : 0;
  const t: Record<LayerId, number> = {
    wind: wind * (snowy ? 0.6 : 1),
    rain: clamp01(wet * 0.7),
    hush: snowy * 0.5,
    crickets,
    birds: birds * (raid > 0 ? 0.25 : 1),
    fire: clamp01(i.fire),
    gun: raid,
    impact: i.cut === 'fight' ? 0.8 : 0,
    ui: 1, warn: 1, alarm: 1,
  };
  if (i.paused && i.cut === 'none') { t.birds *= 0.5; t.fire *= 0.5; }   // a paused game is calmer; a cutscene plays on regardless
  if (i.hidden) for (const k of LAYERS) t[k] = 0;
  return t;
}

/** The final bus gain for each layer: its target, its group slider, the master, and the mute. */
export function busGains(t: Record<LayerId, number>, s: AudioSettings): Record<LayerId, number> {
  const out = {} as Record<LayerId, number>;
  const m = s.muted ? 0 : volToGain(s.master);
  for (const k of LAYERS) out[k] = clamp01(t[k]) * volToGain(GROUP_OF[k] === 'ambience' ? s.ambience : s.effects) / 0.85 * m;
  return out;
}

export type EventKind = 'chirp' | 'pop' | 'shot' | 'thump';
/** Expected triggers per second for the scheduled sounds, from the layer targets. */
export function eventRates(t: Record<LayerId, number>): Record<EventKind, number> {
  return {
    chirp: t.birds > 0.05 ? 0.3 + 1.6 * t.birds : 0,
    pop: t.fire > 0.03 ? 1.5 + 7 * t.fire : 0,
    shot: t.gun > 0.05 ? 0.4 + 1.6 * t.gun : 0,
    thump: t.impact > 0.05 ? 0.12 + 0.35 * t.impact : 0,
  };
}

export type OneShot = 'warn' | 'alarm';
/** Sounds fired by a change between two snapshots: the wave clock turning to its warning, and a raid reaching the gate. */
export function edgeEvents(prev: { wave: string; cut: CutPhase } | null, next: { wave: string; cut: CutPhase }): OneShot[] {
  if (!prev) return [];
  const out: OneShot[] = [];
  if (next.cut === 'prompt' && prev.cut === 'none') out.push('alarm');
  else if (next.wave === 'warning' && prev.wave !== 'warning' && next.cut === 'none') out.push('warn');
  return out;
}

/** How many Poisson events happen in `dt` seconds given a uniform draw per step (0 to 1): at most 2, so a stall cannot burst. */
export function drawCount(rate: number, dt: number, r: () => number): number {
  if (rate <= 0) return 0;
  const p = 1 - Math.exp(-rate * dt);
  let n = 0;
  for (let k = 0; k < 2; k++) if (r() < p) n++;
  return n;
}
