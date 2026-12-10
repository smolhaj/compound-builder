/**
 * The sky and ground of a severe-weather day (sim/weatherThreats.ts), drawn from the sim's active storm. Visual only, pure.
 * The sim's storms (ice storm, blizzard, heat wave, windstorm, hurricane remnants) used to leave the picture on whatever the
 * random visual weather was doing; this maps each onto the existing forced looks plus a glaze (ice) and a wind push, easing in
 * over the first hours of the first day and out over the last.
 */
import type { WeatherMode } from '../../engine/world/weather/weatherState';
import type { WeatherState } from '../../sim/weatherThreats';

export interface ThreatLook {
  /** The forced look to draw instead of the random one ('auto' when the storm has no look of its own). */
  mode: WeatherMode;
  /** 0-1 strength: how far into the storm the clock is. */
  k: number;
  /** 0-1 ice on every surface (freezing rain's glaze). */
  glaze: number;
  /** 0-1 floor for the wind (trees, flakes, streaks). */
  wind: number;
  /** 0-1 hot, still, shimmering air. */
  heat: number;
}

export const NO_THREAT: ThreatLook = { mode: 'auto', k: 0, glaze: 0, wind: 0, heat: 0 };

const ease = (x: number): number => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** Fraction of a day the storm takes to build or to clear. */
const RAMP = 0.2;

/** `t` is the clock in days (sim/state dayIndex turns the day at t + 0.25). */
export function threatLook(w: WeatherState | undefined, t: number): ThreatLook {
  const a = w?.active;
  if (!a) return NO_THREAT;
  const d = t + 0.25;
  const into = d - a.at, left = a.until + 1 - d;
  if (into < 0 || left < 0) return NO_THREAT;
  const k = Math.min(ease(into / RAMP), ease(left / RAMP));
  if (k <= 0.001) return NO_THREAT;
  switch (a.kind) {
    case 'ice_storm': return { mode: 'rain', k, glaze: k, wind: 0.25 * k, heat: 0 };
    case 'blizzard': return { mode: 'snow', k, glaze: 0, wind: 0.95 * k, heat: 0 };
    case 'windstorm': return { mode: 'overcast', k, glaze: 0, wind: 0.95 * k, heat: 0 };
    case 'hurricane_remnants': return { mode: 'storm', k, glaze: 0, wind: 0.8 * k, heat: 0 };
    case 'heat_wave': return { mode: 'clear', k, glaze: 0, wind: 0, heat: k };
    default: return NO_THREAT;
  }
}
