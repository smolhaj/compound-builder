/**
 * WorldScene — renderer, sky, light rig, fog and post-processing.
 *
 * Ported from University Empire's CampusScene (src/three/world/CampusScene.ts)
 * with the campus, era, parcel and city hooks stripped. What stays is the
 * game-agnostic world look: the physically-based light rig with golden hour,
 * the procedural sky dome + PMREM IBL, the moon and stars, camera-following
 * shadows, weather on the sky and lights, seasonal particles, and the
 * SSAO → HDR clamp → god rays → bloom → color grade → output → FXAA chain.
 *
 * The scene knows nothing about the game: callers hand it a site (the area
 * the camera and particles care about), the time of day, weather, season and
 * night-sky inputs through the small setters below.
 */
import { setSouth } from './sky/southUniform';
import { devicePixelCap } from '../perf/device';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ColorGradingShader, COLOR_GRADING_PRESETS } from './post/ColorGradingShader';
import { GodRayShader } from './post/GodRayShader';
import { TiltShiftH, TiltShiftV, tiltStrength } from './post/tiltShift';
import { hazeTarget, zenithShare, overcastGrayAmount, fogZenithPull } from './sky/skyHaze';
import {
  ProceduralSky, SKY_PALETTES, blendSkyPalettes, createSkyPalette, skyHorizonUniforms, type SkyPalette, type SkyWeather,
} from './sky/ProceduralSky';
import { NIGHT_EYE_LIFT, farGlowBoost, heightLift, moonDarkScale, nightAerialGains } from './sky/nightAerial';
import { godRayStrength, milkyWayVisibility, moonAngle, moonIllumination, starVisibility } from './sky/skyState';
import { phaseWeights, type DayPhase } from './sky/dayPhase';
import { installSeasonShaderPatch } from './season/seasonShader';
import { VEG_NIGHT } from './trees/treeGeometry';
import { weatherFogAerialScale } from './fog/aerialFog';
import { gradeDelta, oasisFactors, FIRE_HAZE, GOLD_HAZE, type GradeDelta } from './post/oasisGrade';
import { AERIAL_TINT, NO_HEIGHT_FOG, cloudDeckAerialScale, valleyBankAerialScale, installHeightFogPatch, setAerialSky, setHeightFog as applyHeightFog, type HeightFogParams } from './fog/heightFog';
import { installShadowEdgeFade } from './shadow/shadowEdge';

export type Quality = 'high' | 'medium' | 'low';
/** Low tier at night: how much of the light rig is taken off at full night (no post grade to darken it), and how much of the high-camera night lift it keeps. */
const LOW_NIGHT_DIM = 0.45;
/** Indoors by day the sky's fill is this much stronger again (log walls and iron stoves were black beside a bright window). */
const INDOOR_EYE = 1.3;
const LOW_NIGHT_LIFT = 0.7;

/** Weather the scene responds to (WeatherRenderer outputs; extras optional). */
export interface SceneWeather {
  cloud: number; fog: number; rain: number; snow: number;
  cumulus?: number; cirrus?: number; storm?: number; distantStorm?: number; wind?: number; haze?: number;
}

/** Sky-only lightning: an in-cloud flash, a visible bolt, and where the storm stands. */
export interface SkyLightning {
  flash: number; bolt: number; boltAz: number; boltSeed: number; stormAz: number;
}

/** The area of interest in world units (particles spawn over it; default camera frames it). */
export interface WorldSite {
  x0: number; z0: number; x1: number; z1: number;
}

/*
 * Aerial perspective for every material: exp² fog thins with distance past ~80 units, so the far landscape keeps a
 * light haze instead of a fog sheet; on top of it the height fog (fog/heightFog.ts): valley banks and low cloud.
 */
installHeightFogPatch();
installShadowEdgeFade();

/** Sky fill a fire front on the hills adds under its smoke, most at dusk (hemisphere intensity at full glow). */
const FIRE_FILL = 0.9;
/** The sky's fill under a smoke-red day sky (hemisphere intensity at full smoke): the sun is a dim disc, but the whole glowing ceiling lights the yard. */
const SMOKE_FILL = 0.8;

/** Far plane: the regional landscape (mountain ranges) reaches ~2 km out. */
export const CAMERA_FAR = 2600;

export class WorldScene {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;

  /** Light rig intensities (three.js physically-based units). */
  static readonly LIGHT = {
    DAY_SUN: 3.2,
    DAY_SKY: 1.0,
    DAY_FILL: 0.45,
    NIGHT_SKY: 0.40,
    NIGHT_FILL: 0.12,
  };
  /** Daytime aerial-perspective haze — pale blue-gray that matches the sky horizon. */
  static readonly FOG_DAY = 0xb4c4d4;
  static readonly FOG_FULL_RADIUS = 360;
  static readonly FOG_OVERVIEW_DEPTH = 0.22;
  static readonly FOG_WEATHER_DEPTH = 0.4;

  private _site: WorldSite = { x0: -40, z0: -40, x1: 40, z1: 40 };
  private _sunLight: THREE.DirectionalLight;
  /** Unit vector pointing from the scene toward the sun. */
  private readonly _sunDir = new THREE.Vector3(0.5, 0.8, 0.5).normalize();
  /** World-space point + radius the shadow frustum is fitted around. */
  private readonly _shadowFocus = { x: 0, z: 0, radius: 60 };
  private _hemiLight: THREE.HemisphereLight;
  /**
   * How much outdoor light reaches the camera's surroundings (1 outside; near 0 underground,
   * where rooms are lit only by their own lamps). Scales sun, sky, fill, rim and the environment.
   */
  outdoorLight = 1;
  /** 0-1: the eye is indoors by day (HomesteadWorld.tick): it opens to the room, so the sky's fill and the bounce off the floor come up. */
  indoorEye = 0;
  private _fillLight: THREE.DirectionalLight;
  private _rimLight: THREE.DirectionalLight;
  private _daySkyColor = 0x87ceeb;
  private _fogConfig = { color: WorldScene.FOG_DAY, density: 0.0019 };
  private _composer: EffectComposer | null = null;
  private _fxaaPass: ShaderPass | null = null;
  private _ssaoPass: SSAOPass | null = null;
  private _colorGradingPass: ShaderPass | null = null;
  private _bloomPass: UnrealBloomPass | null = null;
  private _godRayPass: ShaderPass | null = null;
  private _tiltPasses: ShaderPass[] = [];
  private _tiltOn = false;
  private _postProcessingEnabled = true;
  private _shadowFrame = 0;
  private _sky: ProceduralSky | null = null;
  private _pmremGenerator: THREE.PMREMGenerator | null = null;
  private _skyEnvRT: THREE.WebGLRenderTarget | null = null;
  private _envScene: THREE.Scene | null = null;
  private _lastEnvUpdateHour = -999;
  private _envBakeCloud = 0;
  private _envBakeTint = 0;
  /** The collapse's look (setCollapseLook): sun dim, sky tint, grade cast. Neutral = nothing. */
  private readonly _collapse = { dim: 1, tint: new THREE.Color(), amt: 0, night: false, cast: new THREE.Color(1, 1, 1), sat: 1, contrast: 0, townGlow: 1, flicker: 0, fireGlow: 0, burn: 0, smoke: 0, nightLift: 0, nightGlow: new THREE.Color(0, 0, 0), fog: 0, haze: 0, townLights: 0, traffic: 0, convoy: 0, flashes: 0, aurora: 0, comet: 0, sunScale: 1, sunLower: 0, wash: 0, az: { town: 3.14, road: 3.09, fire: 3.14, war: 3.14 } };
  /** The oasis contrast grade (setOasis): warm inside a held compound, cold and ashy outside. Neutral = nothing (peacetime). */
  private _oasis: GradeDelta = gradeDelta(oasisFactors({ collapse: 0, safety: 1, inside: 1 }), 0, 0);
  private readonly _oasisIn = { collapse: 0, safety: 1, inside: 1 };
  private readonly _skyState = createSkyPalette();
  private readonly _phase: DayPhase = { day: 1, golden: 0, night: 0 };
  private _quality: Quality = 'high';
  private readonly _ssaoDir = new THREE.Vector3();
  private readonly _moonDir = new THREE.Vector3(0, 1, 0);
  private readonly _skySunDir = new THREE.Vector3(0, 1, 0);
  private readonly _sunNdc = new THREE.Vector3();
  private _viewRadius = 80;

  private _moonPhase = 0.5;
  private _skyDark = 0.95;
  private _moonUp = 1;
  /** Floodlit-site glow over the haze (world position + strength). */
  private readonly _groundGlow = { x: 0, y: 0, z: 0, on: 0 };

  /** Valley fog and low cloud (fog/heightFog.ts), set by the game each frame; ignored on Low. */
  private _hfog: HeightFogParams = NO_HEIGHT_FOG;

  private _wetnessTarget = 0;
  private _wetnessCurrent = 0;

  private readonly _weather = {
    cloud: 0, fog: 0, rain: 0, snow: 0, flash: 0,
    cumulus: 0.12, cirrus: 0.2, storm: 0, distantStorm: 0, wind: 0.2, haze: 0.4,
    skyFlash: 0, bolt: 0, boltAz: 0, boltSeed: 0, stormAz: 0.6,
  };
  /** What Low sees of the weather: nothing (clear, a fixed noon, no fog). */
  private readonly _noWeather = {
    cloud: 0, fog: 0, rain: 0, snow: 0, flash: 0,
    cumulus: 0.12, cirrus: 0.2, storm: 0, distantStorm: 0, wind: 0.2, haze: 0.4,
    skyFlash: 0, bolt: 0, boltAz: 0, boltSeed: 0, stormAz: 0.6,
  };
  private readonly _skyWeather: SkyWeather = {
    cumulus: 0.12, cirrus: 0.2, stratus: 0, storm: 0, distant: 0, stormAz: 0.6,
    flash: 0, bolt: 0, boltAz: 0, boltSeed: 0, haze: 0.4, wind: 0.2,
    stars: 1, milky: 0, moonPhase: 0.5, moonBright: 0,
  };

  private _particleSystem: THREE.Points | null = null;
  private _particleVelocities: Float32Array | null = null;

  private readonly _c = { tmp: new THREE.Color(), v: new THREE.Vector3() };
  private readonly _gradeBase = { contrast: 0.5, saturation: 1.04, warm: 0.18, threshold: 0.55 };

  /**
   * `antialias`: MSAA on the canvas itself. Medium and High draw the scene into float render targets and finish with FXAA, so MSAA on the
   * final full-screen quad antialiases nothing and costs a multisampled backbuffer (4x memory and bandwidth at 2x DPR): only Low (no
   * post-processing) wants it. Automation (the screenshot harness reads the canvas back) keeps the drawing buffer and MSAA as before.
   */
  constructor(canvas: HTMLCanvasElement, opts: { antialias?: boolean } = {}) {
    // Season surface patch must be in place before any standard material compiles.
    installSeasonShaderPatch();
    const automated = typeof navigator !== 'undefined' && !!navigator.webdriver;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: automated || (opts.antialias ?? true), preserveDrawingBuffer: automated });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2, devicePixelCap()));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.FogExp2(WorldScene.FOG_DAY, 0.0019);

    this._pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this._sky = new ProceduralSky();
    this.scene.add(this._sky.mesh);
    this.scene.add(this._sky.lowMesh);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, CAMERA_FAR);
    this._frameSite();

    this._hemiLight = new THREE.HemisphereLight(0xb0d8ff, 0x60704e, WorldScene.LIGHT.DAY_SKY);
    this.scene.add(this._hemiLight);

    this._sunLight = new THREE.DirectionalLight(0xfffae0, WorldScene.LIGHT.DAY_SUN);
    this._sunLight.castShadow = true;
    this._sunLight.shadow.camera.near = 1;
    this._sunLight.shadow.camera.far = 600;
    this._sunLight.shadow.mapSize.set(1024, 1024);
    this._sunLight.shadow.bias = -0.0004;
    this._sunLight.shadow.normalBias = 0.04;
    this.scene.add(this._sunLight);
    this.scene.add(this._sunLight.target);
    this._applySunTransform();

    this._fillLight = new THREE.DirectionalLight(0xb8d4ff, WorldScene.LIGHT.DAY_FILL);
    this._fillLight.position.set(-60, 35, -60);
    this.scene.add(this._fillLight);

    this._rimLight = new THREE.DirectionalLight(0xfff0e0, 0.35);
    this._rimLight.position.set(0, 20, -80);
    this.scene.add(this._rimLight);
  }

  // ── Site ──────────────────────────────────────────────────────────────────

  /** The area of interest (world units). Re-frames the default camera. */
  setSite(site: WorldSite): void {
    this._site = { ...site };
    this._frameSite();
  }

  get site(): Readonly<WorldSite> { return this._site; }

  private _frameSite(): void {
    const s = this._site;
    const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    const d = Math.max(s.x1 - s.x0, s.z1 - s.z0) * 0.75;
    this.camera.position.set(cx + d, d * 0.6, cz + d);
    this.camera.lookAt(cx, 0, cz);
  }

  // ── Inputs ────────────────────────────────────────────────────────────────

  /** Manually set wetness level 0–1 (0 = dry, 1 = soaked). Decays over ~45 s. */
  setWetness(value: number): void {
    this._wetnessTarget = Math.max(0, Math.min(1, value));
  }

  /** Event / season wetness (0–1); the weather layer turns it into wet surfaces. */
  get eventWetness(): number { return this._wetnessCurrent; }

  /** Unit vector toward the light that casts shadows (the sun by day, the moon at night). */
  get sunDirection(): THREE.Vector3 { return this._sunDir; }

  /** Current night weight of the lighting cycle (0 = day … 1 = night). */
  get nightFactor(): number { return this._phase.night; }

  /** Current day / golden / night weights. */
  get phase(): Readonly<DayPhase> { return this._phase; }

  get quality(): Quality { return this._quality; }

  /**
   * Weather hook (WeatherRenderer): overcast sky + dimmer, softer light,
   * thicker fog, lightning flash. Applied by the next updateDayNight().
   * Ignored on Low (no sky dome, no per-frame lighting work).
   */
  setWeather(w: SceneWeather, flash = 0, sky?: SkyLightning): void {
    const x = this._weather;
    // (Low draws none of it: updateDayNight reads the zeroed copy; the values are kept so a QA frame lifted to a higher tier still has them)
    x.cloud = w.cloud; x.fog = w.fog; x.rain = w.rain; x.snow = w.snow; x.flash = flash;
    x.cumulus = w.cumulus ?? 0.12; x.cirrus = w.cirrus ?? 0.2; x.storm = w.storm ?? 0;
    x.distantStorm = w.distantStorm ?? 0; x.wind = w.wind ?? 0.2; x.haze = w.haze ?? 0.4;
    x.skyFlash = sky?.flash ?? flash; x.bolt = sky?.bolt ?? 0; x.boltAz = sky?.boltAz ?? 0;
    x.boltSeed = sky?.boltSeed ?? 0; x.stormAz = sky?.stormAz ?? x.stormAz;
  }

  /**
   * The collapse's look for the next updateDayNight() (sim/collapseLook.ts): the sun dimmed, the sky pulled toward a colour (only
   * at night for an aurora), and the grade's cast, saturation and contrast. Pass the neutral values to clear it.
   */
  setCollapseLook(l: { dim: number; tint: readonly number[]; amt: number; night: boolean; cast: readonly number[]; sat: number; contrast: number; townGlow?: number; flicker?: number; fireGlow?: number; /** 0-1: a fire front stands on the hills by the place (a wildfire), and lights it. */ burn?: number; smoke?: number; nightLift?: number; nightGlow?: readonly number[];
    fog?: number; haze?: number; townLights?: number; traffic?: number; convoy?: number; flashes?: number; aurora?: number; comet?: number; sunScale?: number; sunLower?: number; wash?: number; az?: { town: number; road: number; fire: number; war: number } }): void {
    const c = this._collapse;
    c.dim = l.dim; c.tint.setRGB(l.tint[0], l.tint[1], l.tint[2]); c.amt = l.amt; c.night = l.night;
    c.cast.setRGB(l.cast[0], l.cast[1], l.cast[2]); c.sat = l.sat; c.contrast = l.contrast;
    c.townGlow = l.townGlow ?? 1; c.flicker = l.flicker ?? 0; c.fireGlow = l.fireGlow ?? 0; c.burn = l.burn ?? 0; c.smoke = l.smoke ?? 0; c.nightLift = l.nightLift ?? 0;
    if (l.nightGlow) c.nightGlow.setRGB(l.nightGlow[0], l.nightGlow[1], l.nightGlow[2]); else c.nightGlow.setRGB(0, 0, 0);
    c.fog = l.fog ?? 0; c.haze = l.haze ?? 0; c.townLights = l.townLights ?? 0; c.traffic = l.traffic ?? 0; c.convoy = l.convoy ?? 0; c.flashes = l.flashes ?? 0; c.aurora = l.aurora ?? 0; c.comet = l.comet ?? 0; c.sunScale = l.sunScale ?? 1; c.sunLower = l.sunLower ?? 0; c.wash = l.wash ?? 0;
    if (l.az) c.az = l.az;
  }

  /**
   * The oasis contrast for the next updateDayNight() (post/oasisGrade.ts): how far the world has fallen, the home safety level and how far
   * inside the held walls the camera is (all smooth, 0-1). Peacetime (collapse 0) changes nothing.
   */
  setOasis(collapse: number, safety: number, inside: number): void {
    const o = this._oasisIn;
    o.collapse = collapse; o.safety = safety; o.inside = inside;
  }

  /** The raid cutscene is playing: at night the eye-level rig gets a moonlit lift (0-1) so terrain and silhouettes read. */
  cutsceneLift = 0;
  private _flickerT = 0;

  /** Valley fog bank and low cloud for the next updateDayNight(). Low quality has no fog at all, so it ignores them. */
  setHeightFog(p: HeightFogParams): void { this._hfog = p; }

  /**
   * Night sky inputs: moon phase (0 new … 0.5 full, skyState.moonPhase) and
   * how dark the site is (skyState.skyDarkness: the Milky Way at a dark rural
   * site, a washed-out orange glow near a town).
   */
  setNightSky(phase: number, darkness: number): void {
    this._moonPhase = ((phase % 1) + 1) % 1;
    this._skyDark = Math.max(0, Math.min(1, darkness));
  }

  /** A floodlit site lights the haze over it (0 = off). */
  setGroundGlow(x: number, y: number, z: number, strength: number): void {
    Object.assign(this._groundGlow, { x, y, z, on: strength });
  }

  /** Season grade (color grading preset). */
  setSeasonGrade(season: string): void {
    if (!this._colorGradingPass) return;
    const preset = COLOR_GRADING_PRESETS[season] ?? COLOR_GRADING_PRESETS['summer'];
    const g = this._gradeBase;
    g.contrast = preset.uContrast;
    g.saturation = preset.uSaturation;
    g.warm = preset.uWarmStrength;
    g.threshold = preset.uWarmThreshold;
    this._colorGradingPass.uniforms['uWarmColor'].value = preset.uWarmColor;
    this._applyGradeForTime();
  }

  /**
   * Seasonal particles (falling leaves / snow / blossoms) over the site.
   * Pass 'summer' or '' to remove them.
   */
  setSeasonalParticles(season: string): void {
    if (this._particleSystem) {
      this.scene.remove(this._particleSystem);
      this._particleSystem.geometry.dispose();
      const pMat = this._particleSystem.material as THREE.PointsMaterial;
      (pMat.map as THREE.Texture | null)?.dispose();
      pMat.dispose();
      this._particleSystem = null;
      this._particleVelocities = null;
    }
    if (season === 'summer' || !season) return;

    const COUNT = season === 'winter' ? 120 : 80;
    const s = this._site;
    const positions = new Float32Array(COUNT * 3);
    const velocities = new Float32Array(COUNT * 3);
    const rng = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = s.x0 + rng(i * 3) * (s.x1 - s.x0);
      positions[i * 3 + 1] = 4 + rng(i * 3 + 1) * 8;
      positions[i * 3 + 2] = s.z0 + rng(i * 3 + 2) * (s.z1 - s.z0);
      const fallSpeed = season === 'winter' ? 0.8 + rng(i * 7 + 2) * 1.2
        : season === 'spring' ? 0.3 + rng(i * 7 + 2) * 0.5
        : 0.5 + rng(i * 7 + 2) * 0.9;
      velocities[i * 3] = (rng(i * 7 + 3) - 0.5) * 0.6;
      velocities[i * 3 + 1] = -fallSpeed;
      velocities[i * 3 + 2] = (rng(i * 7 + 5) - 0.5) * 0.6;
    }
    this._particleVelocities = velocities;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const colorMap: Record<string, number> = { fall: 0xb85c10, winter: 0xd8eaf5, spring: 0xf0a8c0 };
    const sizeMap: Record<string, number> = { fall: 0.1, winter: 0.12, spring: 0.09 };
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = 32; spriteCanvas.height = 32;
    const sCtx = spriteCanvas.getContext('2d')!;
    const grad = sCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 32, 32);
    const mat = new THREE.PointsMaterial({
      color: colorMap[season] ?? 0xffffff, size: sizeMap[season] ?? 0.5,
      map: new THREE.CanvasTexture(spriteCanvas), sizeAttenuation: true,
      transparent: true, opacity: 0.55, alphaTest: 0.05, depthWrite: false, fog: true,
    });
    mat.onBeforeCompile = (shader) => {
      // Cap the on-screen size so a leaf falling past the eye camera stays a fleck.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <fog_vertex>',
        '#include <fog_vertex>\n  gl_PointSize = min(gl_PointSize, 4.0);',
      );
    };
    this._particleSystem = new THREE.Points(geo, mat);
    this._particleSystem.userData = { type: 'particles' };
    this.scene.add(this._particleSystem);
  }

  /** Per-frame animation tick (real dt, seconds): wetness lerp, cloud drift, particles. */
  tick(dt: number): void {
    const lerpSpeed = 1 - Math.pow(0.04, dt);
    this._wetnessCurrent += (this._wetnessTarget - this._wetnessCurrent) * lerpSpeed;
    if (this._wetnessTarget > 0) this._wetnessTarget = Math.max(0, this._wetnessTarget - dt / 45);

    this._sky?.tick(dt);
    this._flickerT = (this._flickerT + dt) % 1000;

    if (this._particleSystem && this._particleVelocities) {
      const s = this._site;
      const sizeW = s.x1 - s.x0, sizeH = s.z1 - s.z0;
      const pos = this._particleSystem.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const vels = this._particleVelocities;
      const rng = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3] += vels[i * 3] * dt;
        arr[i * 3 + 1] += vels[i * 3 + 1] * dt;
        arr[i * 3 + 2] += vels[i * 3 + 2] * dt;
        if (arr[i * 3 + 1] < -0.5) {
          arr[i * 3] = s.x0 + rng(i + arr[i * 3], 0.1) * sizeW * 1.3 - sizeW * 0.15;
          arr[i * 3 + 1] = 24 + rng(i, arr[i * 3 + 2]) * 8;
          arr[i * 3 + 2] = s.z0 + rng(i + arr[i * 3 + 2], 0.2) * sizeH * 1.3 - sizeH * 0.15;
        }
      }
      pos.needsUpdate = true;
    }
  }

  // ── Shadows ───────────────────────────────────────────────────────────────

  /**
   * Fit the sun's shadow frustum around the area the camera is looking at.
   * Call whenever the camera target or zoom changes. Cheap — only updates
   * matrices; the frustum is snapped to coarse steps to limit shimmer.
   */
  setShadowFocus(x: number, z: number, cameraRadius: number): void {
    this._viewRadius = cameraRadius;
    const s = this._site;
    const cap = Math.max(220, Math.max(s.x1 - s.x0, s.z1 - s.z0) * 0.55);
    const radius = Math.min(Math.max(cameraRadius * 1.1, 40), cap);
    const snap = 4;
    const f = this._shadowFocus;
    const nx = Math.round(x / snap) * snap;
    const nz = Math.round(z / snap) * snap;
    const nr = Math.ceil(radius / 10) * 10;
    if (nx === f.x && nz === f.z && nr === f.radius) return;
    f.x = nx; f.z = nz; f.radius = nr;
    this._applySunTransform();
  }

  private _applySunTransform(): void {
    const f = this._shadowFocus;
    const dist = 250;
    this._sunLight.target.position.set(f.x, 0, f.z);
    this._sunLight.position.set(f.x + this._sunDir.x * dist, this._sunDir.y * dist, f.z + this._sunDir.z * dist);
    this._sunLight.target.updateMatrixWorld();
    const cam = this._sunLight.shadow.camera;
    if (cam.right !== f.radius) {
      cam.left = -f.radius; cam.right = f.radius;
      cam.top = f.radius; cam.bottom = -f.radius;
      cam.updateProjectionMatrix();
    }
  }

  // ── Day / night ───────────────────────────────────────────────────────────

  /** Per-regime light rig: sun / sky (hemi) / fill / rim intensities + colors. */
  private static readonly RIG = {
    day: {
      sun: WorldScene.LIGHT.DAY_SUN, hemi: WorldScene.LIGHT.DAY_SKY, fill: WorldScene.LIGHT.DAY_FILL, rim: 0.35,
      hemiSky: new THREE.Color(0xb0d8ff), hemiGround: new THREE.Color(0x60704e),
      fillColor: new THREE.Color(0xb8d4ff), rimColor: new THREE.Color(0xfff0e0),
    },
    golden: {
      sun: 4.0, hemi: 0.62, fill: 0.34, rim: 0.60,
      hemiSky: new THREE.Color(0.92, 0.70, 0.58), hemiGround: new THREE.Color(0.44, 0.31, 0.18),
      fillColor: new THREE.Color(0.60, 0.46, 0.88), rimColor: new THREE.Color(1.0, 0.62, 0.36),
    },
    /** The morning's gold takes the evening's rig with a clearer, brighter sky: a spring meadow at sunrise is green, not olive-brown. */
    dawn: { hemi: 0.92, hemiSky: new THREE.Color(0.80, 0.78, 0.76), hemiGround: new THREE.Color(0.38, 0.34, 0.20) },
    night: {
      sun: 0.78, hemi: WorldScene.LIGHT.NIGHT_SKY, fill: WorldScene.LIGHT.NIGHT_FILL, rim: 0.0,
      hemiSky: new THREE.Color(0.38, 0.52, 0.92), hemiGround: new THREE.Color(0.11, 0.13, 0.20),
      fillColor: new THREE.Color(0.35, 0.45, 0.78), rimColor: new THREE.Color(0.5, 0.6, 0.9),
    },
  } as const;
  private static readonly MOON_COLOR = new THREE.Color(0.62, 0.74, 1.0);

  private _quarter = 0;
  /** The rig and the sky palette hold a real hour (updateDayNight has run). */
  private _lit = false;
  /** Quarter turns from the scene's axes to the compass (0: +x is east, +z is south): the sun and the moon keep to the real sky whichever way a place is laid in the scene. */
  setCompass(quarterTurns: number): void { this._quarter = quarterTurns & 3; setSouth(this._quarter); }
  private _turn(v: THREE.Vector3): void {
    if (!this._quarter) return;
    const { x, z } = v, q = this._quarter;
    if (q === 1) { v.x = z; v.z = -x; } else if (q === 2) { v.x = -x; v.z = -z; } else { v.x = -z; v.z = x; }
  }

  /** Sun position and lighting for a time of day (0–24): sky, fog, light rig, PMREM bakes. */
  updateDayNight(timeOfDay: number): void {
    this._lit = true;
    const angle = ((timeOfDay / 24) * Math.PI * 2) - Math.PI / 2;
    const radius = 100;
    const elevation = Math.sin(angle) * 80;
    const sunX = Math.cos(angle) * radius;
    // (an ice age pulls the day's arc down: a low, long-shadowed sun; zero in every other world)
    const sunY = Math.max(elevation > 0 ? elevation * (1 - this._collapse.sunLower) : elevation, -20);

    const ph = this._phase;
    phaseWeights(timeOfDay, ph);
    const { day: wd, golden: wg, night: wn } = ph;
    VEG_NIGHT.value = wn;
    const isMorning = timeOfDay < 12;
    const oa = this._oasis = gradeDelta(oasisFactors(this._oasisIn), wn, wg);

    const sky = blendSkyPalettes(this._skyState, [
      [SKY_PALETTES.day, wd],
      [isMorning ? SKY_PALETTES.dawn : SKY_PALETTES.golden, wg],
      [SKY_PALETTES.night, wn],
    ]);
    const wx = this._quality === 'low' ? this._noWeather : this._weather;
    const overcast = Math.min(1, wx.cloud);
    if (overcast > 0.001 || wx.fog > 0.001 || wx.flash > 0.001) this._applyWeatherToSky(sky, overcast, wx.fog, wx.flash, this.weatherDark(wx));
    sky.glow.multiplyScalar(0.5 + 1.6 * (1 - this._skyDark));
    const col = this._collapse;
    if (col.townGlow < 0.999 || col.fireGlow > 0.001) {
      // fewer town lights (a quiet county, a dead grid: it flickers as it fails), and fires out past the edge of town
      const t = this._flickerT;
      const fl = col.flicker > 0.001 ? 1 - col.flicker * (0.55 + 0.45 * Math.sin(t * 17.3) * Math.sin(t * 7.1 + 1.3)) * (Math.sin(t * 3.9) > -0.2 ? 1 : 0.15) : 1;
      sky.glow.multiplyScalar(Math.max(0, col.townGlow * fl));
      if (col.fireGlow > 0.001) sky.glow.add(this._c.tmp.setRGB(0.22, 0.075, 0.014).multiplyScalar(0.4 * col.fireGlow * (0.25 + 0.75 * wn + 0.5 * wg)));
    }
    if (wn > 0.01 && (col.nightGlow.r + col.nightGlow.g + col.nightGlow.b) > 0.0005) sky.glow.add(this._c.tmp.copy(col.nightGlow).multiplyScalar(wn));
    if (oa.horizonFire > 0.001) {
      // the world outside is burning a long way off: an orange band along the far horizon at dusk and night
      sky.glow.add(this._c.tmp.setRGB(0.5, 0.16, 0.02).multiplyScalar(0.9 * oa.horizonFire * (0.6 + 0.4 * wn)));
    }
    if (oa.fogDark > 0.001 || oa.fogGold > 0.001) {
      // the haze: darker and warmer toward fire glow outside, a touch of gold inside
      const lum = (sky.fog.r + sky.fog.g + sky.fog.b) / 3;
      if (oa.fogFire > 0.001) sky.fog.lerp(this._c.tmp.setRGB(FIRE_HAZE[0], FIRE_HAZE[1], FIRE_HAZE[2]).multiplyScalar(Math.max(0.05, lum) / 0.16), Math.min(0.6, oa.fogFire * 0.55));
      if (oa.fogGold > 0.001) sky.fog.lerp(this._c.tmp.setRGB(GOLD_HAZE[0], GOLD_HAZE[1], GOLD_HAZE[2]).multiplyScalar(Math.max(0.05, lum) / 0.75), oa.fogGold);
      sky.fog.multiplyScalar(1 - oa.fogDark);
    }
    const tintAmt = col.amt * (col.night ? Math.max(0, Math.min(1, (wn - 0.3) / 0.5)) : 1 - 0.6 * wn);
    if (tintAmt > 0.001) this._applyCollapseToSky(sky, tintAmt);

    // Moon lags the sun by its phase (full = opposite the sun).
    const moonAng = moonAngle(angle, this._moonPhase);
    const mx = Math.cos(moonAng) * 180;
    const myTrue = Math.sin(moonAng) * 120;
    const my = Math.max(myTrue, 15);
    const mz = 45;
    this._moonDir.set(mx, my, mz).normalize(); this._turn(this._moonDir);
    const moonIllum = moonIllumination(this._moonPhase);
    this._moonUp = Math.max(0, Math.min(1, myTrue / 25));

    const R = WorldScene.RIG;
    const tmp = this._c.tmp;
    const tmpV = this._c.v;
    if (wn < 0.5) {
      this._sunDir.set(sunX, Math.max(sunY, 16), 50).normalize(); this._turn(this._sunDir);
      const k = 1 - wn * 2;
      this._sunLight.intensity = (R.day.sun * wd + R.golden.sun * wg) / Math.max(wd + wg, 1e-4) * k;
      this._sunLight.color.copy(sky.sunColor);
      const m = Math.max(this._sunLight.color.r, this._sunLight.color.g, this._sunLight.color.b, 1e-4);
      this._sunLight.color.multiplyScalar(1 / m);
    } else {
      this._sunDir.copy(this._moonDir);
      this._sunLight.intensity = R.night.sun * (wn * 2 - 1) * (0.8 + 0.3 * moonIllum * this._moonUp);
      this._sunLight.color.copy(WorldScene.MOON_COLOR);
    }
    this._applySunTransform();

    const blend = (out: THREE.Color, a: THREE.Color, b: THREE.Color, c: THREE.Color) =>
      out.setRGB(0, 0, 0).add(tmp.copy(a).multiplyScalar(wd)).add(tmp.copy(b).multiplyScalar(wg)).add(tmp.copy(c).multiplyScalar(wn));
    const gold = isMorning ? R.dawn : R.golden;
    this._hemiLight.intensity = R.day.hemi * wd + gold.hemi * wg + R.night.hemi * wn;
    blend(this._hemiLight.color, R.day.hemiSky, gold.hemiSky, R.night.hemiSky);
    blend(this._hemiLight.groundColor, R.day.hemiGround, gold.hemiGround, R.night.hemiGround);
    this._fillLight.intensity = R.day.fill * wd + R.golden.fill * wg + R.night.fill * wn;
    blend(this._fillLight.color, R.day.fillColor, R.golden.fillColor, R.night.fillColor);
    this._rimLight.intensity = R.day.rim * wd + R.golden.rim * wg + R.night.rim * wn;
    blend(this._rimLight.color, R.day.rimColor, R.golden.rimColor, R.night.rimColor);

    this._sunLight.shadow.intensity = wn < 0.5 ? 1 : 0.62;   // (a night shadow keeps 38 percent of the moon's light: the lee of a trunk or a crown was a black void on a moonless night)
    if (col.dim < 0.999) {
      // the sun is a dim disc: less direct light and a flatter, softer shadow; the sky's own light holds up better than the sun
      this._sunLight.intensity *= col.dim; this._rimLight.intensity *= col.dim;
      this._hemiLight.intensity *= 0.55 + 0.45 * col.dim;
      this._sunLight.shadow.intensity *= 0.35 + 0.65 * col.dim;
    }
    if (tintAmt > 0.001 && !col.night) {
      // the light itself takes the colour (an orange noon lights the yard orange)
      const m = Math.max(col.tint.r, col.tint.g, col.tint.b, 1e-4);
      tmp.copy(col.tint).multiplyScalar(1 / m);
      this._sunLight.color.lerp(tmp, Math.min(0.7, tintAmt * 0.6));
      this._hemiLight.color.lerp(tmp, Math.min(0.6, tintAmt * 0.5));
    }

    // a fire front lights its own smoke, and the smoke lights the ground: under the smoke by day and most at dusk the sky's fill comes up, warm but not red, so the
    // houses, the drive and the people read against a dark red scene in which only the flames could be seen
    const burn = Math.min(1, col.burn) * (0.75 * wd + wg + 0.35 * wn);
    if (burn > 0.001) {
      this._hemiLight.intensity += FIRE_FILL * burn;
      this._hemiLight.color.lerp(tmp.setRGB(1, 0.74, 0.52), 0.55 * burn);
      this._hemiLight.groundColor.lerp(tmp.setRGB(0.5, 0.36, 0.26), 0.55 * burn);
    }
    // noon under smoke, wherever the front is by then: the light was dimmed and dyed the sky's own red, whose blue is a tenth, so the tent, the sheds and the woodpile were black
    // cut-outs on flat brown ground. The fill comes up nearly neutral and the bounce off the ground with it, so each thing keeps its shape and its own color; the sky is not touched
    const smoky = col.night ? 0 : Math.min(1, col.smoke) * Math.min(1, tintAmt) * Math.min(1, (1 - col.dim) / 0.45) * (wd + 0.5 * wg);
    if (smoky > 0.001) {
      this._hemiLight.intensity += SMOKE_FILL * smoky;
      this._hemiLight.color.lerp(tmp.setRGB(1, 0.84, 0.72), 0.75 * smoky);
      // (the bounce is stronger than the ceiling: a wall takes half its light from each, the ground only from above, so the walls come up without bleaching the yard)
      this._hemiLight.groundColor.lerp(tmp.setRGB(1, 0.84, 0.72), 0.75 * smoky);
    }

    if (overcast > 0.001 || wx.flash > 0.001) {
      // by day cloud takes the sun; at night the moon's light only softens through it (a storm night keeps a readable, blue-gray ground, not crushed black)
      const dim = (1 - overcast * 0.8) * (1 - wx.storm * 0.5) * (1 - wn) + (1 - overcast * 0.45) * (1 - wx.storm * 0.2) * wn;
      this._sunLight.intensity *= dim;
      this._sunLight.shadow.intensity *= 1 - overcast * 0.72;
      this._rimLight.intensity *= dim;
      this._fillLight.intensity *= 1 - overcast * 0.35 * (1 - 0.7 * wn);   // (a storm night keeps most of the sky fill: the ground was near black, median luma 16 of 255)
      const lum = (this._hemiLight.color.r + this._hemiLight.color.g + this._hemiLight.color.b) / 3;
      this._hemiLight.color.lerp(tmp.setRGB(lum, lum, lum * 1.04), overcast * 0.7);
      this._hemiLight.intensity *= (1 - overcast * 0.12 * (1 - 0.6 * wn)) * (1 - wx.storm * 0.35 * (1 - 0.85 * wn));
      if (wx.flash > 0.001) {
        this._hemiLight.intensity += wx.flash * (0.95 + 0.75 * wn);   // (at night the dark ground has room: a strike must visibly light the yard, not just the cloud)   // (1.7 clipped the warm grass's red and green channels first: the ground went yellow at full strength)
        this._hemiLight.color.lerp(tmp.setRGB(0.84, 0.9, 1.0), wx.flash * 0.9);
        // (the ground half of the hemisphere is warm: a flash through it lit the grass yellow-green. It takes the same cold blue-white, so the yard is lit cool)
        this._hemiLight.groundColor.lerp(tmp.setRGB(0.36, 0.46, 0.8), Math.min(1, wx.flash * 1.2));
        this._sunLight.color.lerp(tmp.setRGB(0.8, 0.86, 1.0), wx.flash * 0.7);
        this._fillLight.color.lerp(tmp.setRGB(0.75, 0.82, 1.0), wx.flash * 0.7);
      }
    }

    // Low draws no weather, but the collapse's fog and haze still thicken the air: a fog is added only while the look wants one (the materials
    // recompile once, as the look comes and goes, not every frame)
    const low = this._quality === 'low';
    const fogW = low ? Math.max(wx.fog, col.fog) : wx.fog, hazeW = low ? Math.max(wx.haze, col.haze) : wx.haze;
    if (low) {
      const want = col.fog + 0.6 * col.haze > (this.scene.fog ? 0.04 : 0.08);
      if (want && !this.scene.fog) this.scene.fog = new THREE.FogExp2(sky.fog, this._fogConfig.density);
      else if (!want && this.scene.fog) this.scene.fog = null;
    }
    if (this.scene.fog) {
      const fog = this.scene.fog as THREE.FogExp2;
      fog.color.copy(sky.fog);
      // weather fog thins as the camera climbs (eye level stays stormy, the aerial view stays readable): see weatherFogAerialScale
      const wk = weatherFogAerialScale(this.camera.position.y);
      fog.density = this._fogConfig.density * (wd + wg * 1.12 + wn * 1.35)
        * (1 + (fogW * 6.5 + fogW * fogW * fogW * 3 + wx.rain * 1.4 + wx.snow * 2.2) * wk)   // (a dense fog closes in beyond the linear part: the far tree line used to stay sharp in a full fog)
         * (0.8 + 0.5 * hazeW) * oa.fogDensityMul;
      const r = this._viewRadius;
      if (r > WorldScene.FOG_FULL_RADIUS) {
        fog.density = Math.min(fog.density * (WorldScene.FOG_FULL_RADIUS / r) ** 2, WorldScene.FOG_OVERVIEW_DEPTH / r);
      }
      // (a whiteout or a full fog may close in tighter than the readable-weather cap)
      fog.density = Math.min(fog.density, WorldScene.FOG_WEATHER_DEPTH * (1 + 1.5 * Math.max(0, Math.min(1, (fogW - 0.7) / 0.3))) / Math.max(1, r));
    }

    // rain, snow and storm: the valley bank and low cloud thin out as the camera climbs, so an aerial view of a storm still shows the compound
    // (eye level keeps the full wall of weather; a pure fog day, with no precipitation, is left as it is)
    const hf = this._hfog, precip = Math.min(1, Math.max(wx.rain, wx.snow) * 1.5), hk = 1 - precip * (1 - weatherFogAerialScale(this.camera.position.y));
    // from well above the valley bank (a high view over the land) the mist pool thins to half: the white sea with the contour edge is the dawn and rain look, not the noon one
    const bk = valleyBankAerialScale(this.camera.position.y - hf.bankTop);
    applyHeightFog(this._quality === 'low' || !this.scene.fog ? NO_HEIGHT_FOG : hk >= 0.999 && bk >= 0.999 && !(hf.cloudDensity > 0) ? hf : { ...hf, bankDensity: hf.bankDensity * hk * bk, cloudDensity: hf.cloudDensity * hk * (hf.cloudDensity > 0 ? cloudDeckAerialScale(this.camera.position.y - hf.cloudBase) : 1) });
    setAerialSky(this._quality === 'low' || !this.scene.fog ? null : skyHorizonUniforms(), AERIAL_TINT);

    this.scene.environmentIntensity = 0.15 + (1 - wn) * 0.19;
    // Low has no grade, fog or sky-lit environment to cool and darken the night, so the same light rig read as a bright, flat, blue-white sheet (snow) from above and at the camp: dim it
    if (low && wn > 0) {
      const k = 1 - LOW_NIGHT_DIM * wn;
      this._sunLight.intensity *= k; this._hemiLight.intensity *= k; this._fillLight.intensity *= k; this._rimLight.intensity *= k;
    }
    const eye = this.indoorEye * (1 - wn);
    if (eye > 0.001) {
      this._hemiLight.intensity *= 1 + INDOOR_EYE * eye;
      this._hemiLight.groundColor.lerp(tmp.setRGB(0.34, 0.28, 0.21), 0.8 * eye);   // (boards and rugs, not the meadow's green)
    }
    if (this.outdoorLight < 0.999) {
      const k = this.outdoorLight;
      this._sunLight.intensity *= k; this._hemiLight.intensity *= k; this._fillLight.intensity *= k; this._rimLight.intensity *= k;
      this.scene.environmentIntensity *= k;
    }
    if (this._bloomPass) {
      // (a wildfire's front is hundreds of additive sprites far over 1.0: its blurred veil washed every dark roof beside it snow-white, so a burning world gets a higher threshold and less strength)
      const fg = Math.min(1, this._collapse.fireGlow);
      this._bloomPass.threshold = 0.85 + (1 - wn) * 0.75 + 0.9 * fg;
      this._bloomPass.strength = 0.22 * (1 - 0.55 * fg);
    }
    this._sunLight.shadow.intensity *= oa.sunShadow;   // softer shadows in the held compound
    this._applyGradeForTime();
    // the rig as the clock and weather set it; renderFrame lifts it from there when the camera is high at night
    const ab = this._aerialBase;
    ab.rim = this._rimLight.intensity; ab.hemi = this._hemiLight.intensity; ab.fill = this._fillLight.intensity; ab.sun = this._sunLight.intensity; ab.env = this.scene.environmentIntensity;
    this._aerialLift = -1;

    if (this._particleSystem) this._particleSystem.visible = wn < 0.5 && this._quality !== 'low';

    if (this._sky) {
      this._skySunDir.set(sunX, Math.max(sunY, 10), 50).normalize(); this._turn(this._skySunDir);
      this._sky.setSunDirection(this._skySunDir);
      tmpV.set(mx, myTrue, mz).normalize(); this._turn(tmpV);
      this._sky.setMoonDirection(tmpV);
      this._sky.setNight(wn);
      this._sky.setSmoke(col.smoke * (1 - 0.5 * overcast));
      this._sky.setSunScale(col.sunScale);
      this._sky.setSkyline({ town: col.townLights, flashes: col.flashes, traffic: col.traffic, fire: Math.max(col.fireGlow, 0.8 * oa.horizonFire), convoy: col.convoy, twilight: wg, aurora: col.aurora, comet: col.comet, az: col.az });
      const sw = this._skyWeather;
      // (fog hides the stars as a deck of cloud does: a night under a thick fog showed a clear starry sky over a gray ground)
      const fogHide = 1 - 0.92 * Math.max(0, Math.min(1, (wx.fog - 0.2) / 0.55));
      const nightSee = Math.max(0, Math.min(1, (wn - 0.35) / 0.65)) * fogHide;
      sw.cumulus = wx.cumulus * (1 - overcast * 0.6);
      sw.cirrus = wx.cirrus * (1 - overcast);
      sw.stratus = Math.max(0, Math.min(1, (overcast - 0.15) / 0.7));
      sw.storm = wx.storm;
      sw.distant = wx.distantStorm * (1 - Math.min(1, overcast * 0.9) * 0.6);
      sw.stormAz = wx.stormAz;
      sw.flash = wx.skyFlash;
      sw.bolt = wx.bolt;
      sw.boltAz = wx.boltAz;
      sw.boltSeed = wx.boltSeed;
      sw.haze = wx.haze;
      sw.wind = wx.wind;
      const moonUp = this._moonUp > 0.02;
      sw.stars = nightSee * starVisibility(this._skyDark, moonIllum, moonUp);
      sw.milky = nightSee * milkyWayVisibility(this._skyDark, moonIllum, moonUp, overcast);
      sw.moonPhase = this._moonPhase;
      sw.moonBright = Math.max(0, Math.min(1, (wn - 0.2) / 0.5)) * (moonIllum > 0.02 ? 1 : 0);
      const gg = this._groundGlow;
      if (gg.on > 0.001) {
        tmpV.set(gg.x, gg.y, gg.z).sub(this.camera.position).normalize();
        this._sky.setGroundGlow(tmpV, gg.on);
      } else this._sky.setGroundGlow(null, 0);
      this._sky.setWeatherSky(sw);
      this._updateGodRays(wg, sw.cumulus, overcast);
      tmp.copy(this._hemiLight.groundColor).multiplyScalar(0.18 * this._hemiLight.intensity);
      this._sky.apply(sky, tmp);
      if (this._quality !== 'low') this.scene.background = null;
      else this._applyLowBackground(wd, wg, wn, tintAmt);

      let dh = Math.abs(timeOfDay - this._lastEnvUpdateHour);
      dh = Math.min(dh, 24 - dh);
      // (-999 means "never baked": the min() above goes negative for it, so the first call must bake by itself, at the start, not at the first weather change)
      if (this._lastEnvUpdateHour === -999) dh = 24;
      const cloudMoved = Math.abs(overcast - this._envBakeCloud) > 0.12 || Math.abs(tintAmt - this._envBakeTint) > 0.12;
      if ((dh >= 0.5 || cloudMoved) && this._pmremGenerator && this._quality !== 'low') {
        this._lastEnvUpdateHour = timeOfDay;
        this._envBakeCloud = overcast;
        this._envBakeTint = tintAmt;
        this._updateEnvMap();
      }
    }
  }

  /** Crepuscular rays at golden hour: sun low, on or near the screen, gaps in the sky. */
  private _updateGodRays(golden: number, cumulus: number, overcast: number): void {
    const pass = this._godRayPass;
    if (!pass) return;
    let strength = 0;
    if (golden > 0.05 && this._quality !== 'low') {
      const p = this._sunNdc.copy(this._skySunDir).multiplyScalar(1000).add(this.camera.position).project(this.camera);
      const behind = this._c.v.copy(this._skySunDir).dot(this.camera.getWorldDirection(this._ssaoDir)) <= 0.05;
      if (!behind) {
        const out = Math.max(0, Math.abs(p.x) - 1, Math.abs(p.y) - 1);
        const onScreen = Math.max(0, 1 - out / 0.6);
        strength = godRayStrength(golden, onScreen, cumulus, overcast) * (this._quality === 'high' ? 1 : 0.8);
        const u = pass.uniforms;
        (u['uSun'].value as THREE.Vector2).set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        u['uAspect'].value = this.camera.aspect;
        const t = u['uTint'].value as THREE.Color;
        t.copy(this._skyState.sunColor);
        const m = Math.max(t.r, t.g, t.b, 1e-4);
        t.multiplyScalar(1 / m);
      }
    }
    pass.uniforms['uStrength'].value = strength;
    pass.enabled = strength > 0.01;
  }

  /** The collapse pulls the whole sky toward one colour (ash brown, fire orange, an aurora green) and dulls the sun. */
  private _applyCollapseToSky(sky: SkyPalette, amt: number): void {
    const t = this._collapse.tint, tmp = this._c.tmp;
    const lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
    // the colour keeps each part's own brightness (a zenith stays darker than the horizon)
    const pull = (c: THREE.Color, k: number) => { const l = Math.max(0.02, lum(c)); tmp.copy(t).multiplyScalar(l / Math.max(0.02, lum(t))); c.lerp(tmp, Math.min(1, amt * k)); };
    // (a thin dust, smoke or haze veils the horizon first; the zenith keeps its blue until the tint is strong: pulling it at once turned a blue noon into a lavender gray)
    pull(sky.zenith, 0.95 * zenithShare(amt)); pull(sky.horizonSun, 1); pull(sky.horizonAnti, 1); pull(sky.fog, 1);
    pull(sky.cloudLit, 0.9); pull(sky.cloudShade, 0.9);
    // (a hot pale sky is a daytime look: by night it left a scorched world's midnight sky as bright as a dusk)
    const wash = this._collapse.wash * (1 - this._phase.night);
    if (wash > 0.001 && !this._collapse.night) {
      // runaway heat: the sky is washed to a pale, hot white-yellow (the tint alone keeps each part's brightness, which reads as a dull olive grey)
      sky.zenith.lerp(tmp.setRGB(0.90, 0.84, 0.58), 0.7 * wash);
      sky.horizonSun.lerp(tmp.setRGB(1.0, 0.93, 0.66), 0.75 * wash);
      sky.horizonAnti.lerp(tmp.setRGB(0.98, 0.90, 0.64), 0.75 * wash);
      sky.fog.lerp(tmp.setRGB(0.96, 0.88, 0.62), 0.75 * wash);
      sky.cloudLit.lerp(tmp.setRGB(1.0, 0.97, 0.88), 0.5 * wash);
    }
    if (!this._collapse.night) {
      sky.sunDisc *= 1 - 0.8 * amt; sky.sunGlow *= 1 - 0.6 * amt;
      sky.cloudCover += (0.97 - sky.cloudCover) * Math.min(1, amt * 0.8);
    }
  }

  /** Overcast grays the gradient and hides the sun; fog washes the dome toward the fog color. */
  /** How dark a rain or storm day is, 0-1: the ridges' snow and the horizon's aerial haze follow it down to the cloud deck's own tone. */
  weatherDark(wx: { storm: number; rain: number; cloud: number } = this._weather): number {
    return Math.min(1, (wx.storm * 0.75 + wx.rain * 0.45) * Math.min(1, wx.cloud * 1.3));
  }

  private _applyWeatherToSky(sky: SkyPalette, overcast: number, fogAmt: number, flash: number, dark = 0): void {
    const tmp = this._c.tmp;
    const gray = (c: THREE.Color, k: number, amt: number): void => {
      const l = (c.r * 0.3 + c.g * 0.55 + c.b * 0.15) * k;
      c.lerp(tmp.setRGB(l, l * 1.01, l * 1.06), amt);
    };
    // (a few percent of cloud cover is the drawn cumulus and cirrus, not a gray sky: the gradient only goes gray once the deck is real)
    const a = overcastGrayAmount(overcast);
    gray(sky.zenith, 1.9, a);
    gray(sky.horizonSun, 0.95, a);
    gray(sky.horizonAnti, 1.0, a);
    gray(sky.fog, 1.0, overcast * 0.5);
    gray(sky.cloudLit, 0.72, overcast * 0.8);
    gray(sky.cloudShade, 0.9, overcast * 0.6);
    sky.cloudShade.multiplyScalar(1 - overcast * 0.25);
    // (the aerial haze and the horizon band took the deck's gray at full brightness, so a storm's far ridges stood as a pale band lighter than the cloud overhead: they sink toward the deck's tone)
    if (dark > 0.001) { sky.fog.multiplyScalar(1 - 0.4 * dark); sky.horizonSun.multiplyScalar(1 - 0.3 * dark); sky.horizonAnti.multiplyScalar(1 - 0.3 * dark); }
    sky.cloudCover += (0.97 - sky.cloudCover) * overcast;
    sky.sunDisc *= 1 - overcast;
    sky.sunGlow *= 1 - overcast * 0.85;
    if (fogAmt > 0.001) {
      // (a thin haze keeps the sky's hue; only a heavy fog goes neutral: skyHaze.ts)
      const ht = hazeTarget([sky.fog.r, sky.fog.g, sky.fog.b], fogAmt);
      tmp.setRGB(ht[0], ht[1], ht[2]);
      sky.fog.lerp(tmp, fogAmt * 0.6);
      sky.zenith.lerp(sky.fog, fogZenithPull(fogAmt));
      sky.horizonSun.lerp(sky.fog, fogAmt * 0.8);
      sky.horizonAnti.lerp(sky.fog, fogAmt * 0.8);
    }
    if (flash > 0.001) {
      // (a small, cold lift on the gradient and the cloud shade: the flash is the cloud's own, drawn by the sky shader with its structure, so the sky is not one flat white-grey)
      tmp.setRGB(0.6, 0.65, 0.8).multiplyScalar(flash * 0.28);
      sky.zenith.add(tmp);
      sky.horizonSun.add(tmp);
      sky.horizonAnti.add(tmp);
      sky.cloudShade.add(tmp.multiplyScalar(0.5));
    }
  }

  private _applyLowBackground(wd: number, wg: number, wn: number, tintAmt = 0): void {
    const bg = this.scene.background instanceof THREE.Color ? this.scene.background : new THREE.Color();
    const c = this._c.tmp;
    bg.set(this._daySkyColor).multiplyScalar(wd)
      .add(c.set(0xd98b62).multiplyScalar(wg))
      .add(c.set(0x0a1024).multiplyScalar(wn));
    if (tintAmt > 0.001) {
      // the collapse's tint reaches Low too (ash brown, fire orange, a pandemic's cold grey), at the background's own brightness
      const t = this._collapse.tint, l = (x: THREE.Color) => x.r * 0.3 + x.g * 0.55 + x.b * 0.15;
      c.copy(t).multiplyScalar(Math.max(0.02, l(bg)) / Math.max(0.02, l(t)));
      bg.lerp(c, Math.min(1, tintAmt * 0.95));
      if (!this._collapse.night) bg.multiplyScalar(1 - 0.25 * Math.min(1, tintAmt) * (1 - this._collapse.dim) * 2);
    }
    this.scene.background = bg;
  }

  /** Bake the procedural sky (BAKE variant: bounded terms, NaN-safe) into a PMREM env map. */
  private _updateEnvMap(): void {
    if (!this._pmremGenerator || !this._sky) return;
    if (!this._envScene) {
      this._envScene = new THREE.Scene();
      this._envScene.add(this._sky.bakeMesh);
    }
    const rt = this._pmremGenerator.fromScene(this._envScene, 0.02);
    const prev = this._skyEnvRT;
    this._skyEnvRT = rt;
    this.scene.environment = rt.texture;
    prev?.dispose();
  }

  // ── Quality ───────────────────────────────────────────────────────────────

  /**
   * high   — 1024px shadows, SSAO, all post-processing, 2× pixel ratio
   * medium — 512px shadows, no SSAO, bloom + grade + FXAA, 1.5× pixel ratio
   * low    — no shadows, no post-processing, 1× pixel ratio, no fog, fixed noon
   */
  setGraphicsQuality(tier: Quality): void {
    const disposeShadowMap = () => {
      if (this._sunLight.shadow.map) {
        this._sunLight.shadow.map.dispose();
        (this._sunLight.shadow as THREE.LightShadow & { map: null }).map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
    };
    this._quality = tier;
    switch (tier) {
      case 'high':
      case 'medium':
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.autoUpdate = false;
        this._sunLight.shadow.mapSize.setScalar(tier === 'high' ? 1024 : 512);
        this._sunLight.shadow.radius = tier === 'high' ? 3 : 2;
        disposeShadowMap();
        this.renderer.setPixelRatio(this.pixelRatioFor(tier === 'high' ? Math.min(2, window.devicePixelRatio) : Math.min(window.devicePixelRatio, 1.5, devicePixelCap())));
        this._postProcessingEnabled = true;
        if (this._ssaoPass) this._ssaoPass.enabled = tier === 'high';
        if (this._colorGradingPass) this._colorGradingPass.enabled = true;
        // (the hour's own haze color, not the day's: the mist bank copies this color before the next updateDayNight, so going up a tier at dawn or at night drew one frame under a pale blue noon mist: gfx155, scripts/flashCheck.mjs)
        this.scene.fog = new THREE.FogExp2(this._fogConfig.color, this._fogConfig.density);
        if (this._lit) this.scene.fog.color.copy(this._skyState.fog);
        this._lastEnvUpdateHour = -999;
        if (this._sky) { this._sky.mesh.visible = true; this._sky.lowMesh.visible = false; }
        this.scene.background = null;
        break;
      case 'low':
        this.updateDayNight(11);
        this.renderer.shadowMap.enabled = false;
        this.renderer.shadowMap.needsUpdate = true;
        this.renderer.setPixelRatio(this.pixelRatioFor(1));
        this._postProcessingEnabled = false;
        if (this._colorGradingPass) this._colorGradingPass.enabled = false;
        this.scene.fog = null;
        this.scene.environment = null;
        if (this._sky) { this._sky.mesh.visible = false; this._sky.lowMesh.visible = true; }   // (a gradient dome, not a flat color: the dawn is not one coral wall)
        this.scene.background = new THREE.Color(this._daySkyColor);
        if (this._particleSystem) this._particleSystem.visible = false;
        break;
    }
  }

  // ── Post-processing ───────────────────────────────────────────────────────

  /**
   * RenderPass → SSAO → HDR clamp → god rays → bloom → color grade → output → FXAA.
   * Grading runs in linear HDR (before OutputPass); FXAA expects sRGB (after it).
   */
  setupPostProcessing(w: number, h: number): void {
    const hdrTarget = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    const composer = new EffectComposer(this.renderer, hdrTarget);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // SSAO at ½ resolution; min/max distances normalised by the far plane
    // (tuned for occluders 0.03–8 units away).
    const ssaoPass = new SSAOPass(this.scene, this.camera, Math.floor(w / 2), Math.floor(h / 2));
    ssaoPass.kernelRadius = 4;
    ssaoPass.minDistance = 0.00003 * 1000 / CAMERA_FAR;
    ssaoPass.maxDistance = 0.008 * 1000 / CAMERA_FAR;
    // Skip the distant backdrop (userData.noSSAO) in the normal/depth pre-pass.
    const ssaoVis = ssaoPass as unknown as { _overrideVisibility: () => void; _visibilityCache: THREE.Object3D[] };
    const baseOverride = ssaoVis._overrideVisibility.bind(ssaoPass);
    ssaoVis._overrideVisibility = () => {
      baseOverride();
      for (const o of this.scene.children) {
        if (o.visible && o.userData.noSSAO) { o.visible = false; ssaoVis._visibilityCache.push(o); }
      }
    };
    composer.addPass(ssaoPass);
    this._ssaoPass = ssaoPass;

    // HDR clamp before bloom: caps the sun disc and zeroes NaN / Inf pixels.
    composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uMaxLuma: { value: 1.8 } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform float uMaxLuma;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tDiffuse, vUv);
          if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
          c.rgb = max(c.rgb, vec3(0.0));
          float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
          if (luma > uMaxLuma) c.rgb *= uMaxLuma / luma;
          gl_FragColor = c;
        }
      `,
    }));

    const godRayPass = new ShaderPass(GodRayShader);
    godRayPass.enabled = false;
    composer.addPass(godRayPass);
    this._godRayPass = godRayPass;

    const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.18, 0.85);
    shareBloomBlurProgram(bloomPass);
    composer.addPass(bloomPass);
    this._bloomPass = bloomPass;

    const colorGradingPass = new ShaderPass(ColorGradingShader);
    composer.addPass(colorGradingPass);
    this._colorGradingPass = colorGradingPass;

    composer.addPass(new OutputPass());

    // the optional tilt-shift diorama look (post/tiltShift.ts): off until asked for, High only; a disabled pass is skipped
    this._tiltPasses = [new ShaderPass(TiltShiftH), new ShaderPass(TiltShiftV)];
    for (const p of this._tiltPasses) { p.enabled = false; p.uniforms['uAspect'].value = w / h; composer.addPass(p); }

    const fxaaPass = new ShaderPass(FXAAShader);
    fxaaPass.uniforms['resolution'].value.set(1 / w, 1 / h);
    composer.addPass(fxaaPass);

    this._composer = composer;
    this._fxaaPass = fxaaPass;
    this._lastEnvUpdateHour = -999;
    if (this.qaPixelRatio != null) this.renderer.setPixelRatio(this.qaPixelRatio);
  }

  /** The diorama look on or off (the player's choice; it only draws on High quality and when the camera looks down). */
  setTiltShift(on: boolean): void { this._tiltOn = on; if (!on) for (const p of this._tiltPasses) p.enabled = false; }
  get tiltShift(): boolean { return this._tiltOn; }
  private _applyTiltShift(): void {
    if (!this._tiltPasses.length) return;
    let s = 0;
    if (this._tiltOn && this._quality === 'high') { this.camera.getWorldDirection(this._ssaoDir); s = tiltStrength(this._ssaoDir.y); }
    for (const p of this._tiltPasses) { p.enabled = s > 0.01; p.uniforms['uStrength'].value = s; }
  }

  /** QA only (`?lowrender`): a fixed pixel ratio that overrides the tier's, or null for the tier's own. */
  qaPixelRatio: number | null = null;
  /** The player's own resolution choice (a ratio up to native); null = the device default per tier. Never a limit: 2 is native on a Retina screen. */
  userPixelCap: number | null = null;
  private pixelRatioFor(def: number): number { return this.userPixelCap != null ? Math.min(window.devicePixelRatio, this.userPixelCap) : def; }

  /** Night readability from above (see _applyAerialLift). QA turns it off for the "before" shots. */
  aerialLiftOn = true;
  /** QA: scale the lift while tuning it (1 = as shipped). */
  aerialLiftGain = 1;
  /** Textured roof materials (shared, owned by the game layer) that get the faint cool moonlit sheen from a high night camera. */
  roofLiftMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly _aerialBase = { hemi: 0, fill: 0, sun: 0, env: 0, rim: 0 };
  private _aerialLift = 0;
  private _gainSeen = 1;
  private _rimSeen = 0;

  /**
   * Seen from high up at night the compound is near-black: the hemisphere and moon light are tuned for eye level, where lamps and
   * windows do the work. Past about 7 units of camera height the sky fill, the moon, the environment and a cool floor in the grade ease up (full lift by 40; sky/nightAerial.ts),
   * scaled by how dark it is, a little less under a bright moon. Four uniform multiplies, only when the lift moves: no extra
   * passes, lights or draw calls. At eye level (or by day) the lift is 0 and the rig is exactly the one updateDayNight set.
   */
  /** How much the lit panes and lamps are boosted for the camera height right now (1 at eye level and by day; see farGlowBoost). */
  /** 0-1: the camera's night lift from its height alone (0 at eye level and by day); what NightBeacons fade in with. */
  get farLift(): number {
    if (!this.aerialLiftOn) return 0;
    const t = Math.min(1, Math.max(0, (this.camera.position.y - 3) / 11));   // (a lit pane is lost from about 3 units up: full by 14, well before the sky lift is)
    return t * t * (3 - 2 * t) * this._phase.night;
  }
  get farGlow(): number { return farGlowBoost(this.farLift); }

  private _applyAerialLift(): void {
    const wn = this._phase.night;
    const h = this.camera.position.y;
    const aerial = this.aerialLiftOn ? Math.max(heightLift(h), NIGHT_EYE_LIFT) * (this._quality === 'low' ? LOW_NIGHT_LIFT : 1) : 0;
    // (a raid cutscene at night and a blacked-out county lift the eye-level rig too: the moon and the stars are all the light there is)
    const lift = wn > 0.001 ? Math.max(aerial, this.cutsceneLift * 0.85, Math.min(0.5, this._collapse.nightLift)) * wn : 0;
    const rimUp = this.cutsceneLift * this._phase.night;
    if (Math.abs(lift - this._aerialLift) < 0.004 && Math.abs(rimUp - this._rimSeen) < 0.004 && this.aerialLiftGain === this._gainSeen && !(lift === 0 && this._aerialLift !== 0)) return;
    this._aerialLift = lift; this._gainSeen = this.aerialLiftGain; this._rimSeen = rimUp;
    const b = this._aerialBase, g = nightAerialGains(lift, moonDarkScale(moonIllumination(this._moonPhase), this._moonUp), this.aerialLiftGain);
    this._hemiLight.intensity = b.hemi * g.hemi;
    this._fillLight.intensity = b.fill * g.fill;
    this._sunLight.intensity = b.sun * g.sun;
    this.scene.environmentIntensity = b.env + g.env;
    const fl = this._colorGradingPass?.uniforms['uSkyFloor']?.value as { r: number; g: number; b: number } | undefined;
    // (a burning world is lit by its fires, not the moon: the lifted floor takes the fires' warm colour as the look's fire glow rises)
    const fw = Math.min(1, this._collapse.fireGlow) * (lift > 0 ? 0.35 : 0);   // (a gentle warm tilt: the whole dark frame, sky included, went salmon at 1)
    if (this._colorGradingPass) this._colorGradingPass.uniforms['uDeep'].value = g.deep * (1 - Math.min(1, this._collapse.fireGlow));
    if (this._colorGradingPass) this._colorGradingPass.uniforms['uGrass'].value = rimUp;   // (the cutscene's night: a moonlit meadow, not a teal sheet)
    if (fl) { fl.r = g.floor[0] + (g.floor[2] * 1.15 - g.floor[0]) * fw; fl.g = g.floor[1] + (g.floor[1] * 0.55 - g.floor[1]) * fw; fl.b = g.floor[2] + (g.floor[0] * 0.45 - g.floor[2]) * fw; }
    for (const m of this.roofLiftMaterials) {
      m.emissive.setRGB(g.roof[0], g.roof[1], g.roof[2]);
    }
    this._rimLight.intensity = b.rim + 0.55 * rimUp;
  }

  /** Render one frame (EffectComposer when available and enabled). */
  renderFrame(): void {
    this._applyAerialLift();
    // Shadows every other frame (the sun moves slowly).
    if (this.renderer.shadowMap.enabled && !this.renderer.shadowMap.autoUpdate) {
      this._shadowFrame = (this._shadowFrame + 1) % 2;
      if (this._shadowFrame === 0) this.renderer.shadowMap.needsUpdate = true;
    }
    // Normal bias of about one shadow texel (no acne at a grazing sun).
    const sh = this._sunLight.shadow;
    const texel = (sh.camera.right - sh.camera.left) / Math.max(1, sh.mapSize.x);
    sh.normalBias = Math.min(0.25, Math.max(0.04, texel * 1.1));
    if (this._composer && this._postProcessingEnabled) {
      // AO only when looking down on the scene, with a kernel that follows height.
      if (this._ssaoPass) {
        this.camera.getWorldDirection(this._ssaoDir);
        this._ssaoPass.enabled = this._quality === 'high' && this._ssaoDir.y < -0.3;
        this._ssaoPass.kernelRadius = Math.max(0.3, Math.min(4, this.camera.position.y * 0.3));
      }
      this._applyTiltShift();
      this._composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Compile the scene's shader programs for the state the frame is really drawn in (boot warm-up, `game/bootStages.warmShaders`).
   * three.js keys a program on the render target's color space and tone mapping and on whether an environment map is set: the Medium
   * and High frames draw into the composer's HDR target (linear, no tone mapping), so a plain `renderer.compile` against the canvas
   * links a second set of programs the frame never uses (about half of all programs on the mountain scene) and the real first frame
   * links the right ones anyway. `withEnv` compiles the variant the frame switches to when the sky's first environment bake lands
   * (`_updateEnvMap`: it waits for the first weather or tint change, a minute or so into play, and every lit material then recompiles
   * at once), with a stand-in map of the same layout. (`compile` already covers hidden objects, rain, fire and the raid layer among them:
   * it walks every object's material, and only the lights are counted from the visible ones. Revealing them would change the light
   * count and so the programs.) Pure pre-warm: no state is left changed.
   */
  compileForFrame(opts: { env?: boolean } = {}): void {
    const withEnv = !!opts.env;
    const post = !!this._composer && this._postProcessingEnabled;
    const prevRT = this.renderer.getRenderTarget();
    let tmpEnv: THREE.WebGLRenderTarget | null = null;
    try {
      if (withEnv && !this.scene.environment && this._pmremGenerator) {
        tmpEnv = this._pmremGenerator.fromScene(new THREE.Scene(), 0.02);
        this.scene.environment = tmpEnv.texture;
      }
      if (post) this.renderer.setRenderTarget(this._composer!.readBuffer);
      this.renderer.compile(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(prevRT);
      if (tmpEnv) { this.scene.environment = null; tmpEnv.dispose(); }
    }
  }

  /**
   * Link the programs of one object's materials in the state the frame draws in (the same target and environment as `compileForFrame`, the scene's lights and fog),
   * not the whole scene's: for a few materials that appear while playing (the building batches' wear copies), where compiling everything again would link a
   * second set of every light-count-keyed program.
   */
  compileObject(obj: THREE.Object3D): void {
    const post = !!this._composer && this._postProcessingEnabled;
    const prevRT = this.renderer.getRenderTarget();
    try {
      if (post) this.renderer.setRenderTarget(this._composer!.readBuffer);
      this.renderer.compile(obj, this.camera, this.scene);
    } finally { this.renderer.setRenderTarget(prevRT); }
  }

  /** Whether the first sky-environment bake is still to come (a lit-material recompile waiting for the first weather change). Never at Low. */
  /** Bake the sky's environment now for this hour (boot, behind the loading screen) so the first frames are lit as every settled frame is. No-op at Low or once baked. */
  bakeEnvironmentNow(timeOfDay: number): void {
    if (this._quality === 'low' || !this._pmremGenerator || this.scene.environment) return;
    this.updateDayNight(timeOfDay);
  }

  get envBakePending(): boolean { return this._quality !== 'low' && !!this._pmremGenerator && !this.scene.environment; }

  /** Force the next frame to redraw shadows (after the world changed). */
  invalidateShadows(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this._composer) {
      this._composer.setSize(w, h);
      this._ssaoPass?.setSize(Math.floor(w / 2), Math.floor(h / 2));
      this._fxaaPass?.uniforms['resolution'].value.set(1 / w, 1 / h);
      for (const p of this._tiltPasses) p.uniforms['uAspect'].value = w / Math.max(1, h);
    }
  }

  private _applyGradeForTime(): void {
    if (!this._colorGradingPass) return;
    const u = this._colorGradingPass.uniforms;
    const g = this._gradeBase;
    const { golden: wg, night: wn } = this._phase;
    // overcast (a gray, soft-lit day): flatter contrast, quieter colour, no amber on the highlights, a cool cast in the shadows
    const oc = Math.min(1, (this._quality === 'low' ? this._noWeather : this._weather).cloud) * (1 - wn);
    u['uContrast'].value = g.contrast + wg * 0.05 - wn * 0.08 - oc * 0.10;
    u['uSaturation'].value = g.saturation + wg * 0.10 - oc * 0.09;   // (a rain day keeps its greens and ochres: -0.16 left the oak country one gray)
    // a dense fog keeps its mid-tones: the grade adds back contrast and a little colour
    const fogK = Math.min(1, (this._quality === 'low' ? this._noWeather : this._weather).fog) * (1 - wn);
    u['uContrast'].value += fogK * 0.14;
    u['uSaturation'].value += fogK * 0.12;
    u['uWarmStrength'].value = (g.warm + wg * 0.16) * (1 - 0.8 * oc);
    u['uWarmThreshold'].value = g.threshold - wg * 0.22;
    u['uShadowTintStrength'].value = 0.5 + 0.4 * oc;
    u['uNight'].value = wn;
    const col = this._collapse;
    u['uSaturation'].value *= col.sat;
    u['uContrast'].value += col.contrast;
    // the oasis: the held, safe compound eases the collapse's grade (relief) and warms; outside and breached it goes cold, ashy and dark
    const oa = this._oasis, rl = oa.relief;
    u['uSaturation'].value = (u['uSaturation'].value + (1 - col.sat) * g.saturation * rl) * oa.satMul + oa.satAdd;
    u['uContrast'].value += oa.contrastAdd - col.contrast * rl;
    u['uWarmStrength'].value += oa.warmAdd;
    u['uWarmThreshold'].value += oa.warmThresholdAdd;
    u['uShadowTintStrength'].value *= oa.shadowTint;
    u['uNight'].value *= oa.nightKeep;
    const lift = u['uLift'].value as { r: number; g: number; b: number };
    lift.r = oa.lift[0]; lift.g = oa.lift[1]; lift.b = oa.lift[2];
    const cast = u['uCast'].value as { r: number; g: number; b: number };
    cast.r = (col.cast.r + (1 - col.cast.r) * rl) * oa.cast[0];
    cast.g = (col.cast.g + (1 - col.cast.g) * rl) * oa.cast[1];
    cast.b = (col.cast.b + (1 - col.cast.b) * rl) * oa.cast[2];
  }

  dispose(): void {
    this._composer?.dispose();
    this._skyEnvRT?.dispose();
    this._pmremGenerator?.dispose();
    if (this._sky) {
      this.scene.remove(this._sky.mesh);
      this.scene.remove(this._sky.lowMesh);
      this._sky.dispose();
      this._sky = null;
    }
    if (this._particleSystem) {
      this.scene.remove(this._particleSystem);
      this._particleSystem.geometry.dispose();
      (this._particleSystem.material as THREE.Material).dispose();
      this._particleSystem = null;
    }
    this.renderer.dispose();
  }
}

/**
 * UnrealBloomPass builds one separable-blur material per mip, each with its own `KERNEL_RADIUS` define (6, 10, 14, 18 and 22 taps), so five
 * programs link for what is one loop with a different bound. Make the bound a uniform and give all five the same define and cache key: one
 * program, the same taps and weights (the coefficients array keeps its own length), so the picture is unchanged.
 */
function shareBloomBlurProgram(pass: UnrealBloomPass): void {
  const BLUR_MAX = 22;
  for (const m of pass.separableBlurMaterials) {
    const n = Number(m.defines['KERNEL_RADIUS']);
    m.defines = { KERNEL_RADIUS: BLUR_MAX };
    m.uniforms['uKernelRadius'] = { value: n };
    m.fragmentShader = m.fragmentShader.replace('uniform vec2 direction;', 'uniform vec2 direction;\n\t\t\t\tuniform int uKernelRadius;').replace('i < KERNEL_RADIUS', 'i < uKernelRadius');
    m.customProgramCacheKey = () => 'bloom-blur-shared-v1';
    m.needsUpdate = true;
  }
}
