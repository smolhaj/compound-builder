/**
 * Atmosphere on the compound (decided with the user: "all of these" — night
 * life, weathering, a season montage). Draws what the pure helpers decide:
 *
 *   night     per-building window light (oil / electric / blackout curtain /
 *             dark: shared glow materials swapped per building), the room
 *             lamp's brightness, the fire pit, flashlights for the watch,
 *             the generator's exhaust and running light
 *   aging     `aWear` on every building and perimeter mesh (weathering.ts),
 *             weeds and saplings on untended ground
 *   seasons   drifts against the walls, mud season and morning frost
 *             (season patch uniforms), the stock tank icing over
 *
 * Reads sim state only (read-only hooks); no save fields.
 */
import * as THREE from 'three';
import type { Quality } from '../../engine/world/WorldScene';
import type { GameState, Structure } from '../../sim/state';
import { calendarOf, dayIndex } from '../../sim/state';

import { dogCount } from '../../sim/pets';
import { isHome } from '../../sim/blueprints';
import type { PerimeterRun } from '../../sim/perimeter';
import { KIT, footprint } from '../buildkit/kit';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { CAMP } from '../props/campGeometry';
import { FirePit } from '../props/firePit';
import { makeBuiltFire, releaseBuiltFire, updateBuiltFire } from '../props/builtFire';
import { StockTank } from '../props/stockTank';
import { Flashlights, type Carrier } from '../fx/Flashlights';
import type { FamilyRenderer } from '../people/FamilyRenderer';
import { SmokePlume } from '../../engine/world/fx/SmokePlume';
import { FireFx } from '../../engine/world/fx/FireFx';
import { feltFireCount, fireSources, type FireBox } from './fireSources';
import { seasonState } from '../../engine/world/season/seasonState';
import { writeSeasonExtras } from '../../engine/world/season/seasonShader';
import { containerWear, overgrowth, packWear, structureAge, wearFor, wetnessOf, type Wear } from './aging';
import { curtainSets, lightsOutNow } from '../../sim/blackout';
import { asleepByHome, awakeAtHome, awakeByHome, firePitLit, flashlightCarriers, generatorRunning, isDark, windowLight, type LampKind, type NightPerson } from './nightLife';
import { homeSafety, homeSafetyInput, type HomeSafety, type HomeSafetyInput } from './homeSafety';
import { fireLevel, roomVariant } from './hearth';
import { frostAt, mudSeason, troughIce } from './seasonCover';
import { kitIdOf, setMeshWear, WEAR_CLASS } from './weathering';
import { setGlassBroken } from '../props/brokenGlass';
import { openDamage } from '../../sim/raidDamage';
import { damageLooks } from '../../sim/damageLooks';
import { StructureDamageLayer } from '../props/structureDamage';
import { SnowDrifts, type DriftWall } from './snowDrifts';
import { setBuildingWeather, SNOW_MESH, WINTER } from '../buildkit/buildingDetail';
import { Overgrowth, type WildArea } from './Overgrowth';
import { WallLanterns } from './WallLanterns';
import { homeSafetyNow } from './OasisState';
import { regionFor } from '../../sim/climate';
import { sleepSpotFor } from '../../sim/housing';
import { isLegacyKind, legacyEvening } from '../../sim/legacyWorks';

/** What the atmosphere needs of a built structure. */
export interface AtmosBuilding {
  id: string;
  kind: string;
  x: number; z: number; rot: number;
  group: THREE.Group;
  finished: boolean;
  under: boolean;
}

export interface AtmosHost {
  scene: THREE.Scene;
  groundAt: (x: number, z: number) => number;
  buildings: () => Iterable<AtmosBuilding>;
  runs: () => Iterable<{ run: PerimeterRun; group: THREE.Group }>;
  camp: { x: number; z: number; rot: number };
  family: FamilyRenderer;
  /** Is the spot taken (buildings, access, camp): no weeds there. */
  blocked: (x: number, z: number) => boolean;
  /** Steel and slab floors where nothing grows even inside a wild area (a dome's service lock, its passage and the plant yard's slab). */
  noGrow?: (x: number, z: number) => boolean;
}

/** The frame's sky and weather. */
export interface AtmosFrame {
  dt: number;
  /** Seconds of real time (animation clock). */
  time: number;
  hour: number;
  /** 0–1 darkness of the sky (WorldScene.nightFactor). */
  night: number;
  daylight: number;
  wind: number;
  rain: number;
  cloud: number;
  /** Lying snow 0–1 (season + weather). */
  snow: number;
  viewportH: number;
  battle: boolean;
  /** Vertical field of view of the view camera, degrees (sizes the lantern glow). */
  fov?: number;
}

/** Dwellings that are not a "home" in the blueprint sense (no sleeps in the kit) but have bunks the household is placed in (sim/housing): their windows light when someone is up in them. */
const BUNKHOUSES: ReadonlySet<string> = new Set(['cabin_village']);
const LAMP_MAT: Record<LampKind, KitMaterialId> = { off: 'glow_off', oil: 'glow_oil', electric: 'glow_electric', curtained: 'glow_curtain', dim: 'glow_dim' };
/** The lit window and the light it throws, by lamp kind and the room's colour temperature (hearth.ts `roomVariant`). */
const GLOW_VARIANT: Record<'oil' | 'electric', readonly KitMaterialId[]> = { oil: ['glow_oil', 'glow_oil_b', 'glow_oil_c'], electric: ['glow_electric', 'glow_electric_b', 'glow_electric_c'] };
const SPILL_VARIANT: Record<'oil' | 'electric', readonly KitMaterialId[]> = { oil: ['spill_oil', 'spill_oil_b', 'spill_oil_c'], electric: ['spill_electric', 'spill_electric_b', 'spill_electric_c'] };
const glowFor = (kind: LampKind, v: number): KitMaterialId => (kind === 'oil' || kind === 'electric' ? GLOW_VARIANT[kind][v] : LAMP_MAT[kind]);
const spillFor = (kind: LampKind, v: number): KitMaterialId => (kind === 'oil' || kind === 'electric' ? SPILL_VARIANT[kind][v] : 'spill_off');
/** Layers that are the building's inside (never weathered). */
const INSIDE = new Set(['interior', 'decor', 'loft']);
/** No drifts against these (open, flat or tiny). */
const NO_DRIFT = new Set(['garden', 'field', 'orchard', 'orchard_grove', 'orchard_terraced', 'septic', 'solar_array', 'solar_farm', 'pond', 'reservoir', 'equipment_yard', 'well_drilled', 'well_hand']);
const WILD_KINDS = new Set(['garden', 'field']);

export class Atmosphere {
  readonly firePit: FirePit;
  /** World spot of the fire pit (and its seats, world x, z). */
  readonly fire: { x: number; z: number; seats: Array<[number, number]> };
  private readonly _h: AtmosHost;
  private readonly _flash: Flashlights;
  private readonly _drifts: SnowDrifts;
  private readonly _wild: Overgrowth;
  readonly lanterns: WallLanterns;
  private readonly _fireFx = new FireFx();
  /** Damage and repair states drawn on hurt buildings (props/structureDamage.ts; sim/damageLooks.ts says what to show). */
  readonly damage: StructureDamageLayer;
  private readonly _fireBoxes = new Map<string, FireBox>();
  /** Char on a building that has burned this session (0-1, only ever up): soot on its walls and roof. */
  private readonly _char = new Map<string, number>();
  private _figT = 0;
  private _tank: StockTank | null = null;
  private _tankKey = '';
  private _q: Quality = 'high';
  /** The sense of safety (homeSafety.ts) and the warmth of the lit interiors that follows it: falls fast, recovers slowly (hearth.ts). */
  safety: HomeSafety = { level: 1, target: 1, reasons: [] };
  warmth = 1;
  private _safetyT = 0;
  private _safetyIn: HomeSafetyInput | null = null;
  /** How hard the stoves and hearths burn now, 0–1. */
  hearthFire = 0;
  /** Room brightness per building (0–1), for its lamp. */
  private readonly _room = new Map<string, number>();
  private readonly _wearKey = new Map<string, string>();
  private readonly _repairedAt = new Map<string, number>();
  private readonly _roofDone = new Map<string, boolean>();
  private readonly _gens = new Map<string, { smoke: SmokePlume; lamp: THREE.Mesh; group: THREE.Group }>();
  private _genLamp: THREE.MeshBasicMaterial | null = null;
  /** The fire pits the player built: the flame and the glow on the ground, lit by the evening. */
  private readonly _pits = new Map<string, { fx: THREE.Group; group: THREE.Group }>();
  private _pitLit = 0;
  private _wearTimer = 0;
  private _mud = 0;
  private _frost = 0;
  /** Wet surfaces after rain (rises with the rain, dries over about a minute). */
  private _wet = 0;
  /** QA: force every window's lamp kind / the fire. */
  qa: { lamp?: LampKind; fire?: number; /** Hold the sense of safety (0-1) instead of reading the game. */ safety?: number } = {};

  constructor(host: AtmosHost) {
    this._h = host;
    this.damage = new StructureDamageLayer(host.scene);
    const c = host.camp, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    const toW = (lx: number, lz: number): [number, number] => [c.x + lx * cs + lz * sn, c.z - lx * sn + lz * cs];
    const [fx, fz] = toW(CAMP.fire.x, CAMP.fire.z);
    this.firePit = new FirePit(false, 7);
    this.firePit.group.position.set(fx, host.groundAt(fx, fz), fz);
    host.scene.add(this.firePit.group);
    this.fire = { x: fx, z: fz, seats: [] };
    this._flash = new Flashlights(host.scene);
    this._drifts = new SnowDrifts(host.scene);
    this._wild = new Overgrowth(host.scene);
    this.lanterns = new WallLanterns(host.scene, host.groundAt);
    this._fireFx.addTo(host.scene);
  }

  setQuality(q: Quality): void {
    this._q = q;
    this.firePit.setQuality(q);
    this._flash.setQuality(q);
    this._wild.setQuality(q);
    this.lanterns.setQuality(q);
    this._fireFx.setQuality(q);
  }

  /** Room brightness for a building's lamp tonight (undefined: not decided here). */
  room(id: string): number | undefined { return this._room.get(id); }
  /** Where the stock tank stands (world x, z), or null while there is none: nothing else is set down there. */
  get tankSpot(): { x: number; z: number } | null { return this._tank ? { x: this._tank.group.position.x, z: this._tank.group.position.z } : null; }
  /** Mud season now (0–1): the canvas darkens the damp ground with it. */
  get mud(): number { return this._mud; }
  get frost(): number { return this._frost; }

  update(f: AtmosFrame, game: GameState, doy: number): void {
    const people: NightPerson[] = game.people.map((p, i) => {
      const st = game.personState[i];
      return { id: p.id, task: st?.task ?? 'idle', kid: !!p.kid, gone: st?.needs.died != null };
    });
    const lightsOut = lightsOutNow(game), curtains = curtainSets(game);
    // ── the sense of safety → the warmth of every lit room (homeSafety.ts: drops in about a second, recovers in about 25) ──
    this._safetyT -= f.dt;
    if (this._safetyT <= 0 || !this._safetyIn) { this._safetyT = 0.5; this._safetyIn = homeSafetyInput(game, f.battle ? { raid: 'attack' } : {}); }
    this.safety = homeSafety({ ...this._safetyIn, prev: this.warmth, dt: f.dt });
    this.warmth = this.qa.safety ?? this.safety.level;
    const built = [...this._h.buildings()];
    // ── seasons: mud, frost, drifts, the stock tank ──
    const R = regionFor(game.site);
    const sp = seasonState.params;
    this._mud = mudSeason(doy, R.frost[0], R.cold, sp.snow);
    this._frost = frostAt(f.hour, sp.cold, f.snow, f.cloud, doy, R.frost, R.cold);
    writeSeasonExtras(this._frost, this._mud);
    // buildings' weather: wet runs on the walls, snow slabs and icicles on the roof, rime on the trim
    this._wet = Math.max(f.rain, this._wet - f.dt / 60);
    setBuildingWeather(this._wet, f.snow, this._frost * 0.9);
    const roofSnow = this._q !== 'low' && f.snow > (WINTER.on ? 0.22 : 0.3);
    kitMaterial('snow').visible = roofSnow;
    if (roofSnow !== WINTER.on) {
      WINTER.on = roofSnow;
      // each building's winter roof mesh is drawn (and counted) only while snow lies, and never over a roof the view has hidden
      for (const b of built) for (const o of b.group.children) {
        const m = o as THREE.Mesh;
        if (m.name !== SNOW_MESH) continue;
        m.visible = roofSnow && b.group.children.some(c => (c as THREE.Mesh).isMesh && c.userData.layer === 'roof' && c.name !== SNOW_MESH && c.visible);
      }
    }
    const driftsOn = this._q !== 'low';
    if (driftsOn && f.snow > 0.05) this._drifts.build(this._driftKey(built), this._driftWalls(built, game.perimeter), this._h.groundAt);
    this._drifts.update(f.snow, driftsOn);
    this._syncTank(built);
    this._tank?.setIce(troughIce(sp.ice, this._frost));
    // ── night: windows and lamps ──
    const awake = awakeAtHome(people);
    const watch = people.some(p => !p.gone && p.task === 'watch');
    const homes = built.filter(b => b.finished && !b.under && isHome(b.kind)).sort((a, b) => KIT[b.kind].sleeps - KIT[a.kind].sleeps);
    const byHome = awakeByHome(people, id => sleepSpotFor(game, id)?.where ?? null);
    // (ordinary times, the lights not called out: a home with people asleep keeps one lamp low, so a compound at 2 AM is not one dark sheet from above)
    const ordinary = !lightsOut && !(!!game.disaster.kind && game.clock.t >= game.disaster.hitAt);
    const asleep = ordinary && isDark(f.night) ? asleepByHome(people, id => sleepSpotFor(game, id)?.where ?? null) : null;
    const bunked = built.filter(b => b.finished && !b.under && BUNKHOUSES.has(b.kind));
    const housed = [...homes, ...bunked].reduce((a, b) => a + (byHome.get(b.id) ?? 0), 0);
    for (const b of built) {
      if (!b.finished || b.under || !KIT[b.kind].light) { if (!b.under) { this._lampOf.set(b.id, { kind: 'off', variant: 0 }); this._setLamp(b.group, 'off', 0); } continue; }
      const bunkhouse = BUNKHOUSES.has(b.kind);
      const home = KIT[b.kind].sleeps > 0 || bunkhouse;
      const rank = homes.indexOf(b);
      // a house is lit by the household that lives in it (the quarters: sim/housing); with nobody placed in a house, the main house holds everyone
      // and another house is lit when there are more people than the first sleeps
      const here = !home ? 0 : bunkhouse ? (byHome.get(b.id) ?? 0) : housed > 0 ? (byHome.get(b.id) ?? 0) : rank === 0 ? awake : Math.max(0, awake - KIT[homes[0].kind].sleeps * rank);
      const powered = game.utilities.lit.includes(b.id);
      // lights out: a house with a set of curtains keeps its room lit behind them; every other building goes dark
      const covered = lightsOut && home && rank < curtains;
      const w = windowLight({ hour: f.hour, night: f.night, home, awake: here, powered, blackout: covered, dark: lightsOut && !covered, watch: watch && rank === 0, asleep: asleep?.get(b.id) ?? 0, furnished: home && this._furnished(b), seed: roomVariant(b.id + 'lamp') / 3 + (roomVariant(b.id) / 9) });
      // a legacy work is lit only on the evenings it is used, windows, colored glass and door together (sim/legacyWorks.ts `legacyEvening`); dark on any other night
      if (isLegacyKind(b.kind)) {
        const used = !lightsOut && awake > 0 && isDark(f.night) && legacyEvening(game, b.kind, f.hour) !== null;
        Object.assign(w, used ? { kind: powered ? 'electric' : 'oil', room: 0.8 } : { kind: 'off', room: 0 });
      }
      const kind = this.qa.lamp ?? w.kind;
      this._room.set(b.id, this.qa.lamp ? (kind === 'off' ? 0 : 0.8) : w.room);
      const variant = roomVariant(b.id);
      this._lampOf.set(b.id, { kind, variant });
      this._setLamp(b.group, kind, variant);
    }
    this.hearthFire = fireLevel(f.night, sp.cold, this.warmth);
    // ── the fire pit ──
    const hasHome = homes.length > 0;
    let sitting = 0;
    for (const id of this._h.family.shown) { const p = this._h.family.poseOf(id); if (p && Math.hypot(p.x - this.fire.x, p.z - this.fire.z) < 0.5) sitting++; }
    const collapsed = !!game.disaster.kind && game.clock.t >= game.disaster.hitAt;
    const lit = this.qa.fire ?? firePitLit({ hour: f.hour, sittingOut: sitting, rain: f.rain, cold: sp.cold, hasHome, blackout: lightsOut, collapsed: collapsed || lightsOut, night: f.night, early: dayIndex(game.clock.t) < 3 });
    const wx = 0.08 + f.wind * 0.45, wz = 0.03 + f.wind * 0.12;
    this.firePit.update(f.time, lit, wx, wz, f.daylight, f.viewportH);
    this._syncBuiltFires(built, f, firePitLit({ hour: f.hour, sittingOut: 1, rain: f.rain, cold: sp.cold, hasHome, blackout: lightsOut, collapsed: collapsed || lightsOut, night: f.night }));
    // ── fire: flames, embers and smoke on what burns, smoke over a fresh ruin; soot stays on what burned ──
    const burning = (game.raidFires?.length ?? 0) > 0 || (game.raidDamage ?? []).some(d => d.kind !== 'rubble' && d.kind !== 'scorch' && d.kind !== 'pocks') || feltFireCount() > 0;
    if (burning) {
      const grp = new Map(built.map(b => [b.id, b.group]));
      const src = fireSources(game, id => {
        const g = grp.get(id);
        if (!g) return undefined;
        let bx = this._fireBoxes.get(g.uuid);
        if (!bx) {
          const b3 = new THREE.Box3().setFromObject(g);
          bx = { cx: (b3.min.x + b3.max.x) / 2, cz: (b3.min.z + b3.max.z) / 2, w: b3.max.x - b3.min.x, d: b3.max.z - b3.min.z, y0: b3.min.y, h: b3.max.y - b3.min.y };
          this._fireBoxes.set(g.uuid, bx);
        }
        return bx;
      }, this._h.groundAt);
      for (const fr of game.raidFires ?? []) { const c = Math.min(1, fr.intensity * 1.3); if (c > (this._char.get(fr.structure) ?? 0)) { this._char.set(fr.structure, c); this._wearKey.delete(fr.structure); } }
      // the people within sight of a fire (nearest first): the flames fade over any that stand behind them. Rescanned at 4 Hz over at most 24 people, not every frame
      this._figT -= f.dt;
      if (this._figT <= 0) {
        this._figT = 0.25;
        const figs: Array<{ x: number; y: number; z: number; d: number }> = [];
        let seen = 0;
        for (const id of this._h.family.shown) {
          if (++seen > 24) break;
          const p = this._h.family.poseOf(id); if (!p) continue;
          let d = 1e9; for (const sr of src) d = Math.min(d, Math.hypot(p.x - sr.x, p.z - sr.z));
          if (d < 14) figs.push({ x: p.x, y: this._h.groundAt(p.x, p.z) + 0.15, z: p.z, d });
        }
        this._fireFx.setFigures(figs.sort((a, b) => a.d - b.d));
      }
      this._fireFx.update(f.time, src, 0.08 + f.wind * 0.45, 0.03 + f.wind * 0.12, f.daylight, f.viewportH);
    } else this._fireFx.update(f.time, [], 0, 0, f.daylight, f.viewportH);
    // ── flashlights ──
    const threat = {
      radioWarned: !!game.radio && dayIndex(game.clock.t) <= game.radio.warnedUntil,
      atGate: !!game.gate.pending, battle: f.battle, dogs: dogCount(game) >= 1 && !!game.gate.pending,
    };
    // lights out: the watch goes without a torch unless it has come to a fight or someone is at the gate
    const ids = lightsOut && !f.battle && !threat.atGate ? [] : flashlightCarriers(people, this._h.family.shown, f.night, threat);
    const carriers: Carrier[] = [];
    for (const id of ids) { const p = this._h.family.poseOf(id); if (p) carriers.push({ x: p.x, y: this._h.groundAt(p.x, p.z), z: p.z, rot: p.rot }); }
    this._flash.update(carriers, f.night, f.time);
    // lanterns on the wall ring and over the gates: lit from dusk, dark under a blackout
    this.lanterns.update([...this._h.runs()].map(x => x.run), f.hour, lightsOut, homeSafetyNow().level, f.time, f.fov ?? 55, f.viewportH);
    // ── the generator ──
    this._syncGenerators(built, game, f, wx, wz);
    // ── aging (a few times a second is plenty: it changes over years) ──
    this._wearTimer -= f.dt;
    if (this._wearTimer <= 0) {
      this._wearTimer = 0.5;
      this._syncWear(built, game);
      this.damage.sync(built.map(b => ({ id: b.id, group: b.group, finished: b.finished, home: isHome(b.kind) })), damageLooks(game));
      this._syncWild(built, game);
    }
    this._wild.setDormant(Math.max(sp.dormant, sp.bare * 0.6));
    this.damage.setNight(f.night);
  }

  // ── night ───────────────────────────────────────────────────────────────
  /** A home whose rooms are drawn furnished (it has inside meshes): cached per group. */
  private readonly _furn = new WeakMap<THREE.Group, boolean>();
  private _furnished(b: AtmosBuilding): boolean {
    let v = this._furn.get(b.group);
    if (v === undefined) { v = b.group.children.some(c => c.userData.layer === 'decor' || c.userData.layer === 'interior'); this._furn.set(b.group, v); }
    return v;
  }
  /** The lamp each building was last given, so a building drawn again keeps it (see `relamp`). */
  private readonly _lampOf = new Map<string, { kind: LampKind; variant: number }>();
  /** Whether a building's windows are lit right now (oil, electric or a curtained glimmer): what a far night camera draws as a warm point. */
  isLit(id: string): boolean { const l = this._lampOf.get(id); return !!l && l.kind !== 'off'; }
  /**
   * A building that was just built again (the detail tier crossed the trim line: QA's full-quality frames do that on every request) starts on the plain,
   * unlit window material; without this its windows stay dark until the next frame's `update` lights them, and a frame drawn in between shows no glow.
   */
  relamp(id: string, group: THREE.Group): void {
    const l = this._lampOf.get(id);
    if (l) this._setLamp(group, l.kind, l.variant);
  }

  private _setLamp(group: THREE.Group, kind: LampKind, variant: number): void {
    const wantGlow = kitMaterial(glowFor(kind, variant)), wantSpill = kitMaterial(spillFor(kind, variant));
    for (const o of group.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      const ud = m.userData as { baseMat?: THREE.Material; glow?: boolean; mat?: string };
      // the fire's glow and its pool on the floor: drawn only while the stove burns (no draw call by day)
      if (ud.mat === 'hearth_glow') { m.visible = this.hearthFire > 0.03; continue; }
      const base = ud.baseMat ?? (m.material as THREE.Material);
      if (ud.mat === 'lamp' && group.userData.ownLamps) {
        const want = kitMaterial(kind === 'off' ? 'linen' : 'lamp');
        if (base !== want) { if (m.material === base) m.material = want; ud.baseMat = want; }
        continue;
      }
      // colored glass: lamps behind it, or a dark window
      if (ud.mat === 'stained') {
        const want = kitMaterial(kind === 'oil' || kind === 'electric' ? 'stained_lit' : 'stained');
        if (base !== want) { if (m.material === base) m.material = want; ud.baseMat = want; }
        continue;
      }
      const spill = base.name.startsWith('kit_spill');
      if (!ud.glow && !spill && !base.name.startsWith('kit_glow')) continue;
      ud.glow = true;
      const want = spill ? wantSpill : wantGlow;
      // the light a window throws on the yard: no draw call while the lamp is off (by day)
      if (spill) m.visible = kind === 'oil' || kind === 'electric';
      if (base === want) continue;
      if (m.material === base) m.material = want;
      ud.baseMat = want;
    }
  }

  /** The built fire pits (kit `fire_pit`): a flame and a pool of light by the evening, the household assumed out around it; nothing is made until one is finished. */
  private _syncBuiltFires(built: readonly AtmosBuilding[], f: AtmosFrame, lit: number): void {
    const pits = built.filter(b => b.kind === 'fire_pit' && b.finished && !b.under);
    for (const [id, p] of this._pits) if (!pits.some(b => b.id === id && b.group === p.group)) { releaseBuiltFire(p.fx); this._pits.delete(id); }
    for (const b of pits) {
      let p = this._pits.get(b.id);
      if (!p) { p = { fx: makeBuiltFire(), group: b.group }; this._h.scene.add(p.fx); this._pits.set(b.id, p); }
      p.fx.position.copy(b.group.position);
    }
    this._pitLit += (lit - this._pitLit) * 0.05;
    const on = this._pitLit > 0.02 && this._pits.size > 0;
    for (const p of this._pits.values()) p.fx.visible = on;
    if (this._pits.size) updateBuiltFire(f.time, this._pitLit, f.daylight);
  }

  private _syncGenerators(built: readonly AtmosBuilding[], game: GameState, f: AtmosFrame, wx: number, wz: number): void {
    const sheds = built.filter(b => b.kind === 'generator_shed' && b.finished && !game.utilities.fried.includes(b.id));
    for (const [id, g] of this._gens) if (!sheds.some(b => b.id === id && b.group === g.group)) {
      g.smoke.points.parent?.remove(g.smoke.points); g.smoke.dispose(); g.lamp.parent?.remove(g.lamp); g.lamp.geometry.dispose(); this._gens.delete(id);
    }
    this._genLamp ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.6, 0.35) });
    const running = generatorRunning(game.utilities.report?.genKwh ?? 0, 7, f.hour);
    for (const b of sheds) {
      let g = this._gens.get(b.id);
      if (!g) {
        // the exhaust out the back corner under the eave, the running light by the door
        const box = new THREE.Box3().setFromObject(b.group);
        const ex = new THREE.Vector3(box.max.x - 0.02, box.min.y + (box.max.y - box.min.y) * 0.62, box.min.z + 0.03);
        const smoke = new SmokePlume(ex, { rise: 0.55, size: 0.12, color: 0x8a8580 });
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), this._genLamp);
        lamp.position.set((box.min.x + box.max.x) / 2 + 0.06, box.min.y + 0.2, box.max.z + 0.004);
        lamp.userData.noSSAO = true;
        this._h.scene.add(smoke.points, lamp);
        g = { smoke, lamp, group: b.group };
        this._gens.set(b.id, g);
      }
      g.smoke.update(f.time * 3, running ? 0.8 : 0, wx * 0.6, wz * 0.6, f.daylight, f.viewportH);
      g.lamp.visible = running && Math.sin(f.time * 3.2) > -0.6;
    }
  }

  // ── aging ───────────────────────────────────────────────────────────────
  /** Years on a building's walls and its roof, and the years since a repair (null: none). */
  private _ages(st: Structure | undefined, game: GameState): { walls: number; roof: number; repaired: number | null; roofRepaired: boolean } {
    if (!st) return { walls: 0, roof: 0, repaired: null, roofRepaired: false };
    const cal = calendarOf(game.clock), imp = game.site.improvements;
    const builtYear = !st.pre ? null : isHome(st.kind) ? imp.house?.built ?? null : st.kind === 'barn' ? imp.barn?.built ?? null : null;
    const walls = structureAge({ finishedAt: st.finishedAt, t: game.clock.t, pre: st.pre, builtYear, nowYear: cal.year, startYear: game.clock.startYear });
    const roofFix = (st.fixes ?? []).find(x => x.part === 'roof');
    const done = !!roofFix && roofFix.done >= roofFix.hours;
    // a repair seen happening: remember when; done before we looked: assume at the start
    if (roofFix) {
      const was = this._roofDone.get(st.id);
      if (done && was === false) this._repairedAt.set(st.id, game.clock.t);
      this._roofDone.set(st.id, done);
    }
    const at = done ? this._repairedAt.get(st.id) ?? 0 : null;
    const since = at === null ? null : Math.max(0, game.clock.t - at) / 365;
    const roof = roofFix ? (done ? since! : walls + (roofFix.cond === 'poor' ? 16 : 6)) : walls;
    return { walls, roof, repaired: since, roofRepaired: done };
  }

  private _syncWear(built: readonly AtmosBuilding[], game: GameState): void {
    const wet = wetnessOf(regionFor(game.site).rainMm);
    const byId = new Map(game.structures.map(s => [s.id, s]));
    // soot a raid left on a wall stays until the family scrubs it (sim/raidWear.ts), and a house with a glass repair open has shattered windows
    const scorched = new Set(openDamage(game).filter(d => d.kind === 'scorch' && d.structure).map(d => d.structure));
    const burnt = new Map([...damageLooks(game)].map(([id, l]) => [id, l.soot * 0.8] as const));
    for (const b of built) {
      const a = this._ages(byId.get(b.id), game);
      const char = Math.max(this._char.get(b.id) ?? 0, scorched.has(b.id) ? 0.5 : 0, burnt.get(b.id) ?? 0);
      const st0 = byId.get(b.id), shattered = !!st0?.fixes?.some(f => f.part === 'glass' && f.done < f.hours);
      const key = `${b.group.uuid}|${b.finished}|${shattered ? 'g' : '-'}|${Math.round(char * 20)}|${Math.round(a.walls * 10)}|${Math.round(a.roof * 10)}|${a.repaired === null ? '-' : Math.round(a.repaired * 10)}`;
      if (this._wearKey.get(b.id) === key) continue;
      this._wearKey.set(b.id, key);
      const walls = wearFor(a.walls, wet, a.repaired), roof = wearFor(a.roof, wet);
      if (char > 0) { walls.grime = 1 + char; roof.grime = 1 + char; }
      setGlassBroken(b.group, shattered, m => kitIdOf(m) === 'glass' || kitIdOf(m) === 'broken_glass');
      const cont = containerWear(a.walls, wet);
      for (const o of b.group.children) {
        const m = o as THREE.Mesh;
        if (!m.isMesh) continue;
        const id = kitIdOf(m), cls = id ? WEAR_CLASS[id] ?? null : null;
        if (!cls) continue;
        const layer = m.userData.layer as string;
        const w: Wear = !b.finished || INSIDE.has(layer) ? { rust: 0, gray: 0, peel: 0, moss: 0, patch: 0, grime: 0 } : cls === 'container' ? cont : layer === 'roof' ? roof : walls;
        setMeshWear(m, packWear(w, cls));
      }
    }
    // the perimeter: rust on the container wall, gray on the posts and rails
    for (const { run, group } of this._h.runs()) {
      const years = run.finishedAt === null ? 0 : Math.max(0, game.clock.t - run.finishedAt) / 365;
      const key = `${group.uuid}|${Math.round(years * 10)}`;
      if (this._wearKey.get(run.id) === key) continue;
      this._wearKey.set(run.id, key);
      const w = wearFor(years, wet), cont = containerWear(years, wet);
      group.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const id = kitIdOf(m), cls = id ? WEAR_CLASS[id] ?? null : null;
        if (cls) setMeshWear(m, packWear(cls === 'container' ? cont : w, cls));
      });
    }
  }

  /**
   * Untended ground: fields and gardens while nobody is left to work them
   * (and, once the place is empty, the foot of every wall).
   */
  private _syncWild(built: readonly AtmosBuilding[], game: GameState): void {
    const t = game.clock.t;
    const living = game.personState.filter(p => p.needs.died == null && p.task !== 'gone' && p.task !== 'town');
    const goneSince = living.length ? null : game.ending?.day ?? Math.max(0, ...game.personState.map(p => p.needs.died ?? 0));
    const days = goneSince === null ? 0 : Math.max(0, t - goneSince);
    const og = overgrowth(days);
    const areas: WildArea[] = [];
    const step = (v: number) => Math.round(v * 12) / 12;
    for (const b of built) {
      if (!b.finished || b.under) continue;
      const r = footprint(KIT[b.kind], b.x, b.z, b.rot, false);
      const seed = [...b.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
      if (WILD_KINDS.has(b.kind)) areas.push({ x0: r.x0 + 0.04, z0: r.z0 + 0.04, x1: r.x1 - 0.04, z1: r.z1 - 0.04, weeds: step(og.weeds), saplings: step(og.saplings), seed });
      else if (og.weeds > 0) areas.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, weeds: step(og.weeds * 0.8), saplings: 0, seed, ring: 0.12 });
    }
    const key = areas.map(a => `${a.x0.toFixed(2)},${a.z0.toFixed(2)},${a.weeds},${a.saplings}`).join('|');
    const blocked = (x: number, z: number) => this._h.blocked(x, z);
    // weeds in a field grow between the rows too: only the walls and the access block them
    this._wild.build(key, areas, this._h.groundAt, (x, z) => !!this._h.noGrow?.(x, z) || blocked(x, z) && !areas.some(a => !a.ring && x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1));
  }

  get wildCounts(): { weeds: number; saplings: number } { return this._wild.counts; }

  // ── seasons ─────────────────────────────────────────────────────────────
  private _driftKey(built: readonly AtmosBuilding[]): string {
    return built.filter(b => b.finished && !b.under).map(b => b.id).join(',') + '|' + [...this._h.runs()].filter(r => (r.run.kind === 'container_wall' || r.run.kind === 'container_stack') && r.run.finishedAt !== null).map(r => r.run.id).join(',');
  }

  private _driftWalls(built: readonly AtmosBuilding[], runs: readonly PerimeterRun[]): DriftWall[] {
    const out: DriftWall[] = [];
    for (const b of built) {
      if (!b.finished || b.under || NO_DRIFT.has(b.kind) || KIT[b.kind].level === 'cover') continue;
      const r = footprint(KIT[b.kind], b.x, b.z, b.rot, false);
      out.push(
        { x0: r.x1, z0: r.z0, x1: r.x1, z1: r.z1, nx: 1, nz: 0 },
        { x0: r.x0, z0: r.z1, x1: r.x0, z1: r.z0, nx: -1, nz: 0 },
        { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z0, nx: 0, nz: -1 },
        { x0: r.x1, z0: r.z1, x1: r.x0, z1: r.z1, nx: 0, nz: 1 },
      );
    }
    for (const run of runs) {
      if ((run.kind !== 'container_wall' && run.kind !== 'container_stack') || run.finishedAt === null) continue;
      for (let i = 1; i < run.pts.length; i++) {
        const [ax, az] = run.pts[i - 1], [bx, bz] = run.pts[i], l = Math.hypot(bx - ax, bz - az);
        if (l < 0.1) continue;
        const nx = (bz - az) / l, nz = -(bx - ax) / l, o = 0.21;
        out.push({ x0: ax + nx * o, z0: az + nz * o, x1: bx + nx * o, z1: bz + nz * o, nx, nz });
        out.push({ x0: bx - nx * o, z0: bz - nz * o, x1: ax - nx * o, z1: az - nz * o, nx: -nx, nz: -nz });
      }
    }
    return out;
  }

  /** A stock tank by the barn (or the chicken coop): where the animals drink. */
  private _syncTank(built: readonly AtmosBuilding[]): void {
    const b = built.find(x => x.finished && x.kind === 'barn') ?? built.find(x => x.finished && x.kind === 'chicken_coop');
    const key = b ? `${b.id}|${b.x},${b.z},${b.rot}` : '';
    if (key === this._tankKey) return;
    this._tankKey = key;
    if (this._tank) { this._h.scene.remove(this._tank.group); this._tank.dispose(); this._tank = null; }
    if (!b) return;
    const r = footprint(KIT[b.kind], b.x, b.z, b.rot, false);
    // on the sheltered east side, off the corner
    const x = r.x1 + 0.3, z = r.z0 + Math.min(0.45, (r.z1 - r.z0) * 0.3);
    this._tank = new StockTank();
    this._tank.group.position.set(x, this._h.groundAt(x, z) - 0.005, z);
    this._h.scene.add(this._tank.group);
  }

  dispose(): void {
    this._h.scene.remove(this.firePit.group);
    this.firePit.dispose();
    this._flash.dispose();
    this._drifts.dispose();
    this._wild.dispose();
    this.lanterns.dispose();
    this._fireFx.dispose();
    this.damage.dispose();
    if (this._tank) { this._h.scene.remove(this._tank.group); this._tank.dispose(); }
    for (const p of this._pits.values()) releaseBuiltFire(p.fx);
    this._pits.clear();
    for (const g of this._gens.values()) { g.smoke.points.parent?.remove(g.smoke.points); g.smoke.dispose(); g.lamp.parent?.remove(g.lamp); }
    writeSeasonExtras(0, 0);
  }
}
