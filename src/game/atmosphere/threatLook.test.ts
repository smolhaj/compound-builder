import { describe, expect, it } from 'vitest';
import { NO_THREAT, threatLook } from './threatLook';
import { snowShownUnderRain } from '../../engine/world/weather/weatherState';

const w = (kind: 'ice_storm' | 'blizzard' | 'heat_wave' | 'windstorm' | 'tornado', at = 10, until = 12) => ({ active: { kind, at, until }, last: -999 });

describe('threatLook', () => {
  it('is nothing without a storm, before it hits and after it ends', () => {
    expect(threatLook(undefined, 10)).toBe(NO_THREAT);
    expect(threatLook({ active: null, last: -999 }, 10)).toBe(NO_THREAT);
    expect(threatLook(w('ice_storm'), 9.5 - 0.25)).toBe(NO_THREAT);
    expect(threatLook(w('ice_storm'), 13.1)).toBe(NO_THREAT);
  });
  it('eases in over the first hours and out over the last, with no instant swap', () => {
    const t0 = 10 - 0.25;
    const a = threatLook(w('ice_storm'), t0 + 0.02).glaze, b = threatLook(w('ice_storm'), t0 + 0.1).glaze, c = threatLook(w('ice_storm'), t0 + 1.5).glaze;
    expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(b); expect(b).toBeLessThan(c); expect(c).toBe(1);
    const e = threatLook(w('ice_storm'), t0 + 3 - 0.05).glaze;
    expect(e).toBeLessThan(0.5);
  });
  it('maps each storm onto a look', () => {
    const t = 11.5;
    expect(threatLook(w('ice_storm'), t)).toMatchObject({ mode: 'rain', glaze: 1 });
    expect(threatLook(w('blizzard'), t)).toMatchObject({ mode: 'snow', glaze: 0 });
    expect(threatLook(w('blizzard'), t).wind).toBeGreaterThan(0.9);
    expect(threatLook(w('heat_wave'), t)).toMatchObject({ mode: 'clear', heat: 1 });
    expect(threatLook(w('windstorm'), t).wind).toBeGreaterThan(0.9);
    expect(threatLook(w('tornado'), t)).toBe(NO_THREAT);
  });
});

describe('snowShownUnderRain', () => {
  it('rain washes snow off, but freezing rain glazes it', () => {
    expect(snowShownUnderRain(0.8, 0.8, 'rain')).toBe(0);
    expect(snowShownUnderRain(0.8, 0.8, 'rain', 0.9)).toBe(0.8);
  });
});
