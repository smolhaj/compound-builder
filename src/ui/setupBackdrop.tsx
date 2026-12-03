/**
 * The new-game screen's backdrop: a region-tinted, procedural dusk landscape (sky, haze, two ridge lines, ground)
 * laid over the world canvas at partial opacity, so the card never sits on flat black (at 1920 the card is a
 * small island). Over a rendering world it reads as the terrain, dimmed and tinted; over an unrendered canvas it
 * is a landscape of its own. No assets: a CSS gradient and two SVG paths.
 */
import type { CSSProperties } from 'react';
import type { RegionId } from '../sim/regions';
import { backdropGradient, tintOf } from './setupTint';

/** Fixed full-screen layers behind the card: tinted gradient, two ridge silhouettes, an edge vignette. */
export function SetupBackdrop({ region, style }: { region: RegionId; style?: CSSProperties }) {
  const t = tintOf(region);
  return <div aria-hidden data-testid="setup-backdrop" data-region={region} style={{ position: 'fixed', inset: 0, background: backdropGradient(region), pointerEvents: 'none', ...style }}>
    <svg width="100%" height="100%" viewBox="0 0 1000 600" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0 }}>
      <path d="M0 350 L90 300 L170 335 L270 262 L360 322 L450 280 L560 338 L650 270 L760 330 L860 285 L1000 340 L1000 600 L0 600 Z" fill={t.far} fillOpacity="0.55" />
      <path d="M0 400 L120 360 L230 392 L340 348 L470 398 L590 356 L720 396 L850 352 L1000 392 L1000 600 L0 600 Z" fill={t.near} fillOpacity="0.7" />
    </svg>
    <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 40%, rgba(0,0,0,0.5) 100%)' }} />
  </div>;
}
