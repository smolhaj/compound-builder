/** The new-game backdrop's palette (pure data and a gradient string; the component is setupBackdrop.tsx). */
import type { RegionId } from '../sim/regions';

/** Sky (top), haze at the horizon, far ridge, near ridge and ground (bottom) for each region, dusk-dark. */
export interface Tint { sky: string; haze: string; far: string; near: string; ground: string }

export const REGION_TINT: Record<RegionId, Tint> = {
  mountain_west: { sky: '#26334d', haze: '#7a7388', far: '#4d5670', near: '#3a4558', ground: '#2f3a2e' },
  appalachia: { sky: '#2a3c4c', haze: '#6f8478', far: '#44605a', near: '#2f4a3c', ground: '#233a26' },
  desert: { sky: '#3b3354', haze: '#c08a64', far: '#8a5a48', near: '#6a4636', ground: '#5a4430' },
  north_woods: { sky: '#223446', haze: '#5f7a80', far: '#2f4a4c', near: '#223c38', ground: '#1c3028' },
  plains: { sky: '#34465f', haze: '#b0976a', far: '#6a6a4a', near: '#555a3a', ground: '#474a2e' },
  pnw: { sky: '#26384a', haze: '#6a8486', far: '#34524c', near: '#244436', ground: '#1c3427' },
  upper_midwest: { sky: '#2c3e54', haze: '#8a8a78', far: '#4a5a46', near: '#3a4a34', ground: '#2e3d28' },
  new_england: { sky: '#2c3a52', haze: '#8a8478', far: '#4a5a4c', near: '#3a4a3a', ground: '#2c3a2a' },
  ozarks: { sky: '#2c3c50', haze: '#7e8a78', far: '#48604a', near: '#34503a', ground: '#273a26' },
  hill_country: { sky: '#303e58', haze: '#b09a72', far: '#6a6a4c', near: '#545a3c', ground: '#46482c' },
  rust_belt: { sky: '#2c3846', haze: '#7a8084', far: '#464e4c', near: '#363e38', ground: '#2a3028' },
};
const FALLBACK: Tint = REGION_TINT.appalachia;

export const tintOf = (region: RegionId): Tint => REGION_TINT[region] ?? FALLBACK;

/** The CSS background of the overlay: vertical dusk gradient, partly transparent so a live canvas shows through. */
export function backdropGradient(region: RegionId): string {
  const t = tintOf(region), a = (hex: string, o: number) => `${hex}${Math.round(o * 255).toString(16).padStart(2, '0')}`;
  return `linear-gradient(to bottom, ${a(t.sky, 0.82)} 0%, ${a(t.sky, 0.7)} 34%, ${a(t.haze, 0.6)} 56%, ${a(t.ground, 0.78)} 58%, ${a(t.ground, 0.9)} 100%)`;
}

