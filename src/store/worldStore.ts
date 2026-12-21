import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import type { Quality } from '../engine/world/WorldScene';
import { isSeasonMode, type SeasonMode } from '../engine/world/season/seasonState';
import type { WeatherMode } from '../engine/world/weather/weatherState';
import type { TourCaption, TourMode } from '../engine/world/camera/TourController';
import type { PropertyGeometry } from '../sim/propertyWall';
import type { SiteQuery } from '../game/buildkit/kit';
import { frameOn, frameRect, type Frame, type Pt as CamPt } from '../game/cameraFraming';
import type { StarterPlan } from '../sim/starterCompound';
import type { BpReadout } from '../game/blueprint/blueprintPlan';
import type { PathSummary } from '../game/paths/pathNet';
import { autoStartTier, autoStartFpsCap } from '../engine/perf/device';
import { clampScale } from '../ui/hud/tokens';
import { applyPalette, parsePalette, type PaletteId } from '../ui/palette';

export type FrameCap = 0 | 30 | 60;
/** The HUD layout: layout A (the default since 2026-11-18) or Classic (today's panels, kept behind a toggle until stage 6) (docs/UX_AUDIT.md section 11). `?layout=a|classic` overrides for QA; Settings and Alt+L change it (remembered as cb.layout). */
export type Layout = 'classic' | 'a';
/** Once-a-second readout of the running game (Settings -> Graphics). */
export interface PerfStats { fps: number; ms: number; calls: number; tris: number; tier: Quality; budgetMs: number }

export type CameraMode = 'diorama' | TourMode;
/** How buildings are drawn: whole, cut to waist height with the roof off, or with see-through walls. */
export type BuildingView = 'full' | 'cutaway' | 'xray';
export const BUILDING_VIEWS: BuildingView[] = ['full', 'cutaway', 'xray'];

/** Seed for this run's parcel: ?seed=N (QA) or random (seeded per run, docs/DECISIONS.md). */
function initialSeed(): number {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('seed') : null;
  const n = q === null ? NaN : Number(q);
  return Number.isFinite(n) ? n : Math.floor(Math.random() * 1e6);
}

/** View / world-look state (no simulation yet). */
export interface WorldState {
  seed: number;
  timeOfDay: number;
  /** Day of the year (1–365); advances with the clock. */
  dayOfYear: number;
  /** Total days elapsed (season easing, moon). */
  totalDays: number;
  /** Photo mode: the view clock is set by hand (QA shots, photo mode); otherwise it follows the sim. */
  photo: boolean;
  /** 'auto' follows the calendar; a season pins the look. */
  seasonMode: SeasonMode;
  weatherMode: WeatherMode;
  quality: Quality;
  layout: Layout;
  setLayout: (l: Layout) => void;
  /** UI scale for layout A, 0.9 to 1.25 (Settings; remembered as cb.uiscale). */
  uiScale: number;
  setUiScale: (x: number) => void;
  /** The tilt-shift diorama look (engine/world/post/tiltShift.ts): off by default, High quality only. */
  tiltShift: boolean;
  setTiltShift: (on: boolean) => void;
  /** Status and overlay colors: the standard set or a color-blind-safe one (ui/palette.ts; View -> Colors; remembered as cb.palette). */
  palette: PaletteId;
  setPalette: (p: PaletteId) => void;
  /** The loading screen: what the boot is doing and how far along (null once the world is up). */
  boot: { label: string; pct: number; hold?: boolean } | null;
  /** Frame-rate cap (0 = uncapped). 60 by default: a 120 Hz display otherwise does twice the work for no visible gain. */
  frameCap: FrameCap;
  /** Render resolution: 'auto' (the device default: 1 on weak devices, up to 1.5 otherwise) or a pixel ratio the player picked, up to 2 (native on a Retina screen). */
  pixelCap: PixelCap;
  setPixelCap: (p: PixelCap) => void;
  /** True once the player picked the graphics tier themselves: the automatic step-down then only suggests, never changes it. */
  qualityManual: boolean;
  setFrameCap: (f: FrameCap) => void;
  /** The FPS / budget readout (Settings -> Graphics). */
  showPerf: boolean;
  /** The View panel (season, weather, graphics, overlays, photo) is open. Closed by default: those are tools, not the game. */
  viewOpen: boolean;
  setViewOpen: (on: boolean) => void;
  setShowPerf: (on: boolean) => void;
  perfStats: PerfStats | null;
  setPerfStats: (p: PerfStats | null) => void;
  /** Shown once when the game stepped the graphics down by itself (dismissible); never set for a change the player made. */
  perfNotice: string | null;
  setPerfNotice: (n: string | null) => void;
  setBoot: (b: { label: string; pct: number; hold?: boolean } | null) => void;
  cameraMode: CameraMode;
  buildingView: BuildingView;
  /** Sightline overlay: off / exposure from the road / from the ridge / night lights / viewshed from a point. */
  sightMode: 'off' | 'road' | 'ridge' | 'night' | 'viewshed';
  /** The viewshed has a point to look from (picked by a click on the ground); the on-screen hint shows until then. */
  sightPicked: boolean;
  setSightPicked: (b: boolean) => void;
  /** The terrain overlay (high ground, lanes, water, sun): game/terrain/TerrainOverlay.ts. */
  terrainMode: 'off' | 'high' | 'lanes' | 'water' | 'sun' | 'shade' | 'fire' | 'hazard';
  setTerrainMode: (m: WorldState['terrainMode']) => void;
  /** The blueprint view: names and roles of the buildings, rings, gates, towers and tunnels, with the defense readouts (game/blueprint). */
  blueprint: boolean;
  setBlueprint: (on: boolean) => void;
  blueprintReadout: BpReadout | null;
  /** Shade overlay: one line per solar array / bed (sim/shade.ts). */
  shadeReadout: string[] | null;
  /** The Fire overlay's empty-state line (nothing built, or every ring green), or null while there is a ring to read. */
  fireNote: string | null;
  /** What someone in the home just said (sim/domesticLines.ts), shown as a caption while the camera is near the house; null: nothing. */
  homeLine: { who: string; text: string; tone: 'warm' | 'low' | 'scared'; at: number } | null;
  setHomeLine: (l: WorldState['homeLine']) => void;
  setFireNote: (n: string | null) => void;
  setShadeReadout: (r: string[] | null) => void;
  setBlueprintReadout: (r: BpReadout | null) => void;
  /** The property line drawn on the ground (also shown while a fence or wall is being drawn). */
  showBoundary: boolean;
  setShowBoundary: (on: boolean) => void;
  /** The Weak-spots overlay (houses, trees and brush a climber uses to bypass a wall: sim/wallTops.ts). */
  weakView: boolean;
  setWeakView: (on: boolean) => void;
  /** The standing trees on our land (set by the canvas): the weak-spot scan and the felling read them. */
  wallTrees: (() => Array<{ id: number; x: number; z: number; scale: number; kind: 'conifer' | 'oval' | 'broad' | 'juniper' | 'mesquite' | 'paloverde'; haulDist: number }>) | null;
  setWallTrees: (f: WorldState['wallTrees']) => void;
  /** What the world knows of the land that the sim does not (the creek's line, the road gate): the "Wall my property" planner reads it. Set by the canvas. */
  siteGeo: PropertyGeometry | null;
  setSiteGeo: (g: PropertyGeometry | null) => void;
  /** The walks between the stops on the place (game/paths): what the Paths panel lists and prices. Set by the canvas. */
  pathNet: PathSummary | null;
  setPathNet: (p: PathSummary | null) => void;
  /** Underground view (bunker rooms; the ground goes see-through). */
  underground: boolean;
  setUnderground: (on: boolean) => void;
  /** The dome whose skirt is shown in section (the ground and the dome cut open along a vertical plane), or null. */
  domeSection: string | null;
  setDomeSection: (id: string | null) => void;
  /** The side panels hidden (H) so the map shows. */
  hudHidden: boolean;
  /** The Compound Board panel is open (mirrors Hud's local state): milestone cards wait while it is. */
  boardOpen: boolean;
  setBoardOpen: (v: boolean) => void;
  setHudHidden: (on: boolean) => void;
  /** Marks the n nearest trees to the yard for felling (set by the canvas; returns how many were marked). */
  markNearestTrees: ((n: number, logs?: number) => number) | null;
  /** What the placement rules ask of the ground (height, owned, water, camp and road): the starter-compound planner reads it. Set by the canvas. */
  siteQuery: SiteQuery | null;
  setSiteQuery: (q: SiteQuery | null) => void;
  /** The HUD asks the camera to show something (the staked pieces, a building): the canvas glides there. `seq` makes a repeat request count. */
  cameraRequest: { frame: Frame; seq: number } | null;
  /** Frame these points (no-op when empty). */
  frameCamera: (points: readonly CamPt[]) => void;
  /** Show a rectangle of land (a parcel just bought): the camera glides to it and its edge is outlined for a few seconds. `seq` makes a repeat count. */
  landFlash: { rect: { x0: number; z0: number; x1: number; z1: number }; seq: number } | null;
  flashLand: (rect: { x0: number; z0: number; x1: number; z1: number }) => void;
  /** The starter compound shown as a ghost preview (null: none). */
  starterPreview: StarterPlan | null;
  setStarterPreview: (p: StarterPlan | null) => void;
  setMarkNearestTrees: (f: ((n: number, logs?: number) => number) | null) => void;
  setSightMode: (m: WorldState['sightMode']) => void;
  setBuildingView: (v: BuildingView) => void;
  /** Cinematic tour caption card (null = none). */
  tourCaption: TourCaption | null;
  setCameraMode: (m: CameraMode) => void;
  setTourCaption: (c: TourCaption | null) => void;
  setWeatherMode: (m: WeatherMode) => void;
  /** Set the view hour by hand (enters photo mode). */
  setTimeOfDay: (t: number) => void;
  /** Set the view date by hand (enters photo mode). */
  setDayOfYear: (d: number) => void;
  setPhoto: (on: boolean) => void;
  /** Follow the sim clock (outside photo mode). */
  syncClock: (hour: number, doy: number, totalDays: number) => void;
  setSeasonMode: (s: SeasonMode) => void;
  /** `manual` (the HUD selector) is remembered across visits; the automatic step-down is not. */
  setQuality: (q: Quality, manual?: boolean) => void;
}

export type PixelCap = 'auto' | 1 | 1.5 | 2;
function savedPixelCap(): PixelCap { try { const v = localStorage.getItem('cb.pixelcap'); if (v === '1' || v === '1.5' || v === '2') return Number(v) as PixelCap; } catch { /* no storage */ } return 'auto'; }
function savedQualityManual(): boolean { try { return ['high', 'medium', 'low'].includes(localStorage.getItem('cb.quality') ?? ''); } catch { return false; } }

const wrapDoy = (d: number) => ((Math.floor(d) - 1) % 365 + 365) % 365 + 1;

/** The player's saved choice, else a guess from the device (engine/perf/qualityAuto.ts: only a known-strong GPU starts on High). */
function savedQuality(): Quality {
  try { const q = localStorage.getItem('cb.quality'); if (q === 'high' || q === 'medium' || q === 'low') return q; } catch { /* no storage */ }
  try { return autoStartTier(); } catch { return 'medium'; }
}
export function savedLayout(): Layout {
  try { const q = new URLSearchParams(location.search).get('layout'); if (q === 'a' || q === 'classic') return q; } catch { /* no location */ }
  try { return localStorage.getItem('cb.layout') === 'classic' ? 'classic' : 'a'; } catch { return 'a'; }
}
export function savedUiScale(): number {
  try { const v = Number(localStorage.getItem('cb.uiscale')); if (v) return clampScale(v); } catch { /* no storage */ }
  return 1;
}
function savedFrameCap(): FrameCap {
  try { const v = Number(localStorage.getItem('cb.fpscap')); if (v === 0 || v === 30 || v === 60) return v; } catch { /* no storage */ }
  try { return autoStartFpsCap(); } catch { return 60; }
}
/** True once the player has picked a frame cap themselves (then the battery check leaves it alone). */
export function frameCapIsManual(): boolean { try { return localStorage.getItem('cb.fpscap') !== null; } catch { return true; } }
/** Off unless the player turned it on (View menu): a first-time player does not need frame-time numbers. */
function savedShowPerf(): boolean { try { return localStorage.getItem('cb.showperf') === '1'; } catch { return false; } }

/** The saved palette, applied before the first render so the HUD never flashes the standard colors. */
const initialPalette: PaletteId = (() => { let id: PaletteId = 'default'; try { id = parsePalette(localStorage.getItem('cb.palette')); } catch { /* no storage */ } applyPalette(id); return id; })();

export const useWorldStore = create<WorldState>()(subscribeWithSelector((set) => ({
  seed: initialSeed(),
  timeOfDay: 10,
  dayOfYear: 226,
  totalDays: 0,
  photo: false,
  seasonMode: 'auto',
  weatherMode: 'auto',
  quality: savedQuality(),
  layout: savedLayout(),
  setLayout: (layout) => { try { localStorage.setItem('cb.layout', layout); } catch { /* private mode */ } set({ layout }); },
  uiScale: savedUiScale(),
  setUiScale: (x) => { const uiScale = clampScale(x); try { localStorage.setItem('cb.uiscale', String(uiScale)); } catch { /* private mode */ } set({ uiScale }); },
  tiltShift: false,
  boot: { label: 'Starting', pct: 0.02 },
  frameCap: savedFrameCap(),
  pixelCap: savedPixelCap(),
  setPixelCap: (pixelCap) => { try { localStorage.setItem('cb.pixelcap', String(pixelCap)); } catch { /* private mode */ } set({ pixelCap }); },
  qualityManual: savedQualityManual(),
  setFrameCap: (frameCap) => { try { localStorage.setItem('cb.fpscap', String(frameCap)); } catch { /* private mode */ } set({ frameCap }); },
  showPerf: savedShowPerf(),
  viewOpen: false,
  setViewOpen: (viewOpen) => set({ viewOpen }),
  setShowPerf: (showPerf) => { try { localStorage.setItem('cb.showperf', showPerf ? '1' : '0'); } catch { /* private mode */ } set({ showPerf }); },
  perfStats: null,
  setPerfStats: (perfStats) => set({ perfStats }),
  perfNotice: null,
  setPerfNotice: (perfNotice) => set({ perfNotice }),
  setBoot: (boot) => set({ boot }),
  cameraMode: 'diorama',
  buildingView: 'full',
  sightMode: 'off',
  sightPicked: false,
  terrainMode: 'off',
  blueprint: false,
  setBlueprint: (blueprint) => set({ blueprint }),
  blueprintReadout: null,
  shadeReadout: null,
  fireNote: null,
  homeLine: null,
  setHomeLine: (homeLine) => set({ homeLine }),
  setFireNote: (fireNote) => set({ fireNote }),
  setShadeReadout: (shadeReadout) => set({ shadeReadout }),
  setBlueprintReadout: (blueprintReadout) => set({ blueprintReadout }),
  showBoundary: false,
  weakView: false,
  wallTrees: null,
  siteGeo: null,
  setSiteGeo: (siteGeo) => set({ siteGeo }),
  pathNet: null,
  setPathNet: (pathNet) => set({ pathNet }),
  underground: false,
  setUnderground: (underground) => set({ underground }),
  domeSection: null,
  setDomeSection: (domeSection) => set({ domeSection }),
  // a phone-sized window starts with the side panels folded away (they would cover the whole map); "Show panels" brings them back
  hudHidden: typeof window !== 'undefined' && window.innerWidth < 760,
  setHudHidden: (hudHidden) => set({ hudHidden }),
  boardOpen: false,
  setBoardOpen: (boardOpen) => set({ boardOpen }),
  markNearestTrees: null,
  siteQuery: null,
  setSiteQuery: (siteQuery) => set({ siteQuery }),
  cameraRequest: null,
  frameCamera: points => { const frame = frameOn(points); if (frame) set(w => ({ cameraRequest: { frame, seq: (w.cameraRequest?.seq ?? 0) + 1 } })); },
  landFlash: null,
  flashLand: rect => set(w => ({ landFlash: { rect, seq: (w.landFlash?.seq ?? 0) + 1 }, cameraRequest: { frame: frameRect(rect), seq: (w.cameraRequest?.seq ?? 0) + 1 } })),
  starterPreview: null,
  setStarterPreview: (starterPreview) => set({ starterPreview }),
  setMarkNearestTrees: (markNearestTrees) => set({ markNearestTrees }),
  setSightMode: (sightMode) => set({ sightMode, sightPicked: false }),
  setSightPicked: (sightPicked) => set({ sightPicked }),
  setTerrainMode: (terrainMode) => set({ terrainMode }),
  setShowBoundary: (showBoundary) => set({ showBoundary }),
  setWeakView: (weakView) => set({ weakView }),
  setWallTrees: (wallTrees) => set({ wallTrees }),
  setBuildingView: (buildingView) => set({ buildingView }),
  tourCaption: null,
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setTourCaption: (tourCaption) => set({ tourCaption }),
  setWeatherMode: (weatherMode) => set({ weatherMode }),
  setTimeOfDay: (t) => set({ timeOfDay: ((t % 24) + 24) % 24, photo: true }),
  setDayOfYear: (d) => set(s => ({ dayOfYear: wrapDoy(d), totalDays: s.totalDays + 100, photo: true })),
  setPhoto: (photo) => set({ photo }),
  // (the frame loop calls this every frame: a paused clock must not notify, or every HUD part that reads the whole store re-renders at frame rate)
  syncClock: (timeOfDay, dayOfYear, totalDays) => set(s => (s.timeOfDay === timeOfDay && s.dayOfYear === dayOfYear && s.totalDays === totalDays ? s : { timeOfDay, dayOfYear, totalDays })),
  setSeasonMode: (seasonMode) => set({ seasonMode: isSeasonMode(seasonMode) ? seasonMode : 'auto' }),   // (a name the season code does not know turned the whole land black: every shader read NaN)
  setTiltShift: (tiltShift) => set({ tiltShift }),
  palette: initialPalette,
  setPalette: (palette) => { try { localStorage.setItem('cb.palette', palette); } catch { /* private mode */ } applyPalette(palette); set({ palette }); },
  setQuality: (quality, manual = false) => {
    if (manual) { try { localStorage.setItem('cb.quality', quality); } catch { /* private mode */ } }
    set(manual ? { quality, qualityManual: true } : { quality });
  },
})));

// narrowing the window (rotating a phone, snapping a browser) folds the side panels away once, as a phone-sized start does
if (typeof window !== 'undefined') {
  let narrow = window.innerWidth < 760;
  window.addEventListener('resize', () => {
    const n = window.innerWidth < 760;
    if (n && !narrow) useWorldStore.getState().setHudHidden(true);
    narrow = n;
  });
}
