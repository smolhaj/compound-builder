import { creekOff } from '../sim/creekLine';
import { bearingOf, homeYaw, northUpYaw, quarterTurns, southOf } from '../sim/compass';
import { compassBus } from '../ui/hud/compassBus';
import { escOnPointerRelease, escTopOf } from '../ui/hud/escStack';
import { escSnapshot } from '../ui/hud/drawerHooks';
import { moatStates } from '../sim/waterWorks';
import { looksKey } from '../sim/finishes';
import { ageTier } from '../sim/buildingAge';
import { domesOf } from '../sim/dome/standing';
import { shelterUnderDome } from '../sim/dome/shelter';
import { DomeScars } from './props/DomeScars';
import { DomePortals } from './props/DomePortals';
import { shellPointAt } from '../sim/dome/siege';
import { fireMarks, fireOverlayNote } from '../sim/fireRisk';
import { hazardGrid, hazardOverlayNote, structureRisks, worstBand } from '../sim/terrainHazards';
import { litTowerIds } from '../sim/towers';
import { encodePhoto, setPhotoCapturer } from './photoCapture';
import { shadeGrid, REGION_LAT } from '../sim/shade';
import { shadeReadout, shadeSceneOf } from './terrain/shadeScene';
import { TerrainOverlay } from './terrain/TerrainOverlay';
import { BlueprintOverlay } from './blueprint/BlueprintOverlay';
import { blueprintPlan } from './blueprint/blueprintPlan';
import { campOf, lanesOf, terrainOf } from '../sim/terrainState';
import { crewWay } from '../sim/terrainFx';
import { siteCandidates } from '../sim/terrain';
import { goodsKey, houseGoods } from '../sim/evenings';
import { blackoutNow } from '../sim/lights';
import { burnedFarms } from '../sim/neighborLife';
import { FeltWorld } from './felt/FeltWorld';
import { tracksAt, triggerDisaster, type DisasterKind } from '../sim/disaster';
import { bearingNudge } from './felt/cameraKick';
import { getHitLive } from './felt/hitLive';
import { useEffect, useRef } from 'react';
import type { GameState, FellJob } from '../sim/state';
import { MushroomCloud } from './fx/MushroomCloud';
import { FireFront } from './fx/FireFront';
import { collapseLook, withWeather } from '../sim/collapseLook';
import { applyRuinSky, ruinOf, ruinOverlay, ruinUniforms, scorchBehind, type RuinKind } from './fx/ruinedWorld';
import { shellBleachOf, shellFrostOf, shimmerOf, waterLockOf } from '../sim/climateLook';
import { domeOf, stateOf } from '../sim/dome/live';
import { setShellClimate } from './fx/DomeShell';
import { easeInside, warmInside } from './fx/DomeCameraGrade';
import { DomeInteriorLook } from './fx/DomeInteriorLook';
import { breachOf } from '../sim/dome/interiorClimate';
import { clearDomeMask, writeDomeDaylight } from '../engine/world/season/domeMask';
import { writeRuinUniforms } from '../engine/world/season/seasonShader';
import { writeFireMask } from '../engine/world/season/fireMask';
import { setFigureCamera } from '../engine/world/people/figureKit';
import type { ClimateOverlay } from '../engine/world/season/seasonState';
import { OasisState } from './atmosphere/OasisState';
import { NO_THREAT, threatLook, type ThreatLook } from './atmosphere/threatLook';
import { applyDust, dustStorm } from '../engine/world/weather/dustStorm';
import * as THREE from 'three';
import { WorldScene } from '../engine/world/WorldScene';
import { moonPhase, skyDarkness } from '../engine/world/sky/skyState';
import { BUILDING_VIEWS, useWorldStore, frameCapIsManual } from '../store/worldStore';
import { DioramaCamera } from './DioramaCamera';
import { startFrame } from './cameraFraming';
import { lensScan, type LensScanOpts } from './integrity/lensScan';
import { aftermathFrame, impactBegins, impactFrame } from './impactFrame';
import { HomesteadWorld } from './HomesteadWorld';
import { seasonState, type VisualSeason } from '../engine/world/season/seasonState';
import { WeatherRenderer } from '../engine/world/weather/WeatherRenderer';
import { ValleyFog, fogTarget, NO_FOG_TARGET } from '../engine/world/fog/ValleyFog';
import { fogForView, fogPlaceOf } from '../sim/fogFx';
import { TourController } from '../engine/world/camera/TourController';
import { CameraOccluders } from '../engine/world/camera/cameraOcclusion';
import { PARCEL_SIZE } from './HomesteadWorld';
import { PlacementTool } from './PlacementTool';
import { MarkTool } from './MarkTool';
import { BoundaryOutline } from './BoundaryOutline';
import { PerimeterTool } from './PerimeterTool';
import { SightOverlay } from './sightlines/SightOverlay';
import { WeakSpotOverlay } from './WeakSpotOverlay';
import { weakSpots } from '../sim/wallTops';
import { responseActive } from '../sim/armedResponse';
import { hasGateMotor, hasIntercom, hasSallyGate } from '../sim/gateSecurity';
import { PARCEL_SIZE as PS } from './parcel/parcelTerrain';
import { fenceLive, type PerimeterKind } from '../sim/perimeter';
import { useGameStore } from '../store/gameStore';
import { useBattleStore } from '../store/battleStore';
import { BattleRenderer } from './battle/BattleRenderer';
import { livingDogs } from '../sim/pets';
import { dogModelId } from './wildlife/models/dogs';
import { demoBattle } from './battle/demoBattle';
import { promptOrbit, type Orbit } from './battle/promptView';
import { nearLine, ranchGateBoxes } from './battle/nearLine';
import { DRIVE_W } from './region/access';
import { promptScene } from '../sim/promptScene';
import { setViewPeel } from '../engine/world/trees/viewPeel';
import { CutscenePlayer } from './battle/CutscenePlayer';
import { NameLabelLayer } from './battle/NameLabelLayer';
import { QuestionCam } from './battle/QuestionCam';
import { questionSpot } from './battle/questionSpot';
import { questioningBattle } from '../sim/questioningScene';
import { useQuestionStore } from '../store/questionStore';
import { useDrawerStore } from '../store/drawerStore';
import { RaidDamageRenderer, type GlassHome } from './props/RaidDamageRenderer';
import { carBoxes, coverBoxes, eyeOutOfTrees, obstaclesOf, plankLeafBoxes, treeBoxes, yardCordBoxes, yardPoleBoxes, livedPostBoxes } from './battle/cameraObstacles';
import { YARD, YARD_CORDS, YARD_LIGHT_H } from './props/yardGeometry';
import { shellsOf } from './battle/domeStruts';
import { detailTier } from './buildkit/buildingDetail';
import { liveBreach, withDamageGaps } from './battle/liveBreach';
import { decorateBreach } from '../sim/breach';
import { planHouseAssault } from '../sim/houseAssault';
import { houseSeen } from '../sim/houseSeen';
import { routeScene, gatePortals } from '../sim/cutLive';
import { voiceMoments } from '../sim/momentVoices';
import { deadSilent } from '../sim/deadSilent';
import { stepSegments } from '../sim/standingSurfaces';
import { LineDirector } from '../sim/raidDialogue';
import { fireBoxesOf } from './battle/lineOfFire';
import { useCutsceneView } from '../store/cutsceneStore';
import { blueprintOf, isFinished } from '../sim/construction';
import { hiredHands as siteHandsOf } from '../sim/siteHands';
import { isHome } from '../sim/blueprints';
import { calendarOf, hourOf, SECONDS_PER_DAY } from '../sim/state';
import { setWindowGlow } from './buildkit/materials';
import { homeOutsideForty } from '../sim/site';
import { anchorOf } from '../sim/joinerHome';
import { ownsAt } from '../sim/land';
import { isMarked, yieldOf } from '../sim/forestry';
import { KIT, footprint } from './buildkit/kit';
import { isUnderground } from './buildkit/underground';
import type { SiteQuery } from './buildkit/kit';
import { watchBattery, autoStartFpsCap } from '../engine/perf/device';
import { FrameBudget, capGapMs, frameDt, lowerTier, effectiveCap, slowMsForCap } from '../engine/perf/qualityAuto';
import { sceneCensus } from './perfCensus';
import { yieldToBrowser, warmShaders, warmLater, bootMark, traceMethods } from './bootStages';
import { StarterPreview } from './StarterPreview';
import { integrityLog } from './integrity/integrity';
import { parseLowRender, RenderRequests, type QaQuality } from './qaRender';
import { entrancePick, nearestSpot, onEntrancePreview, onSidePreview, setEntrancePreview } from './roadPreview';
import { WorldQuickTask } from '../ui/QuickTaskMenu';
import { useQuickTaskStore } from '../store/quickTaskStore';

/** Background damp of the season (ground darkens a little in the shoulder seasons). */
const SEASON_WETNESS: Record<VisualSeason, number> = { spring: 0.22, fall: 0.28, winter: 0.14, summer: 0 };

/** React ↔ three.js bridge: owns the WorldScene, the camera and the frame loop. */
export function GameCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false, stop: () => void = () => {};
    const boot = (label: string, pct: number, hold = false) => useWorldStore.getState().setBoot({ label, pct, hold });   // (hold: the loading screen covers the view, so frames are not drawn meanwhile)
    void (async () => {
    const canvas = ref.current!;
    bootMark('start');
    const ws = new WorldScene(canvas, { antialias: useWorldStore.getState().quality === 'low' });
    ws.setCompass(quarterTurns(useGameStore.getState().game.site));   // (the sun keeps to the real sky: sim/compass.ts)
    bootMark('worldScene');
    const world = new HomesteadWorld(ws, useGameStore.getState().game.seed, useGameStore.getState().game.site);
    world.setBridgeDown(useGameStore.getState().game.roadBridge?.down ?? false);   // (the bridge on the way in, brought down on purpose or standing)
    bootMark('homesteadWorld');
    traceMethods(world, 'world');
    for (const k of ['terrain', 'ridges', 'cover', 'atmos', 'paths', 'forest', 'farTrees', 'roadLife', 'livestock', 'wildlife', 'dogs', 'contact', 'stream']) { const o = (world as unknown as Record<string, object | undefined>)[k]; if (o) traceMethods(o, k); }
    const weather = new WeatherRenderer(ws.scene, useGameStore.getState().game.seed);
    if (cancelled) { world.dispose(); weather.dispose(); ws.dispose(); return; }
    bootMark('weather');
    boot('Surveying the land', 0.12); await yieldToBrowser();
    if (cancelled) { world.dispose(); weather.dispose(); ws.dispose(); return; }
    const resize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      ws.resize(w, h);
    };
    bootMark('yield1');
    ws.setupPostProcessing(canvas.clientWidth || 1280, canvas.clientHeight || 800);
    bootMark('post');
    resize();
    window.addEventListener('resize', resize);

    // QA-only on-demand rendering (?lowrender): Low quality, reduced pixel ratio, drawn only when asked
    const lowRender = parseLowRender(window.location.search);
    const renderReq = new RenderRequests();
    const setLook = (q: QaQuality) => {
      ws.qaPixelRatio = lowRender.on ? (q === 'low' ? lowRender.scale : 1) : null;
      ws.setGraphicsQuality(q);
      weather.setQuality(q);
      world.setQuality(q);
    };
    const pixelOf = () => { const c = useWorldStore.getState().pixelCap; return c === 'auto' ? null : c; };
    ws.userPixelCap = pixelOf();
    const applyLook = () => setLook(lowRender.on ? lowRender.tier : useWorldStore.getState().quality);
    boot('Raising the ground and the woods', 0.3); await yieldToBrowser();
    if (cancelled) { window.removeEventListener('resize', resize); world.dispose(); weather.dispose(); ws.dispose(); return; }
    bootMark('yield2');
    applyLook();
    bootMark('applyLook');
    boot('Laying in the buildings', 0.65); await yieldToBrowser();
    if (cancelled) { window.removeEventListener('resize', resize); world.dispose(); weather.dispose(); ws.dispose(); return; }
    // what came with the land: the world picks its spots once, then it's laid in like anything built
    const unplaced = useGameStore.getState().game.structures.filter(x => x.unplaced);
    if (unplaced.length) {
      const query: SiteQuery = {
        height: (x, z) => world.parcel.naturalH(x, z),
        owned: (x, z) => ownsAt(useGameStore.getState().game, x, z),
        water: (x, z) => world.parcel.isCreek(x, z) || world.stream.depthAt(x, z) > 0,
        lot: !!world.parcel.lot,
        blocked: (x, z) => world.onCamp(x, z, 0.4) || world.onAccess(x, z, 0.4) || world.onRoadBed(x, z),
      };
      useGameStore.getState().placeImprovements(world.siteImprovements(unplaced, query));
    }
    const placedOnly = (list: GameState['structures']) => list.filter(x => !x.unplaced);
    bootMark('yield3');
    world.syncStructures(placedOnly(useGameStore.getState().game.structures));
    bootMark('syncStructures');
    // the neighbor parcels: survey what each is once (timber, creek bottom, hay ground, dry grazing), and plant what's bought
    const ownedRects = (g: GameState) => [...homeOutsideForty(g.site), ...g.land.parcels.filter(p => p.owner === 'you').map(p => p.rect)];
    if (!useGameStore.getState().game.land.surveyed) useGameStore.getState().survey(world.surveyLand(useGameStore.getState().game.land.parcels));
    world.setOwnedLand(ownedRects(useGameStore.getState().game));
    // compile every shader the first view needs on the browser's parallel compile threads, behind the loading screen, not on the first frame
    bootMark('survey');
    // the raid layer's lights (a fixed set at zero intensity, so a fight never recompiles the lit shaders) are in the scene before the warm-up counts them
    // (indoors and on a porch the people of a raid stand on the boards: seated on the ground under the house they were sunk to the shins in its floor)
    let raised: ReturnType<typeof world.raisedFloors> = [];
    const raidFloor = (x: number, z: number): number => { const y = world.roadTopAt(x, z); for (const f of raised) { const dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz < f.r * f.r) return Math.max(y, world.walkHeight(x, z)); } return y; };
    const battle = new BattleRenderer(ws.scene, world.roadTopAt, () => useGameStore.getState().game.people, raidFloor);
    boot('Compiling shaders', 0.85); await warmShaders(ws);
    bootMark('shaders1');
    if (cancelled) { window.removeEventListener('resize', resize); battle.dispose(); world.dispose(); weather.dispose(); ws.dispose(); return; }
    // valley fog and low cloud: the sim's fog (sim/fog.ts), eased and drawn as height fog (engine/world/fog)
    const valley = new ValleyFog();
    let fogPlace: ReturnType<typeof fogPlaceOf> | null = null, fogPlaceAt = -9, fogCampY = 0;
    const cam = new DioramaCamera(canvas);
    cam.yaw = homeYaw(useGameStore.getState().game.site);   // (north stays up and to the right; the road comes in from whichever side it is on)
    // the HUD compass (ui/hud/Compass.tsx): a click eases the orbit camera round to north up
    let northT = 0;
    const lookDir = new THREE.Vector3();
    compassBus.faceNorth = () => { if (useWorldStore.getState().cameraMode === 'diorama') northT = 1.2; };
    cam.groundAt = world.groundAt;
    cam.solidAt = world.crownAt;
    const occluders = new CameraOccluders(ws.scene, () => []);   // the diorama camera keeps its own ground clearance
    cam.target.set(world.camp.x, 0, world.camp.z);
    // the first view: over the house (or the camp), not the whole parcel (from there the house is a speck and staked pads cannot be seen)
    { const f = startFrame(useGameStore.getState().game.structures, world.camp); cam.glideTo(f.x, f.z, f.radius, f.pitch, 0); }
    // "Place all" / "Show me": glide to what was just staked or picked (at once under ?lowrender, where frames are drawn on request)
    const unCamReq = useWorldStore.subscribe(w => w.cameraRequest, r => { if (r && cam.enabled) cam.glideTo(r.frame.x, r.frame.z, r.frame.radius, r.frame.pitch, lowRender.on ? 0 : 0.9); });
    const tour = new TourController({
      camera: ws.camera, dom: canvas, scene: ws.scene,
      getBlocked: () => world.tourBlocked,
      heightAt: world.tourHeight,
      solidAt: world.tourSolid,
      portal: world.tourPortal,
      describeBuildings: () => world.describeBuildings(),
      siteBounds: () => ({ w: PARCEL_SIZE, h: PARCEL_SIZE }),
      focus: () => world.camp,
      onCaption: c => useWorldStore.getState().setTourCaption(c),
    });
    const tool = new PlacementTool(ws.scene, ws.camera, canvas, world);
    cam.wheelHook = e => tool.wheel(e);
    const marker = new MarkTool(ws.scene, ws.camera, canvas, world);
    const fence = new PerimeterTool(ws.scene, ws.camera, canvas, world);
    // the HUD's "Mark 10 trees": the nearest standing trees on our land, nearest the yard first
    // (with `logs`: the nearest pines and aspens until their saw logs add up to that many, since cottonwoods are firewood only)
    useWorldStore.getState().setMarkNearestTrees((n, logs) => {
      const st = useGameStore.getState(), g = st.game, y = world.access.yard;
      const all = world.treeSpecs
        .filter(t => t.x > -0.5 && t.z > -0.5 && t.x < PARCEL_SIZE + 0.5 && t.z < PARCEL_SIZE + 0.5 && t.scale >= 0.6 && t.kind !== 'saguaro' && ownsAt(g, t.x, t.z) && !isMarked(g, t.id) && !g.forestry.cleared.includes(t.id))
        .map(t => ({ t, d: Math.hypot(t.x - y.x, t.z - y.z) }))
        .sort((a, b) => a.d - b.d);
      let near = all.slice(0, n);
      if (logs !== undefined) {
        near = [];
        let got = 0;
        for (const c of all) {
          const lg = yieldOf(c.t.kind as FellJob['kind'], c.t.scale).logs;
          if (lg <= 0) continue;
          near.push(c); got += lg;
          if (got >= logs) break;
        }
      }
      return st.markTrees(near.map(({ t, d }) => ({ tree: { id: t.id, x: t.x, z: t.z, kind: t.kind as FellJob['kind'], scale: t.scale }, haulDist: d })));
    });
    // the weak-spots overlay (sim/wallTops.ts): trees on our land feed the scan, the markers show where a climber bypasses a wall
    const ownedTrees = () => {
      const g = useGameStore.getState().game, y = world.access.yard;
      return world.treeSpecs
        .filter(t => t.x > -0.5 && t.z > -0.5 && t.x < PARCEL_SIZE + 0.5 && t.z < PARCEL_SIZE + 0.5 && t.scale >= 0.6 && ownsAt(g, t.x, t.z) && !isMarked(g, t.id) && !g.forestry.cleared.includes(t.id))
        .map(t => ({ id: t.id, x: t.x, z: t.z, scale: t.scale, kind: t.kind as 'conifer' | 'oval' | 'broad', haulDist: Math.hypot(t.x - y.x, t.z - y.z) }));
    };
    useWorldStore.getState().setWallTrees(ownedTrees);
    const weakOv = new WeakSpotOverlay(ws.scene, world.groundAt);
    const showWeak = () => weakOv.set(useWorldStore.getState().weakView ? weakSpots(useGameStore.getState().game, ownedTrees()) : []);
    const sight = new SightOverlay(ws.scene, {
      sightWorld: () => world.sightWorld(), bounds: { x0: -6, z0: -6, x1: PS + 6, z1: PS + 6 },
      observers: k => world.observers(k), lights: () => world.nightLights(),
    });
    // viewshed: with the overlay in viewshed mode, a click on the ground sets the eye (Shift: from a 10 m tower)
    const vsRay = new THREE.Raycaster(), vsNdc = new THREE.Vector2();
    let vsDown: { x: number; y: number } | null = null;
    const onVsDown = (e: PointerEvent) => { vsDown = { x: e.clientX, y: e.clientY }; };
    let servicesKey = '';
    let looksSeen = '';
    // the entrance card's map pick: the point of the ground under the pointer, when it is on the county road
    const roadPoint = (cx: number, cy: number): number | null => {
      const r = canvas.getBoundingClientRect();
      vsNdc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      vsRay.setFromCamera(vsNdc, ws.camera);
      const h = world.terrain.mesh ? vsRay.intersectObject(world.terrain.mesh, false)[0] : undefined;
      const p = h ? h.point : vsRay.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      return p && Math.abs(p.x - world.county.x(p.z)) < 5 ? p.z : null;
    };
    const onPickMove = (e: PointerEvent) => {
      const pk = entrancePick();
      if (!pk || useGameStore.getState().tool) return;
      const z = roadPoint(e.clientX, e.clientY);
      setEntrancePreview(z === null ? null : nearestSpot(pk.spots, z));
    };
    const onVsUp = (e: PointerEvent) => {
      const d = vsDown; vsDown = null;
      const pk = entrancePick();
      if (pk && d && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 5 && !useGameStore.getState().tool) {
        const z = roadPoint(e.clientX, e.clientY);
        const pick = z === null ? null : nearestSpot(pk.spots, z);
        if (pick !== null) { pk.apply(pick); return; }
      }
      // click a building (no tool, no viewshed) to select it
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 5 && e.button === 0 && !useGameStore.getState().tool && useWorldStore.getState().sightMode !== 'viewshed') {
        const r = canvas.getBoundingClientRect();
        vsNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        vsRay.setFromCamera(vsNdc, ws.camera);
        const who = world.pickPerson(vsRay.ray);
        if (who) { useQuickTaskStore.getState().openWorld(who, e.clientX, e.clientY); return; }   // a click on a person opens their task menu
        useQuickTaskStore.getState().closeWorld();
        const id = world.pickBuilding(vsRay.ray);
        if (id) useGameStore.getState().select(id);
        return;
      }
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || useWorldStore.getState().sightMode !== 'viewshed' || useGameStore.getState().tool || !world.terrain.mesh) return;
      const r = canvas.getBoundingClientRect();
      vsNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      vsRay.setFromCamera(vsNdc, ws.camera);
      const h = vsRay.intersectObject(world.terrain.mesh, false)[0];
      if (h) { sight.set('viewshed', { x: h.point.x, z: h.point.z, eye: e.shiftKey ? 1.7 : 0.3 }); useWorldStore.getState().setSightPicked(true); }
    };
    canvas.addEventListener('pointerdown', onVsDown);
    canvas.addEventListener('pointermove', onPickMove);
    canvas.addEventListener('pointerup', onVsUp);
    const applyCameraMode = () => {
      const m = useWorldStore.getState().cameraMode;
      if (m === 'diorama') { if (tour.active) tour.exit(); cam.enabled = true; return; }
      cam.enabled = false;
      if (tour.active) tour.setMode(m);
      else tour.enter(m, { x: cam.target.x, z: cam.target.z, theta: cam.yaw, phi: cam.pitch });
    };
    // the underground view comes on by itself while a bunker room or tunnel is being staked; it goes off again when that tool is put down
    let autoUnder = false;
    const onKey = (e: KeyboardEvent) => {
      // Esc leaves Walk / Fly / Tour, but only when nothing above the camera was up on this press (a tool, a card, a window closes first; one press, one thing)
      if (e.code === 'Escape' && useWorldStore.getState().cameraMode !== 'diorama' && (escTopOf(e) ?? 'camera') === 'camera') useWorldStore.getState().setCameraMode('diorama');
      // V cycles the building view: full → cutaway → x-ray
      if (e.code === 'KeyV' && !(e.target instanceof HTMLInputElement)) {
        const w = useWorldStore.getState();
        w.setBuildingView(BUILDING_VIEWS[(BUILDING_VIEWS.indexOf(w.buildingView) + 1) % BUILDING_VIEWS.length]);
      }
      // U: the underground view (bunker rooms under see-through ground)
      if (e.code === 'KeyU' && !(e.target instanceof HTMLInputElement)) { autoUnder = false; useWorldStore.getState().setUnderground(!useWorldStore.getState().underground); }
      // H: hide / show the side panels so the map has the whole screen
      if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement) && !(e.target instanceof HTMLTextAreaElement)) useWorldStore.getState().setHudHidden(!useWorldStore.getState().hudHidden);
    };
    window.addEventListener('keydown', onKey);
    // Walk / Fly: the browser takes the Esc that frees the mouse, so the release counts as that press (one Esc leaves, not two)
    let wasLocked = false;
    const onLockChange = () => {
      if (document.pointerLockElement === canvas) { wasLocked = true; return; }
      if (!wasLocked) return;
      wasLocked = false;
      const m = useWorldStore.getState().cameraMode;
      if ((m === 'walk' || m === 'fly') && document.hasFocus() && document.visibilityState === 'visible' && escOnPointerRelease(escSnapshot()) === 'leave-camera') useWorldStore.getState().setCameraMode('diorama');
    };
    document.addEventListener('pointerlockchange', onLockChange);
    let shiftDown = false;
    const onShift = (e: KeyboardEvent) => { shiftDown = e.shiftKey; };
    window.addEventListener('keydown', onShift);
    window.addEventListener('keyup', onShift);

    // the property line: on by the Boundary button, and while a fence or wall is being drawn
    const boundary = new BoundaryOutline(ws.scene, world.groundAt);
    const rebuildBoundary = () => boundary.build([world.home, ...ownedRects(useGameStore.getState().game)]);
    const showBoundary = () => { boundary.visible = useWorldStore.getState().showBoundary || !!useGameStore.getState().tool?.startsWith('fence:'); };
    rebuildBoundary(); showBoundary();
    const siteQ: SiteQuery = {
      height: (x, z) => world.parcel.naturalH(x, z),
      owned: (x, z) => ownsAt(useGameStore.getState().game, x, z),
      water: (x, z) => world.parcel.isCreek(x, z) || world.stream.depthAt(x, z) > 0,
      blocked: (x, z) => world.onCamp(x, z) || world.onAccess(x, z, 0.1) || world.onRoadBed(x, z),
      lat: REGION_LAT[useGameStore.getState().game.site.region],
      south: southOf(useGameStore.getState().game.site),
      rev: () => { const g = useGameStore.getState().game; return `${world.groundRev}|${[g.site.home, ...ownedRects(g)].map(r => `${r.x0},${r.z0},${r.x1},${r.z1}`).join(';')}`; },
    };
    // open water for the fortress planners: the lake, or the creek's channel (a low dry pocket is not water); the same test the placement sweep holds walls to
    const openWater = (x: number, z: number): boolean => world.parcel.openWater(x, z);
    useWorldStore.getState().setSiteGeo({ creekZ: (x: number) => world.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(world.parcel.creek, x, z), creekHalf: world.parcel.creek.halfWidth, wet: (x, z) => world.parcel.isCreek(x, z), water: openWater, bedDelta: (x, z) => { const n = world.parcel.naturalH(x, z), b = world.parcel.roadBed; return b ? n - b.apply(x, z, n).h : 0; }, roadGate: [world.access.gate.x, world.access.gate.z], drive: world.access.drive.map(p => [p[0], p[1]] as [number, number]), center: [world.camp.x, world.camp.z], ground: (x, z) => world.parcel.naturalH(x, z), site: { ...siteQ, rev: undefined, lot: !!world.parcel.lot } });
    useWorldStore.getState().setSiteQuery(siteQ);
    const starter = new StarterPreview(ws.scene, world);
    world.setBurnedFarms(burnedFarms(useGameStore.getState().game));
    // FL2: persistent world state (flood, cracks, roadside set, dark and boarded farms, fires): rebuilt only when the marks change
    const felt = new FeltWorld(ws.scene);
    felt.onFarms = looks => world.setFarmLooks(looks);
    world.feltFolk = () => felt.props.folk;
    const feltTier = (): 'low' | 'medium' | 'high' => (renderReq.quality ?? useWorldStore.getState().quality) as 'low' | 'medium' | 'high';
    const feltSync = (now: boolean): void => {
      felt.update(useGameStore.getState().game, world.feltHost(), feltTier(), now);
      world.setCropLook(felt.crop.dead, felt.crop.empty); world.stream.setDrop(felt.streamDrop);
    };
    let feltAcc = 9, hitOff = 0, hitBase = 0, hitHeld = false;
    const climOverlay: ClimateOverlay = { scorch: 0, snow: 0, freeze: 0 };
    let shellAcc = 6;
    let camInside = 0;   // (how much the camera stands under a protected dome: the frame's cold grade eases to a warm neutral by it; fx/DomeCameraGrade)
    const domeInterior = new DomeInteriorLook();   // (the ground under a climate-held dome keeps its normal season: fx/DomeInteriorLook)
    const terrainOv = new TerrainOverlay(ws.scene, world.groundAt);
    const showTerrain = () => {
      const g = useGameStore.getState().game, m = useWorldStore.getState().terrainMode, t = terrainOf(g);
      if (m === 'off' || !t) { terrainOv.set('off', null); useWorldStore.getState().setShadeReadout(null); useWorldStore.getState().setFireNote(null); return; }
      let sg = null;
      if (m === 'shade') {
        const { sc, own } = shadeSceneOf(g, world.groundAt, world.treeSpecs);
        sg = shadeGrid(sc, t.grid);
        useWorldStore.getState().setShadeReadout(shadeReadout(g, sc, own));
      } else useWorldStore.getState().setShadeReadout(null);
      const lanes = lanesOf(g);
      const fire = m === 'fire' ? fireMarks(g, world.fuelNear(g.structures)) : [];
      useWorldStore.getState().setFireNote(m === 'fire' ? fireOverlayNote(fire, g.structures.filter(isFinished).length) : null);
      const hz = m === 'hazard' ? { grid: hazardGrid(g.site), rings: g.structures.filter(st => !st.unplaced).map(st => ({ x: st.x, z: st.z, band: worstBand(structureRisks(g, st)) })) } : null;
      useWorldStore.getState().setFireNote(m === 'hazard' ? hazardOverlayNote(g) : m === 'fire' ? fireOverlayNote(fire, g.structures.filter(isFinished).length) : null);
      terrainOv.set(m, t, lanes, siteCandidates(t, { lot: g.site.home, camp: campOf(g) }, lanes), fire, sg, hz, m === 'lanes' ? crewWay(g) : null);
    };
    // the blueprint view: names, rings, gates, towers and tunnels (game/blueprint)
    const host = canvas.parentElement ?? document.body;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const blueprintOv = new BlueprintOverlay(ws.scene, ws.camera, host, world.groundAt);
    let bpTimer = 0;
    const showBlueprint = () => {
      const on = useWorldStore.getState().blueprint;
      if (!on) { blueprintOv.set(null); useWorldStore.getState().setBlueprintReadout(null); return; }
      const plan = blueprintPlan(useGameStore.getState().game);
      blueprintOv.set(plan); useWorldStore.getState().setBlueprintReadout(plan.readout);
    };
    const refreshBlueprint = () => { if (useWorldStore.getState().blueprint) { clearTimeout(bpTimer); bpTimer = window.setTimeout(showBlueprint, 250); } };
    setPhotoCapturer(() => { ws.renderFrame(); return encodePhoto(ws.renderer.domElement); });
    const unsub = [
      useWorldStore.subscribe(s => s.weakView, showWeak),
      useGameStore.subscribe(s => `${s.game.structures.length}|${s.game.forestry.cleared.length}|${s.game.forestry.jobs.length}|${s.game.perimeter.map(r => r.id + (r.finishedAt === null ? 'p' : 'f') + Math.round((r.brush ?? 0) * 4)).join()}`, () => { if (useWorldStore.getState().weakView) showWeak(); }),
      useWorldStore.subscribe(s => s.blueprint, showBlueprint),
      useGameStore.subscribe(s => `${s.game.structures.map(x => x.id + x.stage + x.kind).join()}|${s.game.perimeter.map(r => r.id + (r.finishedAt === null ? 'p' : 'f') + r.gates.length).join()}`, refreshBlueprint),
      // wildfire weather: measure the fuel around every building (what cleared ground there is decides what burns)
      useGameStore.subscribe(s => s.game.disaster.phase, ph => { const g = useGameStore.getState().game; if (g.disaster.kind === 'wildfire' && ph === 'warning' && !g.disaster.fuel) useGameStore.getState().setFuel(world.fuelNear(g.structures)); }),
      useGameStore.subscribe(s => s.game.land, () => { world.setOwnedLand(ownedRects(useGameStore.getState().game)); rebuildBoundary(); }),
      useWorldStore.subscribe(s => s.showBoundary, showBoundary),
      useWorldStore.subscribe(s => s.landFlash, f => { if (f) { boundary.flash(f.rect); } }),
      useWorldStore.subscribe(s => s.starterPreview, p => starter.set(p)),
      useGameStore.subscribe(s => s.tool, showBoundary),
      useWorldStore.subscribe(s => s.quality, applyLook),
      useWorldStore.subscribe(s => s.pixelCap, () => { ws.userPixelCap = pixelOf(); applyLook(); resize(); }),
      useWorldStore.subscribe(s => s.cameraMode, applyCameraMode),
      useGameStore.subscribe(s => s.game.structures, list => { world.syncStructures(placedOnly(list)); occluders.invalidate(); }),
      // a joiner's rig, modular home or cabin was put near the house by the sim: the world checks the spot against the terrain, once (sim/joinerHome.ts)
      useGameStore.subscribe(s => s.game.structures.some(x => x.joiner && !x.joiner.spotted), pending => {
        if (!pending) return;
        const gm = useGameStore.getState().game;
        const todo = gm.structures.filter(x => x.joiner && !x.joiner.spotted);
        const query: SiteQuery = {
          height: (x, z) => world.parcel.naturalH(x, z),
          owned: (x, z) => ownsAt(useGameStore.getState().game, x, z),
          water: (x, z) => world.parcel.isCreek(x, z) || world.stream.depthAt(x, z) > 0,
          blocked: (x, z) => world.onCamp(x, z, 0.4) || world.onAccess(x, z, 0.4) || world.onRoadBed(x, z),
        };
        const a = anchorOf(gm);
        const spots = world.siteImprovements(todo, query, a);
        // the world drew them at the sim's first guess: take those down so the next sync raises them where the terrain allows
        for (const st of todo) world.removeStructure(st.id);
        useGameStore.getState().respotJoiners(spots);
      }),
      useWorldStore.subscribe(s => s.tiltShift, on => ws.setTiltShift(on)),
      useGameStore.subscribe(s => s.game.site.improvements.drive, on => world.setDrive(on)),
      useGameStore.subscribe(s => s.game.roadBridge?.down ?? false, on => world.setBridgeDown(on)),
      useGameStore.subscribe(s => s.game.site.entrance ?? null, () => { world.replan(useGameStore.getState().game.site); world.previewEntrance(useGameStore.getState().game.site, null); }),
      useGameStore.subscribe(s => { const e = s.game.site.entrance2; return e ? `${e.x}|${e.due === null}` : ''; }, () => world.setSecondGate(useGameStore.getState().game.site)),
      onSidePreview(l => world.previewLine(l)),
      onEntrancePreview(z => world.previewEntrance(useGameStore.getState().game.site, z)),
      // a neighbor's farm burned (sim/neighborLife.ts): drawn charred once the family knows
      useGameStore.subscribe(s => burnedFarms(s.game).join(), () => world.setBurnedFarms(burnedFarms(useGameStore.getState().game))),
      useGameStore.subscribe(s => s.tool, k => {
        const w = useWorldStore.getState();
        const below = !!k && (k === 'fence:escape_tunnel' || k === 'fence:underground_passage' || (!k.startsWith('fence:') && !!KIT[k] && isUnderground(KIT[k])));
        if (below && !w.underground) autoUnder = true;
        tool.setKind(k); marker.setOn(k === 'fell'); fence.setKind(k?.startsWith('fence:') ? k.slice(6) as PerimeterKind : null);
        if (k === 'fence:escape_tunnel' || k === 'fence:underground_passage') w.setUnderground(true);
        if (!below && autoUnder) { autoUnder = false; w.setUnderground(false); }
      }),
      useWorldStore.subscribe(s => s.buildingView, v => world.setBuildingView(v)),
      useWorldStore.subscribe(s => s.underground, on => world.setUnderground(on)),
      useWorldStore.subscribe(s => s.domeSection, id => world.setDomeSection(id)),
      useWorldStore.subscribe(s => s.sightMode, m => sight.set(m)),
      // the terrain overlay (sim/terrain.ts): high ground, lanes, water, sun
      useWorldStore.subscribe(s => s.terrainMode, showTerrain),
      useWorldStore.subscribe(s => s.palette, () => { if (useWorldStore.getState().terrainMode !== 'off') showTerrain(); }),
      useGameStore.subscribe(s => s.game.structures.length + '|' + s.game.perimeter.length, () => { if (['lanes', 'fire', 'shade', 'hazard'].includes(useWorldStore.getState().terrainMode)) showTerrain(); }),
      // the compound changed: recompute the overlay
      useGameStore.subscribe(s => `${s.game.structures.map(x => x.id + x.stage).join()}|${s.game.perimeter.map(r => r.id + (r.finishedAt === null ? Math.round(r.done) : 'f')).join()}`, () => sight.refresh()),
    ];

    let lastVisual = '';
    let lastParticles = '-';
    let mushroom: MushroomCloud | null = null;
    const fireFront = new FireFront(); ws.scene.add(fireFront.group);
    let lastWetKey = -1;
    let last = performance.now();
    let raf = 0;
    /** QA hooks: frame counter, and an exact camera pose (eye → look) for interior shots. */
    // what a raid broke stays broken until it is mended (sim/raidDamage.ts)
    const damageView = new RaidDamageRenderer(ws.scene, world.groundAt, d => {
      if (d.kind === 'panel') {   // a hole in a dome's shell: the wall runs along the shell, at right angles to the radius
        const dome = domesOf(useGameStore.getState().game).find(x => x.id === d.structure);
        return dome ? Math.atan2(d.x - dome.x, d.z - dome.z) - Math.PI / 2 : 0;   // (its local x is the hole's thin side, so x points out along the radius and the hole lies in the shell)
      }
      const run = useGameStore.getState().game.perimeter.find(r => r.id === d.runId);
      if (!run) return 0;
      let best = 0, bd = Infinity;
      for (let i = 1; i < run.pts.length; i++) {
        const [ax, az] = run.pts[i - 1], [bx, bz] = run.pts[i], ex = bx - ax, ez = bz - az, u = Math.max(0, Math.min(1, ((d.x - ax) * ex + (d.z - az) * ez) / (ex * ex + ez * ez || 1))), dd = Math.hypot(ax + ex * u - d.x, az + ez * u - d.z);   // (the stretch it is ON, not the one whose middle is nearest: near a corner that was the next wall round, and the stumps stood across the line)
        if (dd < bd) { bd = dd; best = -Math.atan2(ez, ex); }
      }
      return best;
    });
    const glassHomes = (): GlassHome[] => useGameStore.getState().game.structures.filter(st => isFinished(st) && isHome(st.kind) && st.fixes?.some(f => f.part === 'glass' && f.done < f.hours) && KIT[st.kind]).map(st => ({ id: st.id, ...footprint(KIT[st.kind], st.x, st.z, st.rot, false) }));
    // the holes a cutscene cuts in a dome (its `gap` events name the shell run `dome:<structure>`): drawn while it plays
    const syncLiveDome = () => {
      const g = useGameStore.getState().game, open = liveBreach.open.filter(x => x.runId.startsWith('dome:'));
      if (!open.length) { damageView.setLive([]); return; }
      const domes = domesOf(g);
      damageView.setLive(open.flatMap(x => { const d = domes.find(q => q.id === x.runId.slice(5)); if (!d) return []; const p = shellPointAt(d, x.at); if (d.airlocks.some(a => Math.hypot(a.x - p.x, a.z - p.z) < 0.4)) return []; return [{ id: `live:${x.runId}:${x.at.toFixed(2)}`, kind: 'panel' as const, x: p.x, z: p.z, structure: d.id, day: 0, hours: 1, done: 0, supplied: true, bill: {} }]; }));
    };
    damageView.solid = (x, z, r) => world.walkBlocked(x, z, r) || [0, 1, 2, 3, 4, 5, 6, 7].some(i => world.walkBlocked(x + Math.cos(i * Math.PI / 4) * r * 0.6, z + Math.sin(i * Math.PI / 4) * r * 0.6, 0.02));
    const syncDamage = () => damageView.sync(useGameStore.getState().game.raidDamage, glassHomes());
    syncDamage();
    const portals = new DomePortals(ws.scene, world.groundAt);
    const syncPortals = () => { const g = useGameStore.getState().game; portals.sync(domesOf(g), g.perimeter); };
    syncPortals();
    // the marks a raid left on a dome's shell, fading with the days (sim/dome/scars.ts)
    const scars = new DomeScars(ws.scene, world.groundAt);
    const syncScars = () => { const g = useGameStore.getState().game; scars.sync(domesOf(g), g); };
    syncScars();
    const unsubScars = useGameStore.subscribe(s => `${(s.game.shellScars ?? []).length}|${Math.floor(s.game.clock.t)}|${s.game.structures.filter(st => st.kind.startsWith('dome_')).length}`, syncScars);
    const unsubPortals = useGameStore.subscribe(s => `${s.game.perimeter.length}|${s.game.perimeter.filter(r => r.finishedAt !== null).length}|${s.game.structures.filter(st => st.kind.startsWith('dome_')).map(st => `${st.id}${st.finishedAt}`).join()}`, syncPortals);
    const unsubDamage = useGameStore.subscribe(s => `${(s.game.raidDamage ?? []).filter(d => d.done < d.hours).map(d => d.id).join()}|${s.game.structures.filter(st => st.fixes?.some(f => f.part === 'glass' && f.done < f.hours)).map(st => st.id).join()}`, syncDamage);
    battle.props.dogLook = () => { const d = livingDogs(useGameStore.getState().game)[0]; return d ? { id: dogModelId(d.breed), breed: d.tone % 3 } : null; };
    battle.coverSource = () => world.lowCover;
    battle.walkSolid = (x, z) => world.walkBlocked(x, z, 0.04);
    battle.fireSource = () => {
      // rounds pass through the gap the invasion opened, and inside the house the crew is fighting in (its partitions are waist-high in the cutaway view)
      const g = useGameStore.getState().game, base = fireBoxesOf({ ...g, perimeter: [...liveBreach.apply(g.perimeter)] });
      const inv = battle.battle?.invasion, h = inv?.house, win = inv?.interior;
      if (!h || !win || battle.time < win.from || battle.time > win.to) return base;
      return base.filter(b => !(b.kind === 'building' && b.x0 <= h.x1 + 0.05 && b.x1 >= h.x0 - 0.05 && b.z0 <= h.z1 + 0.05 && b.z1 >= h.z0 - 0.05));
    };
    battle.extraCover = () => treeBoxes(world.treeSpecs, homeSpot(), 40).filter(b => b.y0 === undefined);
    battle.onEnd = () => { useBattleStore.getState().endBattle(); world.forceDoor(null); };
    battle.onDoor = (open, x, z) => world.forceDoor(open, x, z);
    battle.onGap = (runId, at, w) => liveBreach.add({ runId, at, w });
    battle.onKnock = q => world.knockGate(q);
    let battleSkip = useBattleStore.getState().skipReq, battleSync = 0;
    // the raid cutscene: plays a staged siege (sim/siege.ts), cutting between wall, house and raiders
    const homeSpot = () => {
      const g = useGameStore.getState().game;
      const h = g.structures.find(x => isFinished(x) && isHome(x.kind)) ?? g.structures.find(isFinished);
      return h ? { x: h.x, y: 0, z: h.z } : { x: world.camp.x, y: 0, z: world.camp.z };
    };
    let cutawayBefore: ReturnType<typeof useWorldStore.getState>['buildingView'] | null = null;
    // the movement router's static ground test: ONE function for as long as the compound stands as it is, so what the router has learned about it (its lattice of solid
    // cells and its graph of openings, sim/cutNav.ts) serves every scene of the cutscene and is thrown away the moment a structure or a wall run changes (or after a minute)
    let navSolidCache: { sig: string; at: number; fn: (x: number, z: number) => boolean } | null = null;
    const navSolid = () => {
      const g = useGameStore.getState().game;
      const sig = g.structures.filter(st => isFinished(st)).map(st => `${st.id}:${st.kind}:${st.x},${st.z},${st.rot}`).join('|') + '#' + g.perimeter.map(r => `${r.id}:${r.kind}:${r.finishedAt}:${r.done}:${JSON.stringify(r.pts)}${JSON.stringify(r.gates)}`).join('|');
      const now = performance.now();
      if (!navSolidCache || navSolidCache.sig !== sig || now - navSolidCache.at > 60000) navSolidCache = { sig, at: now, fn: (x: number, z: number) => world.walkBlocked(x, z, 0.04) };
      return navSolidCache.fn;
    };
    const cutObstacles = () => (raised = world.raisedFloors(), [...obstaclesOf(useGameStore.getState().game), ...treeBoxes(world.treeSpecs, homeSpot(), 70), ...yardCordBoxes(world.camp, YARD_CORDS), ...yardPoleBoxes(world.camp, YARD.poles, YARD_LIGHT_H), ...livedPostBoxes(world.lived.plan.props), ...carBoxes(world.parkedCars()), ...ranchGateBoxes(useGameStore.getState().game, DRIVE_W), ...world.roadBridgeBoxes(), ...yardPoleBoxes(world.camp, [{ x: YARD.line.x0, z: YARD.line.z }, { x: YARD.line.x1, z: YARD.line.z }], YARD.line.h + 0.02), ...(qa.noCover ? [] : coverBoxes(world.lowCover, homeSpot(), 70))]);
    const player = new CutscenePlayer({ battle, ground: world.roadTopAt, house: homeSpot, commit: () => useGameStore.getState().commitCutscene(), seed: useGameStore.getState().game.seed, domes: () => domesOf(useGameStore.getState().game).map(d => ({ x: d.x, z: d.z, r: d.r, tier: d.tier })), shells: () => shellsOf(domesOf(useGameStore.getState().game), detailTier()), roofTops: () => world.roofTops(), obstacles: cutObstacles, leaves: () => plankLeafBoxes(useGameStore.getState().game), near: nearLine(() => useGameStore.getState().game),
      // the invasion look (sim/breach.ts, sim/houseAssault.ts): how the wall comes down, and the fight inside the house; cinematic, the sim's result is kept
      prepare: b0 => {
        // 1. the invasion look (cinematic; the sim's result is kept); 2. the movement rule: every leg goes through a real opening (sim/cutNav.ts).
        // Any failure leaves the scene as the sim staged it: a cutscene must never take the game down.
        let b = b0;
        const solid = navSolid();
        try {
          if (b0.events.some(e => e.kind === 'breach')) {
            const g = useGameStore.getState().game, hs = homeSpot();
            const home = g.structures.find(x => isFinished(x) && isHome(x.kind) && KIT[x.kind]);
            const seed = g.seed * 131 + Math.round(b0.duration * 7);
            const carries = b0.events.some(e => e.kind === 'rocket' || e.kind === 'throw');
            const dir = new LineDirector(seed); dir.house = houseSeen(g);   // (one picker for the break and the house: no line twice, and none the earlier scenes of this cutscene said)
            for (const other of useGameStore.getState().cutscene?.battles ?? []) if (other !== b0) dir.noteAll(other);
            b = decorateBreach(b0, g.perimeter, hs, seed, carries, dir);
            const nameOf = (id: string) => { const pid = b0.units.find(u => u.id === id)?.personId; const p = pid ? g.people.find(q => q.id === pid) : undefined; return (p as { first?: string } | undefined)?.first; };
            if (home) b = planHouseAssault(b, { box: footprint(KIT[home.kind], home.x, home.z, home.rot, false), blocked: solid, seed, dir, nameOf, childIds: new Set(g.people.filter(p => p.kid && p.age < 15).map(p => p.id)) });
          }
          // the human moments the sim marks (a reload, a man frozen with fear, a flare, a friend dragged in) get a voice where the sim wrote none
          const g2 = useGameStore.getState().game, d2 = new LineDirector(g2.seed * 977 + Math.round(b0.duration * 5)); d2.house = houseSeen(g2);
          for (const other of useGameStore.getState().cutscene?.battles ?? []) if (other !== b0) d2.noteAll(other);
          b = voiceMoments(b, d2, id => { const pid = b0.units.find(u => u.id === id)?.personId; const p = pid ? g2.people.find(q => q.id === pid) : undefined; return (p as { first?: string } | undefined)?.first; });
        } catch (err) { console.warn('cutscene staging failed; playing the plain scene', err); b = b0; }
        return routeScene(deadSilent(b), solid, undefined, stepSegments(useGameStore.getState().game.perimeter), gatePortals(useGameStore.getState().game.perimeter)).battle;
      },
      gates: { begin: () => world.beginGateRig(), end: () => world.endGateRig(), set: (c, l) => world.setGateClosed(c, l), stage: () => world.gateStage() },
      cutaway: on => { const ws2 = useWorldStore.getState(); if (on) { cutawayBefore ??= ws2.buildingView; ws2.setBuildingView('cutaway'); } else if (cutawayBefore) { ws2.setBuildingView(cutawayBefore); cutawayBefore = null; } } });
    // the questioning of a prisoner (sim/questioningScene.ts): the Hud asks, the world stages it in the yard or by the barn
    const qcam = new QuestionCam({ battle, ground: world.groundAt, house: homeSpot, obstacles: cutObstacles, seed: useGameStore.getState().game.seed });
    let qSaved: { fov: number; near: number } | null = null, qViewSet = false;
    const stageQuestioning = (r: NonNullable<ReturnType<typeof useQuestionStore.getState>['pending']>): boolean => {
      const g = useGameStore.getState().game, hs = homeSpot();
      const barn = g.structures.find(st => isFinished(st) && /barn/.test(st.kind) && !/sheep/.test(st.kind)) ?? g.structures.find(st => isFinished(st) && /barn/.test(st.kind));
      const around = barn ? { x: barn.x, z: barn.z } : world.camp;
      const boxes = cutObstacles();
      const spot = questionSpot(around, hs, boxes, (x, z) => world.walkBlocked(x, z, 0.06), world.groundAt);
      if (!spot) return false;
      const adults = g.people.filter(p => !p.kid && g.personState.find(q => q.id === p.id)?.needs.died == null).slice(0, 2);
      if (!adults.length) return false;
      const night = ws.nightFactor > 0.45;
      const b = questioningBattle({ prisoner: { id: r.id, name: r.name }, questioners: adults.map(p => ({ personId: p.id })), spot, night, question: r.question, approach: r.approach, result: r.result, seed: r.seed });
      if (!qSaved) qSaved = { fov: ws.camera.fov, near: ws.camera.near };
      cam.enabled = false;
      qcam.begin(b);
      return true;
    };
    const nameLayer = new NameLabelLayer();
    let nameCache: { battle: unknown; people: unknown; map: Map<string, string> } = { battle: null, people: null, map: new Map() };
    let cineSaved: { fov: number; near: number } | null = null;
    /** Where the player's own camera stood before the raid prompt, and the glide back to it once the cutscene is over (yaw eased by hand: the glide has none). */
    let camBefore: { x: number; y: number; z: number; radius: number; pitch: number; yaw: number } | null = null, camBack = false;
    let prevPhase: string | null = null;
    let promptGoal: Orbit | null = null;
    let promptAt = -1, promptT = 0, skipScene = useCutsceneView.getState().skipScene, skipAll = useCutsceneView.getState().skipAll;
    let battleView: { x: number; z: number; radius: number; pitch: number } | null = null;
    const oasis = new OasisState();
    const qa: { /** QA: force the dust-storm strength 0-1. */ dust?: number; noCover?: boolean; /** QA: run the frame (sim, camera, effects) without drawing it, to skip ahead cheaply. */ skipDraw?: boolean; frames: number; frameMs: number; lowrender?: boolean; weather?: boolean; /** QA: force a severe-weather look (ice glaze, blizzard, heat) as sim/weatherThreats would draw it. */ threat?: ThreatLook; /** QA: force a ruined outside world at full strength (fallout | scorched | iceage | dust); the domes stay green. */ ruin?: RuinKind | null; renderNow?: () => Promise<void>; renderFull?: (q?: QaQuality) => Promise<void>; pose: null | { x: number; y: number; z: number; lx: number; ly: number; lz: number; fov?: number } } = { frames: 0, frameMs: 0, pose: null };
    // window.__cb.qa.season(): the DRAWN season read back (scripts/seasonQa.mjs fails a frame whose season is not the requested one)
    Object.assign(qa, { season: () => ({ doy: seasonState.doy, visual: seasonState.visual, snow: seasonState.params.snow, cold: seasonState.params.cold, fall: seasonState.params.fall, dry: seasonState.params.dry }) });
    // window.__cb.qa.programs(): every live shader program (name, cache key head, vertex/fragment size) and the scene materials that drew with it (type, custom key, count); scripts/programProbe.mjs groups it by family
    Object.assign(qa, { programs: () => {
      const r = ws.renderer as unknown as { info: { programs?: Array<{ name: string; cacheKey: string }> }; properties: { get: (o: unknown) => { currentProgram?: { cacheKey: string } } } };
      const users = new Map<string, Array<{ type: string; key: string; name: string }>>(), seen = new Set<unknown>();
      ws.scene.traverse((o: THREE.Object3D) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          if (seen.has(mat)) continue; seen.add(mat);
          const cp = r.properties.get(mat).currentProgram; if (!cp) continue;
          const arr = users.get(cp.cacheKey) ?? []; arr.push({ type: mat.type, key: mat.customProgramCacheKey?.() ?? '', name: mat.name }); users.set(cp.cacheKey, arr);
        }
      });
      return (r.info.programs ?? []).map(p => ({ name: p.name, cacheKey: p.cacheKey.length, keyHead: p.cacheKey, users: users.get(p.cacheKey) ?? [] }));
    } });
    // window.__cb.qa.renderNow(): draw one frame (a promise); renderFull('high'|'medium'): one slow full-quality, full-resolution shot
    Object.assign(qa, { integrity: integrityLog, /** QA: objects whose projected box overlaps the lens region under the live camera (name, kind, distance, area). */ lensScan: (o?: LensScanOpts) => lensScan(ws.scene, ws.camera, o) });   // window.__cb.qa.integrity: the bounded visual-integrity log (docs/VISUAL_QA.md)
    // window.__cb.qa.hideHud(true): hide EVERY overlay (top and bottom bars, chips, toasts) and leave only the canvas; store.hudHidden folds the side panels only
    if (lowRender.on) Object.assign(qa, { hideHud: (on = true) => {
      let st = document.getElementById('qa-hide-hud') as HTMLStyleElement | null;
      if (!st) { st = document.createElement('style'); st.id = 'qa-hide-hud'; st.textContent = 'body.qa-nohud *{visibility:hidden !important}body.qa-nohud canvas{visibility:visible !important}'; document.head.appendChild(st); }
      document.body.classList.toggle('qa-nohud', on);
    } });
    if (lowRender.on) Object.assign(qa, { lowrender: true, renderNow: () => renderReq.request(), renderFull: (q: QaQuality = 'high') => renderReq.request(q) });
    // input recency, for the paused-clock throttle (any pointer, wheel or key counts)
    let manualHinted = false;
    let lastInput = performance.now();
    const bumpInput = () => { lastInput = performance.now(); };
    for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown']) window.addEventListener(ev, bumpInput, { passive: true });
    // battery: unplugging drops the default cap to 30, plugging in restores the device default (never over a cap the player chose; no getBattery = mains)
    let batteryCleanup = () => {};
    void watchBattery(on => { if (frameCapIsManual()) return; const target = autoStartFpsCap(on); if (useWorldStore.getState().frameCap !== target) useWorldStore.setState({ frameCap: target }); }).then(c => { batteryCleanup = c; });
    const budget = new FrameBudget(), loopStart = performance.now();
    let statFrames = 0, statSince = performance.now(), statCalls = 0, statTris = 0;
    ws.renderer.info.autoReset = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      setFigureCamera(ws.camera.position.x, ws.camera.position.y, ws.camera.position.z);      // (each figure layer picks its people's level of detail from this)
      // frame-rate cap (60 by default): a 120 Hz display would otherwise do the whole frame twice as often
      // laptop-safe throttles: a visible but unfocused window draws at BLURRED_FPS; a paused clock (no camera input) at most PAUSED_FPS
      const wsNow = useWorldStore.getState(), gsNow = useGameStore.getState();
      const eff = lowRender.on ? { fps: wsNow.frameCap as number, throttled: false } : effectiveCap({
        cap: wsNow.frameCap, focused: typeof document.hasFocus !== 'function' || document.hasFocus(), clockPaused: gsNow.game.clock.speed === 0,
        idleMs: now - lastInput, automated: !!navigator.webdriver,
        cinematic: player.active || qcam.active || !!gsNow.cutscene || wsNow.cameraMode !== 'diorama' || gsNow.game.disaster.phase !== 'peace' });
      const capFps = eff.fps;
      const gap = capGapMs(capFps);
      if (!lowRender.on && gap > 0 && now - last < gap) return;
      const t0 = performance.now();
      const dt = frameDt(now, last);
      // a slow machine steps down by itself (never up) after 3 s over 40 ms a frame, with a notice the player can dismiss
      if (now - loopStart < 6000) budget.reset();   // (the first seconds carry the first-draw hitches)
      else if (!lowRender.on && !document.hidden && (eff.throttled ? (budget.reset(), false) : budget.push(dt * 1000, slowMsForCap(capFps)))) {
        const q = useWorldStore.getState().quality, lower = lowerTier(q);
        if (lower && useWorldStore.getState().qualityManual) {
          // the player chose this tier: never change it behind their back, only suggest
          if (!manualHinted) { manualHinted = true; useWorldStore.getState().setPerfNotice(`This is running slowly on ${q.toUpperCase()}. If it stutters, try ${lower.toUpperCase()} in the Graphics control (View, bottom left). It stays as you set it.`); }
          budget.reset();
        } else if (lower) {
          useWorldStore.getState().setQuality(lower);
          useWorldStore.getState().setPerfNotice(`Graphics switched to ${lower.toUpperCase()}: the game was running slowly on ${q.toUpperCase()}. Change it in the Graphics control (View, bottom left); it will not switch back up by itself.`);
          budget.reset();
        }
      }
      last = now;
      // the sim advances in real time at its speed; the view clock follows it (outside photo mode)
      // the clock stands still while the new-game screen is up
      if (!useGameStore.getState().setupOpen) useGameStore.getState().tick(dt);
      const game = useGameStore.getState().game;
      // the hit: one glide to a closer, readable frame on the house (per kind); the player's drag or wheel cancels it, nothing re-frames afterwards
      if (impactBegins(prevPhase, game.disaster.phase) && cam.enabled && !useGameStore.getState().cutscene) {
        const f = impactFrame(game.disaster.kind, game.structures, world.camp);
        cam.glideTo(f.x, f.z, Math.min(f.radius, cam.radius), f.pitch, lowRender.on ? 0 : 1.6);   // (never farther out than the player already is)
      }
      prevPhase = game.disaster.phase;
      // the raid cutscene: start / stop the player, and read the clock off its timeline while it plays
      const cs = useGameStore.getState().cutscene;
      // the raid takes the camera (the prompt settles it low in the yard, the scenes fly it): remember where it was, and put it back afterwards
      if (cs && !camBefore) { camBefore = { x: cam.target.x, y: cam.target.y, z: cam.target.z, radius: cam.radius, pitch: cam.pitch, yaw: cam.yaw }; camBack = false; }
      else if ((!cs || cs.phase === 'aftermath') && camBefore && !camBack) { const af = aftermathFrame(camBefore, game.structures, world.camp); cam.glideTo(af.x, af.z, af.radius, af.pitch, 1.4); camBack = true; }
      if (camBack && camBefore) {
        let dy = camBefore.yaw - cam.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        cam.yaw += dy * Math.min(1, dt * 3);
        cam.target.y += (camBefore.y - cam.target.y) * Math.min(1, dt * 3);
        if (!cam.gliding && Math.abs(dy) < 0.01) { camBefore = null; camBack = false; }
      }
      if (cs?.phase === 'playing' && !player.active) {
        cineSaved = { fov: ws.camera.fov, near: ws.camera.near };
        cam.enabled = false;
        if (battle.battle?.waiting) { useBattleStore.getState().endBattle(); battle.stop(); }   // (the crew at the road goes before the first shot is picked: it was framed where the scene's own men are not)
        player.start(cs);
      } else if (cs?.phase !== 'playing' && player.active) {
        player.stop();
        cam.enabled = useWorldStore.getState().cameraMode === 'diorama';
        if (cineSaved) { ws.camera.fov = cineSaved.fov; ws.camera.near = cineSaved.near; ws.camera.updateProjectionMatrix(); }
      }
      world.powered = game.utilities.lit.length > 0 || (game.utilities.grid && game.disaster.tracks.grid > 0.5);
      world.litTowers = new Set(litTowerIds(game));
      const cv = useCutsceneView.getState();
      if (cv.skipScene !== skipScene) { skipScene = cv.skipScene; player.skipScene(); }
      if (cv.skipAll !== skipAll) { skipAll = cv.skipAll; player.skipAll(); }
      // a cutscene must never take the game down: a failure in a frame skips to the aftermath (the staged result is committed as if it were skipped)
      let cine: ReturnType<typeof player.update> | null = null;
      try { cine = player.active ? player.update(dt) : null; } catch (err) {
        console.error('cutscene failed; skipping to the aftermath', err);
        try { player.skipAll(); } catch { try { useGameStore.getState().commitCutscene(); } catch { /* nothing more to do */ } }
      }
      // the questioning: start a requested one (never over a raid's cutscene), film it, and hand the camera back when it ends
      {
        const qp = useQuestionStore.getState().pending;
        if (qp) { useQuestionStore.getState().take(); if (!player.active && !cs) { try { stageQuestioning(qp); } catch (err) { console.warn('questioning scene failed; the Hud conversation stands', err); qcam.end(); } } }
        if (qcam.active && (player.active || !qcam.playingMine())) {
          qcam.end(); if (qViewSet) { ws.camera.clearViewOffset(); ws.camera.updateProjectionMatrix(); qViewSet = false; } if (!player.active) { cam.enabled = useWorldStore.getState().cameraMode === 'diorama'; if (qSaved) { ws.camera.fov = qSaved.fov; ws.camera.near = qSaved.near; ws.camera.updateProjectionMatrix(); } } qSaved = null;
        }
        if (!cine && qcam.active) { try { cine = qcam.update(dt); } catch (err) { console.warn('questioning camera failed', err); useBattleStore.getState().endBattle(); qcam.end(); } }
      }
      if (!useWorldStore.getState().photo) {
        const t = player.active && cs?.t0 != null ? cs.t0 + player.clockGame / 86400 : game.clock.t;
        const cal = calendarOf(game.clock, t);
        useWorldStore.getState().syncClock(hourOf(t), cal.doy, t);
      }
      // the prompt: the camera settles low in the yard, looking down the drive; you can still orbit
      if (cs?.phase === 'prompt') {
        if (promptAt < 0) {
          promptAt = now; promptT = 0; promptGoal = null;
          // the crew the line speaks of stands at the road while the player reads and chooses (sim/promptScene.ts), and the camera settles on it
          try {
            const e = game.gate.pending, w = e && !useBattleStore.getState().battle ? promptScene(game, e, cs.hour) : null;
            if (w) {
              const m = w.units[0], boxes = [...cutObstacles(), ...treeBoxes(world.treeSpecs, m, 25)];
              battle.holdNext = true; useBattleStore.getState().playBattle(w);
              promptGoal = promptOrbit(w, boxes, world.roadTopAt, ws.camera.fov);
              setViewPeel({ targets: w.units.map(u => ({ x: u.x, y: world.roadTopAt(u.x, u.z) + 0.17, z: u.z })) });
            }
          } catch (err) { console.warn('the picture behind the gate card failed; the card stands', err); }
        }
        promptT += dt;   // (the eased time, not the wall clock: a slow machine draws few frames and stopped halfway there)
        if (promptT < 2.6) {
          const h = homeSpot(), k = Math.min(1, dt * 2), v = promptGoal ?? { x: h.x, z: h.z + 7, radius: 6.5, pitch: 0.16, yaw: Math.PI };
          cam.target.x += (v.x - cam.target.x) * k; cam.target.z += (v.z - cam.target.z) * k;
          cam.target.y += (world.groundAt(cam.target.x, cam.target.z) + 0.15 - cam.target.y) * k;
          cam.radius += (v.radius - cam.radius) * k; cam.pitch += (v.pitch - cam.pitch) * k;
          let dy = v.yaw - cam.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); cam.yaw += dy * k;
        }
      } else if (promptAt >= 0) {
        promptAt = -1; promptGoal = null;
        if (useBattleStore.getState().battle?.waiting) { useBattleStore.getState().endBattle(); setViewPeel(null); }
      }
      world.setSensors(game.stock.ground_sensor ?? 0);
      world.syncProgress(game.structures, siteHandsOf(game));
      world.syncFood(game);
      world.syncBunker(game, now / 1000, hourOf(game.clock.t));
      world.syncTents(game);
      world.syncForestry(game.forestry);
      world.simTime = game.clock.t;
      syncLiveDome();
      world.syncPerimeter(withDamageGaps(liveBreach.apply(game.perimeter), game.raidDamage), game.clock.t, { lit: fenceLive(game) && !blackoutNow(game), sensors: (game.stock.ground_sensor ?? 0) > 0, gateKit: { sally: hasSallyGate(game), intercom: hasIntercom(game), motor: hasGateMotor(game), signs: responseActive(game) }, moats: Object.fromEntries(moatStates(game).map(m => [m.run.id, { level: m.level, frozen: m.frozen }])) });
      const svKey = `${game.structures.filter(x => x.stage >= 5).length}|${game.perimeter.filter(r => r.finishedAt !== null).length}|${game.utilities.fittings.filter(f => f.finishedAt !== null).length}|${goodsKey(houseGoods(game))}|${game.fair?.ribbons.length ?? 0}`;
      if (svKey !== servicesKey) { servicesKey = svKey; world.syncServices(game); }
      const lkKey = game.structures.map(x => { const ag = x.stage >= 5 ? ageTier(game, x) : 0; return x.finish || x.furnish || ag ? x.id + looksKey({ ...x, age: ag }) + (x.stage >= 5 ? '!' : '') : ''; }).join('|');
      if (lkKey !== looksSeen) { looksSeen = lkKey; world.syncLooks(game); }
      sight.update(6);
      const speedK = game.clock.speed === 0 ? 0 : 60 / SECONDS_PER_DAY[game.clock.speed];
      world.dogs.hideFirst = battle.props.dogUp;
      world.updatePeople(dt, game, hourOf(game.clock.t), speedK);
      world.updateWildlife(dt, game, speedK);
      world.updateLivestock(dt, game, hourOf(game.clock.t), speedK);
      world.updateFleet(dt, game, speedK);
      world.updateDeliveries(dt, game, speedK);
      world.endContact();   // (after the truck has moved: its ground shade trailed it by a frame, a truck length at a low frame rate)
      world.updateRoadLife(dt, game, speedK);
      const speed = game.clock.speed;
      const { timeOfDay: t, dayOfYear, totalDays, seasonMode, weatherMode: weatherPick } = useWorldStore.getState();
      // a severe-weather day (sim/weatherThreats) takes over the random 'auto' look: ice glaze, a blizzard's wind, a heat wave's shimmer
      const threat = qa.threat ?? (weatherPick === 'auto' ? threatLook(useGameStore.getState().game.weather, useGameStore.getState().game.clock.t) : NO_THREAT);
      const weatherMode = threat.k > 0 ? threat.mode : weatherPick;
      const ruinRaw = collapseLook(game);
      const ruin = ruinOf(game.disaster.kind, ruinRaw, qa.ruin ?? null);
      const lookRaw = applyRuinSky(ruinRaw, ruin);
      const front = fireFront.pose(game), burntOver = game.disaster.kind === 'wildfire' && !qa.ruin ? front.over : 1;   // (a wildfire: the land is black behind its line and alive ahead of it)
      { const ru = ruinUniforms(qa.ruin ? ruin : scorchBehind(ruin, front)); writeRuinUniforms(ru.tree, ru.ground, ru.snowKill); }   // (once a frame: the night sky, the ground's climate bend and the weather-adjusted look below all read it)
      ws.setNightSky(moonPhase(dayOfYear + t / 24), (d0 => d0 + (1 - d0) * lookRaw.blackout)(skyDarkness(world.climate, false)));
      writeDomeDaylight(1 - ws.nightFactor);   // (the dome's warm self-light and lawn glow are daylight only)
      Object.assign(world.air, { hour: t, wind: weather.outputs.wind, daylight: 1 - ws.nightFactor * 0.85, dim: Math.max(0, Math.min(1, lookRaw.dim)), ash: Math.max(0, Math.min(1, Math.max(lookRaw.ash, lookRaw.scorch, (1 - lookRaw.dim) * 1.5, lookRaw.smoke * 0.5, lookRaw.fireGlow * 0.7))), viewportH: canvas.clientHeight || 800 });
      // the slow climate kinds bend the ground (scorched lawns, a lying snow pack, frozen still water) and the dome glass (frost, bleach)
      climOverlay.scorch = lookRaw.scorch; climOverlay.snow = lookRaw.snowCover; climOverlay.freeze = lookRaw.freeze; climOverlay.dead = ruinOverlay(ruin).dead * burntOver;
      world.tick(dt, dayOfYear, totalDays, seasonMode, climOverlay, waterLockOf(lookRaw.freeze));
      // (every sixth frame: cheap, and a paused or lowrender QA clock, whose dt is tiny, still reaches it)
      if (++shellAcc >= 6) {
        shellAcc = 0;
        const d0 = domeOf(game), st0 = d0 ? stateOf(game, d0) : null;
        setShellClimate(st0 ? shellFrostOf(st0.outF, st0.indoorF) : 0, st0 ? shellBleachOf(lookRaw.scorch, st0.outF) : 0, ruin ? ruin.amt : 0);
        domeInterior.update(game, world.groundAt);
      }
      const sp = world.seasons.params;
      // Season grade, particles and damp ground follow the drawn (eased) visual season
      const vis: VisualSeason = seasonState.visual;
      if (vis !== lastVisual) { lastVisual = vis; ws.setSeasonGrade(vis); }
      const pKey = vis === 'fall' && sp.fall > 0.45 && sp.bare < 0.9 && seasonState.climate.blaze >= 0.5 ? 'fall'
        : vis === 'spring' && sp.bloom > 0.3 ? 'spring' : '';
      if (pKey !== lastParticles) { lastParticles = pKey; ws.setSeasonalParticles(pKey); }
      const wetKey = Math.round((Math.max(SEASON_WETNESS[vis], world.atmos.mud * 0.55) * (1 - sp.snow) + sp.wet * 0.45) * 50);
      if (wetKey !== lastWetKey) { lastWetKey = wetKey; ws.setWetness(wetKey / 50); }
      // Weather → sky / light / fog (next frame), wet + snowy surfaces.
      const wxSeason = vis === 'winter' && seasonState.weatherSnow <= 0 ? 'fall' : vis;
      // the sim's fog at the view's day and hour (or the look Settings forces): the bank's top, the cloud base, the drizzle
      const gsF = useGameStore.getState().game;
      // (?lowrender draws no weather unless the QA script opts in with `__cb.qa.weather = true`: the sky, the fog and the weather layer then run as at Medium, for the frames lifted with renderFull)
      const wxOn = lowRender.on ? !!qa.weather : ws.quality !== 'low';
      if (lowRender.on) weather.setQuality(qa.weather ? 'medium' : 'low');
      if (!wxOn || weatherMode === 'off') valley.update(dt, NO_FOG_TARGET);
      else {
        if (!fogPlace || now / 1000 - fogPlaceAt > 1.5) {
          fogPlaceAt = now / 1000; fogPlace = fogPlaceOf(gsF);
          const c = campOf(gsF); fogCampY = world.groundAt(c[0], c[1]);
        }
        const fn = fogForView(gsF, dayOfYear, t, weatherMode);
        valley.update(dt, fogTarget(fn, { campY: fogCampY, floorY: fogCampY - fogPlace.campAboveFloorM / 6 }));
      }
      const vc = valley.cur;
      const gs = useGameStore.getState().game, wo = weather.outputs;
      // dry country in a windy rainless spell lifts dust; a hot dry midday shimmers in a haze (weather/dustStorm.ts: from the weather already running)
      const dustIn = dustStorm({ region: seasonState.climate.id, season: vis, wind: wo.wind, rain: wo.rain, storm: wo.storm, snow: wo.snow, cloud: wo.cloud, hour: t });
      if (qa.dust !== undefined) dustIn.dust = qa.dust;
      dustIn.heat = Math.max(dustIn.heat, threat.heat);   // (a sim heat wave: the pale hot haze and warm cast too)
      // runaway heat: the existing midday heat haze (a pale low band in the sky and a warm cast) rides the heat anomaly, strongest mid-afternoon
      // (a true shimmer needs a refraction pass; that is cut: no new pass)
      if (lookRaw.scorch > 0) dustIn.heat = Math.max(dustIn.heat, shimmerOf(lookRaw.scorch, t));
      const look = applyDust(withWeather(gs === game ? lookRaw : applyRuinSky(collapseLook(gs), ruin), { rain: wo.rain, snow: wo.snow, season: vis }), weatherMode === 'off' ? { dust: 0, heat: 0 } : dustIn);
      const wx = weather.update({
        dt, speed: speed === 0 ? 1 : 60 / SECONDS_PER_DAY[speed], season: wxSeason, hour: t,
        mode: weatherMode, eventWetness: ws.eventWetness, night: ws.nightFactor,
        camera: ws.camera, focus: cam.target, sheltered: shelterUnderDome(domesOf(gs).map(d => ({ x: d.x, z: d.z, r: d.r, k: 1 - breachOf(d.health) })), ws.camera.position, world.groundAt(ws.camera.position.x, ws.camera.position.z)),
        snowBase: sp.snow, snowAllow: seasonState.weatherSnow, region: seasonState.climate.id,
        valleyBank: vc.bankDensity > 1e-4 ? { y: vc.bankTopY, amount: Math.min(1, vc.bankDensity * 2.5) } : null,
        mist: valley.nearMist(ws.camera.position.y),
        ground: world.groundAt,
        ash: weatherMode === 'off' ? 0 : look.ash, ashColor: look.ashColor, ashCover: weatherMode === 'off' ? 0 : look.ashCover,
        glaze: threat.glaze, windFloor: threat.wind, heat: Math.max(threat.heat, dustIn.heat),
      });
      valley.applyTo(wx, weatherMode === 'auto', weatherMode === 'fog' || (threat.wind > 0.6 && weatherMode === 'snow'));
      ws.setHeightFog(valley.params((renderReq.quality ?? ws.quality) === 'high' ? 0.8 : 0.4));
      // nuclear war: the flash, a mushroom cloud on the northern skyline, a sickly hazed sky, grey dust falling
      if (gs.disaster.kind === 'nuclear' && gs.clock.t >= gs.disaster.hitAt && gs.disaster.variant !== 'exchange') {
        if (!mushroom) { // within the far plane, sized to the angle it would fill: ≈ 6° for the missile fields 100+ km off, ≈ 20° for the base
          mushroom = new MushroomCloud(PARCEL_SIZE * 0.3, -2250, gs.disaster.variant === 'nearby' ? 220 : 70); ws.scene.add(mushroom.group); }
        mushroom.update((gs.clock.t - gs.disaster.hitAt) * 24);
      } else if (mushroom) { ws.scene.remove(mushroom.group); mushroom.dispose(); mushroom = null; }
      // a wildfire: the front on the hills toward the sky's fire glow, day and night (view layer, fx/FireFront.ts)
      const burnLevel = front.level;
      if (gs.disaster.kind === 'wildfire' && !qa.ruin) fireFront.update(gs.seed, look.az.fire, world.camp.x, world.camp.z, front, now / 1000, world.groundAt, ws.nightFactor, ruin ? ruin.amt : 0);
      else { fireFront.group.visible = false; writeFireMask(null); }
      // the collapse's look (sim/collapseLook.ts): ash and smoke thicken the sky, the sun dims, the grade takes a cast
      if (weatherMode !== 'off') {
        wx.cloud = Math.max(wx.cloud, look.cloud);
        wx.fog = Math.max(wx.fog, look.fog);
        wx.haze = Math.max(wx.haze ?? 0.4, look.haze);
        wx.snow = Math.max(wx.snow, 0.5 * look.ash);
      }
      camInside = easeInside(camInside, shelterUnderDome(domesOf(gs).map(d => ({ x: d.x, z: d.z, r: d.r, k: domeInterior.protectionOf(d.id) })), ws.camera.position, world.groundAt(ws.camera.position.x, ws.camera.position.z)), dt);
      const inLook = warmInside({ cast: look.cast, sat: look.sat, contrast: look.contrast, dim: look.dim, amt: look.skyAmt }, camInside);
      // a ruined world outside: the dome keeps the frame's grade warm, but the sky seen through the glass keeps its ruined tint (the lawn is not re-graded)
      if (ruin) inLook.amt += (look.skyAmt - inLook.amt) * 0.9 * ruin.amt;
      ws.setCollapseLook({ dim: inLook.dim, tint: look.skyTint, amt: inLook.amt, night: look.skyNight, cast: inLook.cast, sat: inLook.sat, contrast: inLook.contrast, sunScale: look.sunScale, sunLower: look.sunLower, wash: look.scorch, townGlow: look.townGlow, flicker: look.flicker, fireGlow: look.fireGlow, burn: burnLevel, smoke: look.smoke, nightLift: look.nightLift, nightGlow: look.nightGlow,
        fog: look.fog, haze: look.haze, townLights: look.townLights, traffic: look.traffic, convoy: look.convoy, flashes: look.flashes, aurora: look.aurora, comet: look.comet, az: look.az });
      ws.cutsceneLift = player.active || qcam.active ? 1 : cs?.phase === 'prompt' ? 0.55 : 0;   // (the Watch prompt at night: the yard and the fence read, half the scene lift, so the night stays night)
      ws.setWeather(wx, Math.max(weather.flash, look.flash, 0.6 * (getHitLive()?.flash ?? 0)), weather.skyLightning);
      // lamps on inside from dusk (which windows, and how, is the atmosphere's: who's up, power, blackout curtains)
      setWindowGlow(Math.max(0, Math.min(1, (ws.nightFactor - 0.25) / 0.4)), now / 1000, world.atmos.warmth, world.atmos.hearthFire, ws.farGlow);
      world.updateAtmosphere({
        dt, time: now / 1000, hour: t, night: ws.nightFactor, daylight: 1 - ws.nightFactor * 0.85, wind: wx.wind, rain: wx.rain, cloud: wx.cloud,
        snow: Math.max(sp.snow, wx.snowCover * seasonState.weatherSnow) * (wx.rain > 0.3 ? 0.4 : 1), viewportH: canvas.clientHeight || 800, battle: battle.playing && !battle.battle?.waiting, fov: ws.camera.fov,
      }, gs, seasonState.doy);
      // FL2: the persistent marks (about once a second; at once when a QA shot asks for a full-quality frame)
      feltAcc += dt;
      if (feltAcc >= 1 || renderReq.quality) { feltAcc = 0; feltSync(!!renderReq.quality || qa.skipDraw === true); }
      felt.frame(dt, ws.nightFactor);
      if (tour.active) {
        const f = tour.update(dt);
        // walking indoors: a near plane short enough that walls and furniture never clip
        const near = useWorldStore.getState().cameraMode === 'walk' ? 0.02 : 0.05;
        if (ws.camera.near !== near) { ws.camera.near = near; ws.camera.updateProjectionMatrix(); }
        ws.setShadowFocus(f.x, f.z, 30);
      } else if (cine) {
        // the questioning with a right-hand drawer open (the player is reading the conversation): the picture is shifted left so the people stand in the free part of the screen, not under the panel
        { const W = canvas.clientWidth || 1280, H = canvas.clientHeight || 800, shift = qcam.active && useDrawerStore.getState().open && W >= 900 ? 0.15 : 0;
          if (shift) { ws.camera.setViewOffset(W, H, shift * W, 0, W, H); qViewSet = true; } else if (qViewSet) { ws.camera.clearViewOffset(); qViewSet = false; } }
        ws.camera.position.set(cine.eye.x, cine.eye.y, cine.eye.z);
        ws.camera.lookAt(cine.look.x, cine.look.y, cine.look.z);
        ws.camera.near = 0.02; ws.camera.fov = cine.fov;
        ws.camera.updateProjectionMatrix();
        ws.setShadowFocus(cine.eye.x, cine.eye.z, 16);
      } else if (qa.pose) {
        const p = qa.pose;
        ws.camera.position.set(p.x, p.y, p.z);
        ws.camera.lookAt(p.lx, p.ly, p.lz);
        ws.camera.near = 0.02;
        ws.camera.fov = p.fov ?? 64;
        ws.camera.updateProjectionMatrix();
        ws.setShadowFocus(p.x, p.z, 6);
      } else {
        cam.step(dt, shiftDown);
        if (northT > 0) {
          const d = northUpYaw(useGameStore.getState().game.site) - cam.yaw, dy = Math.atan2(Math.sin(d), Math.cos(d)), k = Math.min(0.1, dt);
          cam.yaw += dy * Math.min(1, k * 7); northT = Math.abs(dy) < 0.003 ? 0 : northT - k;
        }
        cam.stepGlide(dt);
        // the hit moment's camera nudge (FL1 beats carry a bearing): turn up to 25 degrees toward it, then ease back (FL2)
        {
          const hl = getHitLive(), az = hl?.bearing != null ? (typeof hl.bearing === 'number' ? hl.bearing : look.az[hl.bearing]) : null;
          if (az != null && cam.enabled) {
            if (!hitHeld) { hitHeld = true; hitBase = cam.yaw; hitOff = 0; }
            hitOff += (bearingNudge(hitBase, az) - hitOff) * Math.min(1, dt * 1.6);
            cam.yaw = hitBase + hitOff;
          } else if (hitHeld) {
            hitOff -= hitOff * Math.min(1, dt * 2.5);
            cam.yaw = hitBase + hitOff;
            if (Math.abs(hitOff) < 0.002) { cam.yaw = hitBase; hitHeld = false; hitOff = 0; }
          }
        }
        cam.apply(ws.camera);
        occluders.keepOut(ws.camera, cam.target.x, cam.target.z, cam.target.y);
        // the raid prompt's low settle and the glide back to the player's own view have no director behind them: keep the eye out of every tree it passes
        if (camBefore) {
          const p = ws.camera.position, q = eyeOutOfTrees(p, treeBoxes(world.treeSpecs, p, 8), world.groundAt, 0.2);
          if (q.x !== p.x || q.z !== p.z) { p.x = q.x; p.z = q.z; ws.camera.lookAt(cam.target.x, cam.target.y, cam.target.z); }
        }
        // looking down, fit the shadows to the ground actually on screen (the far edge of the view
        // lies well beyond the target); low views keep the tight fit around the target for sharp shadows
        const foot = cam.pitch > 0.75 ? viewFootprint(ws.camera, cam.target.y, cam.radius * 3) : null;
        if (foot) ws.setShadowFocus(foot.x, foot.z, foot.r / 1.1);
        else ws.setShadowFocus(cam.target.x, cam.target.z, cam.radius);
      }
      ws.camera.getWorldDirection(lookDir);
      if (lookDir.x * lookDir.x + lookDir.z * lookDir.z > 1e-6) compassBus.set(bearingOf(useGameStore.getState().game.site, lookDir.x, lookDir.z));
      // first names (and status pips) over the defenders' heads while the scenes play
      {
        const live = cine && battle.playing && cs?.offer == null && useCutsceneView.getState().view?.seg !== 'gap' && battle.battle?.scene?.kind !== 'questioning';   // (the questioning is its own picture: no name tags over the yard or the HUD chips)
        if (!live) nameLayer.hide();
        else {
          const bt = useBattleStore.getState().battle, people = useGameStore.getState().game.people;
          if (nameCache.battle !== bt || nameCache.people !== people) {
            const map = new Map<string, string>();
            for (const u of bt?.units ?? []) if (u.side === 'home' && u.personId) { const f = people.find(p => p.id === u.personId)?.first; if (f) map.set(u.id, f); }
            nameCache = { battle: bt, people, map };
          }
          nameLayer.update(dt, ws.camera, battle.actors(), nameCache.map, battle.statuses(), (() => {
            // in the cutaway view of the invaded house the roofs are off: its walls do not hide the people inside
            const inv = battle.battle?.invasion, h = inv?.house, win = inv?.interior;
            return h && win && battle.time >= win.from && battle.time <= win.to ? player.obstacleBoxes.filter(b => !(b.kind === 'building' && b.x0 <= h.x1 + 0.05 && b.x1 >= h.x0 - 0.05 && b.z0 <= h.z1 + 0.05 && b.z1 >= h.z0 - 0.05)) : player.obstacleBoxes;
          })(), world.groundAt, canvas);
        }
      }
      // battle playback: start / skip / tick, camera shake, overlay progress
      const bs = useBattleStore.getState();
      if (bs.battle && bs.battle !== battle.battle) { battle.play(bs.battle); if (!bs.battle.waiting) battleView ??= { x: cam.target.x, z: cam.target.z, radius: cam.radius, pitch: cam.pitch }; }
      else if (!bs.battle && battle.playing) battle.stop();
      // the camera follows the fight (eased), and goes back where it was afterwards
      const fighting = battle.playing && !battle.battle?.waiting;   // (a crew that waits at the road while the gate card is up is not a fight yet)
      const f = fighting ? battle.focus() : null;
      if (f && !player.active) {
        const k = Math.min(1, dt * 1.5);
        cam.target.x += (f.x - cam.target.x) * k; cam.target.z += (f.z - cam.target.z) * k; cam.target.y += (world.groundAt(cam.target.x, cam.target.z) - cam.target.y) * k;
        cam.radius += (Math.min(26, Math.max(8, f.spread * 2.2 + 5)) - cam.radius) * k;
        cam.pitch += (0.45 - cam.pitch) * k;
      } else if (battleView && !battle.playing) {
        cam.target.x = battleView.x; cam.target.z = battleView.z; cam.radius = battleView.radius; cam.pitch = battleView.pitch;
        battleView = null;
      }
      if (bs.skipReq !== battleSkip) { battleSkip = bs.skipReq; battle.skip(); }
      world.doorLock = fighting ? true : null;      // (the alarm is up: the tunnel doors are shut for the fight)
      if (battle.playing) {
        battle.viewer = ws.camera.position;
        try { battle.update(dt); } catch (err) {
          console.error('battle playback failed; ending the scene', err);
          battle.stop(); useBattleStore.getState().endBattle();
        }
        if (battle.shake > 0) ws.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * battle.shake, (Math.random() - 0.5) * battle.shake, (Math.random() - 0.5) * battle.shake));
        battleSync += dt;
        if (battleSync > 0.2 && battle.playing) { battleSync = 0; bs.setProgress(battle.time, battle.lines); }
      }
      ws.tick(dt);
      // the oasis contrast: warm inside the held walls, cold and ashy outside, dimmed by a breach or a raid (atmosphere/OasisState.ts)
      { const o = oasis.update(dt, gs, ws.camera.position, cam.target, world.groundAt(ws.camera.position.x, ws.camera.position.z), fighting ? 'attack' : gs.gate.pending ? 'knock' : 'none'); ws.setOasis(o.collapse, o.safety, o.inside); }
      ws.updateDayNight(t);
      blueprintOv.update(performance.now());
      if (!lowRender.on) {
        ws.renderer.info.reset();
        if (!useWorldStore.getState().boot?.hold && !qa.skipDraw) ws.renderFrame();
        statFrames++; statCalls += ws.renderer.info.render.calls; statTris += ws.renderer.info.render.triangles;
        if (performance.now() - statSince >= 1000) {
          if (useWorldStore.getState().showPerf) {
            const secs = (performance.now() - statSince) / 1000;
            useWorldStore.getState().setPerfStats({ fps: statFrames / secs, ms: budget.avgMs || (secs * 1000) / statFrames, calls: Math.round(statCalls / statFrames), tris: Math.round(statTris / statFrames), tier: useWorldStore.getState().quality, budgetMs: 40 });
          }
          statFrames = 0; statCalls = 0; statTris = 0; statSince = performance.now();
        }
      }
      else if (renderReq.pending) {
        // one on-demand draw; a full-quality shot lifts the look for this frame only
        const q = renderReq.quality;
        if (q) { setLook(q); ws.updateDayNight(t); }
        ws.renderFrame();
        if (q) { setLook(lowRender.on ? lowRender.tier : 'low'); ws.updateDayNight(t); }   // (setGraphicsQuality('low') bakes the noon rig: left alone, the next frame's setWindowGlow and lamp pass read a daytime phase, so every full-quality QA frame showed night with the day's trim, glow and night dims)
        renderReq.drawn();
      }
      qa.frames++;
      if (qa.frames <= 3) bootMark('frame' + qa.frames);
      qa.frameMs = performance.now() - t0;
    };
    raf = requestAnimationFrame(frame);
    const showcaseNext = new URLSearchParams(location.search).get('showcase') === 'mountain';
    if (!showcaseNext) requestAnimationFrame(() => requestAnimationFrame(() => { if (!cancelled) { useWorldStore.getState().setBoot(null); warmLater(ws, () => cancelled, () => world.terrain.withSeeThrough(() => ws.compileForFrame())); } }));

    // QA hook (screenshot harness, console poking).
    (window as unknown as Record<string, unknown>).__cb = { oasis, domeInterior, census: () => sceneCensus(ws.scene, id => useGameStore.getState().game.structures.find(s => s.id === id)?.kind), terrainOv, blueprintOv, player, ws, world, weather, valley, cam, tour, tool, marker, fence, sight, game: useGameStore, store: useWorldStore, THREE, qa, battle, qcam,
      feltWorld: felt, feltSync,
      demoBattle: () => {
        const g = useGameStore.getState().game;
        const b = demoBattle(g.structures, g.people, g.structures.length ? undefined : world.camp);
        useBattleStore.getState().playBattle(b);
        return b;
      } };

    // perf / QA scene: ?grown=1 lays a year-15 homestead (game/grownScene.ts); the result lands in window.__grown
    if (new URLSearchParams(location.search).has('grown')) {
      const w = window as unknown as Record<string, unknown>;
      void (async () => {
        const m = await import('./grownScene');
        for (let i = 0; i < 6; i++) { if (qa.renderNow) await qa.renderNow(); else await new Promise(r => requestAnimationFrame(r)); }
        await new Promise(r => setTimeout(r, 1200));
        if (w.__grownRan || cancelled) return;
        w.__grownRan = true;
        try { const q = new URLSearchParams(location.search), n = Number(q.get('grown')); w.__grown = m.buildGrownHomestead(w.__cb as Parameters<typeof m.buildGrownHomestead>[0], n > 1 ? n : 60, Number(q.get('stuck')) || 0, q.has('legacy')); } catch (e) { w.__grown = { error: String((e as Error)?.stack ?? e) }; }
      })();
    }

    // QA / dev preset: ?showcase=mountain assembles the north-star compound with the real build actions (game/showcase.ts). It runs once, on the world
    // that is live when it runs (React's dev double-mount builds the canvas twice: the first world is already disposed by then), and only after the
    // world has drawn a few frames: the terrain and the woods are built over the first of them, and building on top of a half-made ground leaves holes.
    if (new URLSearchParams(location.search).get('showcase') === 'mountain') {
      const qs = new URLSearchParams(location.search), rings = Number(qs.get('rings') ?? 1) || 1, wall = qs.get('wall') === 'concrete' ? 'concrete' as const : 'stone' as const, layout = qs.get('layout') === 'bench' ? 'bench' as const : 'shelf' as const;
      const w = window as unknown as Record<string, unknown>;
      void (async () => {
        boot('Building the compound', 0.9);
        const m = await import('./showcase');
        for (let i = 0; i < 6; i++) { if (qa.renderNow) await qa.renderNow(); else await new Promise(r => requestAnimationFrame(r)); }
        await new Promise(r => setTimeout(r, 1200));
        if (w.__showcaseRan) return;
        w.__showcaseRan = true;
        const t0 = performance.now();
        try {
          // time-sliced: the browser paints the loading screen and answers input between the script's steps
          w.__showcase = await m.buildMountainShowcaseAsync(w.__cb as Parameters<typeof m.buildMountainShowcaseAsync>[0], { rings, wall, layout }, async (label, n) => {
            if (cancelled) throw new Error('cancelled');
            boot(`Building the compound: ${label.toLowerCase()}`, Math.min(0.96, 0.9 + 0.006 * n), true);
            await yieldToBrowser();
          });
        } catch (e) { w.__showcase = { error: String((e as Error)?.stack ?? e) }; }
        w.__showcaseMs = performance.now() - t0;
        bootMark('showcaseBuilt');
        // perf scenes (scripts/perfBudget.json "felt_*"): the same compound with a disaster `feltday` days past its hit, the felt layer's marks laid
        const fk = qs.get('feltkind');
        if (fk && !cancelled) {
          const fd = Number(qs.get('feltday') ?? 30) || 30;
          useGameStore.setState(s => {
            const g = structuredClone(s.game);
            g.disaster.mode = 'sandbox'; g.disaster.phase = 'survival';
            triggerDisaster(g.disaster, 0, fk as DisasterKind, g.seed, 14);
            // (the hit is put in the past, so the clock, the season and the trees stay as the mountain scene has them)
            g.disaster.hitAt = g.clock.t - fd; g.disaster.warnAt = g.disaster.hitAt - 14; g.disaster.fate = 'full';
            g.clock.speed = 0; g.disaster.tracks = tracksAt(g.disaster, g.clock.t);
            return { game: g };
          });
          feltSync(true);
        }
        // perf scenes "dome_*": the same compound with one finished dome staked over open ground by the camp (scripts/perfBudget.json)
        const dk = qs.get('domekind');
        if (dk && !cancelled) {
          const cb = w.__cb as unknown as { tool: { findSpot(k: string, x: number, z: number, rot: number, r: number): [number, number] | null }; world: { camp: { x: number; z: number } } };
          const kind = `dome_${dk}`, c = cb.world.camp, sp = cb.tool.findSpot(kind, c.x - 1, c.z - 1, 0, 60);
          if (sp) {
            useGameStore.setState(s => ({ game: { ...s.game, money: Math.max(s.game.money, 500_000_000) } }));
            useGameStore.getState().plan(kind, sp[0], sp[1], 0);
            // (&domeprogress=0.25 leaves it that share of the way built, the crater open: the perf scene "dome_dig_*")
            const dp = Number(qs.get('domeprogress') ?? 1);
            useGameStore.setState(s => {
              const g = structuredClone(s.game); const st = g.structures[g.structures.length - 1];
              if (st && st.kind === kind) {
                const bp = blueprintOf(st).stages, total = bp.reduce((a, x) => a + x.hours, 0);
                if (dp >= 1) { st.stage = 99; st.done = 0; st.finishedAt = 0; } else { let left = dp * total, i = 0; while (i < bp.length - 1 && left >= bp[i].hours) { left -= bp[i].hours; i++; } st.stage = i; st.done = left; }
                st.supplied = true;
              }
              return { game: g };
            });
          }
        }
        // the new pieces' shaders compile behind the loading screen too
        boot('Compiling shaders', 0.97, true); await warmShaders(ws);
        bootMark('shaders2');
        if (!cancelled) { useWorldStore.getState().setBoot(null); warmLater(ws, () => cancelled, () => world.terrain.withSeeThrough(() => ws.compileForFrame())); }
      })();
    }

    stop = () => {
      cancelAnimationFrame(raf);
      batteryCleanup();
      for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown']) window.removeEventListener(ev, bumpInput);
      window.removeEventListener('resize', resize);
      unsub.forEach(u => u());
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerlockchange', onLockChange);
      window.removeEventListener('keydown', onShift);
      window.removeEventListener('keyup', onShift);
      player.stop();
      unCamReq();
      nameLayer.dispose(); ws.scene.remove(fireFront.group); fireFront.dispose(); battle.dispose(); unsubDamage(); damageView.dispose(); unsubPortals(); portals.dispose(); unsubScars(); scars.dispose();
      tour.dispose();
      tool.dispose();
      marker.dispose();
      fence.dispose();
      sight.dispose();
      terrainOv.dispose();
      clearTimeout(bpTimer);
      blueprintOv.dispose();
      weakOv.dispose();
      useWorldStore.getState().setBlueprintReadout(null);
      boundary.dispose();
      useWorldStore.getState().setSiteGeo(null);
      useWorldStore.getState().setSiteQuery(null);
      useWorldStore.getState().setStarterPreview(null);
      starter.dispose();
      useWorldStore.getState().setMarkNearestTrees(null);
      useWorldStore.getState().setUnderground(false);
      canvas.removeEventListener('pointerdown', onVsDown);
      canvas.removeEventListener('pointermove', onPickMove);
      canvas.removeEventListener('pointerup', onVsUp);
      cam.dispose();
      weather.dispose();
      felt.dispose();
      world.dispose();
      ws.dispose();
    };
    })();
    return () => { cancelled = true; compassBus.faceNorth = null; stop(); clearDomeMask(); setPhotoCapturer(null); useWorldStore.getState().setBoot(null); };
  }, []);

  return <><canvas ref={ref} style={{ width: '100%', height: '100%' }} /><WorldQuickTask /></>;
}

const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _hit = new THREE.Vector3();
/** The bounding circle of the ground (plane y) under the view's corners and center; rays past `maxR` are clamped. */
function viewFootprint(camera: THREE.PerspectiveCamera, y: number, maxR: number): { x: number; z: number; r: number } | null {
  const pts: THREE.Vector3[] = [];
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]] as const) {
    _ndc.set(u, v);
    _ray.setFromCamera(_ndc, camera);
    const d = _ray.ray.direction, o = _ray.ray.origin;
    const t = d.y < -1e-3 ? (y - o.y) / d.y : Infinity;
    const far = Math.min(t, maxR * 1.5);
    pts.push(_hit.copy(o).addScaledVector(d, far).clone());
  }
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length, cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
  const r = Math.max(...pts.map(p => Math.hypot(p.x - cx, p.z - cz)));
  return Number.isFinite(r) ? { x: cx, z: cz, r: Math.min(r, maxR) } : null;
}

