import { pickStartTier, pickStartFpsCap, pixelRatioCap, type DeviceInfo, type Tier } from './qualityAuto';

/** What the browser says about this device (never throws; missing fields are left out). */
export function readDevice(): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const info: DeviceInfo = { cores: nav.hardwareConcurrency || undefined, memoryGB: nav.deviceMemory, dpr: window.devicePixelRatio };
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      info.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* hidden or blocked: the tier stays a guess from cores and memory */ }
  return info;
}

/** The tier to start on when the player has not chosen one. Automation (the QA harness) keeps the old Medium so shots do not change. */
export function autoStartTier(): Tier {
  if (navigator.webdriver) return 'medium';
  return pickStartTier(readDevice());
}

let cached: DeviceInfo | null = null;
/** Read once: the device does not change while the page is open. */
export function deviceOnce(): DeviceInfo { try { return (cached ??= readDevice()); } catch { return {}; } }
/** Pixel-ratio ceiling for this device (1 weak, 1.5 otherwise). Automation keeps 1.5 so shots do not change. */
export function devicePixelCap(): number { return typeof navigator !== 'undefined' && navigator.webdriver ? 1.5 : pixelRatioCap(deviceOnce()); }

/** On battery right now (null when the browser cannot tell). */
export async function onBatteryNow(): Promise<boolean | null> {
  try {
    const b = await (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> }).getBattery?.();
    return b ? !b.charging : null;
  } catch { return null; }
}
/** The frame cap to start with when the player has not chosen one (battery is checked later and can lower it, see `watchBattery`). */
export function autoStartFpsCap(onBattery = false): 30 | 60 { return navigator.webdriver ? 60 : pickStartFpsCap(deviceOnce(), onBattery); }

interface BatteryLike extends EventTarget { charging: boolean }
/** Calls `cb(onBattery)` now and on every plug or unplug. No getBattery (Safari, Firefox) = never called, which means mains. Returns the cleanup. */
export async function watchBattery(cb: (onBattery: boolean) => void): Promise<() => void> {
  try {
    const b = await (navigator as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery?.();
    if (!b) return () => {};
    const fire = () => cb(!b.charging);
    b.addEventListener('chargingchange', fire); b.addEventListener('levelchange', fire);
    fire();
    return () => { b.removeEventListener('chargingchange', fire); b.removeEventListener('levelchange', fire); };
  } catch { return () => {}; }
}
