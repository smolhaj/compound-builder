import { creekDist, creekOff, creekY, creekU, creekXZ, creekNear, creekSide } from '../sim/creekLine';
import { setGroundProbe } from '../sim/towers';
import { setRoadSightProbe } from '../sim/roadWarn';
import { RetainWallLayer } from './terrain/RetainWalls';
import { type PadPlan } from '../sim/retainPlan';
import * as THREE from 'three';
import { mulberry32 } from '../sim/rng';
import { ShrubField, SAGE, WILLOW } from '../engine/world/trees/ShrubField';
import type { Quality, WorldScene } from '../engine/world/WorldScene';
import { R_MAX, TerrainRenderer } from '../engine/world/terrain/TerrainRenderer';
import { DistantRidges } from '../engine/world/terrain/DistantRidges';
import { regionLookFor, regionWaterY, type RegionKind } from '../engine/world/terrain/regionalLandscape';
import { ForestRenderer } from '../engine/world/trees/ForestRenderer';
import { FarTreeRenderer, type FarTreeOptions } from '../engine/world/trees/FarTreeRenderer';
import { trunkIndex, crownIndex } from './parcel/shrubClear';
import { TreeIndex } from './parcel/treeIndex';
import { CROWN_OVER, crownRadius, newKept, planParcelTrees, planUnderstory, type KeptGround, type ParcelTree } from './parcel/parcelTrees';
import { buildWoods, fallHeading, trunkRadius } from './forestry/woodsGeometry';
import type { Forestry } from '../sim/state';
import { goodsKey, houseGoods } from '../sim/evenings';
import { ribbonWall } from '../sim/fairState';
import { cozyForHome } from './atmosphere/cozyHome';
import { COZY_NONE, cozyKey } from './buildkit/cozy';
import { looksKey } from '../sim/finishes';
import { ageTier } from '../sim/buildingAge';
import { lampScale } from './atmosphere/hearth';
import { plant, serviceOf } from '../sim/utilities';
import { StreamRenderer } from '../engine/world/water/StreamRenderer';
import { RegionalWaterRenderer } from '../engine/world/water/RegionalWaterRenderer';
import { setWaterPiles, updateWaterGlobals } from '../engine/world/water/waterShading';
import { seasonState } from '../engine/world/season/seasonState';
import { RegionalProps } from '../engine/world/houses/regionalProps';
import { buildFarmstead, type FarmTree } from '../engine/world/houses/regionalFarmsteads';
import { onFarmstead, type Farmstead } from '../engine/world/houses/farmstead';
import { planNeighbors } from './region/neighbors';
import type { PlaceHost } from './felt/markPlacement';
import { buildCamp, campPadFor, roadLevelNear } from './props/campGeometry';
import { buildFrontage, disposeFrontage, onFrontage, planFrontage, type FrontageGroup, type FrontagePlan } from './props/frontage';
import { buildSpringBox, disposeSpringBox, SPRING_BOX_R } from './props/springBox';
import { Atmosphere, type AtmosBuilding, type AtmosFrame } from './atmosphere/Atmosphere';
import { PathLayer } from './paths/PathLayer';
import { LivedLayer } from './lived/LivedLayer';
import { NightBeacons } from '../engine/world/fx/NightBeacons';
import { beaconFromAbove } from '../engine/world/sky/nightAerial';
import { yardLamp } from './lived/LivedRenderer';
import { LAMP_POOL_NAME, LAMP_POOL_OPACITY, lampPoolMaterial } from './fx/lampPool';
import type { Mode } from './lived/livedPlan';
import { lightsOutNow } from '../sim/blackout';
import type { NetWorld } from './paths/pathNet';
import { WALK_CLIFF, entryRampHeight, walkRoute } from './paths/walkRoute';
import { CorridorNet } from './paths/CorridorNet';
import { routeViaLink } from './paths/linkRoute';
import { U_PER_M, type Corridor } from '../sim/corridors';
import { roadYAlong } from './paths/driveHeight';
import type { Bridge } from './wildlife/wildlifeCrossing';
import { animalRoute, climbLimit } from './paths/groundMovers';
import { LANE } from '../sim/laneWalk';
import type { Wp } from './paths/linkRoute';
import { CorridorDoors } from './perimeter/CorridorDoors';
import { locksNow, outerEnd } from '../sim/corridors';
import type { PathExtras } from '../sim/paths';
import { walkFactor } from '../sim/paths';
import { useWorldStore } from '../store/worldStore';
import { fenceLean } from './atmosphere/aging';
import { LEANS, leanRun } from './atmosphere/fenceAging';
import { FamilyRenderer } from './people/FamilyRenderer';
import { FigureLayer, FIG_POSE, FIG_SCALE, setFigureDetail, setFigureNight } from '../engine/world/people/figureKit';
import { seedOf, wearForRole } from '../engine/world/people/roleWear';
import { staffAt, type StaffFigure } from './people/DomeStaff';
import { patrolRoutes, patrolAt, patrolPose, type PatrolRoute } from './people/wallPatrol';
import { dressForTask, climateOfCold } from '../engine/world/people/roleWear';
import { watchNow } from '../sim/daily';
import { BunkerFolk, type WorldSpot } from './people/BunkerFolk';
import { bunkerOccupants, hatchOpen } from '../sim/bunkerLife';
import { DogRenderer } from './people/DogRenderer';
import { CatRenderer } from './people/CatRenderer';
import { FleetRenderer, inCarBox, type CarBox, type FleetCtx } from './props/FleetRenderer';
import { livingCats } from '../sim/catCare';
import type { DogCtx, PetBed } from './people/dogGoals';
import { WildlifeRenderer } from './wildlife/WildlifeRenderer';
import { log } from '../sim/economy';
import { livingDogs, ageYears } from '../sim/pets';
import { dayIndex, hourOf } from '../sim/state';
import { GuardPostProp } from './people/GuardPostProp';
import { innerPost } from './people/guardPost';
import { postSpot } from './people/dogGoals';
import { POND_CRAYFISH, POND_TROUT } from './buildkit/farmBuildings';
import { LivestockRenderer } from './livestock/LivestockRenderer';
import { placeResidents, type PlacedResident } from './livestock/residents';
import { hostileAtGate, pastureOf, youngSeason, type Home, type Pasture } from './livestock/livestockPlan';
import { ringsAround } from '../sim/rings';
import { buildYard, yardBlockedLocal, yardSolidLocal, YARD, YARD_BOXES, type Yard } from './props/yardGeometry';
import { dailyCtx, wallGate, yardFx } from './people/dailyScene';
import type { GoalCtx, Site } from './people/peopleGoals';
import { detailGeometryOn, setDetailTier } from './buildkit/buildingDetail';
import { CELL, type KitPieceDef } from './buildkit/kit';
import { spurMeetsRoad, yardSpur } from './buildkit/yardSite';
import { sitePad } from './buildkit/sitePad';
import { buildBuried, buildDigSite, buildSection, SECTION_LEN, disposeSite, showBuried, type CraterPiece, type SectionRoom, type DigSite as DomeDigSite } from './buildkit/domeDig';
import { domeAt, usableR } from '../sim/dome/bunker';
import { digState, pitShape, type DigState } from '../sim/dome/dig';
import type { DomeTier } from '../sim/dome/tiers';
import { improvementSpots } from './buildkit/improvementSpots';
import type { GameState } from '../sim/state';
import type { WearSeason } from '../engine/world/people/crowdWear';
import { tourInfoFor, type TourBuildingInfo } from '../engine/world/camera/TourController';
import { hydroSiteAt, windDay, TURBINE } from '../sim/renewables';
import { lakeIceDrawn } from './lakeIceDrawn';
import { boatsAtDock, isDock, lakeIce, waterBody } from '../sim/waterfront';
import { hydroLine, HYDRO_HOUSE } from './buildkit/renewableBuildings';
import { floorHatchHost, footprint, KIT, rotQ, type Placed, type SiteQuery } from './buildkit/kit';
import { sunSide } from './buildkit/sunSide';
import { slim16 } from '../engine/world/geometry/compactGeometry';
import { weldExact, weldKit } from '../engine/world/geometry/weldExact';
import { showStage, CUTAWAY_HIDE, XRAY_LAYERS, type BuildLayer as CabinLayer, type BuildOpts } from './buildkit/shell';
import { bunkerRoots, datums, doorsOf, DEPTH, ROOF_TOP, isEntry, isUnderground, tunnelDoorsOf, tunnelStart, type Side } from './buildkit/underground';
import { updateScreens, updateSiteMap } from './buildkit/screenFeeds';
import { powered as gearPowered } from '../sim/gear';
import { floorAt, tunnelPath, tunnelProblem, TUNNEL_PROBLEM_TEXT, VAULT_W, type PathSample } from './buildkit/tunnelPath';
import { buildTunnel } from './perimeter/tunnelGeometry';
import { SHAFT_HALF, setHatchLid, stairProfile, type RoomSpot } from './buildkit/bunkerBuildings';
import { FLIGHT_W, hatchPlan } from './buildkit/bunkerHatchPlan';
import { buildDumpTruck, buildExcavator, buildFormwork, buildTubeSegments, drapeSoil, earthMound, spoilHeap } from './props/digSite';
import { kitMaterial } from './buildkit/materials';
import { FRUITS, fruitLook, isOrchard, type Fruit } from '../sim/orchard';
import { buildLayers, footingKeyOf, type Seat } from './buildkit/buildings';
import { treadHeight } from './buildkit/terraceProps';
import { farHiddenLayers, isFar } from './buildkit/buildingLod';
import { BATCH_DEBUG, BuildingBatch, whyNot, type BatchEntry } from './buildkit/buildingBatch';

/** QA: `?batchsave=N` overrides the saving (calls) the batches start at (0 = by building count alone; the stop mark is half of it). */
function batchQuerySaves(): [number | undefined, number | undefined] {
  if (typeof location === 'undefined') return [undefined, undefined];
  const v = new URLSearchParams(location.search).get('batchsave');
  return v === null || v === '' || !Number.isFinite(Number(v)) ? [undefined, undefined] : [Number(v), Math.floor(Number(v) / 2)];
}
/** QA: `?batchmin=N&batchkeep=M` overrides the building count the batches start and stop at (calls-vs-size curves, docs/perf/grown_homestead.md). */
function batchQueryMarks(): [number | undefined, number | undefined] {
  if (typeof location === 'undefined') return [undefined, undefined];
  const q = new URLSearchParams(location.search), a = Number(q.get('batchmin')), b = Number(q.get('batchkeep'));
  return [a > 0 ? a : undefined, b > 0 ? b : undefined];
}
import { LightReserve } from './lightReserve';
import { LIGHT_BUDGET, pickLights, type LightCandidate } from './lightPool';
import { hashStr } from './buildkit/clutter';
import { along, buildRun, solidSpans } from './perimeter/perimeterGeometry';
import { arcNear, entryGate, gateHouseFrame, headingAt } from './perimeter/gateKitLayout';
import { carSlot } from './perimeter/guardCarSlots';
import { gateSig } from '../sim/roadGate';
import { PERIMETER, hasSkirt, runGrowth, runProgress, underground, wallLength, type PerimeterRun } from '../sim/perimeter';
import { bankedGround, closestOnLine, earthworkReach, padMean, type Earthwork } from './parcel/parcelTerrain';
import { planMoatChannel, type MoatChannel } from './perimeter/moatChannel';
import { moatDryRanges, polyLength, splitMoat } from './terrain/moatCuts';
import { cliffFaces, standingFaces } from './terrain/cliffFaces';
import { CUT, CUT_FACE_DEPTH, cutFaces, cutOffsets, portalBoxes, portalCuttings, type PortalCut } from './terrain/portalCuts';
import { cuttingBox } from './parcel/parcelTerrain';
import { CliffWalls } from './terrain/CliffWalls';
import { exposure, Sight, type Observer, type SightWorld } from './sightlines/visibility';
import { hitsColliders, M, type Collider } from './buildkit/interior';
import type { BuildingView } from '../store/worldStore';
import type { Structure } from '../sim/state';
import { calendarOf } from '../sim/state';
import { seasons } from '../sim/regions';
import { blueprintOf } from '../sim/construction';
import { buildSiteDress, disposeSiteDress, setSiteLamps, siteDressPlan, sitesIn } from './buildkit/siteDress';
import { crewFigures } from './people/siteCrew';
import { outdoors } from './people/roadFolk';
import { hiredHands } from '../sim/siteHands';
import { BLUEPRINTS } from '../sim/blueprints';
import { SmokePlume } from '../engine/world/fx/SmokePlume';
import { footOf, ruinState, syncRuin } from './buildkit/legacyRuin';
import { ContactShadows, groundNormal, wantsWallBand } from '../engine/world/fx/ContactShadows';
import type { Pad, Pit } from './parcel/parcelTerrain';
import { pitReach } from './parcel/parcelTerrain';
import { SeasonController, climateFor, type ClimateOverlay, type SeasonMode } from '../engine/world/season/seasonState';
import { writeSeasonUniforms, writeWaterLock } from '../engine/world/season/seasonShader';
import { CREEK_HEAD, PARCEL_SIZE, ParcelTerrain } from './parcel/parcelTerrain';
import { CLASSIC, type Site as LandSite } from '../sim/site';
import { pickCamp } from './parcel/campSpot';
import { DRIVE_W, accessFromPlan, distToLine, type Access } from './region/access';
import { ROAD_W, countyRoad, onCountyRoad, pastRoadEnd, roadAt, roadLine, sideRoadDist, type CountyRoad } from './region/countyRoad';
import { buildCorners, buildRoadEnd, stopSigns } from './region/roadEnd';
import { nearFarmland, surveyGrid, type FarmCtx } from './region/nearFarmland';
import { PondRenderer } from '../engine/world/water/PondRenderer';
import { buildRoadWorks, buildCountyBridges } from './region/roadWorks';
import { onGap, type CountyGap } from '../sim/countyCrossings';
import { attachCountyBed, countyDeckY, countyGapsFor, roadPlanFor } from '../sim/roadState';
import { bothBeds, onDrive, sidePlanFor, sidePlanOf, sideRoute, type SidePlan } from '../sim/sideRoad';
import { SIDE_PASSERS, gateForTrip } from '../sim/secondGate';
import { cornerCrossroads, buildCrossroads, type Crossroads } from './region/crossroads';
import { pinSeed } from '../sim/lotSeed';
import { PlowRun } from './fx/PlowRun';
import { plowRig } from '../sim/plowing';
import { roadClosedFor } from '../sim/slope';
import { roadBedOf, type RoadPlan } from '../sim/roadPlan';
import { bedMoves, type RoadBed } from '../sim/roadBed';
import { buildJoinFlare, buildRibbon, buildCrownedRibbon } from '../engine/world/roads/RoadRibbon';
import { gravelMaterial, roadMaterial, trackMaterial, vergeMaterial, driveMaterial, yardGravelMaterial } from '../engine/world/roads/roadTextures';
import { RockField, type RockSpec } from '../engine/world/terrain/RockField';
import { GroundCover } from '../engine/world/ground/GroundCover';
import { placeShrubs, planShrubSites, type ShrubSites } from './parcel/shrubPlan';
import { vnoise, type CoverSample, type CoverSampler } from '../engine/world/ground/groundCoverPlan';
import { regionFor } from '../sim/climate';
import type { RegionId } from '../sim/regions';
import { buildLineFences, buildPowerline, planLineFences } from './region/lineFences';
import type { RegionWorld } from './region/regionWorld';
import { buildGate } from './props/gateGeometry';
import { buildGateHouse } from './props/gateHouseGeometry';
import { buildVehicle, setVehicleNight, VEHICLE_SIZE } from './props/vehicleGeometry';
import type { VehicleKind } from '../sim/vehicles';
import { setTruckNight } from './props/truckGeometry';
import { parkedCars } from '../sim/guards';
import { buildStockpile } from './props/stockpileGeometry';
import { roofOf } from './props/structureDamage';
import { DeliveryTruck } from './DeliveryTruck';
import { RoadTraffic } from './RoadTraffic';
import { DustTrailFx } from '../engine/world/fx/DustTrailFx';
import { MATERIAL_IDS, emptyStock } from '../sim/materials';
import { pantryRows } from '../sim/pantry';
import { needOf } from '../sim/needs';
import { FoodShelfRenderer, type ShownPlace } from './props/FoodShelfRenderer';
import { TentsRenderer, tentSpots } from './props/TentsRenderer';
import { sleepSpotFor, tentsPitched } from '../sim/housing';
import { planShelves, propsWanted, splitInUse } from './props/foodShelfPlan';
import type { FoodSlot, PetSlot, SickSlot } from './buildkit/shell';
import { sickbayPlan, type BedSlot } from './people/sickbayPlan';
import { sleepPlan } from './people/sleepPlan';
import { ritualCtx } from './people/ritualGoals';
import { homeSafety, homeSafetyInput, type HomeSafety } from './atmosphere/homeSafety';
import { ritualsOf, stanceOf, tableSet } from '../sim/rituals';
import { bedHour, pickHomeLine } from '../sim/domesticLines';
import { domeOf, domeLook, domesOf as domesLive, yardRoofOf } from '../sim/dome/live';
import type { RoofState } from '../sim/dome/yardRoof';
import { TIER, cellsOfKind, shellFt, tierOfKind } from '../sim/dome/tiers';
import { inServiceLock, inYard, yardGeometry, YARD_GAP } from '../sim/dome/plantYard';
import { inField, loopField } from '../sim/dome/geothermal';
import { isGradedTier } from '../sim/dome/grading';
import { makeDomePlant, plantKey, type DomePlantFx, type PlantLook } from './fx/DomePlant';
import { interiorPlan, plantRoom, type Obstacle, type PlantRoom } from './fx/domeInteriorPlan';
import { plantLayout, type AirlockLook } from '../sim/dome/plant';
import { getDoorLook } from './buildkit/domeBuildings';
import { makeVehiclePorts, type PortFixtures, type PortInput } from './fx/VehiclePorts';
import { GateRig, LeafSink, type Knock } from './fx/gateRig';
import { planToPort, portFrameOf } from '../sim/dome/portRoad';
import { controlBlockPlan, turnPlan } from '../sim/dome/controlBlock';
import { apronSpan, insideLane, onApron, portCycleSeconds, vehicleTail, type PortFrame } from '../sim/dome/vehiclePort';
/** Clear ground around a dome's shell and apron (world units: 2 = 40 ft). */
const KILL_ZONE = 2.0;
import { guardCount } from '../sim/guards';
import { makeLinkFixtures, linkRunInside, linksKey, type LinkFixtureInput, type LinkFixtures } from './fx/DomeLinks';
import { domeFrom, domesOf as standingDomes } from '../sim/dome/standing';
import { campClashesDome, type CampDome } from './fx/campInDome';
import { linkState, linksOf } from '../sim/dome/linkGraph';
import { stateOf as domeStateOf } from '../sim/dome/live';
import { fxOf as plantFxOf, unitsOf as plantUnitsOf } from '../sim/dome/plantLive';
import { makeDomeAir, type DomeAirFx } from './fx/DomeAir';
import { FOOD, type FoodItemId } from '../sim/pantry';

/** The order the stores take their turns: the buried storeroom, the root cellar, the bunker's galley and container, then the house pantries. */
const FOOD_ORDER: Record<string, number> = { bunker_stores: 0, root_cellar: 1, bunker_galley: 2, bunker_container: 3, bunker_corridor: 4 };

export { PARCEL_SIZE };
/** Person height in world units (≈ 1.7 m). */
export const PERSON_H = 0.28;
/** Climate of the original (Mountain West) parcel; each world has its region's (`HomesteadWorld.climate`). */
export const CLIMATE_ID = 'mountain_west';
/** Parcel trees are planted this far beyond the parcel; regional far trees beyond. */
const TREE_MARGIN = 26;


interface Built {
  placed: Placed;
  /** A dome (cover level): a shell over open ground, not a footprint (no pad, no wear, no blocking of what stands or walks under it). */
  cover?: boolean;
  group: THREE.Group;
  /** Wood smoke from the chimney / stovepipe (null: no stove). */
  smoke: SmokePlume | null;
  key: string;
  finished: boolean;
  /** Floor level of the pad the building stands on. */
  padY: number;
  /** Lamplight inside (warm point light, brighter at night). */
  light: THREE.PointLight | null;
  /** Services the interior was built with ('pws' bits). */
  services: string;
  /** What its finish and furnishing sets were when it was last drawn (sim/finishes.ts `looksKey`, set only once finished). */
  looks?: string;
  /** What the geometry was built with (services, and for bunker rooms their doorways and depth). */
  opts: BuildOpts;
  /** Bunker rooms: floor level (the bunker's datum) and the doorway / depth key they were built for. */
  under: { datum: number; key: string } | null;
  /** Layers hidden while the camera is far away (studs, furniture, loft of an enclosed building; buildkit/buildingLod). */
  lod: string[];
  /** The inside is hidden now (finished, far from the camera, full view). */
  far: boolean;
  /** The footprint with its porch / steps, and the body alone (computed once: hit tests run per tree, per animal, per frame). */
  fpPorch: Rect4;
  fpBody: Rect4;
  /** The terrain version the lime plan lines were laid on (they are laid again when the ground is graded). */
  markVer?: number;
  /** The plan of the retaining wall round its graded pad (sim/retainPlan.ts), null when the pad is gentle. */
  wall: PadPlan | null;
  /** The footing the ground asked for when it was drawn (buildkit/footing.ts; empty: none): later grading under it (a neighbor's pad, the road's bed) draws it again. */
  foot?: string;
}
interface Rect4 { x0: number; z0: number; x1: number; z1: number }

/** See-through variants of the kit materials (x-ray view), shared. */
const _xray = new Map<THREE.Material, THREE.Material>();
function xrayOf(m: THREE.Material): THREE.Material {
  let x = _xray.get(m);
  if (!x) {
    x = m.clone();
    x.transparent = true;
    x.opacity = 0.16;
    x.depthWrite = false;
    _xray.set(m, x);
  }
  return x;
}

/** Body radius used inside buildings (doorways are ≈ 1 m wide). */
const INDOOR_R = 0.04;

/**
 * Everything in the world that is Compound Builder's: the parcel terrain set
 * into the regional landscape, seasons, and (later) structures.
 */
/** One open bunker dig and what the crew has at it (see _buildDigs). */
interface DigSite { pit: Pit; spoil: number; machine: boolean; stage: number; f: number; kind: string; rot: number; datum: number; x: number; z: number }

/** Kinds with a basement under the main floor (their floorboards are see-through in the cutaway views). */
const SEE_THROUGH_FLOOR: ReadonlySet<string> = new Set(['lodge', 'lodge_solar']);

/** How much of the lake shows ice for each sim state (a skim is thin and patchy). */
/** Barns, coops and barnyards: the paddock in front of the door is trodden bare. */
const PADDOCK = /^(barn|barnyard|sheep_barn|chicken_coop)$/;
const ICE_COVER = { open: 0, skim: 0.32, ice: 1 } as const;

/** What a blighted or parched crop looks like (straw yellow, going brown). */
const CROP_DEAD = new THREE.Color(0x9a8a45);
/** How deep a lake's water may be (u, about 10 in) before it is no place for a walker. */
const LAKE_WADE = 0.04;

/** The floodlight lens of an unlit tower at night: a faint warm glow (shared, so no material per tower). */
let _dimLens: THREE.MeshStandardMaterial | null = null;
function dimLensMaterial(night: number): THREE.Material {
  _dimLens ??= new THREE.MeshStandardMaterial({ color: 0x8a7c66, roughness: 0.3, emissive: new THREE.Color(1.0, 0.78, 0.5), emissiveIntensity: 0.6 });
  _dimLens.emissiveIntensity = 0.35 + 0.65 * Math.min(1, night);
  return _dimLens;
}

/**
 * The faint pool of light on the ground under a floodlight tower at night: one shared radial-gradient texture and material, a flat additive quad per tower
 * (no real light, no shadow, one draw call each, hidden by day). It reads at eye level where only the lens hint was visible, and is hidden while the real lamps are lit.
 */
let _poolMat: THREE.MeshBasicMaterial | null = null;
function floodPoolMaterial(): THREE.MeshBasicMaterial {
  if (_poolMat) return _poolMat;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,226,170,0.9)'); gr.addColorStop(0.45, 'rgba(255,214,150,0.4)'); gr.addColorStop(1, 'rgba(255,200,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  _poolMat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true, name: 'floodpool' });
  return _poolMat;
}
/** A group (so the building view pass leaves it alone) holding the pool quad, flat on the pad. `y` is the pad height above the group origin. */
function floodPool(y: number): THREE.Group {
  const grp = new THREE.Group(); grp.name = 'floodpool';
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.2).rotateX(-Math.PI / 2), floodPoolMaterial());
  m.position.y = y; m.renderOrder = 3; m.castShadow = false; m.receiveShadow = false; m.matrixAutoUpdate = true;
  grp.add(m); grp.visible = false;
  return grp;
}

/** Scenery people drawn at once at the most, and how far from the camera, by quality tier. */
const FOLK = { low: { most: 24, range: 90 }, medium: { most: 48, range: 150 }, high: { most: 72, range: 220 } } as const;
const NO_TREES: readonly ParcelTree[] = [];

export class HomesteadWorld {
  readonly center = new THREE.Vector3(PARCEL_SIZE / 2, 0, PARCEL_SIZE / 2);
  readonly parcel: ParcelTerrain;
  readonly terrain: TerrainRenderer;
  /** The ranges beyond the modelled square (engine/world/terrain/DistantRidges). */
  readonly ridges: DistantRidges;
  readonly forest: ForestRenderer;
  readonly sage: ShrubField;
  readonly willow: ShrubField;
  readonly rocks: RockField;
  /** Rock wall strips along the faces of a lot (game/terrain/CliffWalls). */
  readonly cliffs: CliffWalls;
  /** Near-camera grass, flowers, ferns, litter and stones (engine/world/ground). `?nocover` turns it off (QA before/after). */
  readonly cover: GroundCover;
  readonly farTrees: FarTreeRenderer;
  /** The region's look and lie (game/region/regionWorld.ts). */
  readonly regionWorld: RegionWorld;
  /** Season / weather / night-sky climate id of the region. */
  readonly climate: string;
  /** The region's own id (the kit variants' palettes are keyed by it; the climate id differs for the desert, plains and Pacific Northwest). */
  readonly regionId: RegionId;
  readonly stream: StreamRenderer;
  readonly lakes: RegionalWaterRenderer;
  readonly pond: PondRenderer;
  private _plantSeason = '';
  private _props: RegionalProps | null = null;
  /** The home + owned-land test the last build used (a rebuild of the farms after a fire reuses it). */
  private _insideHome: (x: number, z: number) => boolean = () => false;
  /** Built structures by id (scene groups tagged userData.type = 'building'). */
  private readonly _built = new Map<string, Built>();
  /** Current building view (cutaway / x-ray toggle). */
  private _view: BuildingView = 'full';
  /** Atmosphere for the frame (set by the canvas before tick). */
  readonly air = { hour: 12, wind: 0.2, daylight: 1, /** How much of the day's light a disaster's sky lets through (ash, smoke). */ dim: 1, ash: 0, viewportH: 800 };
  /** Neighboring farmsteads (seeded). */
  readonly farms: Farmstead[];
  /** The family's camp (until a home stands; it stays as the work yard). */
  readonly camp: { x: number; z: number; rot: number };
  private static _nextId = 1;
  private readonly _id = HomesteadWorld._nextId++;
  private _roadRev = 0;
  /** Names the ground as the placement rules see it (`SiteQuery.rev`, less the land owned): it changes when the road is re-planned or the water is redrawn. The natural ground, the camp and the county road never change under a world. */
  get groundRev(): string { return `w${this._id}:${this._roadRev}:${this.stream.version}`; }
  private readonly _campGroup: THREE.Group;
  /** The camp's own ground level (before a dome's level pad took the ground under it). */
  private _campY0 = 0;
  /** The camp's level pad: always the last of the parcel's pads, so a neighbor's grading (a building's pad, a dome's) never takes the ground out from under the tent. */
  private _campPad: Pad | null = null;
  /** The camp pad as drawn now: `_campPad` at the natural level, or lowered to a graded dome's floor when the camp stands inside it. */
  private _campPadCur: Pad | null = null;
  /** The chore yard around the camp (sim/daily.ts). */
  private readonly _yard: Yard;
  readonly family: FamilyRenderer;
  /** The people down in the bunker (seats, bunks, the console): game/people/BunkerFolk. */
  readonly bunkerFolk: BunkerFolk;
  readonly dogs: DogRenderer;
  /** The family's cats (game/people/CatRenderer.ts). */
  readonly cats: CatRenderer;
  /** The kennels at the guard dogs' posts: the gate and the inner gate. */
  readonly guardPosts: GuardPostProp;
  /** The fleet (sim/vehicles.ts): parked in the garages and the yard, driving out on runs. */
  readonly fleet: FleetRenderer;
  /** Dust kicked up behind the vehicles that are driving (engine/world/fx/DustTrailFx). */
  readonly dust: DustTrailFx;
  /** Native wildlife (sim/wildlife.ts): deer, turkeys, bears and the rest, drawn as instanced animals. */
  readonly wildlife: WildlifeRenderer;
  /** The farm animals (goats, sheep, cows, pigs, rabbits, hens) between the paddock and their shelter, on the same route network. */
  readonly livestock: LivestockRenderer;
  /** One shared layer of soft contact shadows / wall-foot occlusion (people, dogs, animals, vehicles, walls): `engine/world/fx/ContactShadows`. */
  readonly contact: ContactShadows;
  /** Night life, weathering and the deeper seasons (atmosphere/). */
  readonly atmos: Atmosphere;
  /** The footpaths between the stops on the place, worn and laid (game/paths). */
  readonly paths: PathLayer;
  /** The tunnel-bridges and rock tunnels as ways through (people, dogs and vehicles route through them) and their steel doors. */
  readonly corridors = new CorridorNet();
  private readonly _doors = new CorridorDoors();
  /** Force the corridor doors locked (a raid is being played back) or open (QA); null: the clock and the alarm decide. */
  doorLock: boolean | null = null;
  /** QA: the animals and guard dogs act as if a hostile crew were at the gate. */
  qaRaid = false;
  /** The live safety level (game/atmosphere/homeSafety.ts, read about once a second, smoothed) the evening rituals and the dog follow. */
  private _safety: HomeSafety = { level: 1, target: 1, reasons: [] };
  private _safetyAcc = 99;
  private _lineAcc = 0;
  private _lineN = 0;
  /** The dry-stack retaining walls round graded pads, with their stairs (game/terrain/RetainWalls). */
  readonly walls = new RetainWallLayer();
  private _wallVer = 0;
  /** What people leave lying about (game/lived): mats, pots, bales, swings, a mailbox at the road. */
  readonly lived: LivedLayer;
  /** Warm halos on lit rooms and lamps from a high night camera (engine/world/fx/NightBeacons.ts). */
  private readonly _beacons = new NightBeacons();
  private readonly _beaconSpots: Array<{ x: number; y: number; z: number; k?: number }> = [];
  private readonly _beaconV = new THREE.Vector3();
  /** Mud, lying snow and rain right now (the footing under the walkers). */
  private _underfoot = { mud: 0, snow: 0, rain: 0 };
  /** County road, driveway, gate and stockpile yard. */
  /** The county road past the place, the region's way (game/region/countyRoad.ts). */
  readonly county: CountyRoad;
  /** Where the county road bridges a creek, a ravine or a gorge (sim/countyCrossings.ts). */
  readonly countyGaps: CountyGap[];
  /** The planned way in: curves, switchbacks, crossings, a bore (sim/roadPlan.ts); the sim reads the very same plan. */
  plan: RoadPlan;
  access: Access;
  /** The seed the ground and the road are planned with (pinned to the lot for a listed lot, sim/lotSeed.ts). */
  private readonly _seed: number;
  private readonly _roads = new THREE.Group();
  /** A suburban lot (the smallest listing) shows its street frontage: curb, sidewalk, apron, mailbox, lot-line pins (props/frontage.ts). */
  private _suburban = false;
  private _frontPlan: FrontagePlan | null = null;
  private _frontKey = '';
  private _frontage: FrontageGroup | null = null;
  truck: DeliveryTruck;
  /** Cars, trucks, wanderers and the parties that stand for real encounters, on the county road (game/RoadTraffic.ts). */
  readonly roadLife: RoadTraffic;
  /** The plow pickup and the berms it leaves (fx/PlowRun.ts). */
  plow: PlowRun;
  private _stockpile: THREE.Group | null = null;
  private _stockKey = '';
  private readonly _seenOrders = new Set<string>();
  /** Planted parcel trees (QA: clear eye-level spots). */
  treeSpecs: readonly ParcelTree[] = [];
  /** Every planned parcel tree by id (standing or not), for marks, stumps and goals. */
  private _treeById: TreeIndex = new TreeIndex([]);
  /** Trees no longer standing (felled, bucked or hauled). */
  private _down = new Set<number>();
  private _woods: THREE.Group | null = null;
  private _woodsKey = '';
  private _clock = 0;
  readonly seasons = new SeasonController();
  private readonly _root = new THREE.Group();
  private readonly _ws: WorldScene;
  private _quality: Quality | null = null;

  /** The place the family bought (its rect on the survey grid). */
  readonly home: { x0: number; z0: number; x1: number; z1: number };

  /** Which side of the compass the place fronts (sim/compass.ts). */
  readonly site: Pick<LandSite, 'layout'>;

  constructor(ws: WorldScene, gameSeed: number, site: LandSite = CLASSIC) {
    this._ws = ws;
    this.site = { layout: site.layout };
    ws.roofLiftMaterials = (['shingle', 'metal_roof', 'metal_roof_green', 'metal_roof_grey'] as const).map(id => kitMaterial(id));      // (roofs read from above at night: engine/world/sky/nightAerial.ts)
    const seed = pinSeed(site, gameSeed);
    this._seed = seed;   // a lot's ground is the lot's own: what the listing showed is what is built
    ws.setSite({ x0: 0, z0: 0, x1: PARCEL_SIZE, z1: PARCEL_SIZE });
    this.home = { ...site.home };
    this._suburban = (site.acres ?? 40) <= 5;
    this.parcel = new ParcelTerrain(seed, { creek: site.creek, timber: site.timber, region: site.region, lot: site.lot ?? null, home: site.home, layout: site.layout });
    attachCountyBed(this.parcel);   // the county road is graded into the ground (sim/countyBed.ts) before anything reads the ground
    setGroundProbe((x, z) => this.parcel.naturalH(x, z));
    setRoadSightProbe(() => this._roadSightK());
    this.regionWorld = this.parcel.world;
    this.climate = this.regionWorld.climate;
    this.regionId = (site.region ?? 'mountain_west') as RegionId;
    this.county = countyRoad(site.region, seed, site.layout);
    this.farms = planNeighbors(this.parcel, 3, this.county.x, this.county.side);
    this.camp = this._pickCamp();
    this.countyGaps = this._findCountyGaps();
    this.plan = roadPlanFor(site, seed, this.parcel);
    this._baseRef = this.plan;
    this.access = accessFromPlan(this.plan);
    this.terrain = new TerrainRenderer(ws.scene);
    this.ridges = new DistantRidges(ws.scene);
    this.forest = new ForestRenderer(ws.scene);
    this.sage = new ShrubField(ws.scene, this.regionWorld.scrub === 'desert' ? 'desert_scrub' : 'sagebrush', this.regionWorld.sagePalette ?? SAGE, 1, !!this.regionWorld.understoryDecid);
    this.rocks = new RockField(ws.scene);
    this.cliffs = new CliffWalls(ws.scene);
    this.cover = new GroundCover(ws.scene);
    if (typeof location !== 'undefined' && /[?&]nocover\b/.test(location.search)) this.cover.setAmount(0);
    this.willow = new ShrubField(ws.scene, 'willow', WILLOW, 1, true);
    this.farTrees = new FarTreeRenderer(ws.scene);
    this.stream = new StreamRenderer(ws.scene);
    this.lakes = new RegionalWaterRenderer(ws.scene);
    this.pond = new PondRenderer(ws.scene);
    this.family = new FamilyRenderer(ws.scene);
    this.family.setExtras(t => this._nearFolk([...this._staffFigures(t), ...this._patrolFigures(t), ...this._hiredFigures(t), ...this.roadLife.folk, ...(this._sideLife?.folk ?? []), ...(this.feltFolk?.() ?? [])]));
    this.family.setSight((x0, z0, x1, z1) => this.sightBlocked(x0, z0, x1, z1));
    this.bunkerFolk = new BunkerFolk(ws.scene);
    this.dogs = new DogRenderer(ws.scene);
    this.cats = new CatRenderer(ws.scene);
    this.guardPosts = new GuardPostProp(ws.scene);
    this.fleet = new FleetRenderer(ws.scene);
    this.dust = new DustTrailFx(ws.scene);
    this.wildlife = new WildlifeRenderer(ws.scene);
    this.contact = new ContactShadows(ws.scene);
    this.livestock = new LivestockRenderer(ws.scene, this.contact);
    this._campGroup = buildCamp({ fire: false });
    // the camp stands on a small level pad (a graded yard with its skirt, like a building's), so on a slope neither the tent's downhill wall nor the woodpile's end hovers and the uphill side does not sink into the hill (geometry audit: they hovered up to 0.22 u, about 4 ft)
    {
      const campPad = campPadFor(this.camp, c => this.parcel.padHeight(c.x0, c.z0, c.x1, c.z1), roadLevelNear(this.plan.pts, this.camp, 2.2));
      this._campPad = this._campPadCur = campPad;
      this.parcel.setPads([...this.parcel.pads, campPad]);
      this._campGroup.position.set(this.camp.x, campPad.y, this.camp.z);
    }
    this._campY0 = this._campGroup.position.y;
    this._campGroup.rotation.y = this.camp.rot;
    this._root.add(this._campGroup);
    this._yard = buildYard(); weldKit(this._yard.group, () => true);
    this._yard.group.position.copy(this._campGroup.position);
    this._yard.group.rotation.y = this.camp.rot;
    this._root.add(this._yard.group);
    this._root.add(this.walls.group);
    { const ck = this.parcel.creek, u = creekU(ck, this.center.x + 3, this.center.z), [fx, fz] = creekXZ(ck, u, ck.zAt(u) + 4); this._root.add(scaleFigure(fx, fz, this.parcel.height(fx, fz))); }
    ws.scene.add(this._root);
    ws.scene.add(this._batch.group);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('webglcontextrestored', this._onCtxRestored, true);
    this._ensureTunnelLights();
    this.atmos = new Atmosphere({
      scene: ws.scene, groundAt: this.groundAt, camp: this.camp, family: this.family,
      buildings: () => this._atmosBuildings(),
      runs: () => this._runs.flatMap(run => { const g = this._runGroups.get(run.id); return g ? [{ run, group: g.group }] : []; }),
      blocked: (x, z) => this.onBuilding(x, z, 0.02, false) || this.onAccess(x, z, 0.1) || this.onCamp(x, z, 0.2)
      , noGrow: (x, z) => this._inServiceLock(x, z),
    });
    // (the cookfire stands on the camp's level pad: groundAt at this moment is the raw terrain, which left the pit buried on any rise)
    this.atmos.firePit.group.position.y = this._campGroup.position.y;
    this.paths = new PathLayer({
      scene: ws.scene, groundAt: this.groundAt, makeWorld: () => this._pathWorld(), extras: g => this._pathExtras(g),
      look: () => this._pathLook(), publish: sum => useWorldStore.getState().setPathNet(sum),
      wallStair: (x, z) => this.walls.atStair(x, z), groundVersion: () => this.terrain.version,
    });
    this.lived = new LivedLayer({
      scene: ws.scene, groundAt: this.groundAt, floorAt: this.walkHeight,
      blocked: (x, z, r, self, mode) => this._livedBlocked(x, z, r, self, mode), pathDist: this.paths.distTo, pathVersion: () => this.paths.version, groundVersion: () => this.terrain.version,
      doors: () => this.paths.network.nodes.filter(n => !n.ring).map(n => [n.ax, n.az] as const),
      gate: () => this._livedGate(), landing: g => { const c = this._pathExtras(g).creek; return c ? { x: c.x, z: c.z, face: ((d) => Math.atan2(d[0], d[1]))(creekSide(this.parcel.creek, -(Math.sign(creekOff(this.parcel.creek, c.x, c.z)) || 1))) } : null; },
      look: () => ({ season: seasonState.visual, snow: seasonState.params.snow > 0.25, mud: this.atmos.mud > 0.4, quality: this._quality ?? 'high' }),
      aprons: (list, key) => this.paths.renderer.setAprons([...list, ...this._driveApron()], this.groundAt, key + '|' + this._drive + '|' + this._sideSeen),
      changed: () => this._ws.invalidateShadows(),
      skirts: (list, key) => this.paths.renderer.setSkirts(list, this.groundAt, this._pathLook(), key),
    });
    this._drive = site.improvements?.drive ?? true;
    // a built drive is benched into the ground (cut banks, fill slopes, banked curves): before the terrain mesh and the trees are made
    this._cross = cornerCrossroads(this.county);
    this._side = site.entrance2 ? sidePlanFor(site, seed, site.entrance2.x, site.entrance2.avoid, this.parcel) : null;
    this._sideOn = !!this._side && site.entrance2!.due === null;
    this._byGate = this._gatesFor(site);
    this.parcel.setRoadBed(this._bedNow());
    this.truck = this._newTruck();
    this.roadLife = new RoadTraffic(ws.scene, this.county, (x, z) => this.countyY(x, z));
    if (this._sideOn) this._startSideLife();
    this.plow = new PlowRun(ws.scene, this.access.drive, this.groundAt, (x, z) => this._driveY(x, z));
  }

  /** A delivery truck on the way it takes now: in by the gate nearer the yard (sim/secondGate.ts `gateForTrip`). */
  private _newTruck(): DeliveryTruck {
    const bySide = this._sideOn && this._byGate.deliveries === 'side', cr = this._cross!, first = this.plan, second = this._sideOn ? this._side!.plan : null;
    const graded = (x: number, z: number): number | null => { if (!this._drive) return null; const a = onDrive(first.pts, x, z), b = second ? onDrive(second.pts, x, z) : a, q = b.d < a.d ? b : a; return q.d < 0.1 ? q.y : null; };
    const t = new DeliveryTruck(this._ws.scene, bySide ? sideRoute(this._side!, this.plan) : this._truckRoute(), (x, z) => (Math.abs(x - this.county.x(z)) < ROAD_W ? this.countyY(x, z) : this.groundAt(x, z)), this.county.x, (x, z) => this._driveY(x, z),
      bySide ? { at: v => cr.world(...roadAt(cr.road, v)), from: cr.turned(this._side!.plan.pts[0].x, this._side!.plan.pts[0].z)[1], dead: 0, graded } : { ...this._truckWay(), graded });
    if (!bySide || !t.stopsShort) return t;
    // (the nearer way is too steep for a loaded truck somewhere: it takes the first drive when that gets it nearer the yard)
    this._byGate = { ...this._byGate, deliveries: 'front' };
    const f = this._newTruck(), left = (q: DeliveryTruck): number => { const w = q.ways()[0], e = w[w.length - 1]; return Math.hypot(e[0] - this.access.yard.x, e[1] - this.access.yard.z); };
    if (left(f) < left(t) - 0.5) { t.dispose(); return f; }
    f.dispose(); this._byGate = { ...this._byGate, deliveries: 'side' };
    return t;
  }

  /** How the delivery truck comes: round the corner where the road ends at a T, and by the open end of a dead end. */
  private _truckWay(): { at?: (z: number) => [number, number]; dead: -1 | 1 | 0 } { const e = this.county.end; return e?.kind === 'tee' ? { at: z => roadAt(this.county, z), dead: 0 } : { dead: e?.dir ?? 0 }; }

  private *_atmosBuildings(): Iterable<AtmosBuilding> {
    for (const b of this._built.values()) yield { id: b.placed.id, kind: b.placed.kind, x: b.placed.x, z: b.placed.z, rot: b.placed.rot, group: b.group, finished: b.finished, under: !!b.under };
  }

  /** The lit rooms, floodlights and lanterns, as warm halos from a high night camera (a few pixels of window are otherwise lost from above). */
  private _updateBeacons(night: number): void {
    const lift = this._ws.farLift;
    if (!this._beacons.points.parent) this._ws.scene.add(this._beacons.points);
    const spots = this._beaconSpots; spots.length = 0;
    if (lift > 0.05) {
      for (const b of this._built.values()) {
        if (!b.finished || b.under || !this.atmos.isLit(b.placed.id)) continue;
        // (the room light's spot when the building has one, else its middle; the pool may have switched the light itself off at this range)
        if (b.light) b.light.getWorldPosition(this._beaconV); else b.group.getWorldPosition(this._beaconV);
        // (from above the windows are under the eaves and the halo stands in for them; from the side they are in plain sight, and the halo hung over the roof as a second, floating light)
        const e = this._ws.camera.position, down = (e.y - this._beaconV.y) / Math.max(1e-3, e.distanceTo(this._beaconV)), k = beaconFromAbove(down);
        if (k > 0.02) spots.push({ x: this._beaconV.x, y: this._beaconV.y + 0.15, z: this._beaconV.z, k });
      }
      if (yardLamp(night, this._blackout) > 0.4) for (const lm of this.lived.renderer.lamps) spots.push(lm);
      // a floodlight tower: a faint standby glow while its lamps wait for a threat (the lens hint, seen from the air), full strength when they are lit
      if (night > 0.35 && !this._blackout) for (const b of this._built.values()) {
        if (!b.finished || b.under || !KIT[b.placed.kind].floodlit) continue;
        const bulb = b.group.getObjectByName('bldg_interior_bulb');
        if (bulb) bulb.getWorldPosition(this._beaconV); else b.group.getWorldPosition(this._beaconV);
        spots.push({ x: this._beaconV.x, y: this._beaconV.y + 0.1, z: this._beaconV.z, k: this.litTowers.has(b.placed.id) ? 1 : 0.65 });
      }
      // the gate: its piers carry lamps all night (a wall's gate leaves, not a garage or a sally door)
      if (!this._blackout) for (const r of this._runs) {
        if (r.finishedAt === null || r.collapsed) continue;
        for (const g of r.gates) {
          if (g.sally || g.garage) continue;
          let d = g.at;
          for (let i = 1; i < r.pts.length; i++) {
            const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], len = Math.hypot(bx - ax, bz - az);
            if (d <= len || i === r.pts.length - 1) { const t = len > 0 ? Math.min(1, Math.max(0, d / len)) : 0; const x = ax + (bx - ax) * t, z = az + (bz - az) * t; spots.push({ x, y: this.groundAt(x, z) + 0.3, z }); break; }
            d -= len;
          }
        }
      }
    }
    this._beacons.set(spots, lift);
  }

  /** The wall-top deck's and stair foot's lamp pools (fx/lampPool.ts) show on a dark night with power, as the yard lamps do. */
  private _deckPools(night: number): void {
    const on = yardLamp(night, this._blackout) > 0.4;
    for (const g of this._runGroups.values()) { const m = g.group.getObjectByName(LAMP_POOL_NAME); if (m) m.visible = on; }
    if (on) lampPoolMaterial().opacity = LAMP_POOL_OPACITY * (0.6 + 0.4 * Math.min(1, night));
  }

  /** Night life, weathering, mud, frost, drifts (after tick, once the season is eased). */
  updateAtmosphere(f: AtmosFrame, game: GameState, doy: number): void {
    this.atmos.update(f, game, doy);
    this._underfoot = { mud: this.atmos.mud, snow: f.snow, rain: f.rain };
    this._blackout = lightsOutNow(game);
    this.lived.update(game, performance.now(), { night: f.night, lightsOut: this._blackout, cutaway: this._view === 'cutaway' && !this._under });
    this._updateBeacons(f.night);
    this._deckPools(f.night);
    this._domeAir(game);
    this._syncLinks(game);
    this._syncPorts(game);
  }


  // ── the vehicle sally ports (sim/dome/vehiclePort.ts): the road ends at each dome's port, the apron, bollards and lane are drawn, the truck cycles the lock ──
  /** The road as the county plans it, before any dome has taken the end of it to its port. */
  private _baseRef!: RoadPlan;
  private _portKey = '';
  private _ports: PortFixtures | null = null;
  private _portTail: Array<[number, number]> = [];
  // ── lock it down (sim/lockdown.ts): while a raid plays every gate leaf is its own pivot, so the cutscene can shut them ──
  private readonly _gates = { on: false, rig: new GateRig(), lamp: 'open' as 'open' | 'cycling' | 'sealed' };
  /** Rebuild the gates of the place as pivots (the dome ports and airlock doors, the wall gates and the sally kit's inner leaves, the port's boom arm), standing open. */
  beginGateRig(): void {
    if (this._gates.on) return;
    this._gates.on = true; this._gates.rig.clear(); this._gates.lamp = 'open';
    for (const b of this._built.values()) { const tier = tierOfKind(b.placed.kind); if ((tier && tier !== 'earthen') || b.placed.kind === 'gate_garage' || b.placed.kind === 'motor_court') this._rebuild(b, { ...b.opts, rig: new LeafSink() }); }
    this._portKey = '';
    if (this._perimArgs) this.syncPerimeter(this._perimArgs.runs, this._perimArgs.t, this._perimArgs.opts);
    this.setGateClosed(0, false);
  }
  /** Put the plain, merged gates back (the raid is over). */
  endGateRig(): void {
    if (!this._gates.on) return;
    this._gates.on = false;
    for (const b of this._built.values()) { if (b.opts.rig) { const { rig: _r, ...rest } = b.opts; void _r; this._rebuild(b, rest); } }
    this._gates.rig.clear(); this._portKey = '';
    if (this._perimArgs) this.syncPerimeter(this._perimArgs.runs, this._perimArgs.t, this._perimArgs.opts);
    this._ports?.setState('open');
  }
  /** Close the gates: 0 standing open, 1 shut. `latched` turns the state lamps red (amber while moving, green open). */
  setGateClosed(p: number, latched: boolean): void {
    if (!this._gates.on) return;
    this._gates.rig.set(p);
    const lamp = latched || p >= 1 ? 'sealed' : p > 0 ? 'cycling' : 'open';
    if (lamp !== this._gates.lamp) { this._gates.lamp = lamp; this._ports?.setState(lamp); }
  }
  /** A truck goes through a gate in the raid scene: throw its leaves in (they stay in until the raid is over). */
  knockGate(q: Knock): void { if (this._gates.on) this._gates.rig.knock(q); }
  /** QA and audits: every gate leaf standing now (closed 0 to 1 and its kind) and how far the gates are shut. */
  gateLeaves(): { gate: string; kind: string; world: [number, number, number] }[] {
    return this._gates.rig.frames().map(f => { const w = new THREE.Vector3(); f.getWorldPosition(w); return { gate: f.userData.leaf.gate as string, kind: f.userData.leaf.kind as string, world: [w.x, w.y, w.z] as [number, number, number] }; });
  }
  get gateClosed(): number { return this._gates.rig.progress; }
  /** Where the cutscene looks to see the main gate shut: the gate, the way out toward the road, and the control a person walks to (the gate house or the motor). Null: nothing to show. */
  gateStage(): { x: number; z: number; ox: number; oz: number; control: { x: number; z: number }; kind: 'port' | 'wall' } | null {
    const f = this._portZones[0];
    if (f) {
      const { lamA } = apronSpan(f), at = (rho: number, lam: number): [number, number] => [f.cx + f.u[0] * rho + f.u[1] * lam, f.cz + f.u[1] * rho - f.u[0] * lam];
      const c = at(f.r + 0.62, lamA - 0.3 - 0.3);
      return { x: f.outer[0], z: f.outer[1], ox: f.u[0], oz: f.u[1], control: { x: c[0], z: c[1] }, kind: 'port' };
    }
    const e = this._entry; if (!e) return null;
    const gx = e.crossing.x, gz = e.crossing.z, dr = this.access.drive;
    // the way out is the driveway's own line at the gate (the drive runs from the road in), not a beeline to its far end: on a drive that bends, that put the lens beside the wall, not in front of the leaves
    let o = dr[0] ?? [gx + 1, gz], left = e.crossing.driveArc - 1.2;
    for (let i = 1; i < dr.length && left > 0; i++) { const L = Math.hypot(dr[i][0] - dr[i - 1][0], dr[i][1] - dr[i - 1][1]), k = Math.min(1, left / (L || 1)); o = [dr[i - 1][0] + (dr[i][0] - dr[i - 1][0]) * k, dr[i - 1][1] + (dr[i][1] - dr[i - 1][1]) * k]; left -= L; }
    const dx = o[0] - gx, dz = o[1] - gz, l = Math.hypot(dx, dz) || 1, ox = dx / l, oz = dz / l;
    return { x: gx, z: gz, ox, oz, control: { x: gx - ox * 0.5 + oz * 0.45, z: gz - oz * 0.5 - ox * 0.45 }, kind: 'wall' };
  }
  /** QA: set the state lamps of every entrance (green open, amber cycling, red sealed). */
  setPortState(s: 'open' | 'cycling' | 'sealed'): void { this._ports?.setState(s); }
  private _syncPorts(game: GameState): void {
    const domes = standingDomes(game).filter(d => portFrameOf(d));
    const guarded = guardCount(game) > 0;
    const key = domes.map(d => `${d.id}:${d.x},${d.z}:${portFrameOf(d)!.angle.toFixed(3)}`).join('|') + `|${this._baseRef.signature}|${this._drive ? 1 : 0}|${guarded ? 1 : 0}|${this._gates.on ? 'rig' : ''}`;
    if (key === this._portKey) return;
    this._portKey = key;
    { const zk = domes.map(d => portFrameOf(d)!).map(f => `${f.cx.toFixed(2)},${f.cz.toFixed(2)},${f.angle.toFixed(3)}`).join('|'); const had = this._portZones.map(f => `${f.cx.toFixed(2)},${f.cz.toFixed(2)},${f.angle.toFixed(3)}`).join('|'); this._portZones = domes.map(d => portFrameOf(d)!); if (zk !== had && this._quality && this._batchDepth === 0) { this._plant(this._quality); this._water(this._quality); } }
    const pr = planToPort(this._baseRef, domes, (x, z) => this.parcel.height(x, z));
    // the road and the graded corridor first: the apron is laid on the ground as it is drawn once the corridor is cut
    this._applyPlan(pr ? pr.plan : this._baseRef, pr ? pr.drawn : undefined);
    const ins: PortInput[] = domes.map(d => {
      const f = portFrameOf(d)!;
      return { id: d.id, tier: d.tier, frame: f, lane: insideLane(f), guarded, roadY: pr ? ((x: number, z: number): number | null => roadYAlong(pr.plan.pts.slice(-40), [{ s0: -Infinity, s1: Infinity }], x, z, 0.6)) : undefined, persons: d.airlocks.filter(a => !a.role).map(a => ({ angle: a.angle, x: a.x, z: a.z, off: a.off })), state: getDoorLook() !== 'open' ? 'sealed' as const : 'open' as const, baseY: this._built.get(d.id)?.group.position.y ?? this.groundAt(d.x, d.z) };
    });
    if (this._ports) { this._root.remove(this._ports.group); this._ports.dispose(); this._ports = null; }
    if (ins.length) { const sink = this._gates.on ? new LeafSink() : undefined, f = makeVehiclePorts(ins, (x, z) => this.groundAt(x, z), sink); weldKit(f.group, m => m.name === 'vehicle_port_fixtures'); this._root.add(f.group); this._ports = f; if (sink) { this._gates.rig.attach(f.group); this._ports.setState(this._gates.lamp); } }
    this._portTail = pr ? vehicleTail(pr.frame).slice(1) : [];
    this.truck.setLock(pr && pr.dome.tier !== 'earthen' ? { x: pr.frame.outer[0], z: pr.frame.outer[1], s: portCycleSeconds(pr.dome.tier) } : null);
    this._tailKey = '';
  }
  /** The plan the ground road is drawn from while a dome's port ends the road (its gravel stops under the apron's toe); null: `plan` itself. */
  private _drawn: RoadPlan | null = null;
  /** Make `plan` the road in use: redraw the land along it, the road and the truck's way. */
  private _applyPlan(plan: RoadPlan, drawn?: RoadPlan): void {
    if (plan === this.plan) return;
    this._drawn = drawn ?? null;
    const was = roadBedOf(this.plan).bbox;
    this.plan = plan; this._roadRev++;
    this.access = accessFromPlan(plan);
    const bed = this._bedNow(), nb = roadBedOf(plan).bbox;
    this.parcel.setRoadBed(bed);
    if (this._quality) {
      this.terrain.refresh(this._terrainSource, Math.min(was[0], nb[0]), Math.min(was[1], nb[1]), Math.max(was[2], nb[2]), Math.max(was[3], nb[3]));
      this._plant(this._quality);
    }
    this._buildRoads();
    this.truck.dispose();
    this._ws.scene.remove(this._beacons.points); this._beacons.dispose();
    this.truck = this._newTruck();
    this.plow.setRoute(this.access.drive);
    this._stockKey = '';
    this._ws.invalidateShadows();
  }

  /** The main dome's inner haze and closed-ecology plants (sim/dome/live.ts domeLook), kept on its own group. */
  private _domeAir(game: GameState): void {
    const d = domeOf(game), look = domeLook(game);
    for (const b of this._built.values()) {
      if (b.cover) { this._syncPlant(b, game); this._domePlants.get(b.placed.id)?.syncPools(); }
      const fx = b.group.userData.domeAir as DomeAirFx | undefined;
      if (!d || b.placed.id !== d.st.id || !b.finished) { if (fx) fx.group.visible = false; continue; }
      const hy = this._interiorCache.get(b.placed.id)?.plan.hydro, hyKey = hy ? `${hy.x.toFixed(2)},${hy.z.toFixed(2)}` : '';
      let f = fx;
      if (f && b.group.userData.domeAirKey !== hyKey) { b.group.remove(f.group); f.dispose(); f = undefined; }   // (the grow bay appeared or moved: keep the shrubs out of it)
      if (!f) {
        const gx = b.placed.x, gz = b.placed.z, y0 = b.group.position.y, hyR = hy ? Math.hypot(hy.hx, hy.hz) + 0.3 : 0;
        f = makeDomeAir(d.r, (lx, lz) => this.parcel.height(gx + lx, gz + lz) - y0 + 0.01, hy ? (lx, lz) => Math.hypot(lx - hy.x, lz - hy.z) < hyR : undefined);
        b.group.add(f.group); b.group.userData.domeAir = f; b.group.userData.domeAirKey = hyKey;
      }
      f.group.visible = true;
      f.apply(look);
    }
  }

  private _links: LinkFixtures | null = null;
  private _linkGround = -1;
  private _linkGame: GameState | null = null;
  /** The dome shells and which run joins which two domes, for the walk between linked domes (people take the covered way: `_viaDomeLink`). */
  private _linkShells: Array<{ id: string; x: number; z: number; r: number }> = [];
  private _linkEnds = new Map<string, [string, string]>();
  /** The runs that are dome links: a link walkway is drawn right up to its airlock module's outer door, not trimmed a margin clear of the shell like a wall or a drain. */
  private _linkRunIds = new Set<string>();
  private _linkInside: (x: number, z: number) => boolean = () => false;
  /** Put the finished dome links into the corridor net, so a walk from one dome to its linked partner goes through the tunnel or walkway. */
  private _syncLinkRoutes(game: GameState, domes: ReturnType<typeof standingDomes>): void {
    this._linkShells = domes.map(d => ({ id: d.id, x: d.x, z: d.z, r: d.r }));
    this._linkEnds.clear();
    const extra: Corridor[] = [];
    for (const l of linksOf(game)) {
      const r = this._runs.find(x => x.id === l.runId);
      if (!r || r.finishedAt === null || r.pts.length < 2 || l.ends[0].type !== 'dome' || l.ends[1].type !== 'dome') continue;
      let lenU = 0; for (let i = 1; i < r.pts.length; i++) lenU += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      extra.push({ id: r.id, kind: r.kind, a: r.pts[0], b: r.pts[r.pts.length - 1], pts: r.pts, lenU, lenM: Math.round(lenU / U_PER_M), bore: false, collapsed: linkState(game, l) !== 'open' });
      this._linkEnds.set(r.id, [l.ends[0].id, l.ends[1].id]);
    }
    this.corridors.setExtra(extra);
    this.corridors.sync(this._runs);
  }

  /** The walk from inside one dome to inside a dome it is linked to goes through the link (covered, and out of the weather) rather than across the open ground. */
  private _viaDomeLink(fx: number, fz: number, tx: number, tz: number, w: NetWorld): Wp[] | null {
    if (!this._linkEnds.size) return null;
    const under = (x: number, z: number) => this._linkShells.find(d => Math.hypot(x - d.x, z - d.z) < d.r + 0.4)?.id ?? null;
    const a = under(fx, fz), b = under(tx, tz);
    if (!a || !b || a === b) return null;
    this.corridors.ensure(this.groundAt);
    let best = -1, bestLen = Infinity;
    this.corridors.links.forEach((l, i) => { const e = this._linkEnds.get(l.id); if (e && !l.blocked && ((e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)) && l.lenU < bestLen) { best = i; bestLen = l.lenU; } });
    return best < 0 ? null : routeViaLink([fx, fz], [tx, tz], this.corridors.links, best, (p, q) => this._groundVia(p, q, w));
  }
  /** The link airlocks, vent stacks and buried sleeves of the dome links (game/fx/DomeLinks), redrawn when a link is built or changes state. */
  private _syncLinks(game: GameState): void {
    this._linkGame = game;
    const ls = linksOf(game);
    this._linkRunIds = new Set(ls.map(l => l.runId));
    this._linkInside = linkRunInside(standingDomes(game));
    if (!ls.length && !this._links) return;
    const domes = standingDomes(game), ins: LinkFixtureInput[] = ls.map(link => ({
      link, state: linkState(game, link),
      ends: link.ends.map(e => { const a = e.type === 'dome' ? domes.find(d => d.id === e.id)?.airlocks.find(x => x.role === 'link' && x.linkId === link.id) : null; return a ? { x: a.x, z: a.z, angle: a.angle } : null; }),
    }));
    const key = linksKey(ins);
    if (this._links && this._links.key === key && this._linkGround === this.terrain.version) return;
    this._linkGround = this.terrain.version;   // (the earth at a tunnel mouth lies on the drawn ground: graded or rebuilt for another tier, it is laid again)
    this._syncLinkRoutes(game, domes);
    if (this._links) { this._root.remove(this._links.group); this._links.dispose(); this._links = null; }
    if (!ins.length) return;
    const f = makeLinkFixtures(ins, (x, z) => this.parcel.height(x, z) + 0.01, { at: (x, z) => this.terrain.surfaceAt(x, z), forest: (x, z) => this.terrain.coverAt(x, z).forest, material: () => this.terrain.mesh?.material as THREE.Material | undefined });
    f.setUnder(this._under); f.setView(this._view);
    this._root.add(f.group); this._links = f; this.cover.invalidate();
  }

  /** Water or creek bank (with a margin of about 60 ft) at a world point: the ground loop's bore caps keep off it. */
  private _wetGround(x: number, z: number): boolean {
    const wy = regionWaterY(this.regionWorld.kind), ly = this.parcel.lakeY;
    if (this.parcel.hasStream && creekDist(this.parcel.creek, x, z) < 3.4) return true;
    if (this.parcel.pondOff(x, z) < 3) return true;
    if (wy !== null && this.parcel.region.height(x, z) < wy + 0.4) return true;
    return ly !== null && this.parcel.height(x, z) < ly + 0.4;
  }

  /** The plant of one finished big dome (every dome has its own: its machinery, yard, roof hatches and lamps; sim/dome/plant.ts), redrawn when its equipment or damage changes. */
  private _syncPlant(b: Built, game: GameState): void {
    const ref = domesLive(game).find(x => x.st.id === b.placed.id);
    if (!ref || !b.finished || !isGradedTier(ref.tier)) return;
    const dst = domeStateOf(game, ref), hurt: Record<string, 'ok' | 'damaged' | 'down'> = {};
    for (const u of plantUnitsOf(game, ref, dst)) if (u.cond !== 'ok') hurt[u.id] = u.cond;
    const dark = plantFxOf(game, ref, dst).power === 'dark', inter = this._interiorFor(b, game, ref, dst.filtering, dark);
    const plook: PlantLook = { roof: this._roofQA ?? yardRoofOf(game, ref.st.id), loop: dst.loop, spares: dst.spares, rot: b.placed.rot, hurt, dark, airlock: this._airlockQA ?? undefined, interior: inter.plan, interiorKey: inter.key, control: inter.plan.control ? { x: inter.plan.control.cx, z: inter.plan.control.cz } : undefined, geo: dst.heatRejection === 'tower' || dst.groundLoop || dst.deepWell ? { tower: dst.heatRejection === 'tower', loop: !!dst.groundLoop, bores: dst.groundLoop ? loopField(ref.tier, ref.cells, dst.groundLoop).bores : 0, well: !!dst.deepWell, wet: (lx, lz) => this._wetGround(b.placed.x + lx, b.placed.z + lz) } : undefined };
    this._fieldBores.set(b.placed.id, plook.geo?.bores ?? 0);
    const key = plantKey(ref.tier, ref.r, dst.filtering, plook), cur = this._domePlants.get(b.placed.id);
    if (cur) cur.setView(this._view);
    if (!cur || cur.key !== key) {
      if (cur) { this._root.remove(cur.group); cur.dispose(); }
      const gx = b.placed.x, gz = b.placed.z, y0 = b.group.position.y;
      const pf = makeDomePlant(ref.tier, ref.r, dst.filtering, (lx, lz) => (Math.hypot(lx, lz) < ref.r - 0.05 ? 0.01 : this.parcel.height(gx + lx, gz + lz) - y0 + 0.01), plook);   // (the floor inside the shell is the level pad: the dressing and posts stand on it, not on the natural slope under it)
      weldKit(pf.group, m => m.name === 'plant_machinery');
      pf.setUnder(this._under); pf.setView(this._view);
      pf.group.position.set(gx, y0, gz);
      this._root.add(pf.group); this._domePlants.set(b.placed.id, pf);
    }
  }

  /** The floor dressing of a big dome (paths, benches, crates, signs, planters, lamps; game/fx/domeInteriorPlan) and its signature: it is laid out clear of the buildings inside, so it follows them. */
  private _interiorFor(b: Built, game: GameState, ref: ReturnType<typeof domesLive>[number], filtering: Parameters<typeof plantLayout>[2], dark: boolean): { plan: ReturnType<typeof interiorPlan>; key: string } {
    const obs: Obstacle[] = [], sig: string[] = [ref.tier, ref.r.toFixed(2), String(b.placed.rot), dark ? 'd' : 'l'];
    for (const st of game.structures) {
      if (st.id === ref.st.id) continue;
      const lx = st.x - b.placed.x, lz = st.z - b.placed.z, def = KIT[st.kind];
      if (!def || Math.hypot(lx, lz) > ref.r) continue;
      { const odd = ((st.rot % 2) + 2) % 2 === 1, hx = (odd ? def.cellsZ : def.cellsX) * CELL / 2, hz = (odd ? def.cellsX : def.cellsZ) * CELL / 2; obs.push({ x: lx, z: lz, hx, hz, home: def.sleeps > 0, y: def.floorY }); }
      sig.push(`${st.id}@${Math.round(lx * 20)},${Math.round(lz * 20)}`);
    }
    const locks = standingDomes(game).find(d => d.id === ref.st.id)?.airlocks ?? [], angles = locks.filter(a => a.role !== 'vehicle').map(a => (a.off ? Math.atan2(a.inX - ref.st.x, a.inZ - ref.st.z) : a.angle)), vehicles = locks.filter(a => a.role === 'vehicle').map(a => a.angle);
    sig.push(angles.map(a => a.toFixed(2)).join('/'), 'v' + vehicles.map(a => a.toFixed(2)).join('/'), filtering);
    const key = sig.join('|'), hit = this._interiorCache.get(b.placed.id);
    if (hit && hit.key === key) return hit;
    for (const q of plantLayout(ref.tier, ref.r, filtering, { rot: b.placed.rot }).parts) {
      if (q.onShell || Math.hypot(q.x, q.z) > ref.r * 0.97) continue;
      const rr = q.shape === 'box' ? Math.hypot(q.w, q.d) / 2 : q.r;
      if (rr > 0.06) obs.push({ x: q.x, z: q.z, hx: rr, hz: rr });
    }
    // the arcology's control block: planned in the dome's own frame exactly as the builder draws it (buildkit/domeBuildings), then turned with the dome
    const cb0 = ref.tier === 'arcology' && vehicles.length ? controlBlockPlan(ref.tier, ref.r, vehicles[0] - b.placed.rot * Math.PI / 2) : null, cb = cb0 ? turnPlan(cb0, b.placed.rot * Math.PI / 2) : null;
    const plan = interiorPlan(ref.tier, ref.r, angles, obs, b.placed.rot + 1, vehicles, cb);
    // the plant's equipment is lit at night: a pool of light around every unit (the yard and gallery read as a working place, not a dark plane)
    { const big = plantLayout(ref.tier, ref.r, filtering, { rot: b.placed.rot }).parts.filter(q => !q.onShell && !q.high && q.shape === 'box' && q.h > 0.12 && Math.max(q.w, q.d) > 0.3 && Math.hypot(q.x, q.z) < ref.r * 1.8).sort((p, q) => Math.max(q.w, q.d) - Math.max(p.w, p.d)).slice(0, 8);
      // (the pool lies on the aisle side of each unit, in front of its doors, where the ground shows)
      for (const q of big) { const d = Math.hypot(q.x, q.z) || 1, m = Math.max(q.w, q.d), off = m / 2 + 0.5; plan.glows.push({ x: q.x - q.x / d * (off + 0.5), z: q.z - q.z / d * (off + 0.5), r: m * 0.8 + 1.1 }); if (plan.lamps.length < 26) plan.lamps.push({ x: q.x - q.x / d * (off + 0.35), z: q.z - q.z / d * (off + 0.35) }); } }
    // a big dome's working floor is lit like an airtight plant hall: soft wide pools down the aisle in front of the plant (and around the middle), clean and even
    if (ref.tier === 'arcology') { const yg = yardGeometry(ref.tier, ref.r, b.placed.rot); if (yg) for (const f of [0.35, 0.55, 0.75]) { const x = Math.sin(yg.phi) * ref.r * f, z = Math.cos(yg.phi) * ref.r * f; plan.glows.push({ x, z, r: 2.4 }); plan.lamps.push({ x: x + Math.cos(yg.phi) * 0.9, z: z - Math.sin(yg.phi) * 0.9 }); } }
    const made = { plan, key };
    this._interiorCache.set(b.placed.id, made);
    this.cover.invalidate();   // (the paving moved: the lawn is planted round it again)
    return made;
  }

  /** Wall-top sentry (people/wallPatrol): presentation only, one or two figures on a finished patrol deck when nobody of the household is posted to it and no raid is on. */
  private _patrol: { game: GameState | null; key: string; routes: PatrolRoute[]; armed: boolean; hostile: boolean; walkers: number } = { game: null, key: '', routes: [], armed: false, hostile: false, walkers: 0 };
  private _patrolWear: { key: string; wear: ReturnType<typeof wearForRole> | null } = { key: '', wear: null };
  private _patrolFigures(t: number): StaffFigure[] {
    const P = this._patrol;
    if (!P.routes.length || P.hostile) return [];
    const season = (seasonState.visual === 'winter' && !seasonState.climate.freeze ? 'fall' : seasonState.visual) as WearSeason;
    const key = `${season}|${P.armed}|${climateOfCold(seasonState.params.cold)}`;
    if (this._patrolWear.key !== key || !this._patrolWear.wear) this._patrolWear = { key, wear: dressForTask(wearForRole(90210, 'guard', { season, climate: climateOfCold(seasonState.params.cold), female: false, age: 38 }), 'watch', { season, climate: climateOfCold(seasonState.params.cold), armed: P.armed }) };
    const out: StaffFigure[] = [];
    P.routes.slice(0, Math.max(0, P.routes.length - P.walkers)).forEach((r, i) => out.push({ wear: this._patrolWear.wear!, pose: { ...patrolPose(patrolAt(r, t, i * 41, P.armed)), look: 0.25 * Math.sin(t * 0.3 + i) } }));
    return out;
  }
  private _springBox: THREE.Group | null = null;
  private _springAt: [number, number] | null = null;
  /**
   * The spring box (shop good `stock.spring_box`): a small stone box with a lid, drawn once the good is owned. The spring has no
   * map point of its own, so the box stands on the first open ground on a ring 9 to 14 u from the camp, preferring wet, low ground
   * (the creek side); it hides if a building later covers the spot.
   */
  private _syncSpringBox(game: GameState): void {
    const has = (game.stock.spring_box ?? 0) >= 1;
    if (!has) { if (this._springBox) this._springBox.visible = false; return; }
    if (!this._springAt) {
      let best: { x: number; z: number; score: number } | null = null;
      const seedA = game.seed % 628 / 100;
      for (let r = 9; r <= 14; r += 1.5) for (let k = 0; k < 16; k++) {
        const a = seedA + k * Math.PI / 8, px = this.camp.x + Math.cos(a) * r, pz = this.camp.z + Math.sin(a) * r;
        const [ox, oz] = this.openSpotNear(px, pz, 0.8);
        if (Math.hypot(ox - px, oz - pz) > 0.5) continue;
        if (this.onBuilding(ox, oz, SPRING_BOX_R) || this.onCamp(ox, oz, SPRING_BOX_R + 0.3) || this.onAccess(ox, oz, SPRING_BOX_R + 0.3) || this.onPerimeterLine(ox, oz, SPRING_BOX_R)) continue;
        const e = 0.25, slope = Math.hypot(this.groundAt(ox + e, oz) - this.groundAt(ox - e, oz), this.groundAt(ox, oz + e) - this.groundAt(ox, oz - e)) / (2 * e);
        const score = slope * 40 + this.groundAt(ox, oz) * 0.5 + Math.abs(r - 11) * 0.1 + creekDist(this.parcel.creek, ox, oz) * 0.05;
        if (!best || score < best.score) best = { x: ox, z: oz, score };
      }
      this._springAt = best ? [best.x, best.z] : [this.camp.x + 9, this.camp.z];
    }
    const [x, z] = this._springAt;
    if (!this._springBox) {
      this._springBox = buildSpringBox();
      // the apron faces downhill (+z local): turn it down the fall line of the ground
      const e = 0.4, gx = this.groundAt(x + e, z) - this.groundAt(x - e, z), gz = this.groundAt(x, z + e) - this.groundAt(x, z - e);
      this._springBox.rotation.y = Math.hypot(gx, gz) > 0.01 ? Math.atan2(-gx, -gz) : 0;
      this._root.add(this._springBox);
    }
    // seat it on the lowest ground under its footprint so no edge hovers
    let y = Infinity;
    for (const [dx, dz] of [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) y = Math.min(y, this.groundAt(x + dx, z + dz));
    this._springBox.position.set(x, y, z);
    this._springBox.visible = !this.onBuilding(x, z, SPRING_BOX_R * 0.6);
  }

  private _syncPatrol(game: GameState): void {
    const P = this._patrol, rings = game.perimeter;
    const key = `${rings.filter(r => r.finishedAt !== null).map(r => r.id + r.kind + r.pts.length).join(',')}|${game.structures.filter(s => /garage/.test(s.kind)).length}`;
    if (key !== P.key) { P.key = key; P.routes = patrolRoutes(game, this.groundAt); }
    P.game = game;
    P.armed = game.armory.guns.some(g => g.model !== 'ruger_1022');
    P.hostile = hostileAtGate(game.gate.pending) || this.doorLock === true || this.qaRaid;
    P.walkers = P.routes.length ? watchNow(game).filter(w => w.walk).length : 0;
  }

  /** People the felt layer stands at the roadside (game/felt), set by the canvas. */
  feltFolk: (() => readonly StaffFigure[]) | null = null;
  private _hired: Record<string, number> = {};
  /** The hired hands on every dressed site in view (people/siteCrew.ts). */
  private _hiredFigures(t: number): StaffFigure[] {
    const out: StaffFigure[] = [], { season, cold } = outdoors(), ctx = { season, climate: climateOfCold(cold) };
    for (const { group, crew } of sitesIn(this._ws.scene)) { const n = this._hired[crew.id] ?? 0; if (n > 0) out.push(...crewFigures(group, crew, n, t, ctx)); }
    return out;
  }
  /** The scenery people worth drawing: the nearest ones the layer has room for beside the household, none so far off that he is a dot. */
  private _nearFolk(l: StaffFigure[]): StaffFigure[] {
    const c = this._ws.camera.position, d = (f: StaffFigure): number => (f.pose.x - c.x) ** 2 + (f.pose.y - c.y) ** 2 + (f.pose.z - c.z) ** 2, k = FOLK[this._quality ?? 'medium'];
    const near = l.filter(f => d(f) < k.range * k.range);
    return near.length <= k.most ? near : near.sort((a, b) => d(a) - d(b)).slice(0, k.most);
  }

  /** The control block's staff (people/DomeStaff): scenery figures at the consoles and on the footpaths of every finished arcology. */
  private _staffFigures(t: number): StaffFigure[] {
    const out: StaffFigure[] = [];
    for (const b of this._built.values()) { const cb = b.cover && b.finished ? this._interiorCache.get(b.placed.id)?.plan.control : null; if (cb) out.push(...staffAt({ plan: cb, ox: b.placed.x, oz: b.placed.z, y: b.group.position.y + 0.01 }, t)); }
    return out;
  }

  /** A gravel drive in to the yard (else a two-track, and the truck stops at the gate). */
  private _drive = true;
  /** A corner lot's second drive (sim/sideRoad.ts), once it is ordered; `_sideOn`: it is in. */
  private _side: SidePlan | null = null;
  private _sideOn = false;
  /** A corner lot's crossroads, seen from its side road (region/crossroads.ts); null anywhere else. */
  private _cross: Crossroads | null = null;
  /** Which gate deliveries and visitors take while both stand. */
  private _byGate: { deliveries: 'front' | 'side'; visitors: 'front' | 'side' } = { deliveries: 'front', visitors: 'front' };
  private _gatesFor(site: LandSite): { deliveries: 'front' | 'side'; visitors: 'front' | 'side' } {
    const s = { site, seed: this._seed };
    return this._sideOn ? { deliveries: gateForTrip(s, this.access.yard.x, this.access.yard.z), visitors: gateForTrip(s, this.camp.x, this.camp.z) } : { deliveries: 'front', visitors: 'front' };
  }
  /** The bench in the ground now: the first drive's, and the second's where there is one. */
  private _bedNow(): RoadBed | null { return !this._drive ? null : this._sideOn ? bothBeds(this.plan, this._side) : roadBedOf(this.plan); }
  /** The gate a visitor stands at. */
  get visitorGate(): { x: number; z: number } { return this._sideOn && this._byGate.visitors === 'side' ? this._side!.plan.gate : this.access.gate; }
  /** The second drive's center line and gate while it stands (QA, audits). */
  get secondDrive(): { pts: Array<[number, number]>; gate: { x: number; z: number; rot: number }; joinS: number } | null { return this._sideOn ? { pts: this._side!.plan.pts.map(p => [p.x, p.z]), gate: this._side!.plan.gate, joinS: this._side!.joinS } : null; }

  /** The second gate was ordered, opened or closed up (sim/secondGate.ts): the bench goes into the ground or comes out, the drive and its gate are drawn, the truck and the traffic find their ways. */
  setSecondGate(site: LandSite): void {
    const was = this._side, wasOn = this._sideOn;
    this._side = site.entrance2 ? sidePlanOf({ site, seed: this._seed }, true) : null;
    this._sideOn = !!this._side && site.entrance2!.due === null;
    this._plannedBed = null;
    if (this._side === was && this._sideOn === wasOn) return;
    this._byGate = this._gatesFor(site);
    if (this._sideOn === wasOn && !this._sideOn) return;   // (ordered, not in yet: only the ground is spoken for)
    this.parcel.setRoadBed(this._bedNow());
    this._sideSeen++;
    if (this._quality) {
      const b = roadBedOf((this._side ?? was)!.plan).bbox;
      this.terrain.refresh(this._terrainSource, b[0], b[1], b[2], b[3]);
      this._refoot({ x0: b[0], z0: b[1], x1: b[2], z1: b[3] });
      this._plant(this._quality);
    }
    this._buildRoads();
    this.truck.dispose();
    this.truck = this._newTruck();
    this._tailKey = ''; this._stockKey = '';
    if (this._sideOn) this._startSideLife(); else { this._sideLife?.dispose(); this._sideLife = null; this.roadLife.meet(null); }
    if (this._perimArgs) this.syncPerimeter(this._perimArgs.runs, this._perimArgs.t, this._perimArgs.opts);
    this.paths.invalidate();
    this._ws.invalidateShadows();
  }
  private _sideSeen = 0;
  /** The traffic on the side road while the second gate stands (without one it is only a road: nothing passes). */
  private _sideLife: RoadTraffic | null = null;
  private _startSideLife(): void {
    if (this._sideLife || !this._cross) return;
    const cr = this._cross;
    this._sideLife = new RoadTraffic(this._ws.scene, cr.road, (x, z) => (Math.abs(x - this.county.x(z)) < ROAD_W ? this.countyY(x, z) : this.groundAt(x, z)), { world: cr.world, turn: cr.turn, share: SIDE_PASSERS, slots: 700_000 });
    this._sideLife.meet(this.roadLife); this.roadLife.meet(this._sideLife);
    if (this._quality) this._sideLife.setQuality(this._quality);
  }
  private _roadside: THREE.Group | null = null;
  private _roadsideKey = '';
  private _truckRoute(): Array<[number, number]> {
    if (this._drive) return this.access.drive;
    const inside = this.access.drive.filter(([x]) => x >= PARCEL_SIZE - 2.5);
    return inside.length >= 2 ? inside : this.access.drive.slice(0, 3);
  }

  /** QA: a scale figure standing on the road (or its deck) at (x, z). */
  qaFigure(x: number, z: number): void { this._root.add(scaleFigure(x, z, this._driveY(x, z) ?? this.groundAt(x, z))); }

  /**
   * QA: stand a scale figure on the county road's shoulder at `gz` (the road's z; `off` is how far from its center line, negative = the camp side), so an
   * eye-level road frame shows a person for scale (the family stays at camp, far from the road). Returns where it stands. Not in the game.
   */
  qaCountyFigure(gz: number, off = -0.9): [number, number] {
    const rx = this.county.x(gz), [fx, fz] = this.openSpotNear(rx + off, gz, 0.3);
    this.qaFigure(fx, fz);
    return [fx, fz];
  }

  private _bridgeDown = false;
  /** The bridge on the way in comes down (or goes back up): redraw the road without its deck and rails. */
  setBridgeDown(on: boolean): void {
    if (on === this._bridgeDown) return;
    this._bridgeDown = on;
    if (this._quality) this._buildRoads();
  }

  /** The road's own height where it leaves the ground: on a bridge deck, or inside a rock bore under the hill (null elsewhere, and while there is no drive). */
  private _driveY(x: number, z: number): number | null {
    if (!this._drive) return null;
    const spans = this.plan.structures.filter(sx => sx.kind === 'tunnel' || (!this._bridgeDown && (sx.kind === 'bridge1' || sx.kind === 'bridge')));
    const y = spans.length ? roadYAlong(this.plan.pts, spans, x, z) : null;
    if (y !== null || !this._sideOn) return y;
    const p = this._side!.plan, decks = p.structures.filter(sx => sx.kind === 'tunnel' || sx.kind === 'bridge1' || sx.kind === 'bridge');
    return decks.length ? roadYAlong(p.pts, decks, x, z) : null;
  }
  /**
   * The top surface somebody in a raid stands on: a bridge's deck, on the county road or on the drive, else the ground (a crew comes in by the road, and the
   * plain ground under a bridge is the creek bed). A rock bore is left out: over it, the hill is the top.
   */
  readonly roadTopAt = (x: number, z: number): number => {
    if (this.countyGaps.length && Math.abs(x - this.county.x(z)) < ROAD_W * 0.62) { const g = onGap(this.countyGaps, z); if (g) return Math.max(this._deckY(g, z), this.groundAt(x, z)); }
    if (this._drive && !this._bridgeDown) {
      const spans = this.plan.structures.filter(sx => sx.kind === 'bridge1' || sx.kind === 'bridge'), y = spans.length ? roadYAlong(this.plan.pts, spans, x, z) : null;
      if (y !== null) return Math.max(y, this.groundAt(x, z));
    }
    return this.groundAt(x, z);
  };
  /** The rails of the county road's bridges as boxes for the raid camera (heights over the deck, `roadTopAt`): it does not look through them at the men on the road. */
  roadBridgeBoxes(): Array<{ x0: number; z0: number; x1: number; z1: number; h: number; kind: 'building'; id: string }> {
    const out: ReturnType<HomesteadWorld['roadBridgeBoxes']> = [], W = (ROAD_W + 0.12) / 2;
    for (const g of this.countyGaps) {
      if (g.z1 < -40 || g.z0 > PARCEL_SIZE + 40) continue;
      for (let z = g.z0; z < g.z1; z += 0.75) {
        const m = Math.min(g.z1, z + 0.75), x = this.county.x((z + m) / 2);
        for (const s of [-1, 1]) out.push({ x0: x + s * W - 0.04, x1: x + s * W + 0.04, z0: z, z1: m, h: 0.24, kind: 'building', id: 'county_bridge' });
      }
    }
    return out;
  }
  /** Ground height for anything that drives the access road: the deck or the bore floor where the road leaves the ground. */
  private readonly _roadGround = (x: number, z: number): number => this._driveY(x, z) ?? this.groundAt(x, z);

  /** The family chose another entrance (before the drive): plan the road from it, redraw it and send the truck the new way. */
  replan(site: LandSite): void {
    this._suburban = (site.acres ?? 40) <= 5;
    const plan = roadPlanFor(site, this._seed, this.parcel);
    if (plan === this._baseRef) return;
    this._baseRef = plan;
    this._portKey = '';
    this._drawn = null;
    this.plan = plan; this._roadRev++;
    this.access = accessFromPlan(plan);
    this.parcel.setRoadBed(this._bedNow());
    this._buildRoads();
    this.truck.dispose();
    this.truck = this._newTruck();
    this.plow.setRoute(this.access.drive);
    this._ws.invalidateShadows();
  }

  private _previewRoad: THREE.Mesh | null = null;
  /** Draw the road from a candidate entrance (z on the property line) as an amber line, or take it away (null). */
  previewEntrance(site: LandSite, z: number | null): void {
    this.previewLine(z === null ? null : roadPlanFor({ ...site, entrance: z }, this._seed, this.parcel).pts.map(p => [p.x, p.z] as [number, number]));
  }
  /** Draw a candidate road as an amber line on the ground, or take it away (null). */
  previewLine(line: ReadonlyArray<readonly [number, number]> | null): void {
    if (this._previewRoad) { this._root.remove(this._previewRoad); this._previewRoad.geometry.dispose(); this._previewRoad = null; }
    if (!line) return;
    const m = new THREE.Mesh(buildRibbon(line.map(p => [p[0], p[1]] as [number, number]), 0.2, this.groundAt, 0.06, 2), new THREE.MeshBasicMaterial({ color: 0xffb030, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.renderOrder = 5;
    this._previewRoad = m;
    this._root.add(m);
  }

  /** The drive went in (or the place has none yet): redraw it and send the truck the new way. */
  setDrive(on: boolean): void {
    if (on === this._drive) return;
    this._drive = on;
    // the bench goes into the ground (or, if the drive is gone, comes out): redraw the land along it, replant the banks, redraw the road
    const bed = this._bedNow(), b = (roadBedOf(this.plan)).bbox;
    this.parcel.setRoadBed(bed);
    if (this._quality) {
      this.terrain.refresh(this._terrainSource, b[0], b[1], b[2], b[3]);
      this._refoot({ x0: b[0], z0: b[1], x1: b[2], z1: b[3] });
      this._plant(this._quality);
    }
    this._buildRoads();
    this.truck.dispose();
    this.truck = this._newTruck();
    this._tailKey = '';
    this.plow.setRoute(this.access.drive);
  }

  /**
   * Spots for what came with the land (house, barn, well, septic): the house
   * by the camp facing the drive, the rest around it on open, level ground
   * that's the family's own and clear of the creek, the drive and each other.
   */
  siteImprovements(list: ReadonlyArray<{ id: string; kind: string }>, query: SiteQuery, anchor?: { x: number; z: number }): Record<string, { x: number; z: number; rot: number }> {
    const mine = new Set(list.map(x => x.id));
    const placed: Placed[] = [...this._built.values()].map(b => b.placed).filter(p => !mine.has(p.id));
    return improvementSpots(list, query, this.camp, placed, anchor);
  }

  private _plannedBed: { plan: RoadPlan; bed: RoadBed } | null = null;
  /** Does the road (built or only planned) cut a bank or lay a fill over this ground? Nothing is staked there: the bench would bury or strand it. */
  onRoadBed(x: number, z: number): boolean {
    if (this._plannedBed?.plan !== this.plan) this._plannedBed = { plan: this.plan, bed: bothBeds(this.plan, this._side) };
    return bedMoves(this._plannedBed.bed, this._naturalH, x, z);
  }

  /** Does the access (county road, driveway, yard) come within `m` of this rectangle? */
  private _touchesAccess(r: { x0: number; z0: number; x1: number; z1: number }, m: number): boolean {
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) if (this.onAccess(r.x0 + (r.x1 - r.x0) * i / 8, r.z0 + (r.z1 - r.z0) * j / 8, m)) return true;
    return false;
  }

  /** Is (x, z) on the county road or the driveway (plus `pad`)? */
  onAccess(x: number, z: number, pad = 0): boolean {
    if (onCountyRoad(this.county, x, z, pad)) return true;
    const a = this.access, b = a.box, m = DRIVE_W / 2 + pad;
    if (x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m && distToLine(a.driveQ, x, z) < m) return true;
    if (this._side && this._onSecond(x, z, m)) return true;
    return Math.hypot(x - a.yard.x, z - a.yard.z) < 0.8 + pad;
  }

  private _secondQ: { of: SidePlan; q: Array<[number, number]>; box: [number, number, number, number] } | null = null;
  /** Is (x, z) within `m` of the second drive's center line (from the day it is ordered: nothing is staked in its way)? */
  private _onSecond(x: number, z: number, m: number): boolean {
    if (this._secondQ?.of !== this._side) { const a = accessFromPlan(this._side!.plan); this._secondQ = { of: this._side!, q: a.driveQ, box: a.box }; }
    const { q, box: b } = this._secondQ!;
    return x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m && distToLine(q, x, z) < m;
  }

  /** The street frontage plan (null off a suburban lot), cached on the drive and the home square. */
  private _frontagePlan(): FrontagePlan | null {
    if (!this._suburban) return null;
    const h = this.home, d = this.access.drive, key = `${h.x0},${h.z0},${h.x1},${h.z1}|${d.length}|${d[0]?.join(',')}|${d.at(-1)?.join(',')}`;
    if (key !== this._frontKey || !this._frontPlan) {
      this._frontKey = key;
      this._frontPlan = planFrontage({ roadX: z => this.county.x(z), rect: h, drive: d, driveW: DRIVE_W, skipZ: z => this.countyGaps.length > 0 && onGap(this.countyGaps, z) !== null });
    }
    return this._frontPlan;
  }
  /** Is (x, z) on the suburban street frontage (curb to sidewalk, apron, mailbox) within `pad`? */
  onFrontage(x: number, z: number, pad = 0): boolean {
    const p = this._frontagePlan();
    return !!p && onFrontage(p, z2 => this.county.x(z2), x, z, pad);
  }
  private _buildFrontage(): void {
    if (this._frontage) { this._roads.remove(this._frontage); disposeFrontage(this._frontage); this._frontage = null; }
    const plan = this._frontagePlan();
    if (!plan) return;
    this._frontage = buildFrontage(plan, this.groundAt, (x, z) => this.onPerimeterLine(x, z, 0.12) || this.onBuilding(x, z, 0.1, false));
    this._roads.add(this._frontage);
  }

  /** The county road's own bridges: where it crosses water or a cut, found from the ground and the creek. */
  private _findCountyGaps(): CountyGap[] { return countyGapsFor(this.parcel, this.county); }
  private _deckY(g: CountyGap, z: number): number {
    return countyDeckY(this.parcel, this.county, g, z);
  }
  /** Height of the county road's surface at (x, z): the deck over a gap, else the ground. */
  countyY(x: number, z: number): number {
    const g = this.countyGaps.length ? onGap(this.countyGaps, z) : null;
    return g ? this._deckY(g, z) : this.groundAt(x, z);
  }

  /** Road + driveway ribbons draped on the rendered terrain, and the gate. */
  private _buildRoads(): void {
    this._roads.traverse(o => { if (o !== this._roads) (o as THREE.Mesh).geometry?.dispose(); });
    this._roads.clear();
    // the county road the region's way (gravel, blacktop, caliche); the drive is gravel (caliche in the desert)
    const mud = <M extends THREE.Material>(m: M): M => { m.defines = { ...m.defines, SEA_MUD: '', SEA_MUD_UV: '' }; return m; };   // mud season: the surface goes soft and the tire tracks hold water (season patch)
    const pale = (this.regionWorld.drive ?? (this.regionWorld.road === 'caliche' ? 'caliche' : 'gravel')) === 'caliche', mat = mud(driveMaterial(pale ? roadMaterial('caliche') : gravelMaterial()));
    // crowned surface with a rolled shoulder that runs out under the ground; the verge tint and its fade into the grass ride on vertex colors, so the road gets its own material (textures shared)
    const roadMat = mud(vergeMaterial(roadMaterial(this.regionWorld.road)));
    const onDeck = (z: number) => this.countyGaps.length > 0 && onGap(this.countyGaps, z) !== null;
    const line = roadLine(this.county, 1), te = this.county.end?.kind === 'tee' ? this.county.end : null;
    if (te) for (let z = te.z - te.dir * 0.6; te.dir * (te.z - z) < 14; z -= te.dir * 0.1) line.push([this.county.x(z), z]);
    if (te) { line.sort((a, b) => a[1] - b[1]); for (let i = line.length - 1; i > 0; i--) if (line[i][1] - line[i - 1][1] < 0.04) line.splice(i, 1); }
    const road = new THREE.Mesh(buildCrownedRibbon(line, ROAD_W, (x, z) => this.countyY(x, z), (_x, z) => (onDeck(z) ? 0 : 1)), roadMat);
    const track = this._drive ? mat : trackMaterial(this.regionWorld.road === 'caliche' || this.regionWorld.drive === 'caliche');
    road.receiveShadow = true; this._roads.add(road);
    // a corner lot's second road, running in from the country behind to the crossroads
    const sideRd = this.county.side;
    if (sideRd) {
      // (it stops at the edge of the county road, on whichever side it meets it; the cross road of a T runs on through)
      const tee = this.county.end?.kind === 'tee', out = sideRd.x0 > PARCEL_SIZE, from = out ? sideRd.x0 + ROAD_W * 0.42 : sideRd.x0;
      const pts: Array<[number, number]> = [], end = sideRd.x1 - (tee || out ? 0 : ROAD_W * 0.42);
      // (close rows round a T, which lies past the terrain's fine core: with a row a unit the creases of the ground between two rows stood through the road)
      const jx = tee ? this.county.x(this.county.end!.z) : NaN;
      for (let x = from; x < end; x += Math.abs(x - jx) < 14 ? 0.1 : 1) pts.push([x, sideRd.z(x)]);
      pts.push([end, sideRd.z(end)]);
      const lane = new THREE.Mesh(buildCrownedRibbon(pts, ROAD_W * 0.86, (x, z) => this.groundAt(x, z), () => 1), roadMat);
      lane.receiveShadow = true; this._roads.add(lane);
    }
    if (this.county.end?.kind === 'tee' && sideRd) this._roads.add(buildCorners(this.county, this.groundAt, roadMat));
    if (this.county.end?.kind === 'dead') this._roads.add(...buildRoadEnd(this.county, this.groundAt, roadMat));
    if (this._cross) this._roads.add(buildCrossroads(this._cross, this.groundAt, roadMat));
    this._roads.traverse(o => { if ((o as THREE.Mesh).material === roadMat) o.renderOrder = -1; });   // (the road fades into its verge, so it is drawn with the see-through things: first among them, under the shadows and tracks laid on it)
    if (sideRd) this._roads.add(stopSigns(this.county, this.groundAt));
    if (this.countyGaps.length) this._roads.add(buildCountyBridges(this.countyGaps.map(g => ({ z0: g.z0, z1: g.z1, deckY: (z: number) => this._deckY(g, z), x: this.county.x, width: ROAD_W })), this.groundAt));
    // (the end is rounded with a second drive joining near it too: the round of gravel at the join covers a drive's width, not the last steps past it, and they ended in a square cut)
    // the way in: a curved ribbon on the benched ground, with its banks, rails, culverts, crossings and portals (game/region/roadWorks.ts)
    this._roads.add(buildRoadWorks(this._drawn ?? this.plan, this.groundAt, { built: this._drive, bridgeDown: this._bridgeDown, surface: mat, track, driveW: DRIVE_W, natural: (x, z) => this.parcel.naturalH(x, z), endTaper: this._drawn ? 0 : DRIVE_W * 0.8, mouthAt: this._sideOn ? [this._side!.mouthS, this._side!.joinS] : undefined, yard: yardGravelMaterial(pale), grain: pale ? 2 : 1.5 }));
    // the ranch gate on the property line stands square to the drive there (the drive leaves the line at an angle, and bends), and gives way to a wall's own gate once there is one
    const gate = buildGate(DRIVE_W);
    const { gate: gp } = this.access;
    const gh = headingAt(this.access.drive, arcNear(this.access.drive, [gp.x, gp.z]));
    gate.position.set(gp.x, this.groundAt(gp.x, gp.z), gp.z);
    gate.rotation.y = Math.atan2(-gh[1], gh[0]);
    gate.visible = !this._wallGateAtEntry;
    this._ranchGate = gate;
    this._roads.add(gate);
    // a corner lot's second drive, from the side road to where it meets the first one, and its own ranch gate
    this._ranchGate2 = null;
    if (this._sideOn) {
      const sp = this._side!.plan, line = sp.pts.map(p => [p.x, p.z] as [number, number]), g2 = buildGate(DRIVE_W), h2 = headingAt(line, arcNear(line, [sp.gate.x, sp.gate.z]));
      this._roads.add(buildRoadWorks(sp, this.groundAt, { built: true, surface: mat, track, driveW: DRIVE_W, natural: (x, z) => this.parcel.natural(x, z).h, endTaper: 0, joins: true, grain: pale ? 2 : 1.5 }));
      // (where the two run together the corner between them is worn to gravel by the trucks that cut it)
      const flare = new THREE.Mesh(buildJoinFlare(line, this.plan.pts.map(p => [p.x, p.z] as [number, number]), DRIVE_W / 2, this.groundAt), yardGravelMaterial(pale));
      flare.name = 'drive_junction'; flare.receiveShadow = true; flare.renderOrder = 2; this._roads.add(flare);
      g2.position.set(sp.gate.x, this.groundAt(sp.gate.x, sp.gate.z), sp.gate.z);
      g2.rotation.y = Math.atan2(-h2[1], h2[0]);
      g2.visible = !this._wallGateAt2;
      this._ranchGate2 = g2;
      this._roads.add(g2);
    }
    // (nothing writes to a road after it is laid: half-width normals and colors, each corner kept once)
    this._roads.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) weldExact(slim16(m.geometry)); });
    this._buildFrontage();
    if (!this._roads.parent) this._ws.scene.add(this._roads);
  }

  /**
   * Deliveries: a newly delivered order sends the truck in; the stockpile at
   * the yard shows what is in stock less what is still on the truck.
   */
  updateDeliveries(dt: number, game: GameState, speedK: number): void {
    for (const o of game.orders) {
      if (o.status !== 'delivered' || this._seenOrders.has(o.id)) continue;
      this._seenOrders.add(o.id);
      // orders already delivered when the world loads don't replay
      if (this._clock > 0.5) this.truck.enqueue(o.lines);
    }
    this._syncTruckTail();
    this.truck.setWinter(seasonState.params.snow > 0.25);
    this.truck.update(dt, speedK);
    // the lake skins over and freezes when the sim says so (sim/waterfront lakeIce), not by the calendar alone
    this.lakes.setIce(waterBody(game) ? lakeIceDrawn(ICE_COVER[lakeIce(game)], seasonState.params.ice) : -1, dt);
    {
      // the blade rides on a real vehicle of the fleet (sim/plowing); the drifts follow the sim's closure clock
      const rig = this._drive && game.stock.plow >= 1 ? plowRig(game) : null;
      this.plow.update(dt, { rig: rig ? rig.kind : null, snow: seasonState.params.snow, closed: roadClosedFor(game), day: dayIndex(game.clock.t), hour: hourOf(game.clock.t), speedK });
    }
    this._syncGateHouse(game.stock.gate_house >= 1);
    this._syncGuardCars(parkedCars(game), dt);
    // deliveries left at the road (no drive yet), by the gate
    const rs = emptyStock();
    for (const r of game.roadside ?? []) for (const l of r.lines) rs[l.material] += l.qty * (1 - r.done / r.hours);
    const rsKey = MATERIAL_IDS.map(m => Math.min(Math.ceil(rs[m]), 40)).join(',');
    if (rsKey !== this._roadsideKey) {
      this._roadsideKey = rsKey;
      if (this._roadside) { this._root.remove(this._roadside); this._roadside.traverse(o => (o as THREE.Mesh).geometry?.dispose()); this._roadside = null; }
      if (MATERIAL_IDS.some(m => rs[m] > 0)) {
        for (const m of MATERIAL_IDS) rs[m] = Math.ceil(rs[m]);
        const g = buildStockpile(rs), gp = this.access.gate;
        g.position.set(gp.x - 1.2, this.groundAt(gp.x - 1.2, gp.z - 1.4), gp.z - 1.4);
        this._roadside = g;
        this._root.add(g);
      }
    }
    const pending = this.truck.onTruck(), shown = emptyStock();
    for (const m of MATERIAL_IDS) shown[m] = Math.max(0, game.stock[m] - pending[m]);
    const key = MATERIAL_IDS.map(m => Math.min(shown[m], 40)).join(',');
    this._clearCampProps();
    if (key === this._stockKey) return;
    this._stockKey = key;
    if (this._stockpile) { this._root.remove(this._stockpile); this._stockpile.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    const y = this.access.yard;
    const g = weldKit(buildStockpile(shown), () => true);
    // beside the truck's stopping place (it pulls up along the yard's camp side)
    g.position.set(y.x - 0.4, this.groundAt(y.x, y.z - 1), y.z - 1.35);
    this._stockpile = g;
    this._root.add(g);
    this._clearCampProps();
    this._ws.invalidateShadows();
  }

  /** Does the world rect touch a building's footprint (porch included, domes excluded: they hide the camp on their own), grown by `pad`? */
  private _footClash(x0: number, x1: number, z0: number, z1: number, pad: number): boolean {
    for (const b of this._built.values()) {
      if (b.cover) continue;
      const r = b.fpPorch;
      if (x1 > r.x0 - pad && x0 < r.x1 + pad && z1 > r.z0 - pad && z0 < r.z1 + pad) return true;
    }
    return false;
  }

  /** Does a perimeter line (a hedge, a fence, a wall) pass within `pad` of the box (its corners, edge midpoints and center)? */
  private _boxOnLine(x0: number, x1: number, z0: number, z1: number, pad: number): boolean {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [mx, z0], [mx, z1], [x0, mz], [x1, mz], [mx, mz]]) if (this.onPerimeterLine(x, z, pad)) return true;
    return false;
  }

  /** The built set the camp props were last cleared against. */
  private _propsClearKey = '';
  private _yardClash = false;
  /**
   * A building staked beside the starter camp must not have the camp's props against its porch: the chore yard (woodpile, line posts, light poles, table) is not drawn
   * while any of its solids is within a hand of a footprint, and the delivery stockpile slides to the nearest clear spot (or goes if none).
   * Look only; the sim and the walkers' keep-out boxes are unchanged. Re-run when a building is added or removed.
   */
  private _clearCampProps(): void {
    const key = [...this._built.values()].filter(b => !b.cover).map(b => b.placed.id).join('|') + '#' + this._runIds;   // (gfx116: and the fence runs: a stack slid onto a hedge line by a later fence)
    const sp = this._stockpile;
    if (key === this._propsClearKey && !(sp && sp.userData.cleared === undefined)) return;
    this._propsClearKey = key;
    const c = this.camp, cs = Math.cos(c.rot), sn = Math.sin(c.rot), PAD = 0.1;
    const rects: Array<{ x: number; z: number; hx: number; hz: number }> = [...YARD_BOXES.map(b => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, hx: (b.x1 - b.x0) / 2, hz: (b.z1 - b.z0) / 2 })), ...YARD.poles.map(p => ({ x: p.x, z: p.z, hx: 0.012, hz: 0.012 })), { x: YARD.line.x0, z: YARD.line.z, hx: 0.012, hz: 0.04 }, { x: YARD.line.x1, z: YARD.line.z, hx: 0.012, hz: 0.04 }];
    let clash = false;
    for (const r of rects) {
      // camp-local -> world (the camp group's yaw); the rotated box's axis-aligned bound is a little generous, which is the margin wanted
      const wx = c.x + r.x * cs + r.z * sn, wz = c.z - r.x * sn + r.z * cs, ex = Math.abs(cs) * r.hx + Math.abs(sn) * r.hz, ez = Math.abs(sn) * r.hx + Math.abs(cs) * r.hz;
      if (this._footClash(wx - ex, wx + ex, wz - ez, wz + ez, PAD)) { clash = true; break; }
    }
    this._yardClash = clash;
    this._snapCamp();
    if (sp) {
      const base = sp.userData.base ?? (sp.userData.base = sp.position.clone());
      const box = new THREE.Box3();
      const SHIFTS: Array<[number, number]> = [[0, 0], [0.5, 0], [-0.5, 0], [0, -0.5], [0, 0.5], [1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1.5, 0], [-1.5, 0], [0, -1.5], [2.2, 0], [-2.2, 0], [0, -2.2]];
      let placed = false;
      for (const [dx, dz] of SHIFTS) {
        sp.position.set(base.x + dx, this.groundAt(base.x + dx, base.z + dz), base.z + dz);
        sp.updateMatrixWorld(true);
        box.setFromObject(sp);
        // (gfx116: and off every fence, hedge and wall line: a firewood stack stood against a hedge with its roof in the leaves)
        if (!this._footClash(box.min.x, box.max.x, box.min.z, box.max.z, PAD) && !this._boxOnLine(box.min.x, box.max.x, box.min.z, box.max.z, 0.16)) { placed = true; break; }
      }
      sp.visible = placed;
      sp.userData.cleared = placed;
      if (!placed) sp.position.copy(base);
    }
  }

  /** (Re)build the terrain mesh at a quality tier. */
  setQuality(q: Quality): void {
    if (q === this._quality) return;
    const trimWas = detailGeometryOn();
    setDetailTier(q);
    this._quality = q;
    setFigureDetail(q);
    // the trim geometry (gutters, railings, window heads) is built on Medium and High: rebuild every building when the tier crosses that line
    if (trimWas !== detailGeometryOn()) {
      for (const b of this._built.values()) this._rebuild(b, b.opts);
      // (a rebuilt building starts at stage 0: draw the ones under construction at their stage again at once, not a frame later; QA's full-quality frames switch tiers on every request)
      if (this._lastStructures.length) this.syncProgress(this._lastStructures, this._lastHands);
    }
    this.roadLife.setQuality(q); this._sideLife?.setQuality(q);
    this.livestock.setQuality(q);
    this.wildlife.setQuality(q);
    this.dogs.setQuality(q);
    this.cats.setQuality(q);
    this.contact.setQuality(q);
    this._bandKey = '';
    // (where the county road bends away past a corner, the fine core is carried that way over the first of the bend, and is narrower across, so it costs the same: the road's bench needs its half-unit cells)
    const lay = this.parcel.layout?.road, bend = lay === 'bendL' ? -14 : lay === 'bendR' ? 14 : 0;
    this.terrain.build({
      source: this._terrainSource,
      kind: this.regionWorld.kind, cx: this.center.x, cz: this.center.z + bend, ...this._survey(),
      core: { x: PARCEL_SIZE / 2 + (bend ? 50 : 70), z: PARCEL_SIZE / 2 + (bend ? 36 : 22) }, quality: q, waterY: regionWaterY(this.regionWorld.kind),
    });
    this.ridges.build({ kind: this.regionWorld.kind, look: regionLookFor(this.regionWorld.kind), cx: this.center.x, cz: this.center.z, half: R_MAX, height: (x, z) => this.parcel.sample(x, z).h, quality: q });
    const gc = this.terrain.groundColors();
    if (gc) this.cover.configure({ kind: this.regionWorld.kind, sampler: this._coverSampler, grass: gc.grass, dryGrass: gc.dryGrass, flush: gc.flush, straw: gc.straw, terrainDry: gc.dry, terrainDull: gc.dull });
    this.cover.setQuality(q);
    this._plant(q);
    this._water(q);
    this._buildRoads();
    this.atmos.setQuality(q);
    this.paths.setQuality(q);
    this._ws.invalidateShadows();
  }

  /** Parcel trees (near, detailed) inside the margin; regional far trees beyond it. */
  /** Is (x, z) in (or within `m` of) a dome's open crater or the moat around its skirt? Trees and ground cover keep out. */
  /** QA: force the arcology's plant yard roof state for a shot (null: the game's own state, interlocks included). */
  private _roofQA: RoofState | null = null;
  private _airlockQA: AirlockLook | null = null;
  /** QA: the yard's service airlock look (doors slid open, cycling lamps); null: sealed. */
  setYardAirlockLook(s: AirlockLook | null): void { this._airlockQA = s; for (const [, f] of this._domePlants) { this._root.remove(f.group); f.dispose(); } this._domePlants.clear(); }
  setYardRoofLook(s: RoofState | null): void { this._roofQA = s; for (const [, f] of this._domePlants) { this._root.remove(f.group); f.dispose(); } this._domePlants.clear(); }
  /** The kill zone around every dome (owner, 2026-11-21): no tree, shrub or rock within about 40 ft (2 units) of the shell's base or of the apron and the road's end, so the approach is open ground. */
  private _portZones: PortFrame[] = [];
  private _inKillZone(x: number, z: number): boolean {
    for (const b of this._built.values()) if (b.cover && Math.hypot(x - b.placed.x, z - b.placed.z) < KIT[b.placed.kind].cellsX * CELL / 2 + KILL_ZONE) return true;
    for (const f of this._portZones) if (onApron(f, x, z, KILL_ZONE)) return true;
    return false;
  }
  private _inPit(x: number, z: number, m = 0): boolean { for (const c of this._pitCircles) { const d = Math.hypot(x - c[0], z - c[1]); if (d < c[2] + m && d >= c[3] - m) return true; } return false; }

  private _plant(q: Quality): void {
    const margin = TREE_MARGIN;
    const inHome = (x: number, z: number) => x > -margin && x < PARCEL_SIZE + margin && z > -margin && z < PARCEL_SIZE + margin;
    const blocked = (x: number, z: number) => this.onBuilding(x, z, 0.6, true, true) || this.onCamp(x, z, 0.6) || this.onAccess(x, z, 0.5) || this.onFrontage(x, z, 0.3) || this.onPerimeterLine(x, z, 0.25) || this._inPit(x, z, 0.4) || this._inKillZone(x, z);
    // the home square, then each bought neighbor parcel (its own id range; the home square's ids never change). The natural ground under the grid is read once for the land owned;
    // each replant reads again only what has been graded (docs/perf/speed146.md)
    const land = this._landKey();
    if (this._treeGround.land !== land) this._treeGround = { land, kept: Array.from({ length: 2 + 2 * this._ownedLand.length }, newKept) };
    const kept = this._treeGround.kept;
    const plantAll = (density: number, block: (x: number, z: number) => boolean) => [
      ...planParcelTrees(this.parcel, { margin, density, blocked: block, kept: kept[0] }),
      ...planUnderstory(this.parcel, { margin, density, blocked: block, kept: kept[1] }),
      ...this._ownedLand.flatMap((r, k) => {
        const o = { margin, density, rect: r, idBase: 1_000_000 * (k + 1), blocked: (x: number, z: number) => inHome(x, z) || block(x, z) };
        return [...planParcelTrees(this.parcel, { ...o, kept: kept[2 + 2 * k] }), ...planUnderstory(this.parcel, { ...o, kept: kept[3 + 2 * k] })];
      }),
    ];
    // (a lot with relief carries about twice the classic parcel's trees: Low plants a third of them, Medium most)
    // (a trunk is kept 0.6 u off a building; a big crown reaches 1 to 1.5 u, so a tree whose crown would cover much of a roof is not planted: it stands further off)
    const crownClear = (t: ParcelTree) => { const r = crownRadius(t); return r < 0.5 || !this.onBuilding(t.x, t.z, CROWN_OVER * r, true, true); };
    const specs = plantAll(this.parcel.lot ? (q === 'low' ? 0.35 : q === 'medium' ? 0.85 : 1) : q === 'low' ? 0.5 : 1, blocked).filter(crownClear);
    for (const t of specs) t.y = this.terrain.surfaceAt(t.x, t.z) - 0.03;
    this._planted = specs;
    // lookups cover every tree a full-density plan has (marks made on High survive a switch to Low): Low plans the rest only when a tree it does not draw is asked for
    this._treeById = new TreeIndex(specs, q === 'low' ? () => plantAll(1, (x, z) => this.onBuilding(x, z, 0.6, true, true) || this.onCamp(x, z, 0.6) || this.onAccess(x, z, 0.5)).filter(crownClear) : undefined);
    this._plantForest();
    this._shrubCtx = { q, inHome, blocked };
    this._shrubLineKey = this._linesKey();
    this._plantShrubs(q, inHome, blocked);
    const inside = (x: number, z: number) => inHome(x, z) || this._inOwned(x, z);
    // Neighboring farmsteads (houses, hay barns, corrals, poplar windbreaks)
    const kind = this.regionWorld.kind, wy = regionWaterY(kind);
    const farmTrees: FarmTree[] = [];
    this._insideHome = inside;
    this._buildFarms(t => farmTrees.push(t), inside);
    // The regional trees depend only on the quality, the land you own, the drive and yard (`access`), the camp clearing and the farm trees; a replant for
    // anything else (a building, a pit, a fence) leaves them as they are, so they are not rebuilt (about 100 to 190 ms a replant on the dev box).
    const farExtra = farmTrees.map(t => ({ x: t.x, y: this.groundAt(t.x, t.z) - 0.05, z: t.z, h: t.h, sp: t.sp }));
    const farKey = `${q}|${this._sideSeen}|${JSON.stringify(this._ownedLand)}|${this.parcel.campClear?.join(',') ?? ''}|${farExtra.map(t => `${t.x},${t.y},${t.z},${t.h},${t.sp}`).join(';')}`;
    if (this._farBuilt?.key !== farKey || this._farBuilt.access !== this.access) {
      this._farBuilt = { key: farKey, access: this.access };
      this._buildFarTrees(q, wy, kind, farExtra, inside);
    }
    this.cover.invalidate();
  }

  /** What the natural ground's cover depends on besides the parcel itself (the terrain is fixed when the world is made): the land owned and the camp's clearing. */
  private _landKey(): string { return `${JSON.stringify(this._ownedLand)}|${this.parcel.campClear?.join(',') ?? ''}|${this.parcel.sparseCover ? 1 : 0}`; }
  private _shrubSites: { key: string; sites: ShrubSites } | null = null;
  /** The natural ground under the tree grids (`parcelTrees.readerOf`): one entry per planner and rect. */
  private _treeGround: { land: string; kept: KeptGround[] } = { land: '', kept: [] };

  private _farBuilt: { key: string; access: unknown } | null = null;
  private _buildFarTrees(q: Quality, wy: number | null, kind: RegionKind, farExtra: FarTreeOptions['extra'], inside: (x: number, z: number) => boolean): void {
    const margin = TREE_MARGIN;
    this.farTrees.build({
      extra: farExtra,
      // (the regions other than the Mountain West carry their own lie and woods out past the place: the far trees stand on it)
      kind, look: regionLookFor(kind),
      sample: (x, z) => this.parcel.relief === 'benches' ? this.parcel.region.sample(x, z) : this.parcel.natural(x, z),
      height: (x, z) => this.parcel.relief === 'benches' ? this.parcel.region.height(x, z) : this.parcel.naturalH(x, z),
      cx: this.center.x, cz: this.center.z, siteW: PARCEL_SIZE, siteH: PARCEL_SIZE, r0: margin + 2,
      waterY: wy, quality: q,
      blocked: (x, z) => inside(x, z) || onFarmstead(this.farms, x, z, 2.5) || this.onAccess(x, z, 1.2),
    });
  }

  /**
   * What the ground cover may grow on: nothing through a building (and a skirt around it), the camp, the drive and county road, a fence or
   * wall line, a retaining wall, water, a path (it thins to a worn edge), a barn's paddock (trodden bare), or a crop field.
   */
  private readonly _coverSampler: CoverSampler = {
    height: (x, z) => this.terrain.surfaceAt(x, z) + (this._links?.earthY(x, z) ?? 0),   // (grass grows on the earth banked at a tunnel mouth, not up through it)
    at: (x, z): CoverSample => {
      const c = this.terrain.coverAt(x, z);
      let density = 1, worn = 0;
      for (const b of this._built.values()) {
        if (b.under || b.cover) continue;
        const r = b.fpPorch, dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1), d = Math.hypot(dx, dz);
        if (d < 0.7) { density = Math.min(density, d < 0.22 ? 0 : (d - 0.22) / 0.48 * 0.6); worn = Math.max(worn, 0.35 * (1 - d / 0.7)); }
        if (PADDOCK.test(b.placed.kind) && d < 1.1) { density = Math.min(density, 0.1); worn = Math.max(worn, 0.8 * (1 - d / 1.1)); }
      }
      const cd = Math.hypot(x - this.camp.x, z - this.camp.z);
      if (cd < 1.7) { density = Math.min(density, cd < 1.2 ? 0 : (cd - 1.2) / 0.5 * 0.6); worn = Math.max(worn, 0.5 * (1 - cd / 1.7)); }
      if (this._pitCircles.length && this._inPit(x, z, 0.5)) density = 0;
      if (this._links?.bare(x, z)) density = 0;      // (a tunnel's airlock, cutting and headwall)
      const dome = this._underDome(x, z);
      if (dome && !this._roomOf(dome)?.free(x - dome.placed.x, z - dome.placed.z)) density = 0;      // (paving, props and floors under a shell; an earthen dome has a floor and no lawn)
      if (this._inServiceLock(x, z)) density = 0;      // (a steel floor and a slab: no ground cover in the service lock or the plant yard)
      if (this.onAccess(x, z, 0.35)) density = 0;
      else if (this.onAccess(x, z, 0.8)) density = Math.min(density, 0.45);
      if (density > 0) {
        if (this.onPerimeterLine(x, z, 0.2)) density = 0;
        else if (this.onPerimeterLine(x, z, 0.5)) density = Math.min(density, 0.5);
      }
      if (density > 0) {
        const pd = this.paths.distTo(x, z);
        if (pd < 0.45) { density = Math.min(density, pd < 0.14 ? 0 : (pd - 0.14) / 0.31 * 0.7); worn = Math.max(worn, 0.55 * (1 - pd / 0.45)); }
        if (this.walls.blocks(x, z) || this.stream.depthAt(x, z) > 0.01) density = 0;
        if (this.parcel.pond && this.parcel.pondOff(x, z) < 0.15) density = 0;
        const ly = this.parcel.lakeY;
        if (ly !== null && ly !== undefined && this.terrain.surfaceAt(x, z) < ly + 0.1) density = 0;
      }
      return { forest: c.forest, field: c.field, density, worn, ...(dome ? { lawn: true } : {}) };
    },
    garden: (x, z, size) => { for (const b of this._built.values()) if (b.cover && Math.hypot(Math.max(x - b.placed.x, 0, b.placed.x - x - size), Math.max(z - b.placed.z, 0, b.placed.z - z - size)) < KIT[b.placed.kind].cellsX * CELL / 2) return true; return false; },
    bed: (x, z) => { const b = this._underDome(x, z); return b ? this._roomOf(b)?.bed(x - b.placed.x, z - b.placed.z) ?? -1 : -1; },
  };
  /** The dome whose shell stands over (x, z). */
  private _underDome(x: number, z: number): Built | null {
    for (const b of this._built.values()) if (b.cover && Math.hypot(x - b.placed.x, z - b.placed.z) < KIT[b.placed.kind].cellsX * CELL / 2) return b;
    return null;
  }
  private readonly _rooms = new WeakMap<object, PlantRoom>();
  /** Where plants may grow on a dome's floor (fx/domeInteriorPlan `plantRoom`); null before its floor is planned. */
  private _roomOf(b: Built): PlantRoom | null {
    const plan = this._interiorCache.get(b.placed.id)?.plan;
    if (!plan || tierOfKind(b.placed.kind) === 'earthen') return null;
    let r = this._rooms.get(plan); if (!r) this._rooms.set(plan, r = plantRoom(plan));
    return r;
  }

  /** The neighbors' farmsteads, their line fences and the power line: rebuilt whole when a farm burns. */
  private _buildFarms(tree: (t: FarmTree) => void = () => {}, insideHome: (x: number, z: number) => boolean = this._insideHome): void {
    this._props?.dispose();
    const kind = this.regionWorld.kind, wy = regionWaterY(kind);
    const props = new RegionalProps(this._ws.scene, kind);
    const slope = (x: number, z: number) => this.parcel.region.slope(x, z);
    // (farmland 83: the paddock fence and hedgerow stop short of the county road and the creek)
    const crk = this.parcel.creek;
    const onRoadOrWater = (x: number, z: number) => onCountyRoad(this.county, x, z, 1.6) || creekDist(crk, x, z) < 2.6 || (wy !== null && this.parcel.region.height(x, z) < wy + 0.15);
    for (const f of this.farms) buildFarmstead(f, kind, props, this.groundAt, slope, tree, onRoadOrWater);
    this.terrain.setFarmsteads(this.farms.filter(f => !f.burned).map(f => [f.x, f.z, f.rot] as const));
    // the neighbors' line fences, the region's way (wire on T-posts, split rail, stone walls, woven wire)
    const creek = this.parcel.creek;
    // (no fence or pole stands on the county road's bridges or down the cut it spans)
    const overGap = (x: number, z: number) => this.countyGaps.length > 0 && Math.abs(x - this.county.x(z)) < 8 && onGap(this.countyGaps, z) !== null;
    buildLineFences(planLineFences(this.county.x, ROAD_W / 2, -330, PARCEL_SIZE + 330), this.regionWorld.fence, props, this.groundAt,
      (x, z) => onFarmstead(this.farms, x, z, 1.5) || sideRoadDist(this.county.side, x, z) < ROAD_W / 2 + 0.8 || (Math.abs(x - this.county.x(z)) < 3 && pastRoadEnd(this.county, z, -1)) || overGap(x, z) || this.parcel.pondOff(x, z) < 1 || creekDist(creek, x, z) < 2.2 || (wy !== null && this.parcel.region.height(x, z) < wy + 0.15) || insideHome(x, z),
      (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); });
    if (this.regionWorld.powerline) buildPowerline(props, this.groundAt, (x, z) => onFarmstead(this.farms, x, z, 4) || (wy !== null && this.parcel.region.height(x, z) < wy + 0.3) || insideHome(x, z));
    props.finish();
    this._props = props;
  }

  /** The neighbor farmsteads' felt-layer looks (game/felt: boarded up, left empty): rebuilt whole only when a look changes. */
  setFarmLooks(looks: ReadonlyArray<{ variant: string }>): void {
    let changed = false;
    this.farms.forEach((f, i) => {
      const v = looks[i]?.variant;
      const want = v === 'boarded' || v === 'empty' ? v : undefined;
      if (f.variant !== want) { f.variant = want; changed = true; }
    });
    if (!changed) return;
    this._buildFarms();
    this._ws.invalidateShadows();
  }

  /** What the felt layer needs to place its marks (game/felt/markPlacement.ts). */
  feltHost(): PlaceHost {
    const wy = this.parcel.region.waterY ?? -Infinity;
    return {
      size: PARCEL_SIZE, camp: this.camp, groundAt: this.groundAt,
      ...(this._runs.length ? { wallX: Math.max(...this._runs.flatMap(r => r.pts.map(p => p[0]))) } : {}),
      roadX: z => this.county.x(z), roadHalf: ROAD_W / 2, gateZ: this._truckRoute()[0][1],
      creekPt: (u, lat = 0) => creekXZ(this.parcel.creek, u, this.parcel.creek.zAt(u) + lat), creekNear: (x, z) => creekNear(this.parcel.creek, x, z), creekWaterY: (x, z) => creekY(this.parcel.creek, x, z), creekFar: this.parcel.creek.frame ? (x, z) => creekDist(this.parcel.creek, x, z) : undefined,
      farms: this.farms,
      roofOf: id => { const b = this._built.get(id); return b ? roofOf(b.group) : null; },
      boxOf: id => {
        const b = this._built.get(id); if (!b) return undefined;
        const b3 = new THREE.Box3().setFromObject(b.group);
        return { cx: (b3.min.x + b3.max.x) / 2, cz: (b3.min.z + b3.max.z) / 2, w: b3.max.x - b3.min.x, d: b3.max.z - b3.min.z, y0: b3.min.y, h: b3.max.y - b3.min.y };
      },
      blocked: (x, z) => this.onBuilding(x, z, 0.4, false, true) || this.onAccess(x, z, 0.5) || this.onCamp(x, z, 1.2) || onFarmstead(this.farms, x, z, 0.5),
      water: (x, z) => (x >= 0 && x <= PARCEL_SIZE && z >= 0 && z <= PARCEL_SIZE && this.parcel.isCreek(x, z)) || this.parcel.region.height(x, z) < wy + 0.05 || (this.parcel.lakeY !== null && this.parcel.lakeY !== undefined && this.terrain.surfaceAt(x, z) < this.parcel.lakeY + 0.1),
      stands: (x, z, r) => {
        // a conifer's boughs hang low; under a broadleaf a tent stands well enough beside the trunk
        for (const t of this.treeSpecs) { const k = r + (t.kind === 'conifer' ? 0.6 : 0.24) * t.scale * t.sx + 0.03, dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz < k * k) return true; }
        for (const o of this._lowObstacles) { const k = r + o.r * 0.85, dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz < k * k) return true; }
        for (const w of [...this.stream.willowSpots(), ...this.lakes.willowSpots()]) if (Math.hypot(w.x - x, w.z - z) < w.r * 0.9 + r) return true;
        return this.onPerimeterLine(x, z, r + 0.05) || this.onFrontage(x, z, r);
      },
    };
  }

  /** Neighbor farms that have burned (sim/neighborLife.burnedFarms, in farm order): rebuild their props charred. */
  setBurnedFarms(flags: readonly boolean[]): void {
    let changed = false;
    this.farms.forEach((f, i) => { const b = !!flags[i]; if (!!f.burned !== b) { f.burned = b; changed = true; } });
    if (!changed) return;
    this._buildFarms();
    this._ws.invalidateShadows();
  }

  private _planted: ParcelTree[] = [];

  /**
   * Sagebrush on the dry, open benches and willow thickets on the creek
   * banks (landscape audit: the two shrubs that make Mountain West ground
   * read as itself). Seeded per cell; clear of buildings, the camp, the
   * drive, fences and the timber.
   */
  private _shrubCtx: { q: Quality; inHome: (x: number, z: number) => boolean; blocked: (x: number, z: number) => boolean } | null = null;
  private _shrubLineKey = '';
  /** Where the fence lines run (the ground lines shrubs keep off). */
  private _linesKey(): string { return this._runs.filter(r => !underground(r.kind)).map(r => `${r.id}:${r.pts.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(';')}`).join('|'); }
  /** A fence line moved or grew without a new id: plant only the bank clumps and sage again (cheap; the woods stay), so no crown stands on the new line. */
  private _replantShrubsIfLinesMoved(): void {
    if (!this._shrubCtx) return;
    const k = this._linesKey();
    if (k === this._shrubLineKey) return;
    this._shrubLineKey = k;
    this._plantShrubs(this._shrubCtx.q, this._shrubCtx.inHome, this._shrubCtx.blocked);
  }
  private _plantShrubs(q: Quality, inHome: (x: number, z: number) => boolean, blocked: (x: number, z: number) => boolean): void {
    const rw = this.regionWorld, key = `${q}|${this._landKey()}`;
    if (this._shrubSites?.key !== key) {
      const rects = [{ x0: -TREE_MARGIN, z0: -TREE_MARGIN, x1: PARCEL_SIZE + TREE_MARGIN, z1: PARCEL_SIZE + TREE_MARGIN }, ...this._ownedLand];
      this._shrubSites = { key, sites: planShrubSites(this.parcel, rw, rects, inHome, q === 'low' ? 0.35 : q === 'medium' ? 0.7 : 1) };
    }
    const { sage, willow, rocks } = placeShrubs(this._shrubSites.sites, {
      blocked, inKillZone: (x, z) => this._inKillZone(x, z), onPerimeterLine: (x, z, pad) => this.onPerimeterLine(x, z, pad),
      trunkClear: trunkIndex(this.treeSpecs), underCrown: crownIndex(this.treeSpecs),   // (collide-18: no clump or sage stands inside a trunk)
      sown: (x, z) => this.terrain.coverAt(x, z).field > 0.3, groundAt: this.groundAt,
    });
    this.sage.build(sage, q);
    this.willow.build(willow, q);
    if (this.parcel.lot) this._lotFeatures(rocks, q, blocked, rw.rocks.color);
    this.rocks.build(rocks, rw.rocks.color, q);
    this._lowObstacles = [...rocks.map(r => ({ x: r.x, z: r.z, r: 0.7 * r.s, h: 0.12 })), ...sage.map(r => ({ x: r.x, z: r.z, r: 0.6 * r.s, h: 0.2 * r.s + 0.06 })), ...willow.map(r => ({ x: r.x, z: r.z, r: 0.6 * r.s, h: 0.5 }))];
  }

  private _faces: ReturnType<typeof cliffFaces> | null = null;
  private _cliffLook: { color: number; q: Quality } | null = null;
  private _cliffKey = '';
  /** The face segments the wall strip is drawn along: the lot's faces less the footprints of any rock tunnel's portals (game/terrain/portalCuts.ts). */
  cliffSegments(): ReturnType<typeof cliffFaces> { return this._faces ? cutFaces(this._faces, portalBoxes(this._runs, CUT, this._cuts)) : []; }
  /** The cuttings a rock tunnel's mouths are opened in (game/terrain/portalCuts.ts), and the key of the layout they were made for. */
  private _cuts: PortalCut[] = [];
  private _cutsKey = '';
  private _syncCuttings(runs: readonly PerimeterRun[]): void {
    const cuts = this.parcel.lot ? portalCuttings(runs, (x, z) => this.parcel.naturalH(x, z)) : [];
    const key = cuts.map(c => `${c.runId}:${c.end}:${c.x.toFixed(2)},${c.z.toFixed(2)},${c.len.toFixed(2)}`).join('|');
    if (key === this._cutsKey) return;
    const was = this._cuts;
    this._cutsKey = key; this._cuts = cuts;
    this.parcel.setCuttings(cuts);
    for (const c of [...was, ...cuts]) { const b = cuttingBox(c); this.terrain.refresh(this._terrainSource, b[0], b[1], b[2], b[3]); }
    for (const g of this._runGroups.values()) g.key = '';
    this._ws.invalidateShadows();
    if (this._faces) this._buildCliffs();
  }
  private _buildCliffs(): void {
    if (!this._faces || !this._cliffLook) return;
    const boxes = portalBoxes(this._runs, CUT, this._cuts);
    this._cliffKey = boxes.map(b => `${b.x.toFixed(2)},${b.z.toFixed(2)},${b.fx.toFixed(3)},${b.fz.toFixed(3)}`).join('|');
    this.cliffs.build(cutFaces(this._faces, boxes), this._cliffLook.color, this._cliffLook.q);
  }
  /**
   * What a lot adds to its ground (docs/terrain/cliff_walls.md): a rock wall strip along each face (the mesh cell would smear it into a ramp), talus
   * boulders at the foot of a face, and a few stacked-slab outcrops on its bare ground. Seeded by the parcel, merged / instanced.
   */
  private _lotFeatures(rocks: RockSpec[], q: Quality, blocked: (x: number, z: number) => boolean, rockColor: number): void {
    const lot = this.parcel.lot!, h = this.home, pad = 4;
    const rect = { x0: h.x0 - pad, z0: h.z0 - pad, x1: h.x1 + pad, z1: h.z1 + pad };
    this._faces ??= standingFaces(cliffFaces(lot.h, (x, z) => this.parcel.naturalH(x, z), rect, {}, lot.rock));
    const faces = this._faces;
    this._cliffLook = { color: rockColor, q };
    this._buildCliffs();
    const rnd = mulberry32(this.parcel.seed * 9173 + 41), keep = q === 'low' ? 0.4 : q === 'medium' ? 0.75 : 1;
    // talus: loose boulders along the foot of each face, a few steps out
    for (let i = 0; i < faces.length; i += 3) {
      const f = faces[i];
      if (rnd() > 0.55 * keep) continue;
      const t = rnd(), x0 = f.ax + (f.bx - f.ax) * t, z0 = f.az + (f.bz - f.az) * t, off = 0.35 + 1.1 * rnd() * rnd();
      const px = x0 + f.nx * off, pz = z0 + f.nz * off;
      if (blocked(px, pz) || this.parcel.isCreek(px, pz) || this.parcel.cliffAt(px, pz)) continue;
      rocks.push({ x: px, y: this.groundAt(px, pz), z: pz, s: 0.1 + 0.2 * rnd() * rnd(), flat: rnd() < 0.3 ? 1 : 0, rot: rnd() * 6.28, tone: rnd() });
    }
    // outcrops: a stack of two or three bedded slabs where the ground is bare rock but not a face
    let made = 0;
    for (let tries = 0; tries < 160 && made < Math.round(7 * keep); tries++) {
      const x = h.x0 + (h.x1 - h.x0) * rnd(), z = h.z0 + (h.z1 - h.z0) * rnd();
      if (lot.rock(x, z) < 0.3 || this.parcel.lotSlope(x, z) > 0.7 || blocked(x, z) || this.parcel.isCreek(x, z)) continue;
      made++;
      const base = 0.22 + 0.3 * rnd(), n = 2 + Math.floor(rnd() * 3), rot = rnd() * 6.28;
      for (let k = 0; k < n; k++) {
        const a = rot + k * 2.1, r = k === 0 ? 0 : base * (0.5 + 0.5 * rnd());
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = base * (k === 0 ? 1 : 0.55 + 0.3 * rnd());
        if (blocked(px, pz)) continue;
        rocks.push({ x: px, y: this.groundAt(px, pz) + (k === 2 ? 0.12 * base : 0), z: pz, s, flat: k === 0 || rnd() < 0.5 ? 1 : 0, rot: rnd() * 6.28, tone: 0.2 + 0.6 * rnd() });
      }
    }
  }

  /** Rocks and shrubs (crown radius): an eye-level camera must not stand inside one. */
  private _lowObstacles: Array<{ x: number; z: number; r: number; h?: number }> = [];
  /** Rocks, sagebrush and willow clumps with their crown radius and height: the cutscene camera treats them as cover that hides a figure behind them. */
  get lowCover(): ReadonlyArray<{ x: number; z: number; r: number; h?: number }> { return this._lowObstacles; }
  /** Neighbor parcels the family has bought (their trees are planted near and detailed, markable). */
  private _ownedLand: Array<{ x0: number; z0: number; x1: number; z1: number }> = [];
  private _inOwned(x: number, z: number): boolean { return this._ownedLand.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1); }

  /** Land bought: replant so its trees are near ones (markable, fellable), and mark its corners. */
  setOwnedLand(rects: ReadonlyArray<{ x0: number; z0: number; x1: number; z1: number }>): void {
    const key = JSON.stringify(rects);
    if (key === JSON.stringify(this._ownedLand)) return;
    this._ownedLand = rects.map(r => ({ ...r }));
    if (this._quality) {
      // (land you own is no longer somebody's crop)
      for (const o of this._ownedLand) this.terrain.refresh(this._terrainSource, o.x0, o.z0, o.x1, o.z1);
      this._plant(this._quality);
    }
    this._buildCornerPins();
  }

  /**
   * What each neighbor parcel is, measured from the land: timber where the
   * trees are thick, creek bottom where the creek runs through, hay ground on
   * the level flats along it, dry grazing on the rest.
   */
  surveyLand(parcels: ReadonlyArray<{ id: string; rect: { x0: number; z0: number; x1: number; z1: number } }>): Record<string, 'timber' | 'creek_bottom' | 'hay' | 'grazing'> {
    const out: Record<string, 'timber' | 'creek_bottom' | 'hay' | 'grazing'> = {};
    for (const p of parcels) {
      const r = p.rect;
      let forest = 0, creek = 0, flat = 0, n = 0;
      for (let x = r.x0 + 3; x < r.x1; x += 6) for (let z = r.z0 + 3; z < r.z1; z += 6) {
        const s = this.parcel.natural(x, z);
        forest += s.forest; n++;
        if (creekDist(this.parcel.creek, x, z) < 8) creek++;
        if (this.parcel.region.slope(x, z) < 0.06) flat++;
      }
      out[p.id] = creek / n > 0.08 ? 'creek_bottom' : forest / n > 0.3 ? 'timber' : flat / n > 0.6 ? 'hay' : 'grazing';
    }
    return out;
  }

  /** Wildfire: trees standing within ≈ 24 m of each building (defensible space is the ground you've cleared). */
  fuelNear(list: ReadonlyArray<{ id: string; x: number; z: number }>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const st of list) {
      let n = 0;
      for (const t of this.treeSpecs) if (Math.abs(t.x - st.x) < 4 && Math.abs(t.z - st.z) < 4 && Math.hypot(t.x - st.x, t.z - st.z) < 4) n++;
      out[st.id] = n;
    }
    return out;
  }

  private _pins: THREE.Group | null = null;
  /** Survey pins at the corners of the land you own: an iron pin in a cap, a lath with orange flagging. */
  private _buildCornerPins(): void {
    if (this._pins) { this._ws.scene.remove(this._pins); this._pins.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }
    const g = new THREE.Group();
    const corners = new Set<string>();
    for (const r of [this.home, ...this._ownedLand]) for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) corners.add(`${x},${z}`);
    const lath = new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.9 }), flag = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.7, side: THREE.DoubleSide });
    for (const c of corners) {
      const [x, z] = c.split(',').map(Number);
      if (x === PARCEL_SIZE) continue;                         // the road side
      const y = this.groundAt(x, z);
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, 0.004), lath); stake.position.set(x, y + 0.1, z); g.add(stake);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.012), flag); f.position.set(x + 0.02, y + 0.19, z); g.add(f);
    }
    this._ws.scene.add(g);
    this._pins = g;
  }

  /** (Re)build the near forest from the planted trees, less the ones the family has cut. */
  private _plantForest(): void {
    if (!this._quality) return;
    this.treeSpecs = this._planted.filter(t => !this._down.has(t.id));
    this.forest.build(this.treeSpecs, this._quality, this.regionWorld.trees.palettes);
  }

  /** A parcel tree by id (standing or not). */
  treeById(id: number): ParcelTree | undefined {
    return this._treeById.get(id);
  }

  /**
   * The standing tree a ray points at: the trunk (or the lower crown) passing
   * nearest the ray, nearest the eye first. Null if none within reach.
   */
  pickTree(ray: THREE.Ray): ParcelTree | null {
    let best: ParcelTree | null = null, bestD = Infinity;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), onRay = new THREE.Vector3(), onSeg = new THREE.Vector3();
    for (const t of this.treeSpecs) {
      if (t.x < -0.5 || t.z < -0.5 || t.x > PARCEL_SIZE + 0.5 || t.z > PARCEL_SIZE + 0.5) continue;
      const hgt = 3 * t.scale * t.sy;
      a.set(t.x, t.y, t.z); b.set(t.x, t.y + hgt * 0.75, t.z);
      ray.distanceSqToSegment(a, b, onRay, onSeg);
      const d = onRay.distanceTo(onSeg), reach = trunkRadius(t.scale, t.kind) + 0.25 * t.scale * Math.min(1, (onSeg.y - t.y) / (hgt * 0.4));
      if (d > reach) continue;
      const along = onRay.distanceTo(ray.origin);
      if (along < bestD) { bestD = along; best = t; }
    }
    return best;
  }

  // ── Perimeter ─────────────────────────────────────────────────────────
  private _runs: readonly PerimeterRun[] = [];
  private readonly _runGroups = new Map<string, { key: string; group: THREE.Group }>();
  private _runIds = '';
  private _tunnelKey = '';
  private _worksKey = '';

  /** Is (x, z) within `pad` of a planned perimeter line (trees are cleared off fence lines)? */
  onPerimeterLine(x: number, z: number, pad = 0): boolean {
    for (const r of this._runs) {
      // a tunnel goes under the trees; only its exit hatch needs a clear spot
      if (underground(r.kind)) { for (const e of r.kind === 'escape_tunnel' ? [r.pts[r.pts.length - 1]] : [r.pts[0], r.pts[r.pts.length - 1]]) if (Math.hypot(e[0] - x, e[1] - z) < (PERIMETER[r.kind].bore ? 0.9 : 0.18) + pad) return true; continue; }
      if (closestOnLine(r.pts, x, z).d < pad) return true;
    }
    return false;
  }

  /** Is (x, z) within `pad` of a standing solid fence or wall line (not a walkway, a wall-top or a tunnel)? The placement tool keeps a graded pad off it. */
  onSolidLine(x: number, z: number, pad = 0): boolean {
    for (const r of this._runs) {
      const d = PERIMETER[r.kind];
      if (!d || !(d.blocks.people >= 0.5) || d.walkway || d.wallTop || underground(r.kind) || r.pts.length < 2) continue;
      if (closestOnLine(r.pts, x, z).d < pad) return true;
    }
    return false;
  }

  /** The bunker room a tunnel starts from, and so its floor level. */
  private _tunnelDatum(r: PerimeterRun): number {
    const [x, z] = r.pts[0];
    for (const b of this._built.values()) {
      if (!b.under) continue;
      const f = footprint(KIT[b.placed.kind], b.placed.x, b.placed.z, b.placed.rot, false);
      if (x > f.x0 - 0.03 && x < f.x1 + 0.03 && z > f.z0 - 0.03 && z < f.z1 + 0.03) return b.under.datum;
    }
    return this._naturalH(x, z) - DEPTH;
  }

  /** Escape tunnel tool: where a tunnel clicked at (x, z) would leave its room (a free wall), or why it can't. */
  tunnelStartAt(x: number, z: number): { pt: [number, number] } | { problem: string } {
    const placed = [...this._built.values()].map(b => b.placed);
    const starts = this._runs.filter(r => r.kind === 'escape_tunnel').map(r => r.pts[0]);
    const inRoom = placed.some(p => isUnderground(KIT[p.kind]) && (() => { const f = footprint(KIT[p.kind], p.x, p.z, p.rot, false); return x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1; })());
    const s = tunnelStart(x, z, placed, starts);
    if (!s) return { problem: TUNNEL_PROBLEM_TEXT[inRoom ? 'no_wall' : 'no_room'] };
    return { pt: s.pt };
  }

  /** Floor level of a tunnel starting at pts[0] (its bunker's; QA poses). */
  tunnelFloorAt(pts: ReadonlyArray<[number, number]>, s = 0): number {
    const datum = this._tunnelDatum({ pts } as unknown as PerimeterRun);
    return s <= 0 ? datum : floorAt(tunnelPath(pts, datum, this._naturalH).samples, s);
  }

  /** Water a tunnel can't pass under: the creek channel (its line, with a margin, on and off the parcel) and the stream. */
  private readonly _underWater = (x: number, z: number): boolean =>
    creekDist(this.parcel.creek, x, z) < this.parcel.creek.halfWidth + 0.45 || this.parcel.isCreek(x, z) || this.stream.depthAt(x, z) > 0;

  /** Escape tunnel tool: why this route won't do (null = it will). */
  tunnelRouteProblem(pts: ReadonlyArray<[number, number]>): string | null {
    if (pts.length < 2) return null;
    const placed = [...this._built.values()].map(b => b.placed);
    const p = tunnelProblem(pts, this._tunnelDatum({ pts: pts as [number, number][] } as PerimeterRun), this._naturalH, this._underWater, placed);
    return p ? TUNNEL_PROBLEM_TEXT[p] : null;
  }

  /**
   * A long tunnel has dozens of bulbs; a few real lights follow the eye
   * through it, sitting in the nearest bulbs (dim, warm), so it reads as
   * pools of light with dark between at the cost of four lights.
   */
  private _tLights: THREE.PointLight[] = [];
  /** The four bulbs are leased from the scene's fixed light reserve (lightReserve.ts; a raid takes them back): the point-light count never changes, so the lit shaders compile once. */
  private _ensureTunnelLights(): void {
    this._tLights = LightReserve.of(this._ws.scene).lease('tunnel', 4, 0);
    for (const l of this._tLights) { l.color.setHex(0xffdcb0); l.distance = 1.5; l.decay = 1.7; }
  }
  private _poolTunnelLights(): void {
    this._ensureTunnelLights();
    const cam = this._ws.camera.position;
    const below = cam.y < this.groundAt(cam.x, cam.z) - 0.12;
    const near: THREE.Vector3[] = [];
    if (below) for (const [id, g] of this._runGroups) {
      if (!['escape_tunnel', 'underground_passage'].includes(this._runs.find(r => r.id === id)?.kind ?? '')) continue;
      for (const p of (g.group.userData.lamps ?? []) as THREE.Vector3[]) if (Math.abs(p.x - cam.x) < 6 && Math.abs(p.z - cam.z) < 6) near.push(p);
    }
    near.sort((a, b) => a.distanceToSquared(cam) - b.distanceToSquared(cam));
    this._tLights.forEach((l, i) => { const p = near[i]; l.intensity = p ? 0.32 : 0; if (p) l.position.copy(p); });
  }

  /** A tunnel's graded floor along its route (cached; depends on its bunker's floor and the land). */
  private readonly _paths = new Map<string, { key: string; samples: PathSample[] }>();
  /** Tree cover at a tunnel's exit (how it is hidden). */
  private _exitWoods(r: PerimeterRun): number { const e = r.pts[r.pts.length - 1]; return this.tunnelExitWoods(e[0], e[1]); }

  /** How wooded a tunnel exit's spot is (0–1), from the trees actually standing around it. */
  tunnelExitWoods(x: number, z: number): number {
    let n = 0;
    for (const t of this.treeSpecs) if (Math.abs(t.x - x) < 1.6 && Math.abs(t.z - z) < 1.6 && Math.hypot(t.x - x, t.z - z) < 1.6) n++;   // within ≈ 10 m
    return Math.min(1, n / 5);
  }

  private _pathOf(r: PerimeterRun): PathSample[] {
    const datum = this._tunnelDatum(r), key = `${datum.toFixed(3)}|${r.pts.join(';')}`;
    const c = this._paths.get(r.id);
    if (c?.key === key) return c.samples;
    const samples = tunnelPath(r.pts, datum, this._naturalH).samples;
    this._paths.set(r.id, { key, samples });
    return samples;
  }

  /** Underground view: the vault's top comes off so the tunnel shows cut open. */
  private _applyTunnelView(g: THREE.Group): void {
    // a passage is hidden: from above only the covers of its hatches show; the vault is drawn in the underground view
    for (const o of g.children) { if (g.userData.passage && o.userData.part !== 'surface') o.visible = this._under; else if (o.userData.part === 'upper') o.visible = !this._under; }
  }

  private _channels = new Map<string, { key: string; ch: MoatChannel }>();
  private _moatCuts = new Map<string, { key: string; pieces: PerimeterRun[] }>();
  /** Per moat piece id: [its start, its end] is a rock cut (the water closes in a rounded pool there). */
  private _moatCaps = new Map<string, readonly [boolean, boolean]>();
  /** The runs as drawn: a moat that crosses a rock face is cut into the wet pieces either side of it (ids `<id>~<n>`; the other kinds pass through). */
  private _wetMoats(runs: readonly PerimeterRun[]): readonly PerimeterRun[] {
    if (!this.parcel.lot || !runs.some(r => r.kind === 'moat')) return runs;
    const out: PerimeterRun[] = [];
    for (const r of runs) {
      if (r.kind !== 'moat' || r.pts.length < 2) { out.push(r); continue; }
      const key = JSON.stringify(r.pts) + JSON.stringify(r.gates), hit = this._moatCuts.get(r.id);
      let pieces = hit?.key === key ? hit.pieces : null;
      if (!pieces) {
        const dry = moatDryRanges(r.pts, (x, z) => this.parcel.cliffAt(x, z));
        const total = polyLength(r.pts);
        pieces = dry.length === 0 ? [r] : splitMoat(r.pts, dry).map((pc, k) => {
          this._moatCaps.set(`${r.id}~${k}`, [pc.from > 1e-6, pc.from + polyLength(pc.pts) < total - 1e-3]);
          return {
          ...r, id: `${r.id}~${k}`, pts: pc.pts.map(p => [p[0], p[1]] as [number, number]),
          gates: r.gates.filter(g => g.at >= pc.from && g.at <= pc.from + polyLength(pc.pts)).map(g => ({ ...g, at: g.at - pc.from })),
        }; });
        this._moatCuts.set(r.id, { key, pieces });
      }
      out.push(...pieces);
    }
    return out;
  }
  /** Fences, hedges and walls drawn as built (hedges by growth); berms and ditches shape the terrain. */
  private _perimArgs: { runs: readonly PerimeterRun[]; t: number; opts: Parameters<HomesteadWorld['syncPerimeter']>[2] } | null = null;
  syncPerimeter(runsIn: readonly PerimeterRun[], t: number, opts: { lit?: boolean; sensors?: boolean; /** The gate kit on the drive (sim/gateSecurity.ts). */ gateKit?: { sally: boolean; intercom: boolean; motor: boolean; signs?: boolean }; /** Each moat's water (sim/waterWorks `moatStates`). */ moats?: Record<string, { level: number; frozen: boolean }> } = {}): void {
    this._runs = runsIn;
    this._frontage?.setBlocked((x, z) => this.onPerimeterLine(x, z, 0.12) || this.onBuilding(x, z, 0.1, false));
    this._perimArgs = { runs: runsIn, t, opts };
    this._syncCuttings(runsIn);
    if (this._faces && portalBoxes(runsIn, CUT, this._cuts).map(b => `${b.x.toFixed(2)},${b.z.toFixed(2)},${b.fx.toFixed(3)},${b.fz.toFixed(3)}`).join('|') !== this._cliffKey) this._buildCliffs();   // (a rock tunnel's portal cuts the wall strip out of its footprint)
    this.corridors.sync(runsIn);
    // a moat is dug in earth, not through a rock face: the water is drawn in the wet pieces between the cuts (game/terrain/moatCuts.ts)
    const runs = this._wetMoats(runsIn);
    const lit = opts.lit ?? true, sensors = opts.sensors ?? false;
    const hostOf = (r: PerimeterRun) => (PERIMETER[r.kind].wallTop ? runs.find(x => x.id === r.hostId)?.kind ?? '' : '');
    // razor wire on a wall with a patrol deck is drawn on the deck's outer rail (perimeterGeometry 'wall_walk')
    const hostRazor = (r: PerimeterRun) => PERIMETER[r.kind].wallTop && !!runs.find(x => x.id === r.hostId)?.razor;
    // the gate kit belongs to the first way in (the first finished vehicle gate the drive meets), and every gate on the drive is built along the drive (gateKitLayout.ts)
    const drive = this.access.drive, entry = entryGate(runs, drive);
    const wantKit = !!opts.gateKit && (opts.gateKit.sally || opts.gateKit.intercom || opts.gateKit.motor || opts.gateKit.signs);
    const driveKey = `${this._sideOn ? this._sideSeen : '-'}:${drive.length}:${drive[0]?.[0].toFixed(2)}:${drive[drive.length - 1]?.[1].toFixed(2)}`;
    const kitOf = (r: PerimeterRun) => wantKit && entry?.runId === r.id ? { ...opts.gateKit!, at: entry.gate.at } : undefined;
    const kitKeyOf = (r: PerimeterRun) => { const k = kitOf(r); return k ? `${k.sally ? 1 : 0}${k.intercom ? 1 : 0}${k.motor ? 1 : 0}${k.signs ? 1 : 0}@${k.at.toFixed(2)}` : ''; };
    this._entry = entry; this._entrySally = !!opts.gateKit?.sally;
    this._wallGateAtEntry = !!entry && Math.hypot(entry.crossing.x - this.access.gate.x, entry.crossing.z - this.access.gate.z) < 1.5;
    if (this._ranchGate) this._ranchGate.visible = !this._wallGateAtEntry;
    const drive2 = this._sideOn ? this._side!.plan.pts.map(p => [p.x, p.z] as [number, number]) : null, entry2 = drive2 ? entryGate(runs, drive2) : null, gp2 = this._side?.plan.gate;
    this._wallGateAt2 = !!entry2 && Math.hypot(entry2.crossing.x - gp2!.x, entry2.crossing.z - gp2!.z) < 1.5;
    if (this._ranchGate2) this._ranchGate2.visible = !this._wallGateAt2;
    // (a wall or drain that reaches a dome ends at its edge: the key holds where the domes stand so a dome staked later redraws the runs)
    const domeSig = [...this._built.values()].filter(b => b.cover).map(b => `${b.placed.id}@${b.placed.x},${b.placed.z}`).join(';');
    const deckOn = (r: PerimeterRun) => !PERIMETER[r.kind].wallTop && runs.some(x => x.hostId === r.id);
    const ids = runs.map(r => r.id).join(',');
    // a covered bridge stands over a moat: the water runs on under it (the gap in the line is the bridge's footing, not a dam), so a moat gate that a bridge covers is not a gap in the dig or the water
    const bridges = runs.filter(b => b.kind === 'covered_bridge' && b.pts.length > 0).map(b => [b.pts.reduce((a, p) => a + p[0], 0) / b.pts.length, b.pts.reduce((a, p) => a + p[1], 0) / b.pts.length] as const);
    const openGates = (r: PerimeterRun) => r.kind !== 'moat' || !bridges.length ? r.gates : r.gates.filter(g => {
      let acc = 0, gx = r.pts[0][0], gz = r.pts[0][1];
      for (let i = 1; i < r.pts.length; i++) { const l = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); if (g.at <= acc + l || i === r.pts.length - 1) { const t = l > 0 ? Math.max(0, Math.min(1, (g.at - acc) / l)) : 0; gx = r.pts[i - 1][0] + (r.pts[i][0] - r.pts[i - 1][0]) * t; gz = r.pts[i - 1][1] + (r.pts[i][1] - r.pts[i - 1][1]) * t; break; } acc += l; }
      return !bridges.some(b => Math.hypot(b[0] - gx, b[1] - gz) < g.w / 2 + 1.5);
    });
    const channelOf = (r: PerimeterRun): MoatChannel | undefined => {
      if (r.kind !== 'moat') return undefined;
      const open = openGates(r), spans = r.gates.filter(g => !open.includes(g)).map(g => ({ at: g.at, w: g.w }));   // (the gates a bridge covers: the water runs level through them)
      const key = JSON.stringify(r.pts) + (spans.length ? JSON.stringify(spans) : ''), hit = this._channels.get(r.id);
      if (hit?.key === key) return hit.ch;
      const ch = planMoatChannel(r.pts, (x, z) => this.parcel.naturalH(x, z), spans);
      this._channels.set(r.id, { key, ch });
      return ch;
    };
    for (const r of runs) {
      // old posts lean and rails sag (atmosphere/aging): rebuilt as the lean steps
      const lean = LEANS.has(r.kind) && r.finishedAt !== null ? Math.round(fenceLean((t - r.finishedAt) / 365) * 10) / 10 : 0;
      const key = `${Math.round(runProgress(r) * 60)}:${Math.round(runGrowth(r, t) * 40)}:${r.finishedAt === null ? 0 : 1}:${gateSig(r)}:${lean}:${hasSkirt(r, t) ? 1 : 0}:${lit ? 1 : 0}:${sensors ? 1 : 0}:${kitKeyOf(r)}:${this._linkRunIds.has(r.id) ? 'L' : ''}:${driveKey}:${hostOf(r)}:${r.razor ? 1 : 0}:${r.electric ? 1 : 0}:${Math.round((r.brush ?? 0) * 5)}:${hostRazor(r) ? 1 : 0}:${deckOn(r) ? 1 : 0}:${r.collapsed ? 1 : 0}:${this._moatCaps.get(r.id)?.map(Number).join('') ?? ''}:${opts.moats?.[r.id.split('~')[0]] ? Math.round(opts.moats[r.id.split('~')[0]].level * 4) + (opts.moats[r.id.split('~')[0]].frozen ? 9 : 0) : ''}:${this._gates.on ? 'rig' : ''}:${domeSig}`;
      const cur = this._runGroups.get(r.id);
      if (cur?.key === key) continue;
      if (cur) { this._root.remove(cur.group); cur.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
      const tunnel = r.kind === 'escape_tunnel' || r.kind === 'underground_passage';
      let runRig: LeafSink | null = null;
      const rg = r.kind === 'moat' ? { ...r, gates: openGates(r) } : r;
      const group = tunnel
        ? buildTunnel(this._pathOf(r), this.groundAt, r.finishedAt !== null ? 1 : runProgress(r), this._exitWoods(r), r.kind === 'underground_passage' ? { woodsStart: this.tunnelExitWoods(r.pts[0][0], r.pts[0][1]) } : undefined)
        : buildRun(rg, this.groundAt, t, (x, z) => this.onBuilding(x, z, 0.02, false), { inside: domeSig ? (x: number, z: number) => (this._linkRunIds.has(r.id) ? this._linkInside(x, z) : this.onDome(x, z, 0.6)) : undefined, cut: r.kind === 'rock_tunnel' && this._cuts.some(c => c.runId === r.id) ? { ...cutOffsets(this._cuts, r.id), natural: (x: number, z: number) => this.parcel.naturalH(x, z), depth: CUT_FACE_DEPTH } : null, lit, sensors, hostKind: PERIMETER[r.kind].wallTop ? runs.find(x => x.id === r.hostId)?.kind : undefined, hostRazor: hostRazor(r), deck: deckOn(r), gateKit: kitOf(r), drive, drive2: drive2 ?? undefined, moat: opts.moats?.[r.id.split('~')[0]], channel: channelOf(r), caps: this._moatCaps.get(r.id), creek: this.parcel.creek, ...(this._gates.on ? { rig: runRig = new LeafSink() } : {}) });
      if (tunnel) this._applyTunnelView(group);
      if (lean > 0) leanRun(group, lean, hashStr(r.id) % 997, this.groundAt);
      weldKit(group);
      this._root.add(group);
      if (runRig) this._gates.rig.attach(group);
      this._runGroups.set(r.id, { key, group });
      this._ws.invalidateShadows();
    }
    // earthworks (berms raise, ditches cut) as they are dug
    const works: Earthwork[] = runs.filter(r => r.kind === 'earth_berm' || r.kind === 'ditch' || r.kind === 'moat').map(r => ({ pts: r.pts, gates: openGates(r), height: PERIMETER[r.kind].height, ...(r.kind === 'moat' ? { wide: 2.2, creekSkip: true, channel: channelOf(r) } : {}), k: r.finishedAt !== null ? 1 : runProgress(r) }));
    // a tunnel is cut and covered: an open trench along it while the culvert goes in
    for (const r of runs) if ((r.kind === 'escape_tunnel' || r.kind === 'underground_passage') && r.finishedAt === null && (r.supplied || r.done > 0)) works.push({ pts: r.pts.slice(), gates: [], height: -0.33, k: 1 });
    const wk = works.map(w => `${w.pts.length}:${Math.round(w.k * 20)}`).join('|');
    if (wk !== this._worksKey) {
      this._worksKey = wk;
      this.parcel.setEarthworks(works);
      for (const w of works) {
        const pad = earthworkReach(w) + 0.5;
        const xs = w.pts.map(p => p[0]), zs = w.pts.map(p => p[1]);
        this.terrain.refresh(this._terrainSource, Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad);
      }
      for (const g of this._runGroups.values()) g.key = '';
      this._ws.invalidateShadows();
    }
    if (this._under && this._earth) this._earth.position.y = this._earthY();
    // tunnels open doorways (with blast doors) in the rooms they start from
    const tk = runs.filter(r => r.kind === 'escape_tunnel').map(r => `${r.pts[0][0]},${r.pts[0][1]}`).join('|');
    if (tk !== this._tunnelKey) { this._tunnelKey = tk; this._syncUnderground(); }
    // a new line clears the trees off it
    if (ids !== this._runIds) {
      const before = this._runIds;
      this._runIds = ids;
      for (const [id, g] of this._runGroups) if (!runs.some(r => r.id === id)) { this._root.remove(g.group); this._runGroups.delete(id); }
      if (before !== '' || ids !== '') { if (this._quality) this._plant(this._quality); }
    } else if (this._batchDepth === 0) this._replantShrubsIfLinesMoved();
  }

  /** Walk / people collision with built perimeter runs (gates and unbuilt stretches are open). */
  private _perimeterBlocked(x: number, z: number, r: number): boolean {
    for (const run of this._runs) {
      if (underground(run.kind) || PERIMETER[run.kind].vehicleWay) continue;      // (a tunnel-bridge is a way over the gap, not a wall: its doors are walked through)
      const th = run.kind === 'container_wall' || run.kind === 'container_stack' ? 0.21 : run.kind === 'stone_wall' ? 0.15 : run.kind === 'concrete_wall' ? 0.15 : run.kind === 'thorn_hedge' ? 0.15 * runGrowth(run, this._simT) : run.kind === 'log_palisade' ? 0.03 : run.kind === 'earth_berm' || run.kind === 'ditch' ? 0 : 0.01;
      if (th < 0.01) continue;
      const { d, s } = closestOnLine(run.pts, x, z);
      if (d > th + r) continue;
      const built = run.finishedAt !== null ? wallLength(run) : wallLength(run) * runProgress(run);
      if (solidSpans(run, built).some(([a, b]) => s >= a - 0.01 && s <= b + 0.01)) return true;
    }
    return false;
  }
  private _simT = 0;
  /** Sim time for growth-dependent checks (set by the canvas). */
  set simTime(t: number) { this._simT = t; }

  // ── Sightlines ────────────────────────────────────────────────────────
  /** Finished buildings' world-space outlines and top (roof ridge) height, for the cutscene's flames. */
  roofTops(): Array<{ x0: number; z0: number; x1: number; z1: number; top: number }> {
    return [...this._built.values()].filter(b => !b.under && b.finished).map(b => { const box = new THREE.Box3().setFromObject(b.group); return { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z, top: box.max.y }; });
  }

  /** What blocks sight now: terrain, standing trees, the regional forest, grown hedges / walls, buildings. */
  sightWorld(): SightWorld {
    // bunker rooms are under the ground (an entrance's hatch or headhouse is too small to count)
    const boxes = [...this._built.values()].filter(b => !b.under).map(b => {
      const box = new THREE.Box3().setFromObject(b.group);
      return { x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z, top: box.max.y };
    });
    const walls = this._runs.filter(r => r.kind !== 'earth_berm' && r.kind !== 'ditch' && r.kind !== 'moat' && PERIMETER[r.kind].sight > 0).map(r => {
      const g = runGrowth(r, this._simT);
      return { pts: r.pts, top: PERIMETER[r.kind].height * (r.kind === 'thorn_hedge' ? g : 1), cut: PERIMETER[r.kind].sight * (r.kind === 'thorn_hedge' ? g : r.finishedAt !== null ? 1 : runProgress(r)), gates: r.gates };
    });
    const inside = (x: number, z: number) => (x > -TREE_MARGIN && z > -TREE_MARGIN && x < PARCEL_SIZE + TREE_MARGIN && z < PARCEL_SIZE + TREE_MARGIN) || this._inOwned(x, z);
    return { ground: this.groundAt, trees: this.treeSpecs, forestAt: (x, z) => this.parcel.region.sample(x, z).forest, inside, walls, boxes };
  }

  /** Who looks: people driving / walking the county road, or someone up on the ridge to the west. */
  observers(kind: 'road' | 'ridge', both = true): Observer[] {
    if (kind === 'road') {
      const out: Observer[] = [];
      for (let z = -12; z <= PARCEL_SIZE + 12; z += 5) out.push({ x: this.county.x(z), z, eye: 0.3 });
      // (a corner lot is seen from both of its roads; the warning a visitor gives reads the front road only, `_roadSightK`)
      const sd = this.county.side;
      if (both && sd && !this.county.end && sd.x0 < 0) for (let x = Math.max(this.home.x0, 0) - 12; x < sd.x1 - 3; x += 5) out.push({ x, z: sd.z(x), eye: 0.3 });
      return out;
    }
    // the highest ground in a band 40–90 units west of the parcel
    const cand: Array<Observer & { h: number }> = [];
    // open high points only (a spotter picks bare rock or a clearing, not the middle of the timber)
    for (let x = -90; x <= -30; x += 4) for (let z = -30; z <= PARCEL_SIZE + 30; z += 6) if (this.parcel.region.sample(x, z).forest < 0.3) cand.push({ x, z, eye: 0.3, h: this.groundAt(x, z) });
    cand.sort((a, b) => b.h - a.h);
    const picked: Observer[] = [];
    for (const c of cand) { if (picked.every(p => Math.hypot(p.x - c.x, p.z - c.z) > 18)) picked.push({ x: c.x, z: c.z, eye: 0.3 }); if (picked.length >= 6) break; }
    return picked;
  }

  /** Lit windows at night (finished buildings with a lamp, and the campfire until a home stands). */
  nightLights(): Array<{ x: number; z: number; h: number; k: number }> {
    const out = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].light && !b.under).map(b => ({ x: b.placed.x, z: b.placed.z, h: KIT[b.placed.kind].floorY + 0.25, k: KIT[b.placed.kind].sleeps > 0 ? 1 : 0.6 }));
    if (!out.some(l => l.k === 1)) out.push({ x: this.camp.x, z: this.camp.z, h: 0.15, k: 0.8 });
    return out;
  }

  private _rsk = { n: -1, at: -1e9, v: 1 };
  /** How clear the line from the buildings to the county road is, 0.7 (buried in trees and hills) to 1.4 (open). Measured with the sightline system, at most every 15 s and when a building appears (sim/roadWarn.ts reads it for the warning of a visitor). */
  private _roadSightK(): number {
    const n = this._built.size, now = performance.now();
    if (this._rsk.n === n || now - this._rsk.at < 15000) { if (this._rsk.n >= 0 || now - this._rsk.at < 15000) return this._rsk.v; }
    const vals = Object.values(this.buildingExposure());
    this._rsk = { n, at: now, v: vals.length ? 0.7 + 0.7 * Math.min(1, vals.reduce((a, b) => a + b, 0) / vals.length / 0.6) : 1 };
    return this._rsk.v;
  }

  /** Share of the county road that can see each building (its windows, ≈ 1.5 m up). */
  buildingExposure(): Record<string, number> {
    const s = new Sight(this.sightWorld()), obs = this.observers('road', false), out: Record<string, number> = {};
    for (const b of this._built.values()) if (!b.under) out[b.placed.id] = exposure(s, { ground: this.groundAt }, b.placed.x, b.placed.z, KIT[b.placed.kind].floorY + 0.25, obs);
    return out;
  }

  /** Show the woods at work: paint marks, felled and bucked trees, stumps; cut trees leave the forest. */
  syncForestry(f: Forestry): void {
    const key = f.jobs.map(j => `${j.treeId}${j.stage[0]}`).join(',') + '|' + f.cleared.length;
    if (key === this._woodsKey) return;
    this._woodsKey = key;
    const down = new Set<number>(f.cleared);
    for (const j of f.jobs) if (j.stage !== 'marked') down.add(j.treeId);
    if (down.size !== this._down.size || [...down].some(id => !this._down.has(id))) {
      this._down = down;
      this._plantForest();
      this._ws.invalidateShadows();
    }
    if (this._woods) { this._root.remove(this._woods); this._woods.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
    this._woods = buildWoods({ jobs: f.jobs, cleared: f.cleared, tree: id => this._treeById.get(id), ground: this.groundAt });
    this._root.add(this._woods);
  }

  /** The creek (sloped stream) and the regional reservoir. */
  private _water(q: Quality): void {
    const c = this.parcel.creek;
    // a dry desert place: the channel off the place is a dry wash too (no running water drawn)
    if ((this.parcel.relief === 'bajada' && !this.parcel.creekHome) || !this.parcel.hasStream) this.stream.clear();
    else this.stream.build({
      // the course runs on past the county road, thins into a marsh and sinks away there (not cut off square in the neighbor's field)
      x0: this.center.x - 62 - (c.frame && !this.parcel.lot ? CREEK_HEAD : 0), x1: this.center.x + 92, zAt: c.zAt, waterY: c.waterY, frame: c.frame, band: 3, taper: { from: this.center.x + 54, to: this.center.x + 88 },
      head: c.frame && !this.parcel.lot ? { from: this.center.x - 62 - CREEK_HEAD + 40, to: this.center.x - 62 - CREEK_HEAD + 4 } : undefined,
      site: {
        ground: this.groundAt,
        blocked: (x, z, r, tree) => tree && this.treeClearance(x, z) < r,
      },
      quality: q, season: seasonState.plants, seed: this.parcel.seed,
      dry: (x, z) => this.onBuilding(x, z, 0.8, true, true),      // (a dome's graded pad, terraces and plant yard are dry ground: the stream ends at their edge)
    });
    // the terrain's damp bank band follows the creek's depth raster; a lot's lake sets its own shore level
    const wb = this.stream.wetBank;
    this.terrain.setWetBank(wb?.tex ?? null, wb?.rect ?? null);
    this.terrain.setShoreY(this.parcel.lakeY, regionWaterY(this.regionWorld.kind));
    const pd = this.parcel.pond;
    this.terrain.setPond(pd);
    if (pd) this.pond.build({ ...pd, off: (x, z) => this.parcel.pondOff(x, z), ground: this.groundAt, quality: q, season: seasonState.plants }); else this.pond.clear();
    const kind = this.regionWorld.kind, lakeY = this.parcel.lakeY, wy = lakeY ?? regionWaterY(kind);
    if (wy !== null) {
      // a lot with a lake (the bluff, the island) has its own shore: the water follows the lot's ground, not the region's
      this.lakes.build({
        kind, height: lakeY !== null ? (x, z) => this.parcel.naturalH(x, z) : (x, z) => this.parcel.region.height(x, z), waterY: wy,
        cx: this.center.x, cz: this.center.z, reedInner: PARCEL_SIZE, quality: q, season: seasonState.plants,
      });
    }
  }

  groundAt = (x: number, z: number): number => this.terrain.surfaceAt(x, z);

  /** Where the survey lines run and which quarters are the home place's and the pivot's (region/nearFarmland.ts). */
  private _survey(): { fieldOrigin: [number, number]; quarters: { home: [number, number]; pivot: [number, number] } } {
    const g = surveyGrid({ county: this.county, home: this.home }, this._seed);
    return { fieldOrigin: g.origin, quarters: { home: g.home, pivot: g.pivot } };
  }

  private _farmCtxOf: FarmCtx | null = null;
  private _farmCtx(): FarmCtx {
    if (this._farmCtxOf?.owned !== this._ownedLand) this._farmCtxOf = { parcel: this.parcel, county: this.county, home: this.home, owned: this._ownedLand, farms: this.farms, noise: vnoise };
    return this._farmCtxOf!;
  }

  /** What the terrain mesh draws: the parcel with its pads; the forest floor under the parcel's own trees is a shade, not a dark blot. */
  private readonly _terrainSource = {
    sample: (x: number, z: number) => {
      const t = this.parcel.sample(x, z);
      const o = Math.max(-x, x - PARCEL_SIZE, -z, z - PARCEL_SIZE, 0);
      t.field = Math.max(t.field, nearFarmland(this._farmCtx(), x, z, t.forest));
      t.forest *= o < TREE_MARGIN ? 0.62 : 1;
      return t;
    },
  };

  /** Buildings the cinematic tour may visit (boxes come from the scene's 'building' groups). */
  describeBuildings(): Array<Omit<TourBuildingInfo, 'box'>> {
    return [...this._built.values()].map(({ placed, finished }, i) => tourInfoFor({ id: placed.id, kind: placed.kind, name: KIT[placed.kind].name }, !!finished, i));
  }

  /**
   * The camp: open, level, dry ground a short walk from the creek (water),
   * nearest the middle of the parcel. Deterministic per seed.
   */
  private _pickCamp(): { x: number; z: number; rot: number } { return pickCamp(this.parcel, this.home); }

  // ── Footpaths (game/paths) ────────────────────────────────────────────
  /** The tests the path router uses now: buildings (padded, not below ground), the creek and its banks, the camp, the delivery yard, walls, trunks, land that is not ours. */
  private _pathWorld(): NetWorld & { hardFor: (limit: number) => (x: number, z: number) => boolean } {
    const trees = this._trunks();
    const boxes = [...this._built.values()].filter(b => !b.under && KIT[b.placed.kind].level !== 'underground' && KIT[b.placed.kind].level !== 'cover').map(b => footprint(KIT[b.placed.kind], b.placed.x, b.placed.z, b.placed.rot, false));
    const cars = this._cars, yard = this.access.yard, hasCreek = this.parcel.creekHome, half = this.parcel.creek.halfWidth, lakeY = this.parcel.lakeY;
    const own = (x: number, z: number) => (x > this.home.x0 && x < this.home.x1 && z > this.home.z0 && z < this.home.z1) || this._inOwned(x, z);
    const g = this.groundAt;
    const slope = (x: number, z: number): number => (Math.abs(g(x + 0.25, z) - g(x - 0.25, z)) + Math.abs(g(x, z + 0.25) - g(x, z - 0.25))) / 0.5;
    // what a straight walk cannot cross: a building, the built wall, the creek, and cliff ground (a rock face, a cutbank)
    const hardFor = (limit: number) => (x: number, z: number): boolean => {
      for (const r of boxes) if (x > r.x0 - 0.14 && x < r.x1 + 0.14 && z > r.z0 - 0.14 && z < r.z1 + 0.14) return true;
      if (hasCreek && creekDist(this.parcel.creek, x, z) < half + 0.25) return true;
      if (this.parcel.pond && this.parcel.pondOff(x, z) < 0.15) return true;
      // a lake (a bluff or an island lot): nobody on foot or hoof walks into open water; the wet rim a few inches deep stays walkable (geometry audit: deer, elk and rabbits stood in the lake)
      if (lakeY !== null && g(x, z) < lakeY - LAKE_WADE) return true;
      if (this._perimeterBlocked(x, z, 0.08)) return true;
      if (this.walls.blocks(x, z)) return true;     // a retaining wall: over only at its stairs
      return slope(x, z) > limit && !this.walls.atStair(x, z);
    };
    const hard = hardFor(WALK_CLIFF);
    const blocked = (x: number, z: number): boolean => {
      if (!own(x, z)) return true;
      if (hard(x, z)) return true;
      if (Math.hypot(x - this.camp.x, z - this.camp.z) < 1.2 || Math.hypot(x - yard.x, z - yard.z) < 0.95) return true;
      for (const c of cars) if (inCarBox(c, x, z, 0.12)) return true;
      const cx = Math.floor(x), cz = Math.floor(z);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const t of trees.get(i * 4099 + j) ?? NO_TREES) { const r = 0.07 * t.scale + 0.07; if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) return true; }
      return false;
    };
    // steep ground and the unlevel: a path takes the easy way round
    const cost = (x: number, z: number): number => (this.walls.atStair(x, z) ? 1.4 : 1 + 6 * Math.max(0, slope(x, z) - 0.1));
    const wall = (x: number, z: number): boolean => this._perimeterBlocked(x, z, 0.02) || this.walls.blocks(x, z);
    return { blocked, cost, hard, hardFor, wall };
  }

  /** The people's route finding world, rebuilt when the paths are (the layout, the cars, the wear). */
  private _walkCache: { key: string; w: NetWorld & { hardFor: (limit: number) => (x: number, z: number) => boolean } } | null = null;
  private _walkWorld(): NetWorld & { hardFor: (limit: number) => (x: number, z: number) => boolean } {
    const key = `${this.paths.version}|${this._carKey}|${this.treeSpecs.length}|${this._runs.length}|${this.walls.version}`;
    if (this._walkCache?.key !== key) this._walkCache = { key, w: this._pathWorld() };
    return this._walkCache.w;
  }

  /** The way person `from` walks to `to`: through a tunnel when the goal is on the other side of the rock or the gorge; else the trails when they lead there, round buildings, the wall and cliffs when the straight line crosses them, else straight ([]). */
  private _walkVia(fx: number, fz: number, tx: number, tz: number): Wp[] {
    const w = this._walkWorld();
    const dl = this._viaDomeLink(fx, fz, tx, tz, w);
    if (dl) return dl;
    if (this.corridors.any || this.corridors.corridors.length) {
      const r = this._viaCorridors(fx, fz, tx, tz, w, (a, b) => this._groundVia(a, b, w));
      if (r) return r;
    }
    if (Math.hypot(tx - fx, tz - fz) > 25) return [];
    return this._groundVia([fx, fz], [tx, tz], w);
  }

  private _groundVia(a: [number, number], b: [number, number], w: NetWorld): Wp[] {
    if (!w.hard) return this.paths.via(a[0], a[1], b[0], b[1]);
    return walkRoute(a, b, { blocked: w.blocked, hard: w.hard, cost: w.cost }, detour => this.paths.via(a[0], a[1], b[0], b[1], detour));
  }

  /** The route through corridors from a to b when they are on different pieces of ground (null: no corridor is needed or none leads there). */
  private _viaCorridors(fx: number, fz: number, tx: number, tz: number, w: NetWorld, ordinary: (a: [number, number], b: [number, number]) => readonly Wp[]): Wp[] | null {
    this.corridors.ensure(this.groundAt);
    if (!this.corridors.any || !w.hard) return null;
    const key = `${[...this._built.keys()].join()}|${this._runs.map(r => `${r.id}${r.finishedAt === null ? 0 : 1}`).join()}|${this.walls.version}`;
    const box = { x0: Math.min(this.home.x0, this.camp.x - 4), z0: Math.min(this.home.z0, this.camp.z - 4), x1: Math.max(this.home.x1, this.camp.x + 4), z1: Math.max(this.home.z1, this.camp.z + 4) };
    const reach = this.corridors.reach(key, box, w.hard, this._doorways());
    return this.corridors.route([fx, fz], [tx, tz], reach, ordinary);
  }

  /** A raid at a tunnel door: while the crew works at it the door stands shut; when they are through it is forced open (null: let the clock decide again). */
  forceDoor(open: boolean | null, x?: number, z?: number): void {
    if (open === null || x === undefined || z === undefined) { this._doors.force(null); return; }
    let best: { id: string; end: 0 | 1; d: number } | null = null;
    for (const c of this.corridors.corridors) for (const end of [0, 1] as const) {
      const p = end === 0 ? c.a : c.b, d = Math.hypot(p[0] - x, p[1] - z);
      if (!best || d < best.d) best = { id: c.id, end, d };
    }
    if (best && best.d < 12) this._doors.force({ id: best.id, end: best.end, open });
  }

  /** Vehicles on the move and the delivery truck (they open a locked door like the family does). */
  keyedVehicles(): Array<[number, number]> { return [...this.fleet.moving, ...(this.truck.at ? [this.truck.at] : [])]; }

  /** A vehicle's way through the tunnels from one spot to another, or null when they are on the same side (vehicles drive straight within a piece of ground). */
  vehicleRoute = (from: [number, number], to: [number, number]): Wp[] | null => {
    if (!this.corridors.corridors.length) return null;
    const w = this._walkWorld();
    return this._viaCorridors(from[0], from[1], to[0], to[1], w, () => []);
  };

  /** A vehicle's way on the ground of the yard: around the wall, the buildings and the ground a truck cannot climb (12 %; 0.14 u of clearance each side; game/paths/groundMovers). */
  vehicleGroundRoute(from: [number, number], to: [number, number]): Array<[number, number]> | null {
    const w = this._walkWorld(), hard = w.hardFor(LANE.TRUCK_MAX_GRADE);
    return animalRoute(from, to, hard, (x, z) => w.cost?.(x, z) ?? 1, 0.2, 1.6);
  }

  private _solidKey = ''; private _solidFn: (x: number, z: number) => boolean = () => false;
  /** Is a point inside a building with its porch and deck (the drawn box)? Cached; used to park vehicles clear of them. */
  private _solidFor(): (x: number, z: number) => boolean {
    let sum = this._built.size;
    for (const b of this._built.values()) sum += b.placed.x * 3.1 + b.placed.z * 1.7 + b.placed.rot + (b.finished ? 0.5 : 0);
    const key = sum.toFixed(3);
    if (key !== this._solidKey) {
      this._solidKey = key;
      // (the drawn building with its porch, deck, stairs and rails: a box around the whole group, not just the footprint)
      const boxes = [...this._built.values()].filter(b => !b.under && KIT[b.placed.kind].level !== 'underground' && KIT[b.placed.kind].level !== 'cover').map(b => {
        b.group.updateMatrixWorld(true);
        const bx = new THREE.Box3().setFromObject(b.group), fp = footprint(KIT[b.placed.kind], b.placed.x, b.placed.z, b.placed.rot, true);
        return { x0: Math.min(bx.min.x, fp.x0), x1: Math.max(bx.max.x, fp.x1), z0: Math.min(bx.min.z, fp.z0), z1: Math.max(bx.max.z, fp.z1) };
      });
      this._solidFn = (x, z) => boxes.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    }
    return this._solidFn;
  }
  private _tailKey = '';
  /** The delivery truck drives on through a tunnel when the yard lies beyond one (re-found when the layout changes, between deliveries). */
  private _syncTruckTail(): void {
    const drive = this._truckRoute(), end = drive[drive.length - 1], y = this.access.yard;
    const key = `${this.corridors.corridors.map(c => c.id + (c.collapsed ? 'x' : '')).join()}|${[...this._built.keys()].length}|${end}|${y.x},${y.z}|${this._drive}|${this._portTail.length}`;
    if (key === this._tailKey || !end) return;
    const tail = this._portTail.length ? this._portTail : this.corridors.corridors.length ? this.vehicleRoute(end, [y.x, y.z]) ?? [] : [];
    this.truck.setSolid(this._solidFor());   // the parked truck stays clear of porches and decks
    if (this.truck.setTail(tail)) this._tailKey = key;
  }

  /** The narrow ways through the walls: each finished gate and sally port (a point either side), and the stairs up the retaining walls. */
  private _doorways(): Array<[[number, number], [number, number]]> {
    const out: Array<[[number, number], [number, number]]> = [];
    for (const r of this._runs) {
      if (underground(r.kind) || r.finishedAt === null) continue;
      for (const g of r.gates) {
        const p = along(r.pts, g.at);
        out.push([[p.x - p.dz * 0.9, p.z + p.dx * 0.9], [p.x + p.dz * 0.9, p.z - p.dx * 0.9]]);
      }
    }
    for (const s of this.walls.stairs()) out.push([[s.x - s.dx * 0.9, s.z - s.dz * 0.9], [s.x + s.dx * 0.9, s.z + s.dz * 0.9]]);
    return out;
  }

  /** Real seconds a keyholder waits at corridor door `tag`: nothing when it stands open. */
  doorWait(tag: number): number {
    const d = this.corridors.door(tag);
    return d && this._doors.openness(d.corridor.id, d.end) < 0.85 ? 1.4 : 0;
  }

  /** Move the corridor doors: open by day, shut at night and on the alarm, opened by whoever has a key standing at one. */
  updateDoors(dt: number, game: GameState): void {
    if (!this.corridors.corridors.length) return;
    const holders: Array<[number, number]> = [];
    for (const p of this.family.positions()) holders.push([p.x, p.z]);
    for (const p of this.dogPositions()) holders.push([p[0], p[1]]);
    for (const p of this.keyedVehicles()) holders.push(p);
    for (const p of this.wildlife.crossers()) holders.push(p);       // (an animal crossing the bridge by day: the leaf swings open for it, and closes behind it)
    this._doors.update(dt, this.corridors.corridors, new Map([...this._runGroups].map(([id, g]) => [id, g.group])), this.doorLock ?? locksNow(game), holders);
  }

  /** What the world adds to the stops: the camp, the delivery yard, the compound's own gate (when the drive does not go through it), a landing on the creek bank. */
  private _pathExtras(game: GameState): PathExtras {
    const done = game.structures.filter(s => !s.unplaced && s.stage >= 5);
    const home = done.filter(s => (KIT[s.kind]?.sleeps ?? 0) > 0).sort((a, b) => KIT[b.kind].sleeps - KIT[a.kind].sleeps)[0];
    const ex: PathExtras = { camp: this.camp, yard: this.access.yard };
    const garage = done.find(s => s.kind === 'gate_garage');
    if (!garage) {
      const g = wallGate(game);
      if (g && distToLine(this.access.driveQ, g.x, g.z) > 1.2) ex.gate = g;
    }
    if (this.parcel.creekHome && home) {
      const ck = this.parcel.creek, off = creekOff(ck, home.x, home.z), side = Math.sign(off) || 1, half = ck.halfWidth;
      if (Math.abs(off) < 22) { const u = creekU(ck, home.x, home.z) - 1.5, [cx, cz] = creekXZ(ck, u, ck.zAt(u) + side * (half + 0.55)); ex.creek = { x: cx, z: cz }; }
    }
    return ex;
  }

  // ── Lived-in (game/lived) ─────────────────────────────────────────────
  /** The standing trees by the unit cell they stand in (a trunk's radius is 0.07 of its scale, and the walker's own margin). One table for everyone who asks. */
  private _treeCells: { for: readonly ParcelTree[]; cells: Map<number, ParcelTree[]> } | null = null;
  private _trunks(): Map<number, ParcelTree[]> {
    if (this._treeCells?.for !== this.treeSpecs) {
      const cells = new Map<number, ParcelTree[]>();
      for (const t of this.treeSpecs) { const k = Math.floor(t.x) * 4099 + Math.floor(t.z); (cells.get(k) ?? cells.set(k, []).get(k)!).push(t); }
      this._treeCells = { for: this.treeSpecs, cells };
    }
    return this._treeCells.cells;
  }

  /** Dense sage and willow clumps (body radius 0.6 u or more), hashed by cell: animals slide off them as off a trunk (soft30; people and the camera keep their own rules). */
  private _softCells: { for: unknown; cells: Map<number, Array<[number, number, number]>> } | null = null;
  private _soft(): Map<number, Array<[number, number, number]>> {
    if (this._softCells?.for !== this._lowObstacles) {
      const cells = new Map<number, Array<[number, number, number]>>();
      for (const o of this._lowObstacles) if (o.h !== undefined && o.h > 0.15 && o.r >= 0.6) { const k = Math.floor(o.x) * 4099 + Math.floor(o.z); (cells.get(k) ?? cells.set(k, []).get(k)!).push([o.x, o.z, o.r * 0.75]); }
      this._softCells = { for: this._lowObstacles, cells };
    }
    return this._softCells.cells;
  }

  /** Where a body of radius `r` at (x, z) is eased to when it overlaps a parcel tree's trunk or a dense clump (collide-18, soft30; null: clear). */
  private _trunkPush(x: number, z: number, r: number): [number, number] | null {
    const cells = this._trunks(), cx = Math.floor(x), cz = Math.floor(z);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const [tx, tz, tr] of this._soft().get(i * 4099 + j) ?? []) {
      const dx = x - tx, dz = z - tz, d = Math.hypot(dx, dz), need = tr + r;
      if (d < need) return d > 1e-4 ? [tx + dx / d * (need + 0.005), tz + dz / d * (need + 0.005)] : [tx + need + 0.005, tz];
    }
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const { x: tx, z: tz, scale } of cells.get(i * 4099 + j) ?? NO_TREES) {
      const tr = 0.07 * scale + 0.03, dx = x - tx, dz = z - tz, d = Math.hypot(dx, dz), need = tr + r;
      if (d < need) return d > 1e-4 ? [tx + dx / d * (need + 0.005), tz + dz / d * (need + 0.005)] : [tx + need + 0.005, tz];
    }
    return null;
  }

  /**
   * Is a prop of radius r at (x, z) in the way of something fixed? 'out': nothing of another building's body or front yard, the camp, the
   * yard, the drive; a prop may touch its own building. 'porch': only bodies, water, walls and trunks (a mat on a porch, the mailbox at the
   * road). 'inside': as 'out' but inside the building's own plot (a garden gate, a scarecrow in the field).
   */
  private _livedBlocked(x: number, z: number, r: number, self: string, mode: Mode): boolean {
    const inHome = x > this.home.x0 && x < this.home.x1 && z > this.home.z0 && z < this.home.z1;
    if (!inHome && !this._inOwned(x, z) && mode !== 'porch') return true;
    if (this.parcel.creekHome && creekDist(this.parcel.creek, x, z) < this.parcel.creek.halfWidth + 0.2 + r * 0.3) return true;
    if (this.parcel.pond && this.parcel.pondOff(x, z) < 0.3 + r) return true;
    for (const b of this._built.values()) {
      const def = KIT[b.placed.kind];
      if (b.under || def.level === 'underground' || def.level === 'cover') continue;
      const body = footprint(def, b.placed.x, b.placed.z, b.placed.rot, false);
      if (b.placed.id === self) {
        if (mode !== 'inside' && x > body.x0 && x < body.x1 && z > body.z0 && z < body.z1) return true;
        continue;
      }
      const f = mode === 'porch' ? body : footprint(def, b.placed.x, b.placed.z, b.placed.rot, true), pad = r + 0.04;
      if (x > f.x0 - pad && x < f.x1 + pad && z > f.z0 - pad && z < f.z1 + pad) return true;
    }
    if (this._perimeterBlocked(x, z, r * 0.8) || this.walls.blocks(x, z)) return true;   // (a retaining wall is no place for a prop or a pet either)
    const cells = this._trunks(), cx = Math.floor(x), cz = Math.floor(z);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const t of cells.get(i * 4099 + j) ?? NO_TREES) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (0.07 * t.scale + 0.03 + r * 0.6) ** 2) return true;
    if (mode === 'porch') return false;
    if (this.onCamp(x, z, r) || Math.hypot(x - this.access.yard.x, z - this.access.yard.z) < 0.9 + r) return true;
    if (mode === 'out' && this.onAccess(x, z, r)) return true;
    const tank = this.atmos.tankSpot;
    if (tank && Math.hypot(x - tank.x, z - tank.z) < 0.4 + r) return true;
    for (const t of this._tentPos) if (Math.hypot(x - t.x, z - t.z) < 0.35 + r) return true;
    for (const c of this._cars) if (inCarBox(c, x, z, r + 0.06)) return true;
    return false;
  }

  /** The mailbox at the mouth of the drive (road side, facing the road) and the sign just inside the gate. */
  private _livedGate(): { mail: { x: number; z: number; rot: number }; sign: { x: number; z: number; rot: number } } | null {
    if (!this._drive) return null;
    const gz = this.access.gate.z;
    return {
      mail: { x: this.county.x(gz) - ROAD_W / 2 - 0.2, z: gz + DRIVE_W / 2 + 0.24, rot: Math.PI / 2 },
      sign: { x: PARCEL_SIZE - 0.8, z: gz - DRIVE_W / 2 - 0.45, rot: Math.PI / 2 },
    };
  }

  /**
   * The hardened gate house (sim/richSinks.ts) beside the drive at the gate while the good is in stock, and the guards' own cars parked at
   * the drive (sim/guards.ts, no gate house to sleep in): one frame at the gate, local +x along the drive toward the road, so the barrier
   * arm spans the drive whichever way it runs. A car no longer needed (let go, quit) drives off toward the road.
   */
  private _gateFrame: THREE.Group | null = null;
  private _gateHouse: THREE.Group | null = null;
  private _guardCars: THREE.Group[] = [];
  private _guardLeaving: Array<{ g: THREE.Group; t: number }> = [];
  private _syncGateHouse(on: boolean): void {
    if (!on) { if (this._gateHouse) this._gateHouse.visible = false; return; }
    this._frame();
    if (!this._gateHouse) { this._gateHouse = buildGateHouse(DRIVE_W); this._gateFrame!.add(this._gateHouse); }
    this._gateHouse.visible = true;
  }
  private _ranchGate: THREE.Group | null = null;
  private _ranchGate2: THREE.Group | null = null;
  private _wallGateAt2 = false;
  /** A finished wall's vehicle gate stands within reach of the property gate: the ranch gate is not drawn inside it. */
  private _wallGateAtEntry = false;
  /** The first way in and whether it has a double gate: the guard house stands inside it, clear of the sally port. */
  private _entry: ReturnType<typeof entryGate> = null;
  private _entrySally = false;
  /** The guard house's frame: local +x points along the drive out to the road, origin on the drive just inside the entry wall (gateKitLayout `gateHouseFrame`). */
  private _frame(): THREE.Group {
    if (!this._gateFrame) { this._gateFrame = new THREE.Group(); this._ws.scene.add(this._gateFrame); }
    const gp = this.access.gate, { origin, t } = gateHouseFrame(this.access.drive, this._entry, this._entrySally, [gp.x, gp.z]);
    this._gateFrame.position.set(origin[0], this.groundAt(origin[0], origin[1]), origin[1]);
    this._gateFrame.rotation.y = Math.atan2(t[1], -t[0]);                      // local +x = -t, toward the road
    return this._gateFrame;
  }
  private _parkKey = '';
  private _parkSlots: Array<{ x: number; z: number; y: number; q: THREE.Quaternion }> = [];
  /**
   * Where the guards' cars stand, in the guard frame (local +x out to the road): beside the drive inside the entry, nose out, one behind the other, on level
   * ground (a 5 cm rise over the car's length and width at most), clear of walls, retaining walls, trees, buildings and water, off the lane and clear of the
   * guard house. On a hillside where the road runs in a cutting between steep banks there is none near the gate, so they park further in, up to 19 units
   * (about 110 m) from it; a car stands on a slope only if there is no level place at all, and then tilted to the ground (never more than 0.3, 17 degrees).
   * Each slot carries the car's height and its tilt. Cached until the layout changes.
   */
  private _guardSlots(frame: THREE.Group, n: number): Array<{ x: number; z: number; y: number; q: THREE.Quaternion }> {
    const key = `${frame.position.x.toFixed(2)},${frame.position.z.toFixed(2)},${frame.rotation.y.toFixed(3)},${this._runs.length},${this.walls.version},${this._built.size},${n},${this._gateHouse?.visible ? 1 : 0}`;
    if (key === this._parkKey) return this._parkSlots;
    this._parkKey = key;
    const drive = this.access.drive, a = frame.rotation.y, ca = Math.cos(a), sa = Math.sin(a);
    const L = 0.4, Wh = 0.168, hw = DRIVE_W / 2, arc0 = arcNear(drive, [frame.position.x, frame.position.z]);
    type Cand = { x: number; z: number; y: number; rough: number; q: THREE.Quaternion };
    const up = new THREE.Vector3(0, 1, 0), fix = new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2);   // (a vehicle's front is +z: turn it to +x)
    // a slot on the drive's own offset line: `d` inside the entry, `side` of the lane, nose to the road; the four wheels and the plane through them are taken along the car
    const probe = (d: number, side: 1 | -1, off: number): (Cand & { lx: number }) | null => {
      const sl = carSlot(drive, arc0, d, side, off, hw), f = sl.nose, n = sl.left, [cx, cz] = sl.c;
      const h: number[] = [];
      for (const [df, dn] of [[L, Wh], [L, -Wh], [-L, Wh], [-L, -Wh]] as const) {
        const wx = cx + f[0] * df + n[0] * dn, wz = cz + f[1] * df + n[1] * dn;
        if (this.walkBlocked(wx, wz, 0.03)) return null;
        if (this._drive && closestOnLine(drive, wx, wz).d < hw + 0.02) return null;   // not on the lane
        h.push(this.groundAt(wx, wz));
      }
      if (this.walkBlocked(cx, cz, 0.03)) return null;
      // plane through the four wheels: along the car (nose) and across it (left)
      const dhdf = ((h[0] + h[1]) - (h[2] + h[3])) / (4 * L), dhdn = ((h[0] + h[2]) - (h[1] + h[3])) / (4 * Wh);
      const nw = new THREE.Vector3(-dhdf * f[0] - dhdn * n[0], 1, -dhdf * f[1] - dhdn * n[1]).normalize();
      // into the guard frame (local x = (cos a, -sin a), local z = (sin a, cos a) in the world)
      const nl = new THREE.Vector3(nw.x * ca - nw.z * sa, nw.y, nw.x * sa + nw.z * ca).normalize();
      const dx = cx - frame.position.x, dz = cz - frame.position.z, lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
      const fl = [f[0] * ca - f[1] * sa, f[0] * sa + f[1] * ca] as const;
      const q = new THREE.Quaternion().setFromUnitVectors(up, nl).multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-fl[1], fl[0]))).multiply(fix);
      return { x: lx, z: lz, lx, y: (h[0] + h[1] + h[2] + h[3]) / 4 - frame.position.y, rough: Math.max(...h) - Math.min(...h), q };
    };
    // (the guard house stands on the frame's -z side at x within 0.45 of the gate: a candidate at the same arc on that side is not clear of it)
    const houseClear = (c: { x: number; z: number }): boolean => c.z > 0 || !this._gateHouse?.visible || c.x + L < -0.45 || c.x - L > 0.45;
    const cands: Cand[] = [];
    for (let d = 0.5; d < 19; d += 0.95) for (const side of [1, -1] as const) for (const off of [0.3, 0.45]) {
      const c = probe(d, side, off);
      if (c && houseClear(c)) cands.push(c);
    }
    const out: Cand[] = [], used = new Set<Cand>();
    const taken = (c: Cand): boolean => out.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 0.9);
    const take = (list: Cand[]): boolean => { const c = list.find(k => !used.has(k) && !taken(k)); if (!c) return false; used.add(c); out.push(c); return true; };
    const flat = cands.filter(c => c.rough <= 0.05), rough = cands.filter(c => c.rough <= 0.3 * 2 * Wh).sort((p, q) => p.rough - q.rough);
    for (let i = 0; i < n; i++) if (!take(flat) && !take(rough)) break;
    // nowhere at all: beside the drive just inside, as before
    for (let i = out.length; i < n; i++) { const c = probe(0.5 + i * 0.95, 1, 0.3); out.push(c ?? { x: -0.5 - i * 0.95, z: hw + 0.3, y: 0, rough: 9, q: new THREE.Quaternion().setFromAxisAngle(up, 0) }); }
    return (this._parkSlots = out);
  }
  private _syncGuardCars(n: number, dt: number): void {
    if (n === 0 && !this._guardCars.length && !this._guardLeaving.length) return;
    const frame = this._frame();
    const colors = [0x6a7a8a, 0x8a3a30, 0x3e5a46];
    while (this._guardCars.length < n) {
      const car = buildVehicle('suv', colors[this._guardCars.length % colors.length]);
      frame.add(car); this._guardCars.push(car);
    }
    while (this._guardCars.length > n) this._guardLeaving.push({ g: this._guardCars.pop()!, t: 0 });
    // parked beside the drive inside the entry, nose out, nose to tail, each on level ground (see `_guardSlots`)
    const slots = this._guardSlots(frame, this._guardCars.length);
    this._guardCars.forEach((c, i) => {
      const sl = slots[i];
      c.position.set(sl.x, sl.y, sl.z);
      c.quaternion.copy(sl.q);   // along the drive, nose out to the road, tilted to the ground under it (the slot's own quaternion)
    });
    for (const l of [...this._guardLeaving]) {
      l.t += dt; l.g.position.x += dt * 0.5;
      if (l.t > 6) { frame.remove(l.g); this._guardLeaving.splice(this._guardLeaving.indexOf(l), 1); }
    }
  }

  /** A flared gravel apron where the drive leaves the road (the truck's turn, the wheel-worn mouth). */
  private _driveApron(): Array<{ x: number; z: number; w: number; d: number; rot: number }> {
    if (!this._drive) return [];
    const gz = this.access.gate.z;
    const out = [{ x: this.county.x(gz) - ROAD_W / 2 - 0.5, z: gz, w: DRIVE_W + 0.6, d: 0.95, rot: Math.PI / 2 }];
    if (this._sideOn) { const a = this._side!.plan.pts[0], k = this._side!.side === 'L' ? 1 : -1; out.push({ x: a.x, z: a.z + k * 0.45, w: DRIVE_W + 0.32, d: 0.95, rot: 0 }); }   // (no wider than the bench: on a fill a wider one hung over the bank)
    // (none where the mouth lies on a bank: the flare would hang over the fill or cut into the hill, and the drawn ground broke its edge into teeth)
    return out.filter(a => {
      const c = Math.cos(a.rot), s = Math.sin(a.rot), h = [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]].map(([p, q]) => this.groundAt(a.x + p * a.w / 2 * c + q * a.d / 2 * s, a.z - p * a.w / 2 * s + q * a.d / 2 * c));
      return Math.max(...h) - Math.min(...h) < 0.1;
    });
  }

  /** The tint the tracks wear through: the region's grass, its bare earth. */
  private _pathLook(): { grass: number; soil: number } {
    const look = regionLookFor(this.regionWorld.kind);
    const lerp = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
    return { grass: look.grass !== undefined && look.dryGrass !== undefined ? lerp(look.grass, look.dryGrass, 0.5) : (look.grass ?? 0x6c7550), soil: lerp(0x6b5a43, 0xa38d65, Math.min(1, look.dry * 0.8 + 0.2)) };
  }

  /** Is (x, z) on the camp (plus `pad`)? */
  onCamp(x: number, z: number, pad = 0): boolean {
    return Math.hypot(x - this.camp.x, z - this.camp.z) < 1.1 + pad;
  }

  /** Is (x, z) in a dome's service airlock (the chamber and its passage): no weeds grow on a steel floor. */
  private _inServiceLock(x: number, z: number): boolean {
    for (const b of this._built.values()) {
      if (!b.cover) continue;
      const k = `${b.placed.id}|${b.placed.kind}|${b.placed.rot}`;
      let yg = this._lockGeo.get(k);
      if (yg === undefined) { const tier = tierOfKind(b.placed.kind); yg = tier ? yardGeometry(tier, shellFt(tier, cellsOfKind(b.placed.kind) ?? TIER[tier].cells) / 40, b.placed.rot) : null; this._lockGeo.set(k, yg); }
      if (yg && inServiceLock(yg, b.placed.x, b.placed.z, x, z)) return true;
    }
    return false;
  }
  private readonly _fieldBores = new Map<string, number>();
  private readonly _lockGeo = new Map<string, ReturnType<typeof yardGeometry>>();

  /** Is (x, z) under a dome's shell, or in its plant yard or bore field (within `pad`)? The ground a wall or drain stops short of. */
  onDome(x: number, z: number, pad = 0): boolean {
    for (const b of this._built.values()) {
      if (!b.cover) continue;
      const d = KIT[b.placed.kind]; if (Math.hypot(x - b.placed.x, z - b.placed.z) < d.cellsX * CELL / 2 + pad) return true;
      const tier = tierOfKind(b.placed.kind), yg = tier ? yardGeometry(tier, shellFt(tier, cellsOfKind(b.placed.kind) ?? TIER[tier].cells) / 40, b.placed.rot) : null;
      if (yg && inYard(yg, b.placed.x, b.placed.z, x, z, pad + 0.15)) return true;
      const bores = this._fieldBores.get(b.placed.id) ?? 0;
      if (yg && bores > 0) { const dx = x - b.placed.x, dz = z - b.placed.z; if (inField(yg, bores, dx * yg.et[0] + dz * yg.et[1], dx * yg.er[0] + dz * yg.er[1] - yg.r - YARD_GAP, pad + 0.15)) return true; }
    }
    return false;
  }

  /** Is (x, z) within `pad` of a built footprint (porch included)? */
  onBuilding(x: number, z: number, pad = 0, withPorch = true, domes = false): boolean {
    for (const b of this._built.values()) {
      // a dome is a circle, and counts only where asked (trees and brush stay out from under the shell; walls, paths and people may stand inside)
      if (b.cover) {
        if (domes) {
          const d = KIT[b.placed.kind]; if (Math.hypot(x - b.placed.x, z - b.placed.z) < d.cellsX * CELL / 2 + pad) return true;
          // the plant yard of a big dome stands just outside the shell: brush and trees stay out of it too
          const tier = tierOfKind(b.placed.kind), yg = tier ? yardGeometry(tier, shellFt(tier, cellsOfKind(b.placed.kind) ?? TIER[tier].cells) / 40, b.placed.rot) : null;
          if (yg && inYard(yg, b.placed.x, b.placed.z, x, z, pad + 0.15)) return true;
          // the ground loop's bore field (sim/dome/geothermal.ts) is kept clear of brush and trees too
          const bores = this._fieldBores.get(b.placed.id) ?? 0;
          if (yg && bores > 0) { const dx = x - b.placed.x, dz = z - b.placed.z; if (inField(yg, bores, dx * yg.et[0] + dz * yg.et[1], dx * yg.er[0] + dz * yg.er[1] - yg.r - YARD_GAP, pad + 0.15)) return true; }
        }
        continue;
      }
      const r = withPorch ? b.fpPorch : b.fpBody;
      if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return true;
    }
    return false;
  }

  /**
   * Build a placed structure: grade a pad under it (the ground eases back to
   * natural over a short skirt), clear the trees off the site, stand the
   * building on the pad.
   */
  addStructure(p: Placed): void {
    if (this._built.has(p.id)) return;
    const def = KIT[p.kind];
    const r = footprint(def, p.x, p.z, p.rot);
    const below = isUnderground(def);
    // (the pad, its retaining wall and the level it stands at: game/buildkit/sitePad, the same call the headless scene audit makes)
    const gradedDome = def.level === 'cover' && isGradedTier(tierOfKind(p.kind));
    // inside a graded dome the ground is the dome's level pad: what is built there later is graded from that, not from the hill under it (no mini terraces)
    const lvl = (x: number, z: number): number | null => { for (const d of this._domeLevels.values()) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.y; return null; };
    // (a building set on the earth banked against a dome's wall stands on the bank, not in a hole down to the hill under it)
    const banks = this.parcel.pads.filter(q => { const m = q.bank ? Math.max(...q.bank.reach) : -1; return m > 0 && q.x0 - m < r.x1 && q.x1 + m > r.x0 && q.z0 - m < r.z1 && q.z1 + m > r.z0; });
    const hill = (x: number, z: number): number => lvl(x, z) ?? banks.reduce((h, q) => bankedGround(q, x, z, h), this._naturalH(x, z));
    const { pad, wall, y: padLevel, climb } = sitePad(def, p, {
      natural: hill, seen: this.parcel.height,
      padHeight: (x0, z0, x1, z1) => lvl((x0 + x1) / 2, (z0 + z1) / 2) ?? (banks.length ? padMean(hill, x0, z0, x1, z1) : this.parcel.padHeight(x0, z0, x1, z1)),
      isLot: !!this.parcel.lot, touchesAccess: (rr, m) => this._touchesAccess(rr, m),
      waterLevel: (x, z) => this.parcel.waterLevel(x, z),
      near: [...this._built.values()].filter(b => !b.under && !b.cover && b.placed.id !== p.id).map(b => b.wall?.rect ?? b.fpPorch),
      garage: [...this._built.values()].find(b => b.placed.kind === 'gate_garage' && b.placed.id !== p.id)?.placed ?? null,
    });
    let y = padLevel;
    // a dome's pad goes under the pads already graded, so the buildings that stand in it keep their own level
    if (pad) { const rest = this.parcel.pads.filter(q => q !== this._campPadCur), cp = this._campPadCur ? [this._campPadCur] : []; this.parcel.setPads(gradedDome ? [pad, ...rest, ...cp] : [...rest, pad, ...cp]); }
    if (def.level === 'cover') { const d = domeFrom(p as unknown as Structure); if (d) { this._domeLite.set(p.id, { x: d.x, z: d.z, r: d.r, airlocks: d.airlocks }); this._snapCamp(); } }
    if (pad && gradedDome) { this._domeLevels.set(p.id, { x0: pad.x0, z0: pad.z0, x1: pad.x1, z1: pad.z1, y: pad.y }); this._snapCamp(); }
    const opts: BuildOpts = { region: this.regionId, south: sunSide(this.site, p.rot) };
    if (p.finish) opts.finish = p.finish;
    if (climb) opts.rise = climb.rise;
    // a dome meets the hill: its stem wall and berm are draped on the natural ground (no pad), sampled from the group's own frame
    if (def.level === 'cover') { const gx = p.x, gz = p.z, base = gradedDome ? this.parcel.height : this._naturalH; opts.ground = (lx, lz) => base(gx + lx, gz + lz) - y; }
    // a dome's vehicle sally port is cut at its stamped angle on the shell (turned into the group's own frame; sim/dome/vehiclePort.ts)
    if (def.level === 'cover') { const vp = domeFrom(p as unknown as Structure)?.airlocks.find(a => a.role === 'vehicle'); if (vp) opts.port = vp.angle - p.rot * Math.PI / 2; }
    if (p.kind === 'vehicle_yard') {
      const half = def.cellsX * CELL / 2;
      // (gfx116: a yard that is not beside the drive lays no spur: the gravel stub ended in the meadow short of the road)
      opts.spur = spurMeetsRoad(this.access.drive, p.x, p.z, p.rot, half, DRIVE_W) ? yardSpur(this.access.drive, p.x, p.z, p.rot, half, DRIVE_W) : 0;
      // the spur is laid on the ground between the gate and the road's edge, whatever it does there (the pad stands at `y`)
      const x0 = p.x, z0 = p.z;
      opts.spurH = (lx, lz) => { const [wx, wz] = rotQ(lx, lz, p.rot); return this.groundAt(x0 + wx, z0 + wz) - y; };
    }
    // ground that falls away from the floor under a building (one laid on the drive keeps its floor while the road's bed drops away): a stem-wall footing to the ground, so no end hovers
    if (!below && def.level !== 'cover' && !def.waterside && !def.stilts && !climb) { const gx = p.x, gz = p.z, fy = y; opts.footing = (lx, lz) => { const [wx, wz] = rotQ(lx, lz, p.rot); return this.parcel.height(gx + wx, gz + wz) - fy; }; }
    let under: Built['under'] = null;
    if (below) {
      const placed = [...[...this._built.values()].map(b => b.placed), p];
      const datum = datums(placed, this._naturalH).get(p.id) ?? this._naturalH(p.x, p.z) - DEPTH;
      under = { datum, key: '' };
      Object.assign(opts, this._underOpts(p, placed, datum));
      under.key = JSON.stringify(opts);
      y = datum;
    }
    // a pier's water end is its -z end: turn it round if the +z end is the wet one, before it is built (its piles and its boardwalk read the bed and the bank in its final frame)
    let rotY = p.rot * Math.PI / 2;
    if (def.waterside) {
      const hd = def.cellsZ * CELL / 2 - 0.1, c = Math.cos(rotY), sn = Math.sin(rotY);
      const wetAt = (k: number) => this.parcel.isCreek(p.x + sn * k * hd, p.z + c * k * hd);
      if (wetAt(1) && !wetAt(-1)) rotY += Math.PI;
      const gx = p.x, gz = p.z, gy = y, c2 = Math.cos(rotY), s2 = Math.sin(rotY);
      opts.ground = (lx, lz) => this.groundAt(gx + lx * c2 + lz * s2, gz - lx * s2 + lz * c2) - gy;
    }
    const group = weldKit(buildLayers(def, hashStr(p.id + ':' + this.parcel.seed), opts));
    showStage(group, 0, 0);
    group.position.set(p.x, y, p.z);
    group.rotation.y = rotY;
    // keep the builder's userData (colliders, seats, chimney) and tag it for the tour camera
    Object.assign(group.userData, { type: 'building', buildingId: p.id });
    this._ws.scene.add(group);
    group.updateMatrixWorld(true);
    const top = group.userData.chimneyTop as THREE.Vector3 | null;
    const smoke = top ? new SmokePlume(group.localToWorld(top.clone())) : null;
    if (smoke) this._ws.scene.add(smoke.points);
    let light: THREE.PointLight | null = null;
    if (def.light) {
      // reach about the room (point lights cast no shadows here, so a long reach would light the yard through the walls)
      light = new THREE.PointLight(def.floodlit ? 0xfff4e4 : 0xffc27a, 0, def.floodlit ? 5 : Math.hypot(def.cellsX, def.cellsZ) * CELL * 0.6 + 0.1, def.floodlit ? 1.6 : 2);
      light.position.set(def.light[0], def.floorY + def.light[1], def.light[2]);
      light.visible = false;
      group.add(light);
      if (def.floodlit) group.add(floodPool(def.floorY + 0.03));
    }
    // a plan nobody has started is laid out in lime on the ground, so it reads from the air (the stakes alone don't)
    if (!below) group.add(planMark(def, opts.ground ?? this._markGround(group, y)));
    this._built.set(p.id, { placed: p, group, smoke, key: '', finished: false, padY: y, light, services: '000', opts, cover: def.level === 'cover', under, lod: below ? [] : this._lodLayers(group), far: false, fpPorch: r, fpBody: footprint(def, p.x, p.z, p.rot, false), wall, foot: opts.footing ? footingKeyOf(def, opts.footing) : undefined, markVer: this.terrain.version });
    // a dome's buried works (the skirt ring and the lines under it, sim/dome/dig.ts): drawn as the pit is worked, hidden under the earth once it is filled
    if (def.level === 'cover') {
      const tr = tierOfKind(p.kind);
      if (tr) {
        const bg = buildBuried(tr, cellsOfKind(p.kind) ?? def.cellsX);
        bg.position.set(p.x, y, p.z); bg.rotation.y = p.rot * Math.PI / 2;
        bg.visible = false; this._ws.scene.add(bg); this._buried.set(p.id, bg);
        this._digKeys.delete(p.id);
      }
    }
    if (pad) { const m = Math.max(pad.skirt, ...(pad.bank?.reach ?? [])) + 1; this.terrain.refresh(this._terrainSource, pad.x0 - m, pad.z0 - m, pad.x1 + m, pad.z1 + m); this._refoot({ x0: pad.x0 - m, z0: pad.z0 - m, x1: pad.x1 + m, z1: pad.z1 + m }, p.id); }
    if (below) this._syncUnderground();
    if (this._batchDepth > 0) this._plantDirty = true; else if (this._quality) this._plant(this._quality);
    this._applyView(this._built.get(p.id)!);
    this._ws.invalidateShadows();
  }

  /** New grading near buildings already standing (a neighbor's pad, the road's bed) can leave one with ground falling away under its floor, or take that away: draw again those whose footing changed. */
  private _refoot(area: Rect4 | null, except = ''): void {
    for (const b of this._built.values()) {
      if (b.placed.id === except || b.foot === undefined || !b.opts.footing) continue;
      const r = b.fpPorch;
      if (area && (r.x1 < area.x0 || r.x0 > area.x1 || r.z1 < area.z0 || r.z0 > area.z1)) continue;
      const key = footingKeyOf(KIT[b.placed.kind], b.opts.footing);
      if (key === b.foot) continue;
      b.foot = key;
      this._rebuild(b, b.opts);
    }
  }

  private _batchDepth = 0;
  /**
   * Hold the tree re-plant back while `fn` runs and do it once at the end (a bulk placement of a hundred pieces re-planted the whole
   * forest, the far woods, the shrubs and the farms after every piece: seconds of main thread for the same final picture).
   */
  bulk<T>(fn: () => T): T {
    this.bulkBegin();
    try { return fn(); } finally { this.bulkEnd(); }
  }
  /** The same across awaits (the time-sliced showcase): pair every `bulkBegin` with a `bulkEnd`. */
  bulkBegin(): void { this._batchDepth++; }
  bulkEnd(): void {
    this._batchDepth = Math.max(0, this._batchDepth - 1);
    if (this._batchDepth === 0 && this._plantDirty) { this._plantDirty = false; if (this._quality) this._plant(this._quality); }
  }
  private _plantDirty = false;
  private _coverGround = -1;
  /** Lights out (sim/blackout): the bunker lamps drop to a dim emergency glow. */
  private _blackout = false;
  private readonly _naturalH = (x: number, z: number) => this.parcel.naturalH(x, z);

  /** A bunker room's doorways (its neighbors) and the ground above its surface point. */
  /** Hardening fitted per bunker room (from the sim), and its key. */
  /** The level pad under each graded dome (glass, arcology): what is built inside it is graded from this level. */
  /** The machinery, roof hatches and path lamps of each big dome (game/fx/DomePlant), in the world (not in the dome's group, which the building layers manage). */
  private readonly _domePlants = new Map<string, DomePlantFx>();
  private readonly _interiorCache = new Map<string, { plan: ReturnType<typeof interiorPlan>; key: string }>();
  /** A dome's buried skirt and utilities, its open crater (while it is dug, or the moat of the Cutaway view) and the key each was drawn for. */
  private readonly _buried = new Map<string, THREE.Group>();
  private readonly _digSites = new Map<string, { site: DomeDigSite; group: THREE.Group }>();
  private readonly _digKeys = new Map<string, string>();
  private _pitCircles: Array<[number, number, number, number]> = [];
  private _lastStructures: readonly Structure[] = [];
  /** Every dome's centre, radius and airlocks (graded or not): the camp is not drawn where it would clip an entrance. */
  private readonly _domeLite = new Map<string, CampDome>();
  private readonly _domeLevels = new Map<string, { x0: number; z0: number; x1: number; z1: number; y: number }>();
  private readonly _harden = new Map<string, { key: string; tiers: NonNullable<Structure['hardening']> }>();

  /** The camp and its chore yard stand on their own level pad (the last pad, over a dome's); a camp that would clip a dome is not drawn. */
  private _snapCamp(): void {
    // inside a graded dome's level pad the camp sits at the dome's floor: its own natural-ground pad would stand about 0.5 u proud of the floor as a mound under the homes
    let y = this._campY0;
    const cp = this._campPad;
    if (cp) {
      for (const d of this._domeLevels.values()) if (cp.x0 >= d.x0 && cp.x1 <= d.x1 && cp.z0 >= d.z0 && cp.z1 <= d.z1) { y = d.y; break; }
      if (this._campPadCur && this._campPadCur.y !== y) {
        const np = { ...cp, y };
        this.parcel.setPads([...this.parcel.pads.filter(q => q !== this._campPadCur), np]);
        this._campPadCur = np;
      }
    }   // (the camp's own level pad is the top of the ground there, over a dome's pad)
    let hide = false;
    for (const d of this._domeLite.values()) if (campClashesDome(this.camp, d)) { hide = true; break; }
    this._campGroup.position.y = y; this._yard.group.position.y = y;
    if (this.atmos) this.atmos.firePit.group.position.y = y;
    // (a camp that would clip a dome's shell, entrance module or lane is not drawn there)
    this._campGroup.visible = !hide; this._yard.group.visible = !hide && !this._yardClash;
  }

  private _underOpts(p: Placed, placed: readonly Placed[], datum: number): BuildOpts {
    const def = KIT[p.kind];
    // the surface point: the stairwell's top end, otherwise the middle
    const [sx, sz] = p.kind === 'bunker_stairs' ? rotQ(0, def.cellsZ * CELL / 2 - 0.25, p.rot) : [0, 0];
    // a floor hatch: its top is the floor of the house it is in
    const host = p.kind === 'bunker_floorhatch' ? this._hostOf(p) : null;
    // (a lodge's hatch opens in its basement slab, a few cm over the pad; any other house's in its floor)
    const ground = host ? host.padY + (KIT[host.placed.kind].walkoutFall ? 0.012 : KIT[host.placed.kind].floorY) : this.parcel.sample(p.x + sx, p.z + sz).h;
    // escape tunnels leave through a blast door, barred from the room side
    const starts = this._runs.filter(r => r.kind === 'escape_tunnel').map(r => r.pts[0]);
    const tunnelDoors = tunnelDoorsOf(p, starts);
    const blast = Object.keys(tunnelDoors) as Side[];
    const harden = this._harden.get(p.id)?.tiers;
    const root = bunkerRoots(placed).get(p.id) ?? null;
    return {
      doors: { ...doorsOf(p, placed), ...tunnelDoors }, depth: Math.round((ground - datum) * 1000) / 1000, ...(blast.length ? { blast } : {}), ...(harden && Object.keys(harden).length ? { harden } : {}),
      ...(root && this._air.has(root) ? { air: true } : {}), ...(this._power ? { power: true } : {}), ...(this._morale ? { morale: this._morale } : {}),
    };
  }

  /** The built house a floor hatch is in (the host of its opening), or null. */
  private _hostOf(p: Placed): Built | null {
    const h = floorHatchHost(p.x, p.z, [...this._built.values()].filter(b => !b.under).map(b => b.placed));
    return (h && this._built.get(h.id)) || null;
  }

  // ── Floor hatches: the opening in the house's floor, the lid swinging ──
  /** QA: hold every floor hatch's lid at this opening (0 shut, 1 open) at once; null = the game's own state. */
  qaLid: number | null = null;
  private readonly _lid = new Map<string, number>();
  private _lidT = -1;
  /** Walking down through a hatch holds its lid open until the walker is back up. */
  private _walkHatch: string | null = null;
  private _hatchKey = '';
  private _syncHatches(game: GameState, t: number): void {
    const dt = this._lidT < 0 ? 0 : Math.min(0.1, Math.max(0, t - this._lidT));
    this._lidT = t;
    const hatches = [...this._built.values()].filter(b => b.placed.kind === 'bunker_floorhatch');
    // openings cut in the floors of the houses that have a finished hatch
    const key = hatches.map(b => `${b.placed.id}:${b.finished ? 1 : 0}`).join();
    if (key !== this._hatchKey) {
      this._hatchKey = key;
      const holes = new Map<string, Array<{ x0: number; z0: number; x1: number; z1: number }>>();
      const ground: Array<[number, number, number, number]> = [];
      for (const b of hatches) {
        if (!b.finished) continue;
        const host = this._hostOf(b.placed); if (!host) continue;
        const plan = hatchPlan(b.opts.depth ?? 0.89), q = (((b.placed.rot - host.placed.rot) % 4) + 4) % 4, th = b.placed.rot * Math.PI / 2;
        // the hole's middle in the world, then in the host's frame
        const cxl = (plan.hole.x0 + plan.hole.x1) / 2, czl = (plan.hole.z0 + plan.hole.z1) / 2;
        const [lx, lz] = this._local(host, b.placed.x + cxl * Math.cos(th) + czl * Math.sin(th), b.placed.z - cxl * Math.sin(th) + czl * Math.cos(th));
        const hx = (plan.hole.x1 - plan.hole.x0) / 2, hz = (plan.hole.z1 - plan.hole.z0) / 2, [ex, ez] = q % 2 ? [hz, hx] : [hx, hz];
        const list = holes.get(host.placed.id) ?? []; list.push({ x0: lx - ex, x1: lx + ex, z0: lz - ez, z1: lz + ez }); holes.set(host.placed.id, list);
        // and the ground under the opening is cut clean through, so the stairwell shows
        const wx = b.placed.x + cxl * Math.cos(th) + czl * Math.sin(th), wz = b.placed.z - cxl * Math.sin(th) + czl * Math.cos(th), gq = (b.placed.rot % 2 + 2) % 2;
        const [gx, gz] = gq ? [hz, hx] : [hx, hz];
        ground.push([wx - gx, wz - gz, wx + gx, wz + gz]);
      }
      this.terrain.setHoles(ground);
      for (const host of this._built.values()) {
        if (host.under) continue;
        const next = holes.get(host.placed.id), cur = host.opts.hatches;
        if (JSON.stringify(next ?? null) === JSON.stringify(cur ?? null)) continue;
        this._rebuild(host, { ...host.opts, hatches: next });
      }
    }
    // the lids: open while the family goes down (an alert) or somebody is walking through, shut otherwise
    const alert = hatchOpen(game);
    for (const b of hatches) {
      if (!b.finished) continue;
      const want = this.qaLid ?? (alert || this._walkHatch === b.placed.id ? 1 : 0), cur = this._lid.get(b.placed.id) ?? 0;
      const next = this.qaLid !== null ? want : cur + Math.sign(want - cur) * Math.min(Math.abs(want - cur), dt * 1.4);
      if (Math.abs(next - cur) > 1e-4 || !this._lid.has(b.placed.id) || b.group.userData.lidK !== next) { this._lid.set(b.placed.id, next); b.group.userData.lidK = next; setHatchLid(b.group, next); }
    }
  }

  // ── Bunker life: air from the plant room, power, the family's evenings, the control room's screens ──
  /** Bunkers (by root id) whose plant room is built: their rooms get ducts, and the air handler's lamp goes green. */
  private _air = new Set<string>();
  private _power = false;
  private _morale: { games: boolean; music: boolean; books: boolean } | undefined;
  private _belowSeen = false;
  private _belowCam = false;
  private _bunkerKey = '';
  private _screensKey = '';
  /** Per frame: refresh what the bunker rooms show (rebuilding the ones whose look changed), and redraw the screens while they can be seen. */
  syncBunker(game: GameState, t: number, hour: number): void {
    const key = `${this._built.size}|${this._finishedCount()}|${gearPowered(game) ? 1 : 0}|${(game.stock.games ?? 0) > 0 ? 1 : 0}${(game.stock.instrument ?? 0) > 0 ? 1 : 0}${(game.stock.novels ?? 0) > 0 ? 1 : 0}`;
    if (key !== this._bunkerKey) {
      this._bunkerKey = key;
      const placed = [...this._built.values()].map(b => b.placed), roots = bunkerRoots(placed), air = new Set<string>();
      for (const b of this._built.values()) if (b.under && b.finished && b.placed.kind === 'bunker_plant') { const r = roots.get(b.placed.id); if (r) air.add(r); }
      const power = gearPowered(game), morale = { games: (game.stock.games ?? 0) > 0, music: (game.stock.instrument ?? 0) > 0, books: (game.stock.novels ?? 0) > 0 };
      const mk = JSON.stringify([...air].sort()) + power + JSON.stringify(morale);
      if (mk !== this._screensKey) {
        this._screensKey = mk; this._air = air; this._power = power; this._morale = morale;
        this._syncUnderground();
      }
    }
    // walking down (or back up), or any camera under the ground, changes which rooms can be seen: draw only those
    const cam = this._ws.camera.position, belowCam = cam.y < this.groundAt(cam.x, cam.z) - 0.12;
    if (this._belowSeen !== (this._below || belowCam)) { this._belowSeen = this._below || belowCam; this._belowCam = belowCam; for (const b of this._built.values()) if (b.under) this._applyView(b); }
    // the screens (the control room's wall, the bunkroom's TV): only while one could be on screen (underground view, walking below, or the cutaway)
    const screens = [...this._built.values()].some(b => b.finished && (b.placed.kind === 'bunker_comms' || b.placed.kind === 'bunker_dorm'));
    if (screens && (this._under || this._below || this._view === 'cutaway')) { updateSiteMap(game); updateScreens(game, t, hour); }
    this._syncHatches(game, t);
    this.bunkerFolk.update(game.people, bunkerOccupants(game), this._bunkerSpots(), 'summer');
  }

  /** Every finished room's seats, beds and console chair, in the world. */
  private _bunkerSpots(): WorldSpot[] {
    const out: WorldSpot[] = [];
    for (const b of this._built.values()) {
      if (!b.under || !b.finished) continue;
      const spots = b.group.userData.spots as RoomSpot[] | undefined;
      if (!spots?.length) continue;
      const th = b.placed.rot * Math.PI / 2, c = Math.cos(th), s = Math.sin(th);
      for (const sp of spots) out.push({ ...sp, wx: b.placed.x + sp.x * c + sp.z * s, wz: b.placed.z - sp.x * s + sp.z * c, wy: b.under.datum, face: sp.face + th, room: b.placed.kind });
    }
    return out;
  }

  /** New neighbors open new doorways: rebuild the bunker rooms whose doorways changed. */
  private _syncUnderground(): void {
    const placed = [...this._built.values()].map(b => b.placed);
    for (const b of this._built.values()) {
      if (!b.under) continue;
      const u = this._underOpts(b.placed, placed, b.under.datum);
      const key = JSON.stringify(u);
      if (key === b.under.key) continue;
      b.under.key = key;
      this._rebuild(b, { ...b.opts, ...u });
    }
  }

  // ── Dome tents in the yard (sim/housing.ts) ───────────────────────────
  readonly tents = new TentsRenderer();
  private _tentPos: Array<{ x: number; z: number; rot: number }> = [];
  private _tentPads: Pad[] = [];
  private _tentPadKey = '';
  private _tentOld: Array<{ x: number; z: number }> = [];
  /** Per tent: the platform's level where one was graded on a slope (it gets a stone edge), else null. */
  private _tentFlat: Array<number | null> = [];
  /** Pitch a dome tent around the camp for each one somebody sleeps in tonight. */
  syncTents(game: GameState): void {
    const n = tentsPitched(game);
    if (n === 0 && this.tents.group.children.length === 0) { this._tentPos = []; return; }
    if (!this.tents.group.parent) this._ws.scene.add(this.tents.group);
    this._tentPos = tentSpots(this.camp, n, (x, z) => this.onBuilding(x, z, 0.4, false) || this.onAccess(x, z, 0.3) || this.onPerimeterLine(x, z, 0.2));
    this._pitchTents();
  }

  private _pitchTents(): void {
    // a tent on a slope stands on a small level platform (a graded pad like a building's, with a stone edge on the low side), not half sunk into the hill
    const key = this._tentPos.map(t => `${t.x.toFixed(2)},${t.z.toFixed(2)}`).join('|');
    if (key !== this._tentPadKey) {
      this._tentPadKey = key;
      const keep = this.parcel.pads.filter(q => !this._tentPads.includes(q));
      const h = 0.27;
      this._tentPads = this._tentPos.map(t => ({ x0: t.x - h, z0: t.z - h, x1: t.x + h, z1: t.z + h, y: this.parcel.padHeight(t.x - h, t.z - h, t.x + h, t.z + h), skirt: 0.22 }));
      this.parcel.setPads([...keep, ...this._tentPads]);
      const xs = [...this._tentPos.map(t => t.x), ...this._tentOld.map(t => t.x)], zs = [...this._tentPos.map(t => t.z), ...this._tentOld.map(t => t.z)];
      if (xs.length) this.terrain.refresh(this._terrainSource, Math.min(...xs) - 1, Math.min(...zs) - 1, Math.max(...xs) + 1, Math.max(...zs) + 1);
      this._tentOld = this._tentPos;
      this._tentFlat = this._tentPos.map((t, i) => Math.abs(this.parcel.naturalH(t.x + 0.25, t.z) - this.parcel.naturalH(t.x - 0.25, t.z)) + Math.abs(this.parcel.naturalH(t.x, t.z + 0.25) - this.parcel.naturalH(t.x, t.z - 0.25)) > 0.03 ? this._tentPads[i].y : null);
    }
    this.tents.sync(this._tentPos, this.groundAt, this._tentFlat);
  }

  // ── Food on the shelves ───────────────────────────────────────────────
  readonly food = new FoodShelfRenderer();
  private _foodKey = '';
  /**
   * Draw the pantry on the shelves and pallets of every finished storeroom,
   * cellar and pantry, filled by quantity (props/foodShelfPlan). Cheap when
   * nothing changed; the shelves of a ghosted building (underground view)
   * stay reserved but aren't drawn.
   */
  syncFood(game: GameState): void {
    // nothing that matters changed since the last frame: skip (the game object is only replaced when the sim steps or the player acts)
    const finished = this._finishedCount();
    if (game.pantry === this._foodPantry && game.stock === this._foodStock && this._foodCheap === `${this._under}|${this._built.size}|${finished}`) return;
    this._foodPantry = game.pantry; this._foodStock = game.stock; this._foodCheap = `${this._under}|${this._built.size}|${finished}`;
    const all = [...this._built.values()].filter(b => b.finished && (b.group.userData.foodSlots as FoodSlot[] | undefined)?.length)
      .sort((a, b) => (FOOD_ORDER[a.placed.kind] ?? 9) - (FOOD_ORDER[b.placed.kind] ?? 9) || a.placed.id.localeCompare(b.placed.id));
    // the house pantries hold what's in use (two to three weeks); the storeroom, cellar and bunker the rest (props/foodShelfPlan splitInUse)
    const isStore = (b: Built) => b.placed.kind in FOOD_ORDER;
    const stores = all.filter(isStore), homes = all.filter(b => !isStore(b));
    const need = game.people.reduce((a, p, i) => a + (game.personState[i]?.needs?.died == null ? needOf(p) : 0), 0);
    const split = splitInUse(pantryRows(game, 1).map(r => ({ id: r.id, units: r.units })), need, stores.length > 0 && homes.length > 0);
    const wHome = propsWanted(homes.length ? split.house : []), wStore = propsWanted(homes.length ? split.store : split.house);
    const key = `${wHome.map(w => w.id + w.n).join()}|${wStore.map(w => w.id + w.n).join()}|${all.map(b => b.group.uuid).join()}|${this._under}`;
    if (key === this._foodKey) return;
    this._foodKey = key;
    if (!this.food.group.parent) this._ws.scene.add(this.food.group);
    const shown: ShownPlace[] = [];
    for (const [group, wants] of [[homes, wHome], [stores, wStore]] as const) {
      // board by board in turn around the buildings, so each has its share (and empties with the rest);
      // within one: the pallets and the freezer, then the boards nearest eye height (≈ 1.2 m) on every unit before the high and low ones
      const lists = group.map(b => (b.group.userData.foodSlots as FoodSlot[]).map(slot => ({ b, slot }))
        .sort((x, y) => +(y.slot.floor || y.slot.freezer) - +(x.slot.floor || x.slot.freezer) || Math.round(Math.abs(x.slot.o[1] - 1.2 * M) / (0.2 * M)) - Math.round(Math.abs(y.slot.o[1] - 1.2 * M) / (0.2 * M))));
      const slots: Array<{ b: Built; slot: FoodSlot }> = [];
      for (let i = 0; lists.some(l => i < l.length); i++) for (const l of lists) if (i < l.length) slots.push(l[i]);
      const places = planShelves(wants, slots.map(({ slot }) => ({ len: slot.len / M, dep: slot.dep / M, clear: slot.clear / M, floor: slot.floor, freezer: slot.freezer })));
      for (const b of group) b.group.updateMatrixWorld(true);
      for (const p of places) if (!(this._under && !slots[p.slot].b.under)) shown.push({ place: p, slot: slots[p.slot].slot, world: slots[p.slot].b.group.matrixWorld });
    }
    this.food.update(shown);
  }
  private _foodPantry: unknown = null;
  private _foodStock: unknown = null;
  private _foodCheap = '';
  private _finishedCount(): number { let n = 0; for (const b of this._built.values()) if (b.finished) n++; return n; }

  // ── Underground ───────────────────────────────────────────────────────
  private _under = false;
  private _earth: THREE.Mesh | null = null;
  /** The underground view: the ground goes see-through, trees hide, surface buildings ghost, bunker rooms show cut open. */
  setUnderground(on: boolean): void {
    if (on === this._under) return;
    this._under = on;
    this.atmos.damage.setVisible(this._view === 'full' && !on);
    this.terrain.setOpacity(on ? 0.3 : 1);
    for (const pf of this._domePlants.values()) pf.setUnder(on);   // the buried plant lines (sim/dome/plant.ts)
    this._links?.setUnder(on);
    this.forest.visible = !on;
    this.sage.visible = !on;
    this.willow.visible = !on;
    this.rocks.visible = !on;
    this.cliffs.visible = !on;
    this.cover.visible = !on;
    // the tracks and the yard clutter lie on the ground, not in the cut-away section
    this.paths.enabled = !on;
    this.lived.enabled = !on;
    this.stream.setEdgesVisible(!on);
    for (const [id, g] of this._runGroups) if (['escape_tunnel', 'underground_passage'].includes(this._runs.find(r => r.id === id)?.kind ?? '')) this._applyTunnelView(g.group);
    this._earthBed(on || this._coveredIds.size > 0);
    for (const b of this._built.values()) { b.key = ''; this._applyView(b); }
    this._digKeys.clear(); if (this._lastStructures.length) this._syncDomeDigs(this._lastStructures);
    if (!on) this._syncCovered(this._lastStructures);
    this._ws.invalidateShadows();
  }
  /** A bed of dark earth under the bunkers, so the see-through ground reads as a cut-away section, not sky. */
  private _earthBed(on: boolean): void {
    if (on) {
      const y = this._earthY();
      this._earth ??= new THREE.Mesh(new THREE.PlaneGeometry(PARCEL_SIZE + 60, PARCEL_SIZE + 60).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x2e241a, roughness: 1 }));
      this._earth.position.set(PARCEL_SIZE / 2, y, PARCEL_SIZE / 2);
      this._earth.receiveShadow = true;
      this._ws.scene.add(this._earth);
    } else if (this._earth) this._ws.scene.remove(this._earth);
  }
  /**
   * The Cutaway (V) view over a finished dome with a bunker under it: the ground goes see-through over the whole place (the same trick as the Underground view,
   * without hiding the trees or ghosting the buildings) and the rooms inside the skirt ring show. `_coveredIds` are those rooms.
   */
  private readonly _coveredIds = new Set<string>();
  private _syncCovered(list: readonly Structure[]): void {
    const before = [...this._coveredIds].join();
    this._coveredIds.clear();
    if (this._view === 'cutaway' && !this._under) {
      const domes = list.filter(x => tierOfKind(x.kind) && tierOfKind(x.kind) !== 'earthen' && x.stage >= BLUEPRINTS[x.kind].stages.length).map(x => domeAt(x.kind, x.x, x.z, x.rot)!);
      for (const st of list) if (st.kind.startsWith('bunker_') && domes.some(d => Math.hypot(st.x - d.x, st.z - d.z) < usableR(d) + 0.25)) this._coveredIds.add(st.id);
    }
    if ([...this._coveredIds].join() === before) return;
    if (!this._under) { this.terrain.setOpacity(this._coveredIds.size ? 0.32 : 1); this._earthBed(this._coveredIds.size > 0); }
    for (const b of this._built.values()) if (b.under) { b.key = ''; this._applyView(b); }
  }
  /** Height of the earth bed: just under the deepest bunker room or passage (a passage built after the view went on moves it down). */
  private _earthY(): number {
    const floors = [...this._built.values()].filter(b => b.under).map(b => b.under!.datum);
    for (const [id, bg] of this._buried) { const b = this._built.get(id); if (b && bg.children.length) floors.push(b.group.position.y - new THREE.Box3().setFromObject(bg).getSize(new THREE.Vector3()).y); }
    for (const r of this._runs) if (r.kind === 'underground_passage' && r.pts.length > 1) floors.push(Math.min(...this._pathOf(r).map(p => p.floor)));
    return (floors.length ? Math.min(...floors) : this.groundAt(this.camp.x, this.camp.z) - DEPTH) - 0.08;
  }
  get underground(): boolean { return this._under; }

  /** Open digs over bunker rooms under construction (the terrain is cut, then backfilled). */
  private _pitKey = '';
  private _dig: THREE.Group | null = null;
  private _soilMat: THREE.Material | null = null;
  private _syncPits(list: readonly Structure[]): void {
    const pits: Pit[] = [];
    /** Per open dig: the spoil on its heap (m³) and whether the excavator is working it. */
    const sites: DigSite[] = [];
    for (const st of list) {
      const b = this._built.get(st.id);
      if (!b?.under) continue;
      if (st.underDome?.with) continue;   // (built with its dome: it goes into the dome's crater, drawn there)
      const stages = BLUEPRINTS[st.kind].stages, done = st.stage >= stages.length;
      const f = done ? 0 : st.supplied ? st.done / stages[st.stage].hours : 0;
      // dug out through the dig stage, open while the walls go up, backfilled in the second half of the roof stage
      const k = done ? 0 : st.stage === 1 ? Math.min(1, f * 1.6) : st.stage === 2 ? 1 : st.stage === 3 ? (f < 0.5 ? 1 : 1 - (f - 0.5) / 0.5) : 0;
      if (st.stage === 0 && !done) continue;
      const r = footprint(KIT[st.kind], st.x, st.z, st.rot, false);
      const pit = { x0: r.x0 - 0.08, z0: r.z0 - 0.08, x1: r.x1 + 0.08, z1: r.z1 + 0.08, floor: b.under.datum - 0.06, k: Math.round(k * 20) / 20 };
      pits.push(pit);
      const full = BLUEPRINTS[st.kind].stages.reduce((a, s) => a + (s.yields?.spoil ?? 0), 0) * 2.2;   // the gross dig (backfill goes back in)
      if (!done && st.stage >= 1 && st.stage <= 4) sites.push({ pit, spoil: Math.round(full * pit.k), machine: st.stage <= 3 && ((st.stage === 1 && pit.k < 1) || (st.stage === 3 && f > 0.5) || (st.stage === 1 && st.supplied)), stage: st.stage, f: Math.round(f * 20) / 20, kind: st.kind, rot: st.rot, datum: b.under.datum, x: st.x, z: st.z });
    }
    // what stands round an open dig changes with the stage: the pit, but also the trucks, formwork, tubes and the fresh mound
    const key = JSON.stringify([pits, sites.map(s => [s.stage, s.f, s.machine])]);
    if (key === this._pitKey) return;
    const before = this.parcel.pits;
    this._pitKey = key;
    this.parcel.setPits(pits);
    // refresh the ground over every pit that changed
    for (const p of [...before, ...pits]) {
      const reach = pitReach(1.6);
      this.terrain.refresh(this._terrainSource, p.x0 - reach - 0.5, p.z0 - reach - 0.5, p.x1 + reach + 0.5, p.z1 + reach + 0.5);
    }
    this._buildDigs(sites);
    // (nothing dug before or now: the trees stand as the last plant left them. The first tick used to replant here for no reason, a half second on the first frame)
    if (this._quality && (before.length > 0 || pits.length > 0)) this._plant(this._quality);
    this._ws.invalidateShadows();
  }

  /**
   * The rest of the crew's site: a tipper truck at the edge while the earth goes out (stage 1) and comes back
   * (backfill, tipping its bed), plywood formwork and rebar cages standing in the pit while the walls are poured
   * (stage 2, stripped as the pour finishes), culvert tube lengths on cribbing beside a trench for the tunnel (stage 2).
   */
  private _digCrew(site: DigSite, alongX: boolean, reach: number): void {
    const { pit, stage, f } = site, d = this._dig!;
    const cx = (pit.x0 + pit.x1) / 2, cz = (pit.z0 + pit.z1) / 2;
    const place = (g: THREE.Object3D, x: number, z: number, yaw: number) => { g.position.set(x, this.groundAt(x, z), z); g.rotation.y = yaw; g.traverse(o => { o.userData.own = true; }); d.add(g); };
    if (stage === 1 || (stage === 3 && f > 0.5)) {
      // the truck waits at the end of the pit's long side, nose away from it
      const tx = alongX ? pit.x1 + reach + 0.5 : pit.x1 + reach + 0.45, tz = alongX ? pit.z0 - reach - 0.4 : pit.z0 - reach - 0.1;
      place(buildDumpTruck(stage === 3 ? Math.min(1, (f - 0.5) * 4) % 1 : 0, stage === 1), alongX ? tx : tx, alongX ? tz : tz, alongX ? Math.PI / 2 : 0);
    }
    if (stage === 2 && f < 0.92 && pit.k >= 0.99) {
      const w = pit.x1 - pit.x0 - 0.16, dd = pit.z1 - pit.z0 - 0.16, h = Math.max(0.05, 0.4 * Math.min(1, f * 1.15 + 0.15));
      const fw = buildFormwork(w, dd, h); fw.position.set(cx, site.datum, cz); fw.traverse(o => { o.userData.own = true; }); d.add(fw);
    }
    if (stage === 2 && site.kind === 'bunker_corridor') {
      const tubes = buildTubeSegments(2);
      place(tubes, alongX ? cx : pit.x0 - reach - 1.5, alongX ? pit.z1 + reach + 1.5 : cz, alongX ? Math.PI / 2 : 0);
    }
  }

  /** Bare earth over each open dig, the spoil heap beside it, the excavator at its edge. */
  private _buildDigs(sites: DigSite[]): void {
    if (this._dig) { this._root.remove(this._dig); this._dig.traverse(o => { if ((o as THREE.Mesh).isMesh && o.userData.own) (o as THREE.Mesh).geometry.dispose(); }); }
    this._dig = new THREE.Group();
    if (!this._soilMat) {
      const m = (kitMaterial('soil') as THREE.MeshStandardMaterial).clone();
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
      this._soilMat = m;
    }
    for (const site of sites) {
      const { pit, spoil, machine } = site;
      // the backfill mound: over the roof slab while the second half of the roof stage and the fit-out go on (the earth is on, the room is not done)
      if (site.stage === 4 || (site.stage === 3 && site.f > 0.5)) {
        const cx = (pit.x0 + pit.x1) / 2, cz = (pit.z0 + pit.z1) / 2, up = site.stage === 4 ? 1 : Math.min(1, (site.f - 0.5) * 2);
        const mound = new THREE.Mesh(earthMound(pit.x1 - pit.x0 - 0.16, pit.z1 - pit.z0 - 0.16, 0.07 * up).translate(cx, this.groundAt(cx, cz) - 0.01, cz), kitMaterial('soil'));
        mound.castShadow = mound.receiveShadow = true; mound.userData.own = true;
        this._dig.add(mound);
      }
      if (pit.k <= 0) continue;
      const reach = pitReach(Math.max(0, this._naturalH((pit.x0 + pit.x1) / 2, (pit.z0 + pit.z1) / 2) - pit.floor)) * pit.k + 0.06;   // the batter, from the uncut ground
      const soil = new THREE.Mesh(drapeSoil(pit.x0 - reach, pit.z0 - reach, pit.x1 + reach, pit.z1 + reach, this.groundAt), this._soilMat);
      soil.receiveShadow = true; soil.userData.own = true;
      this._dig.add(soil);
      // the heap on the long side, clear of the batter
      const alongX = pit.x1 - pit.x0 >= pit.z1 - pit.z0;
      const len = alongX ? pit.x1 - pit.x0 : pit.z1 - pit.z0;
      const hx = alongX ? (pit.x0 + pit.x1) / 2 : pit.x1 + reach + 0.3, hz = alongX ? pit.z1 + reach + 0.3 : (pit.z0 + pit.z1) / 2;
      const rowG = spoilHeap(spoil, len);
      if (!alongX) rowG.rotateY(Math.PI / 2);
      const heap = new THREE.Mesh(rowG.translate(hx, this.groundAt(hx, hz) - 0.02, hz), kitMaterial('soil'));
      heap.castShadow = heap.receiveShadow = true; heap.userData.own = true;
      this._dig.add(heap);
      if (machine) {
        // parked at the edge opposite the heap, facing in, bucket down in the hole
        const ex = alongX ? (pit.x0 + pit.x1) / 2 + 0.2 : pit.x0 - reach - 0.28, ez = alongX ? pit.z0 - reach - 0.28 : (pit.z0 + pit.z1) / 2 - 0.1;
        const g = buildExcavator(Math.max(0.1, this.groundAt(ex, ez) - pit.floor) * 0.6);
        g.position.set(ex, this.groundAt(ex, ez), ez);
        g.rotation.y = alongX ? 0 : Math.PI / 2;
        g.traverse(o => { o.userData.own = true; });
        this._dig.add(g);
      }
      this._digCrew(site, alongX, reach);
    }
    this._root.add(this._dig);
  }

  /** Sync with the game's structures (adds new ones). */
  syncStructures(list: readonly Placed[]): void {
    // a batch of new buildings re-plants the trees once, not once each
    this.bulk(() => { for (const p of list) this.addStructure(p); });
    // one that is gone (an upgraded tower comes down when the new tier is up)
    if (this._built.size > list.length) {
      const keep = new Set(list.map(p => p.id));
      for (const id of [...this._built.keys()]) if (!keep.has(id)) this.removeStructure(id);
    }
  }

  /** Mains power is on (a lit building or the grid): floodlights on the towers shine at night. Set each frame from the game. */
  powered = false;
  /** Towers whose floodlights are lit now (sim/lights.ts: power, mode, blackout, threat). Set each frame from the game. */
  litTowers: ReadonlySet<string> = new Set();

  /** Take a structure down: its scene group, smoke and light. */
  removeStructure(id: string): void {
    const b = this._built.get(id);
    if (!b) return;
    this._ws.scene.remove(b.group);
    b.group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    if (b.smoke) this._ws.scene.remove(b.smoke.points);
    this._built.delete(id);
    this._domeLevels.delete(id);
    this._domeLite.delete(id);
    this._snapCamp();
    this._dropDig(id);
    { const bg = this._buried.get(id); if (bg) { this._ws.scene.remove(bg); disposeSite(bg); this._buried.delete(id); } }
    this._interiorCache.delete(id);
    { const pf = this._domePlants.get(id); if (pf) { this._root.remove(pf.group); pf.dispose(); this._domePlants.delete(id); } }
    this.walls.remove(id);
    this._harden.delete(id);
    if (b.under) this._syncUnderground();
    this._ws.invalidateShadows();
  }


  // ── a dome's ground works: the crater, the buried skirt and utilities, the moat and the section (sim/dome/dig.ts, buildkit/domeDig.ts) ──

  private _dropDig(id: string): void {
    const cur = this._digSites.get(id);
    if (cur) { this._root.remove(cur.group); disposeSite(cur.group); this._digSites.delete(id); }
    this._digKeys.delete(id);
  }
  /** The building view the moat of the Cutaway needs. */
  private get _moatOn(): boolean { return !this._under && this._view === 'cutaway'; }

  /**
   * For each dome: the open crater while it is dug and backfilled (or the moat around a finished dome's skirt in the Cutaway view), the buried works as far as they
   * are built, and the round hole in the ground over each. Rebuilt only when what is drawn changes (depth steps, the pour front, the crew, the view).
   */
  private _syncDomeDigs(list: readonly Structure[]): void {
    const circles: Array<[number, number, number, number]> = [];
    let changed = false;
    for (const st of list) {
      const b = this._built.get(st.id), bg = this._buried.get(st.id);
      const tier = tierOfKind(st.kind);
      if (!b || !bg || !tier) continue;
      const cells = cellsOfKind(st.kind) ?? KIT[st.kind].cellsX, stages = blueprintOf(st).stages, done = st.stage >= stages.length;
      const f = done ? 0 : st.done / stages[st.stage].hours;
      const ds: DigState = digState(tier, done ? 5 : st.stage, f, st.supplied);
      const moat = !ds.open && this._moatOn && done && !this._section;
      const sensors = Math.min(24, Math.floor(this._sensors));
      const q = (x: number): number => Math.round(x * 50);
      const parts = ds.open && !moat ? this._craterParts(st, list, b.group.position.y) : [];
      this._syncCraterHidden(st.id, parts);
      const key = `${parts.map(p => `${p.stage}.${p.f}`).join(',')}|${ds.open ? 'o' : moat ? 'm' : 'x'}:${q(ds.depthFt / Math.max(1, ds.fullFt))}:${q(ds.rebar)}:${q(ds.poured)}:${q(ds.utilities)}:${ds.phase}:${Object.values(ds.crew).map(Number).join('')}:${moat ? sensors : 0}`;
      const open = ds.open || moat;
      // the buried works show while the pit is open, in the Underground view, in the moat and in the Skirt section
      const showB = ds.open || this._under || moat || this._section?.id === st.id;
      showBuried(bg, ds, showB, done || this._under || moat || this._section?.id === st.id);
      if (open) {
        const gx = st.x, gz = st.z, y0 = b.group.position.y;
        if (this._digKeys.get(st.id) !== key) {
          this._digKeys.set(st.id, key); changed = true;
          const old = this._digSites.get(st.id);
          if (old) { this._root.remove(old.group); disposeSite(old.group); }
          const ds2 = moat ? { ...ds, depthFt: ds.fullFt, phase: 'done' as const } : ds;
          const site = buildDigSite({ tier, cells, state: ds2, ground: (lx, lz) => this.terrain.surfaceAt(gx + lx, gz + lz) - y0, seed: hashStr(st.id), mode: moat ? 'moat' : 'pit', rot: st.rot, sensors, bunker: parts });
          site.group.position.set(gx, y0, gz);
          site.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = m.userData.dig !== 'skin' && m.castShadow; });
          this._root.add(site.group);
          this._digSites.set(st.id, { site, group: site.group });
        }
        const cur = this._digSites.get(st.id)!;
        circles.push([gx, gz, cur.site.hole.r, cur.site.hole.rIn]);
      } else if (this._digSites.has(st.id)) { this._dropDig(st.id); changed = true; }
    }
    const ck = JSON.stringify(circles);
    if (ck !== JSON.stringify(this._pitCircles) || changed) {
      const grew = ck !== JSON.stringify(this._pitCircles);
      this._pitCircles = circles;
      this.terrain.setPits(circles);
      // trees and ground cover keep out of the hole
      if (grew) { this.cover.invalidate(); if (this._quality && this._batchDepth === 0) this._plant(this._quality); }
      this._ws.invalidateShadows();
    }
  }
  /** Bunker pieces drawn inside a dome's open crater (by dome id): their own meshes would double the crater's boxes, so they stay hidden while it is open. */
  private readonly _craterHidden = new Map<string, Set<string>>();
  private _syncCraterHidden(domeId: string, parts: readonly CraterPiece[]): void {
    const prev = this._craterHidden.get(domeId), now = new Set(parts.map(p => p.id));
    if (prev && prev.size === now.size && [...now].every(id => prev.has(id))) return;
    this._craterHidden.set(domeId, now);
    for (const id of new Set([...(prev ?? []), ...now])) { const pb = this._built.get(id); if (pb) { pb.key = ''; this._applyView(pb); } }
  }
  private _inCrater(id: string): boolean { for (const set of this._craterHidden.values()) if (set.has(id)) return true; return false; }
  /** The bunker pieces standing in a dome's crater (local frame), at their stages. */
  private _craterParts(dome: Structure, list: readonly Structure[], y0: number): CraterPiece[] {
    const out: CraterPiece[] = [];
    for (const p of list) {
      const pb = this._built.get(p.id);
      if (!pb?.under || !p.kind.startsWith('bunker_')) continue;
      const d = domeAt(dome.kind, dome.x, dome.z, dome.rot, (dome as { portAngle?: number }).portAngle);
      if (!d || Math.hypot(p.x - dome.x, p.z - dome.z) >= usableR(d) + 0.25) continue;
      const bp = blueprintOf(p), fin = p.stage >= bp.stages.length, hrs = bp.stages[Math.min(p.stage, bp.stages.length - 1)].hours, r = footprint(KIT[p.kind], p.x, p.z, p.rot, false);
      out.push({ id: p.id, x0: r.x0 - dome.x, z0: r.z0 - dome.z, x1: r.x1 - dome.x, z1: r.z1 - dome.z, floorY: pb.under.datum - y0, roofY: pb.under.datum + ROOF_TOP - y0, stage: fin ? 5 : p.stage, f: fin ? 1 : Math.round(20 * (p.supplied ? p.done / hrs : 0)) / 20, entry: isEntry(KIT[p.kind]), plinth: !p.underDome?.with });
    }
    return out;
  }
  /** Ground sensors fitted (the stock): posts around the skirt in the Cutaway moat. Set from the game each sync. */
  private _sensors = 0;
  setSensors(n: number): void { if (n !== this._sensors) { this._sensors = n; for (const id of this._digKeys.keys()) { const k = this._digKeys.get(id)!; if (k.startsWith('m')) this._digKeys.delete(id); } if (this._lastStructures.length) this._syncDomeDigs(this._lastStructures); } }

  // ── the Skirt section ──
  private _section: { id: string; group: THREE.Group; plane: THREE.Plane; ax: number; az: number } | null = null;
  private readonly _clipCache = new Map<THREE.Material, THREE.Material>();
  get section(): string | null { return this._section?.id ?? null; }
  /** Cut the ground and the dome open along a vertical plane through its center, facing the camera's side, to show the skirt in cross-section; null puts it back. */
  setDomeSection(id: string | null): void {
    const prev = this._section;
    if (prev) { this._ws.scene.remove(prev.group); disposeSite(prev.group); this.terrain.clearCut(); }
    this._section = null;
    const b = id ? this._built.get(id) : undefined, st = id ? this._lastStructures.find(x => x.id === id) : undefined;
    const tier = st ? tierOfKind(st.kind) : null;
    if (id && b && st && tier) {
      const cam = this._ws.camera.position, dx = cam.x - st.x, dz = cam.z - st.z;
      // the face looks along the nearest axis toward the camera
      const rot = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : (dz > 0 ? 0 : Math.PI);
      const ax = Math.sin(rot), az = Math.cos(rot), y0 = b.group.position.y, gx = st.x, gz = st.z, cells = cellsOfKind(st.kind) ?? KIT[st.kind].cellsX;
      const bunker = this._sectionRooms(st, rot, y0, this._lastStructures);
      const g = buildSection({ tier, cells, bunker, ground: (lx, lz) => { const wx = gx + lx * Math.cos(rot) + lz * Math.sin(rot), wz = gz - lx * Math.sin(rot) + lz * Math.cos(rot); return this.terrain.surfaceAt(wx, wz) - y0; }, sensors: Math.floor(this._sensors) });
      g.position.set(gx, y0, gz); g.rotation.y = rot;
      this._ws.scene.add(g);
      const half = this._sectionHalf(tier, cells);
      this.terrain.setCut(gx, gz, ax, az, half, SECTION_LEN);
      const plane = new THREE.Plane(new THREE.Vector3(-ax, 0, -az), ax * gx + az * gz);
      this._section = { id, group: g, plane, ax, az };
      this._ws.renderer.localClippingEnabled = true;
    }
    this._digKeys.clear();
    for (const bb of this._built.values()) { bb.key = ''; this._applyView(bb); }
    if (this._lastStructures.length) this._syncDomeDigs(this._lastStructures);
    this._ws.invalidateShadows();
  }
  /** The bunker rooms under a dome that the section plane cuts, in the face's frame. */
  private _sectionRooms(dome: Structure, rot: number, y0: number, list: readonly Structure[]): SectionRoom[] {
    const d = domeAt(dome.kind, dome.x, dome.z, dome.rot, (dome as { portAngle?: number }).portAngle), out: SectionRoom[] = [], c = Math.cos(rot), s = Math.sin(rot);
    if (!d) return out;
    for (const p of list) {
      const pb = this._built.get(p.id);
      if (!pb?.under || !p.kind.startsWith('bunker_') || Math.hypot(p.x - dome.x, p.z - dome.z) >= usableR(d) + 0.25) continue;
      const r = footprint(KIT[p.kind], p.x, p.z, p.rot, false), xs: number[] = [], zs: number[] = [];
      for (const [wx, wz] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) { const dx = wx - dome.x, dz = wz - dome.z; xs.push(dx * c - dz * s); zs.push(dx * s + dz * c); }
      if (Math.min(...zs) > 0 || Math.max(...zs) < 0) continue;
      out.push({ x0: Math.min(...xs), x1: Math.max(...xs), floorY: pb.under.datum - y0, roofY: pb.under.datum + ROOF_TOP - y0, entry: isEntry(KIT[p.kind]) });
    }
    return out;
  }
  private _sectionHalf(tier: DomeTier, cells: number): number { return pitShape(tier, cells).rTop + 0.6; }
  /** A copy of a kit material that the section's plane clips (cached). */
  private _clipped(m: THREE.Material, plane: THREE.Plane): THREE.Material {
    let c = this._clipCache.get(m);
    if (!c) { c = m.clone(); this._clipCache.set(m, c); }
    c.clippingPlanes = [plane]; c.clipShadows = true; c.side = THREE.DoubleSide;
    return c;
  }

  /** The ground's height at a point in a building group's own frame, relative to the group (the plan marks follow it). */
  private _markGround(group: THREE.Object3D, y: number): (lx: number, lz: number) => number {
    const gx = group.position.x, gz = group.position.z, th = group.rotation.y, c = Math.cos(th), sn = Math.sin(th);
    return (lx, lz) => this.groundAt(gx + lx * c + lz * sn, gz - lx * sn + lz * c) - y;
  }

  /** Lay the lime lines of a plan nobody has started on the ground as it is now (a neighbor's pad changed it). */
  private _relayMark(b: Built): void {
    b.markVer = this.terrain.version;
    if (b.finished || b.cover) return;
    const old = b.group.getObjectByName('planMark');
    if (!old || !old.visible) return;   // (a mark that is hidden is never shown again: the plan has been started)
    const def = KIT[b.placed.kind], visible = old.visible;
    b.group.remove(old);
    old.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    const mark = planMark(def, this._markGround(b.group, b.padY));
    mark.visible = visible;
    b.group.add(mark);
  }

  /** Show each structure at its construction stage (scaffold → frame → roof → siding). */
  private _lastHands: Readonly<Record<string, number>> = {};
  syncProgress(list: readonly Structure[], hands: Readonly<Record<string, number>> = {}): void {
    this._lastHands = hands;
    // bunker hardening fitted: rebuild those rooms with their fittings
    let hardened = false;
    for (const st of list) {
      const k = st.hardening ? JSON.stringify(st.hardening) : '';
      if (k === (this._harden.get(st.id)?.key ?? '')) continue;
      this._harden.set(st.id, { key: k, tiers: st.hardening ?? {} });
      hardened = true;
    }
    if (hardened) this._syncUnderground();
    for (const st of list) {
      const b = this._built.get(st.id);
      if (!b) continue;
      if (b.markVer !== this.terrain.version) this._relayMark(b);
      const stages = blueprintOf(st).stages;   // (the slope's and the local material's bill: its hours, not the plain blueprint's)
      const done = st.stage >= stages.length;
      const f = done ? 0 : st.done / stages[st.stage].hours;
      const crew = hands[st.id] ?? 0;
      const ruin = ruinState(st, done);
      const key = `${st.stage}:${Math.round(f * 200)}:${st.supplied ? 1 : 0}:${st.slumpedAt === undefined ? 0 : 1}:${crew}${ruin ? ':' + ruin : ''}`;
      if (key === b.key) continue;
      b.key = key;
      if (b.wall) {
        // the wall behind a graded pad goes up with the foundation (the stage that pays the fieldstone: sim/slope.ts)
        const fi = Math.max(0, stages.findIndex(x => x.id === 'foundation'));
        this.walls.set(st.id, b.wall, st.slumpedAt !== undefined ? 0.375 : done || st.stage > fi ? 1 : st.stage === fi ? f : 0, hashStr(st.id + ':wall'));   // a fallen wall is a heap at the foot (a third of its height)
      }
      syncRuin(b.group, ruin);
      showStage(b.group, done ? 5 : st.stage, f, st.supplied);
      this._dressSite(b, st, stages, done, f, crew, ruin === 'gutted');
      const mark = b.group.getObjectByName('planMark');
      const dTier = b.cover ? tierOfKind(st.kind) : null;
      if (mark) mark.visible = st.stage === 0 && (!dTier || digState(dTier, 0, f, st.supplied).phase === 'layout');
      if (done !== b.finished) { b.finished = done; if (b.light && !done) b.light.visible = false; this._ws.invalidateShadows(); }
      this._applyView(b);
    }
    this._syncPits(list);
    this._lastStructures = list;
    this._syncCovered(list);
    this._syncDomeDigs(list);
  }

  /** A site under construction: its lumber stack, ladder and the people at work (buildkit/siteDress.ts, look only; two meshes at most). */
  private _dressSite(b: Built, st: Structure, stages: ReturnType<typeof blueprintOf>['stages'], done: boolean, f: number, hands: number, bare = false): void {
    const old = b.group.getObjectByName('siteDress');
    if (b.cover || b.under) return;
    if (bare) { if (old) disposeSiteDress(old); return; }   // (a burned shell nobody has started on: no lumber, no ladder)
    let hh = b.group.userData.siteH as number | undefined;
    if (hh === undefined) {
      const box = new THREE.Box3().setFromObject(b.group);
      hh = Math.max(0, box.max.y - b.group.position.y);
      b.group.userData.siteH = hh;
    }
    if (hh < 0.14) return;
    const def = KIT[st.kind];
    const total = stages.reduce((a, x) => a + x.hours, 0) || 1;
    let did = 0;
    for (let i = 0; i < Math.min(st.stage, stages.length); i++) did += stages[i].hours;
    if (!done) did += st.supplied ? st.done : 0;
    const items = siteDressPlan({ hx: def.cellsX * CELL / 2, hz: def.cellsZ * CELL / 2, porch: Math.max(0, def.porch), eave: hh * 0.7, stage: done ? 5 : st.stage, f, supplied: st.supplied, left: 1 - did / total, hands, seed: hashStr(st.id) });
    if (old) disposeSiteDress(old);
    const g = buildSiteDress(items, st.id, hashStr(st.id));
    if (g) b.group.add(g);
    this._ws.invalidateShadows();
  }

  /**
   * Services changed (plumbed / wired / septic): rebuild those buildings so
   * their interiors match (faucets, lights, fridge, flush toilet), and
   * warm lamplight turns to electric light.
   */
  syncServices(game: GameState): void {
    const p = plant(game);
    // the evenings' goods (cards, music, paperbacks, toys) show on the table of the main home only: the biggest finished home
    const mainId = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].sleeps > 0).sort((a, b) => KIT[b.placed.kind].sleeps - KIT[a.placed.kind].sleeps)[0]?.placed.id, goods = houseGoods(game), ribbons = ribbonWall(game), gk = goodsKey(goods), rk = ribbons.map(r => r.slice(0, 2)).join('');   // (and the fair ribbons on its wall)
    for (const b of this._built.values()) {
      if (!b.finished) continue;
      const sv = serviceOf(game, p, b.placed.id);
      const opts = { plumbed: sv.plumbed, wired: sv.wired, septic: sv.septic };
      // wired but no power yesterday (a blackout, a flat battery): back to lamplight
      const powered = sv.wired && game.utilities.lit.includes(b.placed.id);
      const main = b.placed.id === mainId, mine = main && gk + rk !== '000000' ? gk + rk : '';
      // how lived-in a home looks: how long the family has been in it, and what they own (buildkit/cozy.ts)
      const st = KIT[b.placed.kind].sleeps > 0 ? game.structures.find(x => x.id === b.placed.id) : undefined;
      const cozy = st ? cozyForHome(game, st) : undefined, ck = cozy ? cozyKey(cozy) : '', plain = !cozy || ck === cozyKey(COZY_NONE);
      const key = `${+opts.plumbed}${+opts.wired}${+opts.septic}${+powered}${mine}${cozy ? '|' + ck : ''}`;
      if (key === b.services) continue;
      const geo = key.slice(0, 3) !== (b.services ?? '000').slice(0, 3) || key.slice(4) !== (b.services ?? '').slice(4);
      b.services = key;
      if (b.light && !b.under) b.light.color.set(powered ? 0xfff0d8 : 0xffc27a);
      if (!geo || (key.startsWith('000') && !mine && plain && !b.group.userData.opts?.plumbed && !b.group.userData.opts?.wired && !b.group.userData.opts?.goods && !b.group.userData.opts?.ribbons && !b.group.userData.opts?.cozy)) continue;
      this._rebuild(b, { ...b.opts, ...opts, goods: main && gk !== '000000' ? goods : undefined, ribbons: main && ribbons.length ? ribbons : undefined, cozy: plain ? undefined : cozy });
      if (b.light && !b.under) b.light.color.set(powered ? 0xfff0d8 : 0xffc27a);
    }
  }

  /**
   * A finish or a furnishing set changed (or a home was finished with sets in it): draw those buildings again with it.
   * The sets show only in a finished home; a finish shows from the first stage.
   */
  syncLooks(game: GameState): void {
    for (const b of this._built.values()) {
      const st = game.structures.find(x => x.id === b.placed.id);
      if (!st) continue;
      const sets = b.finished ? st.furnish : undefined;
      const age = b.finished ? ageTier(game, st) : 0;
      const key = looksKey({ finish: st.finish, furnish: sets, age });
      if (key === (b.looks ?? looksKey({ finish: b.opts.finish, age: b.opts.age }))) continue;
      b.looks = key;
      const opts: BuildOpts = { ...b.opts };
      if (age) opts.age = age as 1 | 2; else delete opts.age;
      if (st.finish) opts.finish = st.finish; else delete opts.finish;
      if (sets?.length) opts.furnish = sets; else delete opts.furnish;
      this._rebuild(b, opts);
    }
  }

  private _rebuild(b: Built, opts: BuildOpts): void {
    const def = KIT[b.placed.kind];
    b.opts = opts;
    const g = weldKit(buildLayers(def, hashStr(b.placed.id + ':' + this.parcel.seed), opts));
    Object.assign(g.userData, { type: 'building', buildingId: b.placed.id });
    g.position.copy(b.group.position);
    g.rotation.copy(b.group.rotation);
    if (b.light) { b.group.remove(b.light); g.add(b.light); }
    const pool = b.group.getObjectByName('floodpool'); if (pool) { b.group.remove(pool); g.add(pool); }
    // the boats in a pier's slips are shown by the life pass, not the build: a drawn-again pier keeps the ones that were showing (it flashed empty until the next pass)
    const oldBoats = b.group.userData.boats as Array<{ g: THREE.Group }> | undefined, newBoats = g.userData.boats as Array<{ g: THREE.Group }> | undefined;
    if (oldBoats && newBoats) newBoats.forEach((nb, i) => { if (oldBoats[i]) nb.g.visible = oldBoats[i].g.visible; });
    const oh = b.group.userData.harbor as { g: THREE.Group } | undefined, nh = g.userData.harbor as { g: THREE.Group } | undefined;
    if (oh && nh) nh.g.visible = oh.g.visible;
    this._ws.scene.remove(b.group);
    b.group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    b.group = g;
    b.lod = b.under ? [] : this._lodLayers(g);
    b.far = false;
    this._ws.scene.add(g);
    if (opts.rig) this._gates.rig.attach(g);
    b.key = '';
    showStage(g, b.finished ? 5 : 0, 0);
    this._applyView(b);
    this.atmos.relamp(b.placed.id, g);   // (its windows keep tonight's lamp from the first frame it is drawn)
    this._ws.invalidateShadows();
  }

  /** The person a screen ray passes closest to (click to give a task), or null: only people drawn outdoors, within about a body's width of the ray. */
  pickPerson(ray: THREE.Ray): string | null {
    let best: { id: string; d: number } | null = null;
    const c = new THREE.Vector3(), q = new THREE.Vector3();
    for (const f of this.family.positions()) {
      if (!this.family.shown.has(f.id)) continue;
      c.set(f.x, (f.y ?? this.groundAt(f.x, f.z)) + 0.14, f.z);   // mid-body (a person is about 0.28 tall)
      const t = Math.max(0, q.copy(c).sub(ray.origin).dot(ray.direction));
      const d = ray.at(t, q).distanceTo(c);
      if (d < 0.2 && (!best || d < best.d)) best = { id: f.id, d };
    }
    return best?.id ?? null;
  }

  /** The building a screen ray hits (click to select), or null. */
  pickBuilding(ray: THREE.Ray): string | null {
    const rc = new THREE.Raycaster(ray.origin, ray.direction);
    rc.layers.enableAll();   // (a batched building's own meshes sit off the camera's layer: they still take the click)
    let best: { id: string; d: number } | null = null;
    for (const b of this._built.values()) {
      if (this._under && !b.under) continue;
      // from above ground, a bunker room is picked only by what shows above the grass (hatch, vents, headhouse)
      const hit = rc.intersectObject(b.group, true).find(h => !b.under || this._under || h.point.y > this.groundAt(h.point.x, h.point.z) - 0.02);
      if (hit && (!best || hit.distance < best.d)) best = { id: b.placed.id, d: hit.distance };
    }
    return best?.id ?? null;
  }

  /** Cutaway (walls cut at waist height, roof and loft off) / x-ray (see-through shell) / full. */
  setBuildingView(v: BuildingView): void {
    if (v === this._view) return;
    this._view = v;
    this.atmos.damage.setVisible(v === 'full' && !this._under);
    this._links?.setView(v);
    if (this._lastStructures.length) this._syncCovered(this._lastStructures);
    for (const b of this._built.values()) { b.key = ''; this._applyView(b); }
    this._digKeys.clear(); if (this._lastStructures.length) this._syncDomeDigs(this._lastStructures);
    this._ws.invalidateShadows();
  }

  private _applyView(b: Built): void {
    // underground view: bunker rooms are shown cut open, everything on the surface is a ghost
    const v = this._under ? (b.under ? 'cutaway' : 'ghost') : this._view;
    // a finished bunker room is drawn only where somebody can see it (the underground view, walking below): from the surface the earth hides it, so skip its draw calls
    // (an entrance stays: its shaft or stairwell is part of the yard)
    if (b.under) b.group.visible = !this._inCrater(b.placed.id) && (!b.finished || this._under || this._below || this._belowCam || this._coveredIds.has(b.placed.id) || isEntry(KIT[b.placed.kind]));
    for (const o of b.group.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      const layer = m.userData.layer as CabinLayer;
      const ud = m.userData as { baseMat?: THREE.Material };
      ud.baseMat ??= m.material as THREE.Material;
      // x-ray: the shell goes see-through, the furniture stays solid
      // a walkout lodge has a basement under its main floor: in the cutaway and x-ray views the floorboards go see-through so the cellar and the family room below show
      const floorSee = (v === 'cutaway' || v === 'xray') && b.finished && SEE_THROUGH_FLOOR.has(b.placed.kind) && m.name === 'bldg_deck_floorboards';
      const see = v === 'ghost' || (v === 'xray' && XRAY_LAYERS.includes(layer)) || floorSee;
      m.material = see ? xrayOf(ud.baseMat) : ud.baseMat;
      if (this._section?.id === b.placed.id) m.material = this._clipped(m.material, this._section.plane);
      // (a foundation's banked earth and a dome's stem wall, berm and embankment hug the ground: no shadow pass cost)
      m.castShadow = !see && m.name !== 'bldg_foundation_footing' && !['kit_glass', 'kit_broken_glass', 'kit_dome_glass', 'kit_dome_polycarb', 'kit_string'].includes(ud.baseMat.name) && !ud.baseMat.name.startsWith('kit_glow') && !(layer === 'foundation' && (ud.baseMat.name === 'kit_earth' || b.cover)) && !(b.cover && (layer === 'walls' || layer === 'interior' || layer === 'decor'));
      if (layer === 'cutwalls') m.visible = v === 'cutaway' && b.finished;
      else if (v === 'cutaway' && CUTAWAY_HIDE.includes(layer) && (b.finished || layer !== 'walls')) m.visible = false;
      // seen from far off, the inside of an enclosed building is hidden (no draw, no shadow); only in the plain exterior view
      else if (b.far && v === 'full' && b.lod.includes(layer)) m.visible = false;
    }
  }

  /** The layers an enclosed building can drop when far (see buildkit/buildingLod). */
  private _lodLayers(group: THREE.Group): string[] {
    const meshes = group.children.filter(o => (o as THREE.Mesh).isMesh).map(o => {
      const m = o as THREE.Mesh;
      return { layer: m.userData.layer as string, material: ((m.userData.baseMat as THREE.Material | undefined) ?? (m.material as THREE.Material)).name };
    });
    return farHiddenLayers(meshes, (group.userData.keep ?? []) as string[]);
  }

  /** Finished buildings baked into one mesh per material per cell (buildkit/buildingBatch.ts); `?nobatch` turns it off for before / after frames. */
  private readonly _batch = new BuildingBatch(() => this._ws.invalidateShadows(), ...batchQueryMarks(), () => this._warmBatchSoon(), ...batchQuerySaves());
  private _warmT = 0;
  /** A new wear material has a batch copy on a hidden mesh: link its program on an idle moment (not on the frame the 24th building finishes). */
  private _warmBatchSoon(): void {
    if (this._warmT || typeof window === 'undefined') return;
    this._warmT = window.setTimeout(() => { this._warmT = 0; try { const wg = this._batch.warmObject(); if (wg) this._ws.compileObject(wg); } catch { /* the frame compiles it */ } }, 600);
  }
  private _batchOn = typeof location === 'undefined' || !/[?&]nobatch\b/.test(location.search);
  /** QA: keep the meshes `skip` names out of the batches (null: all in); the world bakes again at once. */
  batchDebug(skip: ((m: THREE.Mesh) => boolean) | null): void { BATCH_DEBUG.skip = skip ?? undefined; this._batch.dispose(); this._batchClock = 0; }
  /** QA: batching on or off at run time (off gives every mesh back at once), for same-state before / after frames. */
  setBatching(on: boolean): void { this._batchOn = on; if (!on) { this._batch.update([]); this._ws.invalidateShadows(); } else this._batchClock = 0; }
  private _batchClock = 0;
  /** A restored graphics context: the batches let go of their CPU copies after upload, so they are baked again. */
  private readonly _onCtxRestored = (): void => { this._batch.dispose(); this._batchClock = 0; this.walls.reset(); };
  /** What the batches draw now (QA, the perf census). */
  batchStats(): ReturnType<BuildingBatch['stats']> & { saved: number; bakes: number } { return { ...this._batch.stats(), saved: this._batch.lastSaved, bakes: this._batch.bakes }; }
  private _batchEntries(): BatchEntry[] {
    const plain = this._view === 'full' && !this._under;
    return [...this._built.values()].map(b => ({ id: b.placed.id, group: b.group, eligible: plain && b.finished && !b.under && !b.cover && !b.opts.rig && b.group.visible && this._section?.id !== b.placed.id }));
  }
  /** QA: bake every cell that is behind now (the perf census, same-state frames). */
  settleBatches(): void { if (this._batchOn) this._batch.update(this._batchEntries(), 999); }
  /** QA: the visible meshes of finished buildings that are NOT in a batch, counted by reason, layer and material. */
  batchWhy(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const b of this._built.values()) for (const o of b.group.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible || !b.finished || m.layers.mask !== 1) continue;
      const k = `${whyNot(m, b.group) ?? 'eligible (batch off or below the count)'} | ${m.userData.layer} | ${((m.material as THREE.Material).name || '?')}`;
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  }
  private _updateBuildingBatch(dt: number): void {
    if (!this._batchOn) {   // (QA `?nobatch`: the programs are still made ready, so a run that turns batching on later measures the bake and not a shader link)
      this._batchClock -= dt;
      if (this._batchClock <= 0) { this._batchClock = 1; this._batch.warm(this._batchEntries()); }
      return;
    }
    this._batch.syncMaterials();   // (every frame: the night dim of a roof is a slow fade the clones must follow)
    this._batchClock -= dt;
    if (this._batchClock > 0) return;
    this._batchClock = 0.25;
    this._batch.update(this._batchEntries());
  }

  private _lodClock = 0;
  /** Every few frames: buildings far from the camera lose their hidden layers; near ones get them back. */
  private _updateBuildingLod(dt: number): void {
    this._lodClock -= dt;
    if (this._lodClock > 0) return;
    this._lodClock = 0.15;
    const cam = this._ws.camera.position, tier = this._quality ?? 'medium';
    for (const b of this._built.values()) {
      if (!b.lod.length) continue;
      const far = b.finished && !b.under && this._view === 'full' && !this._under && isFar(Math.hypot(cam.x - b.group.position.x, cam.y - b.group.position.y, cam.z - b.group.position.z), b.far, tier);
      if (far === b.far) continue;
      b.far = far;
      // back to near: re-show every layer at the building's stage (the next syncProgress), far: hide now
      b.key = '';
      if (far) this._applyView(b);
    }
  }

  /** Lamplight inside finished buildings: a low fill by day, warm lamps at night. */
  /** The building lights that were on in the last pick (the budget in game/lightPool keeps the best few). */
  private _litNow = new Set<string>();
  private _lightClock = 0;
  private _updateLights(dt: number): void {
    const night = 1 - this.air.daylight;
    const lit = this.air.hour > 5.5 && this.air.hour < 23;
    // who is on is picked a few times a second; the intensities are set every frame
    this._lightClock -= dt;
    const pick = this._lightClock <= 0;
    if (pick) this._lightClock = 0.2;
    const cands: LightCandidate[] = [];
    const cam = this._ws.camera.position;
    const above = cam.y > this.groundAt(cam.x, cam.z) - 0.12;
    for (const b of this._built.values()) {
      if (!b.finished || !b.light) continue;
      // bunker rooms are lit by their bulkhead lamps day and night
      if (b.under) {
        // scaled to the room: the same lamps light a small vestibule and a big bunkroom alike
        const def = KIT[b.placed.kind], area = def.cellsX * def.cellsZ / 4;
        // warm, low lamplight (incandescent-ish), not a bright work light
        // (the tunnel is lined in dark boards on a low arch: it takes nearly twice the light to read as lit)
        b.light.intensity = (this._blackout ? 0.05 : this._under ? 0.25 : 0.28) * Math.min(1, 0.2 + 0.8 * area) * (b.placed.kind === 'bunker_corridor' ? 2.9 : 1);
        b.light.color.set(this._blackout ? 0xff8a5c : 0xffd49e);
        if (pick) this._noteLight(cands, b, above);
        continue;
      }
      // a tower's floodlights: hard white over the approach at night, only with power (the lenses glow with them)
      if (KIT[b.placed.kind].floodlit) {
        const on = this.litTowers.has(b.placed.id) && night > 0.35;
        b.light.intensity = on ? 8 * night : 0;
        const bulb = b.group.getObjectByName('bldg_interior_bulb') as THREE.Mesh | undefined;
        if (bulb) {
          // off at night (peace time, no threat): the lenses keep a dim warm hint on a shared emissive material, no light and no extra draw
          const hint = !on && night > 0.35;
          bulb.visible = on || hint;
          const orig = (bulb.userData.litMat ??= bulb.material) as THREE.Material;
          bulb.material = hint ? dimLensMaterial(night) : orig;
        }
        const pool = b.group.getObjectByName('floodpool');
        if (pool) pool.visible = night > 0.35 && !this._blackout && !on;
        if (night > 0.35) floodPoolMaterial().opacity = 0.18 + 0.2 * Math.min(1, night);
        if (pick) this._noteLight(cands, b, above);
        continue;
      }
      // the room as the household keeps it tonight (atmosphere/nightLife: up, asleep, on watch, away)
      const room = this.atmos.room(b.placed.id);
      const home = KIT[b.placed.kind].sleeps > 0;
      const fill = (this._view === 'full' ? 0.25 : 0.12) * (b.cover ? 0.1 : 1);      // (a dome's warm fill light would wash its own gates and base ring brown from outside by day)
      b.light.intensity = room !== undefined ? fill * (0.3 + 0.7 * this.air.daylight) + room * 1.4 * night * lampScale(this.atmos.warmth) : fill + (home ? (lit ? night * 1.25 : night * 0.25) : night * 0.1);
      if (pick) this._noteLight(cands, b, above);
    }
    // only the lights that can matter stay on (every light costs every lit pixel); a fixed count, so no recompiles
    if (!pick) return;
    const on = pickLights(cands, LIGHT_BUDGET[this._quality ?? 'medium']);
    for (const b of this._built.values()) if (b.light && b.finished) b.light.visible = on.has(b.placed.id);
    this._litNow = on;
  }
  /** One building's light as a candidate for the budget. A bunker room seen from above ground, or a house seen from the underground view, cannot be seen. */
  private _noteLight(cands: LightCandidate[], b: Built, above: boolean): void {
    const cam = this._ws.camera.position;
    const dist = Math.hypot(cam.x - b.group.position.x, cam.y - b.group.position.y, cam.z - b.group.position.z);
    // (the bunker room you stand in always keeps its lamp: the small rooms are dimmer and would lose the pick to a bright neighbor)
    const weight = b.under ? (above && !this._under ? 0.03 : dist < 0.8 ? 4 : 1) : (this._under ? 0.15 : 1);
    cands.push({ id: b.placed.id, intensity: b.light!.intensity, dist, was: this._litNow.has(b.placed.id), weight });
  }

  /** Vehicles: in their bays and the yard, and out the gate on a run. */
  updateFleet(dt: number, game: GameState, speedK: number): void {
    const ctx: FleetCtx = {
      host: id => { const b = this._built.get(id); return b ? { x: b.placed.x, z: b.placed.z, rot: b.placed.rot, kind: b.placed.kind } : null; },
      yard: this.camp,
      drive: this.access.drive,
      ground: this._roadGround,
      route: this.vehicleRoute,
      groundRoute: (a, b) => this.vehicleGroundRoute(a, b),
      hardWinter: seasonState.params.snow > 0.25,
      park: this.qaPark,
      solid: this._solidFor(),
      stranded: n => this.strandedSpot(game, n),
    };
    { const dark = Math.max(0, Math.min(1, (1 - this.air.daylight) / 0.85)); setVehicleNight(dark, this.air.ash); setTruckNight(dark, this.air.ash); setFigureNight(dark); }
    this.fleet.update(dt, game, ctx, speedK);
    this.dust.update(dt * speedK, this.keyedVehicles().map(([x, z]) => ({ x, z, y: this.groundAt(x, z) })), Math.max(this._underfoot.mud, this._underfoot.snow, this._underfoot.rain), this.air.daylight, 0.04 + this.air.wind * 0.1, 0.02, this.air.viewportH);
    // the cars in the open yard are in the way of walks and yard props (re-found only when the fleet changes)
    const key = (game.vehicles ?? []).map(v => `${v.id}${v.kind}${v.away ? 'a' : ''}`).join() + `|${[...this._built.keys()].length}`;
    if (key !== this._carKey) { this._carKey = key; this._cars = this.fleet.openBoxes(game, ctx); this.paths.invalidate(); }
  }
  /** Where the n-th vehicle cut off outside waits: on the road before the bridge that is down, or at the outer mouth of a fallen tunnel. */
  strandedSpot(game: GameState, n: number): { x: number; z: number; rot: number } | null {
    if (game.roadBridge?.down) {
      const b = this.plan.structures.find(x => x.kind === 'bridge' || x.kind === 'bridge1');
      if (b) {
        const want = b.s0 - 2.6 - n * 0.95, pts = this.plan.pts;
        let k = 0;
        for (let i = 0; i < pts.length - 1; i++) if (pts[i].s <= want) k = i;
        const a = pts[k], c = pts[Math.min(pts.length - 1, k + 1)], d = Math.hypot(c.x - a.x, c.z - a.z) || 1;
        return { x: a.x - (c.z - a.z) / d * 0.2, z: a.z + (c.x - a.x) / d * 0.2, rot: Math.atan2(c.x - a.x, c.z - a.z) };
      }
    }
    const lost = this._runs.find(r => PERIMETER[r.kind].vehicleWay && (r.dropped || r.collapsed) && r.pts.length > 1);
    const c = lost ? { a: lost.pts[0], b: lost.pts[lost.pts.length - 1] } : null;
    if (c) {
      const end = outerEnd(c, [this.access.gate.x, this.access.gate.z]), p = end === 0 ? c.a : c.b, q = end === 0 ? c.b : c.a, d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
      const ux = (p[0] - q[0]) / d, uz = (p[1] - q[1]) / d;
      return { x: p[0] + ux * (1.8 + n * 0.95), z: p[1] + uz * (1.8 + n * 0.95), rot: Math.atan2(-ux, -uz) };
    }
    return null;
  }

  /** QA: vehicles parked somewhere other than the parking plan puts them (id -> spot). */
  qaPark = new Map<string, { x: number; z: number; rot: number }>();
  private _cars: CarBox[] = [];
  /** The vehicles standing in the open yard, as boxes (the cutscene camera keeps out of them). */
  parkedCars(): readonly CarBox[] { return this._cars; }
  private _carKey = '';

  /** Life on the county road: ambient traffic by the collapse clock, and the parties that are real encounters on their way (game/RoadTraffic.ts). */
  updateRoadLife(dt: number, game: GameState, speedK: number): void {
    this.roadLife.setGate(this._truckRoute()[0][1]);
    const crossers = this.wildlife.roadCrossers();
    this.roadLife.setCrossers(crossers);
    this.truck.setCrossers(crossers);     // deer and turkeys on the road: the traffic stops for them
    const bySide = this._sideOn && this._byGate.visitors === 'side';
    this.roadLife.setVisitors(!bySide);
    if (this._sideLife && this._cross) {
      const a = this._side!.plan.pts[0];
      this._sideLife.setGate(this._cross.turned(a.x, a.z)[1]); this._sideLife.setVisitors(bySide);
      this._sideLife.update(dt, game, speedK, { x: this._ws.camera.position.x, z: this._ws.camera.position.z }, Math.max(0, Math.min(1, (1 - this.air.daylight) / 0.85)));
    }
    this.roadLife.update(dt, game, speedK, { x: this._ws.camera.position.x, z: this._ws.camera.position.z }, Math.max(0, Math.min(1, (1 - this.air.daylight) / 0.85)));
  }

  /** Wildlife: the animals the sim says live here, grazing, wandering and bolting from people (and dogs). */
  updateWildlife(dt: number, game: GameState, speedK: number): void {
    const threats: Array<[number, number]> = this.family.positions().filter(p => this.family.shown.has(p.id)).map(p => [p.x, p.z] as [number, number]);
    for (const d of this.dogPositions()) threats.push(d);
    const creek = this.parcel.creekHome ? this.parcel.creek : null;
    this.wildlife.update(dt, game, game.clock.t, {
      ground: this.groundAt,
      blocked: (x, z) => this.onBuilding(x, z, 0.25, true, true) || this.onCamp(x, z, 0.5) || this.onAccess(x, z, 0.3),
      hard: (x, z, sp) => this._animalHard(sp)(x, z) || this._trunkPush(x, z, 0.05) !== null,
      creek,
      threats,
      bridges: this._wildBridges(),
      bridgesOpen: !(this.doorLock ?? locksNow(game)),
      road: { x: this.county.x, y: (x, z) => (Math.abs(x - this.county.x(z)) < ROAD_W / 2 + 0.3 ? this.countyY(x, z) : this.groundAt(x, z)), halfW: ROAD_W / 2, gateZ: this._truckRoute()[0][1] },
      cam: { x: this._ws.camera.position.x, z: this._ws.camera.position.z, y: this._ws.camera.position.y },
      doy: this._seasonDoy,
    }, speedK);
  }
  /** The standing tunnel-bridges as the animals see them (deck and mouths); a rock tunnel is closed to them. */
  private _wildBridges(): Bridge[] {
    const net = this.corridors, out: Bridge[] = [];
    for (const l of net.links) {
      const c = net.corridors.find(x => x.id === l.id);
      if (c && c.kind === 'tunnel_bridge' && !c.collapsed && !l.blocked) out.push({ id: l.id, deck: l.deck, mouth: l.mouth });
    }
    return out;
  }
  private _hardBy = new Map<string, (x: number, z: number) => boolean>();
  private _hardWorld: object | null = null;
  /** What a walker of this kind cannot cross (buildings, built walls, the creek, ground steeper than it climbs; game/paths/groundMovers CLIMB), cached with the walk world. */
  private _animalHard(kind: string): (x: number, z: number) => boolean {
    const w = this._walkWorld();
    if (this._hardWorld !== w) { this._hardWorld = w; this._hardBy.clear(); }
    let f = this._hardBy.get(kind);
    if (!f) {
      f = w.hardFor(climbLimit(kind));
      this._hardBy.set(kind, f);
    }
    return f;
  }
  private _pastureKey = '';
  private _pastureVal: Pasture | null = null;
  /** The fenced pasture the grazers are turned out into by day (the closed stock fence nearest the barn), or null. */
  private _pasture(homes: readonly Home[]): Pasture | null {
    const key = `${this._runs.map(r => r.id + (r.finishedAt === null ? 0 : 1)).join()}|${homes.map(h => h.id).join()}|${this._built.size}`;
    if (key === this._pastureKey) return this._pastureVal;
    this._pastureKey = key;
    const dwell = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].sleeps > 0).map(b => [b.placed.x, b.placed.z] as [number, number]);
    const barn = homes.find(h => h.kind === 'barn' || h.kind === 'barnyard') ?? homes[0];
    this._pastureVal = pastureOf(this._runs, barn ? [barn.x, barn.z] : null, dwell);
    return this._pastureVal;
  }
  private _innerKey = '';
  private _inner: { x: number; z: number; face: number } | null = null;
  /** The inside post of the guard dogs: just inside the innermost finished ring's gate (worked out again when a ring is finished). */
  private _innerPost(game: GameState): { x: number; z: number; face: number } {
    const homeB = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].sleeps > 0).sort((a, b) => KIT[b.placed.kind].sleeps - KIT[a.placed.kind].sleeps)[0];
    const house: [number, number] = homeB ? [homeB.placed.x, homeB.placed.z] : [this.camp.x, this.camp.z];
    const key = `${game.perimeter.filter(r => r.finishedAt !== null).length}|${house[0].toFixed(1)},${house[1].toFixed(1)}`;
    if (key !== this._innerKey || !this._inner) {
      this._innerKey = key;
      const p = innerPost(ringsAround(game, house), house, [this.access.gate.x, this.access.gate.z]);
      this._inner = { x: p.x, z: p.z, face: p.face };
    }
    return this._inner;
  }

  private _homesKey = '';
  private _homes: Home[] = [];
  /** The buildings that house animals, with how many rings stand around each (worked out again when a building or a ring is finished). */
  private _animalHomes(game: GameState): Home[] {
    const key = `${game.structures.filter(x => x.finishedAt !== null).length}|${game.perimeter.filter(r => r.finishedAt !== null).length}|${[...this._built.keys()].length}`;
    if (key === this._homesKey) return this._homes;
    this._homesKey = key;
    this._homes = game.structures.filter(st => st.finishedAt !== null && ['barn', 'barnyard', 'sheep_barn', 'chicken_coop'].includes(st.kind) && KIT[st.kind]).map(st => {
      const def = KIT[st.kind];
      return { id: st.id, kind: st.kind, x: st.x, z: st.z, rot: st.rot, w: def.cellsX * CELL, d: def.cellsZ * CELL, depth: ringsAround(game, [st.x, st.z]).length };
    });
    return this._homes;
  }

  private _bandKey = '';
  private readonly _cN = new THREE.Vector3();

  /** Start the frame's contact shadows (people, dogs, animals and vehicles add theirs through the frame; `endContact` uploads them). */
  beginContact(): void { this.contact.begin(); }

  private _syncBands(): void {
    const BAND_DROP = 0.1;   // u (2 ft): the most the floor may stand over the ground at a wall's foot and still shade it
    const c = this.contact, ws = this._ws;
    c.setLight(ws.sunDirection, ws.nightFactor);
    // wall-foot bands: a dark falloff along each side of every building, on its pad (rewritten only when the buildings change)
    let sum = this._built.size, fin = 0;
    for (const b of this._built.values()) { if (b.finished) fin++; sum += b.placed.x * 3.1 + b.placed.z * 1.7 + b.placed.rot; }
    const key = `${c.wantsBands}|${this._built.size}|${fin}|${sum.toFixed(2)}|${this.terrain.version}|${this.walls.toeKey()}`;   // (the ground version: a band written on ground that was graded again would float or sink; the wall-toe key: standing walls)
    if (key !== this._bandKey) {
      this._bandKey = key;
      c.clearStatic(); c.begin();
      if (c.wantsBands) {
        const W = 0.2;
        for (const b of this._built.values()) {
          if (b.under || b.cover || !b.finished || !wantsWallBand(b.placed.kind)) continue;   // (a plot of open ground has no wall to shade)
          const f = b.fpBody;
          if (f.x1 - f.x0 < 0.3 || f.z1 - f.z0 < 0.3) continue;
          // each side in short pieces, every one on the ground (or the pad, where that stands higher) and tilted to it, so a band follows a slope instead of floating or sinking
          // (a building that does not fill its lot, a tower and a nave or a round drum, gives its own wall feet: the box round it printed as a dark square on the grass)
          const own = b.group.userData.wallFeet as ReadonlyArray<readonly [number, number, number, number]> | undefined;
          const sides: Array<[number, number, number, number, number, number]> = own ? own.map(q => footOf(b.group, q)) : [[f.x0, f.z0, f.x1, f.z0, 0, -1], [f.x0, f.z1, f.x1, f.z1, 0, 1], [f.x0, f.z0, f.x0, f.z1, -1, 0], [f.x1, f.z0, f.x1, f.z1, 1, 0]];
          for (const [x0, z0, x1, z1, ox, oz] of sides) {
            const len = Math.hypot(x1 - x0, z1 - z0), m = Math.max(1, Math.ceil(len / 1.6));
            for (let i = 0; i < m; i++) {
              const ax = x0 + (x1 - x0) * i / m, az = z0 + (z1 - z0) * i / m, bx = x0 + (x1 - x0) * (i + 1) / m, bz = z0 + (z1 - z0) * (i + 1) / m;
              const mx = (ax + bx) / 2 + ox * W / 2, mz = (az + bz) / 2 + oz * W / 2, gy = this.groundAt(mx, mz);
              // the band lies on the ground there; where the ground falls away from the floor (a pad's edge, a pier foundation on a slope) the wall does not meet it: no band
              if (b.padY - gy > BAND_DROP) continue;
              c.strip(ax, az, bx, bz, gy, ox, oz, W, 0.9, groundNormal(this.groundAt, mx, mz, this._cN));
            }
          }
        }
      }
      // the foot of every retaining wall: the same soft band, so a wall sits in the ground and does not read as a plank laid on the pad's edge
      if (c.wantsBands) {
        const W = 0.17;
        for (const t of this.walls.toeBands().slice(0, 400)) {   // (the layer holds 1024 decals in all, and the people's come after these)
          // (short, narrow pieces: a flat quad on a slope that falls away from a fill wall stays within a hair of the ground)
          const mx = (t.x0 + t.x1) / 2 + t.ox * W / 2, mz = (t.z0 + t.z1) / 2 + t.oz * W / 2;
          // (where the mesh smears the step at the wall into a steep ramp there is no flat ground at its foot: the pieces stood out of the ramp like stacked cards, dome159)
          if (Math.abs(this.groundAt(mx - t.ox * W / 2, mz - t.oz * W / 2) - this.groundAt(mx + t.ox * W / 2, mz + t.oz * W / 2)) > BAND_DROP) continue;
          c.strip(t.x0, t.z0, t.x1, t.z1, this.groundAt(mx, mz), t.ox, t.oz, W, Math.min(0.85, 0.5 + t.h * 1.3), groundNormal(this.groundAt, mx, mz, this._cN));
        }
      }
      c.endStatic();
    }
  }

  /** Close the frame's contact shadows: vehicles, then upload. */
  endContact(): void {
    const c = this.contact;
    // vehicles: a rounded-box shade the size of the body plus a hand's breadth, on the plane the wheels stand on (so the wheels sit in it, on a slope too)
    for (const g of this.fleet.group.children) {
      if (!g.visible) continue;
      const sz = VEHICLE_SIZE[g.userData.kind as VehicleKind];
      if (!sz) continue;
      this._cN.set(0, 1, 0).applyQuaternion(g.quaternion);
      c.box(g.position.x, g.position.y, g.position.z, this._cN, sz.w / 2, sz.l / 2, g.rotation.y, 1);
    }
    const dt = this.truck.contactPose;
    if (dt) { this._cN.set(0, 1, 0).applyQuaternion(dt.q); c.box(dt.x, dt.y, dt.z, this._cN, dt.hw, dt.hl, dt.rot, 1); }
    c.end();
    if (this._view !== 'full' || this._under) c.mesh.visible = false;
  }

  /** The camp's stock piles (canvas, wood, metal) as ground boxes, worked out again only when one changes (animals keep out of them: collision audit). */
  private _campBoxKey = '';
  private _campBoxes: Array<{ x0: number; z0: number; x1: number; z1: number }> = [];
  private _inCampProp(x: number, z: number, pad: number): boolean {
    const key = this._campGroup.children.map(c => `${c.visible ? 1 : 0}${c.scale.x.toFixed(2)}${c.scale.y.toFixed(2)}`).join('|');
    if (key !== this._campBoxKey) {
      this._campBoxKey = key; this._campGroup.updateMatrixWorld(true);
      this._campBoxes = this._campGroup.children.filter(c => c.visible).map(c => { const b = new THREE.Box3().setFromObject(c); return { x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z }; });
    }
    return this._campBoxes.some(b => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);
  }

  /** The bed and the cushion of the family's house (buildkit `petSlots`), for the first dog that is no guard and the first cat that is no barn cat. */
  private _petBeds(game: GameState, home: { x: number; z: number } | null): { dog?: PetBed; cat?: PetBed } {
    const out: { dog?: PetBed; cat?: PetBed } = {}, dog = livingDogs(game).find(d => !d.guard), cat = livingCats(game).find(c => c.home !== 'barn');
    if (!dog && !cat) return out;
    const b = home && [...this._built.values()].find(x => x.finished && !x.under && x.placed.x === home.x && x.placed.z === home.z && (x.group.userData.petSlots as PetSlot[] | undefined)?.length);
    if (!b) return out;
    for (const s of b.group.userData.petSlots as PetSlot[]) {
      const who = s.who === 'dog' ? dog : cat;
      if (!who || out[s.who]) continue;
      const v = new THREE.Vector3(s.x, s.y, s.z).applyQuaternion(b.group.quaternion);
      out[s.who] = { id: who.id, x: b.group.position.x + v.x, y: b.group.position.y + v.y, z: b.group.position.z + v.z, rot: s.rot + b.group.rotation.y };
    }
    return out;
  }

  private _resKey = '';
  /** The animals of the finished barnyards, sheep barns and coops (livestock/residents.ts), worked out again when one is built or moved. */
  private _syncResidents(): void {
    const homes = [...this._built.values()].filter(b => b.finished && !b.under && (b.placed.kind === 'barnyard' || b.placed.kind === 'sheep_barn' || b.placed.kind === 'chicken_coop'));
    const key = homes.map(b => `${b.placed.id}${b.placed.x},${b.group.position.y.toFixed(3)},${b.placed.z},${b.placed.rot}`).join('|');
    if (key === this._resKey) return;
    this._resKey = key;
    this.livestock.setResidents(homes.flatMap((b): PlacedResident[] => placeResidents(b.placed.id, b.placed.kind, b.placed.x, b.group.position.y, b.placed.z, b.group.rotation.y)));
  }

  /** Livestock: out in the paddock by day, in the barn, coop or barnyard at night, in a storm and when the place is raided (the innermost shelter). */
  updateLivestock(dt: number, game: GameState, hour: number, speedK: number): void {
    const homes = this._animalHomes(game);
    this._syncResidents();
    const homeB = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].sleeps > 0).sort((a, b) => KIT[b.placed.kind].sleeps - KIT[a.placed.kind].sleeps)[0];
    const house: [number, number] = homeB ? [homeB.placed.x, homeB.placed.z] : [this.camp.x, this.camp.z];
    const coops = homes.filter(h => h.kind === 'chicken_coop').length;
    const w = this._walkWorld();
    this.livestock.update(dt, game.stock as unknown as Record<string, number>, coops, homes,
      { pasture: this._pasture(homes), hour, raided: hostileAtGate(game.gate.pending) || this.doorLock === true || this.qaRaid, storm: seasonState.params.snow > 0.6, house, clock: game.clock.t, young: youngSeason(calendarOf(game.clock).doy) },
      { ground: this.groundAt, floor: this.walkHeight, via: (kind, a, b) => { const hard = this._animalHard(kind); return animalRoute(a, b, (x, z) => hard(x, z) || this._inCampProp(x, z, 0.12), (x, z) => w.cost?.(x, z) ?? 1, 0.14, 1.3); }, inBuilding: (x, z) => this.onBuilding(x, z, 0, false), push: (x, z, r) => this._trunkPush(x, z, r), free: (x, z) => !this.onBuilding(x, z, 0.1, false) && !this.onAccess(x, z, 0.05) && !this._perimeterBlocked(x, z, 0.06) && !this.parcel.isCreek(x, z) && !this._inCampProp(x, z, 0.12) },
      speedK, { x: this._ws.camera.position.x, z: this._ws.camera.position.z, y: this._ws.camera.position.y });
    // a shelter the animals cannot get to (across the creek, behind a wall): one line in the log
    const cut = this.livestock.takeNoWay().filter(k => !this._noWayLogged.has(k));
    for (const k of cut) { this._noWayLogged.add(k); log(game, `The ${k === 'hen' ? 'hens' : k + 's'} have no way to a barn they can reach: a wall, the creek or the rock is in the road.`); }
    if (!cut.length && !this.qaRaid && this.livestock.animals().every(a => a.moving === false)) this._noWayLogged.clear();
  }
  private readonly _noWayLogged = new Set<string>();

  /** Where dogs are (animals bolt from them too); none until the dogs renderer exists. */
  dogPositions(): Array<[number, number]> { return this.dogs.positions().map(d => [d.x, d.z] as [number, number]); }

  private _bedKey = '';
  private _beds: BedSlot[] = [];
  /**
   * The beds the sick can be put in, in world units (game/people/sickbayPlan): every marked bed of every finished building,
   * with which sides of it have room to stand. Worked out again only when a building is finished, rebuilt or taken away.
   */
  private _bedSlots(): BedSlot[] {
    const withBeds = [...this._built.values()].filter(b => b.finished && (b.group.userData.sickSlots as SickSlot[] | undefined)?.length);
    const key = withBeds.map(b => b.group.uuid).join();
    if (key === this._bedKey) return this._beds;
    this._bedKey = key;
    const out: BedSlot[] = [];
    // the home with the most beds first (the home), then the rest by id; the bunker's medical corner is flagged
    withBeds.sort((a, b) => KIT[b.placed.kind].sleeps - KIT[a.placed.kind].sleeps || a.placed.id.localeCompare(b.placed.id));
    for (const b of withBeds) {
      b.group.updateMatrixWorld(true);
      const cs = (b.group.userData.colliders as Collider[] | undefined) ?? [];
      (b.group.userData.sickSlots as SickSlot[]).forEach((s, n) => {
        const o = new THREE.Vector3(...s.o).applyMatrix4(b.group.matrixWorld);
        const f = new THREE.Vector3(...s.foot).transformDirection(b.group.matrixWorld), sd = new THREE.Vector3(...s.side).transformDirection(b.group.matrixWorld);
        const clear = (k: number) => !hitsColliders(cs, s.o[0] + s.side[0] * k * 0.19, s.o[2] + s.side[2] * k * 0.19, 0.03);
        out.push({ key: `${b.placed.id}:${n}`, bay: b.placed.kind === 'bunker_medical' || b.placed.kind === 'clinic', x: o.x, y: o.y, z: o.z, fx: f.x, fz: f.z, sx: sd.x, sz: sd.z, floorY: o.y - 0.58 * M, openA: clear(1), openB: clear(-1) });
      });
    }
    this._beds = out;
    return out;
  }

  /** Who lies where: the sick in their beds first, then everyone asleep in a real bed (game/people/sleepPlan.ts). */
  private _bedPlan(game: GameState) {
    const slots = this._bedSlots(), sick = sickbayPlan(game, slots);
    const taken = new Set([...sick.values()].map(p => p.bed));
    for (const [id, p] of sleepPlan(game, slots, i => sleepSpotFor(game, i), taken)) if (!sick.has(id)) sick.set(id, p);
    return sick;
  }

  /** A line from the family now and then, while the camera is near the house (sim/domesticLines.ts). One at a time, every ten seconds or so. */
  private _homeLines(dt: number, game: GameState, hour: number, calm: number, ctx: GoalCtx): void {
    this._lineAcc += dt;
    if (this._lineAcc < 11 || !ctx.home) return;
    const cam = this._ws.camera.position, near = Math.hypot(cam.x - ctx.home.x, cam.z - ctx.home.z) < 7;
    if (!near) { this._lineAcc = 8; return; }
    this._lineAcc = 0;
    const R = ctx.ritual!;
    const speakers = game.people.map((p, i) => ({ p, i })).filter(x => this.family.shown.has(x.p.id) && game.personState[x.i].needs.died == null);
    if (!speakers.length) return;
    this._lineN++;
    const { p, i } = speakers[(this._lineN * 7 + Math.floor(game.clock.t * 97)) % speakers.length];
    const stance = stanceOf(calm, i), ps = game.personState[i];
    let ritual = R.kind(i) ?? (bedHour(p.kid, hour) ? 'bed' as const : null);
    if (stance !== 'settled' && calm >= 0.35 && !R.kind(i)) ritual = null;
    const ate = game.pantry?.ate ?? [];
    const top = [...ate].filter(([k]) => k in FOOD).sort((a, b) => b[1] - a[1])[0]?.[0] as FoodItemId | undefined;
    const stored = game.stock.canned + game.stock.staples + game.stock.frozen, food = tableSet(game) ? 'plenty' as const : stored > 0 ? 'lean' as const : 'bare' as const;
    const line = pickHomeLine({
      ritual, stance, hour, kid: p.kid, elder: !!p.elder, morale: ps.needs.morale, food,
      dish: top ? FOOD[top].name.split(',')[0].toLowerCase() : undefined, cold: seasonState.params.cold, snowing: seasonState.params.snow > 0.3, seed: this._lineN * 31 + i,
    });
    if (line) useWorldStore.getState().setHomeLine({ who: p.first, text: line.text, tone: line.tone, at: performance.now() });
  }

  /** People: walk the family to their tasks; tend the campfire. */
  updatePeople(dt: number, game: GameState, hour: number, speedK: number): void {
    this._syncPatrol(game);
    this._hired = hiredHands(game);
    setSiteLamps(hour < 12 ? (7.5 - hour) / 1.5 : (hour - 18) / 1.5);
    this._syncSpringBox(game);
    const site = (id: string): Site | null => {
      const b = this._built.get(id);
      if (!b) return null;
      const def = KIT[b.placed.kind];
      return { x: b.placed.x, z: b.placed.z, rot: b.placed.rot * Math.PI / 2, w: def.cellsX * CELL, d: def.cellsZ * CELL, porch: Math.max(0, def.porch), seats: b.group.userData.seats as Seat[], seatRoles: b.group.userData.seatRoles as Array<'fire' | 'table'> | undefined };
    };
    // home: the finished house that sleeps the most
    const homeB = [...this._built.values()].filter(b => b.finished && KIT[b.placed.kind].sleeps > 0).sort((a, b) => KIT[b.placed.kind].sleeps - KIT[a.placed.kind].sleeps)[0];
    const tree = (jobId: string) => {
      const j = game.forestry.jobs.find(x => x.id === jobId);
      const t = j && this._treeById.get(j.treeId);
      return j && t ? { x: t.x, z: t.z, scale: t.scale, stage: j.stage, fall: fallHeading(t.id), len: 2.6 * t.scale * t.sy } : null;
    };
    const refs = [...this._built.values()].filter(b => b.finished).map(b => ({ kind: b.placed.kind, site: site(b.placed.id)! }));
    this.paths.update(game, performance.now());
    const ctx: GoalCtx = {
      camp: this.camp, site, home: homeB ? site(homeB.placed.id) : null, tree, yard: this.access.yard, sleepAt: i => sleepSpotFor(game, i), tentAt: n => this._tentPos[n],
      entry: this.access.drive.length ? { x: this.access.drive[0][0], z: this.access.drive[0][1] } : undefined, today: dayIndex(game.clock.t),
      footing: (x, z) => walkFactor(this.paths.surfaceAt(x, z), this._underfoot), via: (fx, fz, tx, tz) => this._walkVia(fx, fz, tx, tz), doorWait: tag => this.doorWait(tag),
      ...dailyCtx(refs, game, this.access.yard, seasonState.params.cold < 0.35, (x, z) => this.onDome(x, z, 0.6)),
    };
    // the family's evening (sim/rituals.ts): the calm is the lower of the sim's and the live safety level, so a raid stops the table at once
    this._safetyAcc += dt;
    if (this._safetyAcc >= 1) {
      const raid = hostileAtGate(game.gate.pending) || this.doorLock === true || this.qaRaid ? 'attack' : game.gate.pending ? 'knock' : 'none';
      this._safety = homeSafety({ ...homeSafetyInput(game, { raid }), prev: this._safetyAcc > 30 ? undefined : this._safety.level, dt: this._safetyAcc });
      this._safetyAcc = 0;
    }
    const calm = Math.min(this._safety.level, ritualsOf(game).calm);
    ctx.ritual = ritualCtx(game.people, game.personState.map(ps => ps.task), hour, calm);
    this._homeLines(dt, game, hour, calm, ctx);
    const fx = yardFx(game, hour);
    this._yard.update(this._clock, fx.lights, fx.smoke);
    const season = (seasonState.visual === 'winter' && !seasonState.climate.freeze ? 'fall' : seasonState.visual) as WearSeason;
    this.family.update(dt, game.people, game.personState, hour, game.clock.t, ctx, this.walkHeight, season, speedK, this._bedPlan(game), seasonState.params.cold);
    const dctx: DogCtx = {
      home: ctx.home, camp: this.camp, gate: this.visitorGate, yard: this.access.yard, atGate: !!game.gate.pending,
      person: id => (this.family.shown.has(id) ? this.family.poseOf(id) : null),
      via: (fx, fz, tx, tz) => this._walkVia(fx, fz, tx, tz), doorWait: tag => this.doorWait(tag),
      beds: this._petBeds(game, ctx.home), inner: this._innerPost(game), raided: hostileAtGate(game.gate.pending) || this.doorLock === true || this.qaRaid, calm,
    };
    const guards = livingDogs(game).filter(d => d.guard && ageYears(d, dayIndex(game.clock.t)) >= 0.5);
    if (guards.length) {
      const outer = guards.slice(0, 2).map((_, i) => postSpot(dctx, i)).slice(0, 1);
      this.guardPosts.sync([...outer, ...(guards.length > 1 && dctx.inner ? [dctx.inner] : [])], this.groundAt);
    } else this.guardPosts.sync([], this.groundAt);
    this.dogs.setCamera(this._ws.camera.position.x, this._ws.camera.position.y, this._ws.camera.position.z);
    this.dogs.update(dt, game, hour, game.clock.t, dctx, this.walkHeight, speedK);
    if (game.catLife?.cats.length || this.cats.positions().length) {
      const bh = this._animalHomes(game).find(h => h.kind === 'barn');
      this.cats.setCamera(this._ws.camera.position.x, this._ws.camera.position.y, this._ws.camera.position.z);
      this.cats.update(dt, game, hour, game.clock.t, { ...dctx, barn: bh ? { x: bh.x, z: bh.z, rot: bh.rot, w: bh.w, d: bh.d } : null }, this.walkHeight, speedK);
    }
    this._syncBands();
    this.contact.begin();
    for (const p of this.family.positions()) {
      if (!this.family.shown.has(p.id)) continue;
      const y = p.y ?? this.walkHeight(p.x, p.z);
      this.contact.blob(p.x, y, p.z, groundNormal(this.walkHeight, p.x, p.z, this._cN, 0.08), 0.13, 0.13, 0, 0.28, 0.9);
    }
    for (const d of this.dogs.positions()) {
      if (!this.dogs.shows(d.id)) continue;
      const y = d.y ?? this.walkHeight(d.x, d.z);
      this.contact.blob(d.x, y, d.z, groundNormal(this.walkHeight, d.x, d.z, this._cN, 0.08), 0.07, 0.13, 0, 0.15, 0.8);
    }
    for (const d of this.cats.positions()) {
      const y = d.y ?? this.walkHeight(d.x, d.z);
      this.contact.blob(d.x, y, d.z, groundNormal(this.walkHeight, d.x, d.z, this._cN, 0.08), 0.035, 0.06, 0, 0.12, 0.8);
    }
    this.updateDoors(dt, game);
    // crops stand in the ground from planting (mid-May) to the last of the harvest (late October); bare soil the rest of the year
    const doy = calendarOf(game.clock).doy, [c0, c1] = seasons(regionFor(game.site)).crops, growing = doy >= c0 && doy < c1;
    const cal = calendarOf(game.clock);
    for (const b of this._built.values()) {
      if (isOrchard(b.placed.kind)) {
        // the orchard (sim/orchard.ts `fruitLook`): each kind leafs out before its own bloom, blossoms in its own days (a hard frost on the open blossom
        // browns it), and shows ripe fruit around its picking weeks once the trees bear and the frost left a crop
        const st = game.structures.find(x => x.id === b.placed.id);
        const look = new Map<Fruit, ReturnType<typeof fruitLook>>();
        for (const f of FRUITS) look.set(f, st && b.finished ? fruitLook(game, st, f, doy, cal.year) : { leaf: false, bloom: false, fruit: false });
        const leafy = [...look.values()].some(l => l.leaf);
        for (const o of b.group.children) {
          const name = ((o as THREE.Mesh).userData.baseMat as THREE.Material | undefined)?.name ?? ((o as THREE.Mesh).material as THREE.Material | undefined)?.name;
          if (o.userData.layer === 'interior' && (name === 'kit_hedge' || name === 'kit_hedge2')) o.visible = leafy && b.finished;
          if (o.userData.layer !== 'decor') continue;
          const fruitOf: Record<string, Fruit> = { kit_fruit: 'apple', kit_paint_yellow: 'pear', kit_fruit_cherry: 'cherry', kit_fruit_plum: 'plum' };
          const bloomOf: Record<string, Fruit> = { kit_blossom_apple: 'apple', kit_blossom_pear: 'pear', kit_blossom_cherry: 'cherry', kit_blossom_plum: 'plum' };
          const fr = name ? fruitOf[name] : undefined, bl = name ? bloomOf[name] : undefined;
          if (fr) o.visible = look.get(fr)!.fruit && look.get(fr)!.leaf;
          else if (bl) o.visible = look.get(bl)!.bloom;
        }
        continue;
      }
      if (isDock(b.placed.kind)) { this._dockLife(b, game); continue; }
      if (b.placed.kind === 'micro_hydro' || b.placed.kind === 'wind_turbine') { this._renewableLife(b, game, dt); continue; }
      if (b.placed.kind === 'pond') { this._pondLife(b, game); continue; }
      if (b.placed.kind !== 'garden' && b.placed.kind !== 'field') continue;
      for (const o of b.group.children) {
        const name = ((o as THREE.Mesh).userData.baseMat as THREE.Material | undefined)?.name ?? ((o as THREE.Mesh).material as THREE.Material | undefined)?.name;
        if (name === 'kit_crop' || name === 'kit_grain' || (b.placed.kind === 'field' && name === 'kit_straw')) {
          o.visible = growing && (o.userData.layer !== 'interior' || b.finished) && !this._cropEmpty;
          this._tintCrop(o as THREE.Mesh);
        }
      }
    }
    // the fire pit (camp cookfire, evenings sat out) is lit by the atmosphere (atmosphere/nightLife.firePitLit)
  }

  /** The home fields' felt-layer look (game/felt `cropLook`): 0 green .. 1 dead and yellow; `empty` takes the crop off the field (famine, a burn). */
  setCropLook(dead: number, empty: boolean): void { this._cropDead = Math.max(0, Math.min(1, dead)); this._cropEmpty = empty; }
  private _cropDead = 0;
  private _cropEmpty = false;
  private _tintCrop(o: THREE.Mesh): void {
    const m = o.material as THREE.MeshStandardMaterial | undefined;
    if (!m || !m.color) return;
    const ud = m.userData as { cropBase?: number; cropK?: number };
    if (ud.cropBase === undefined) ud.cropBase = m.color.getHex();
    if (ud.cropK === this._cropDead) return;
    ud.cropK = this._cropDead;
    m.color.setHex(ud.cropBase).lerp(CROP_DEAD, this._cropDead * 0.85);
  }

  /** The wet piles of every finished pier, in world x, z, for the water shader (ripple rings, deeper shallows around the pier). */
  private _syncWaterPiles(): void {
    const pts: Array<[number, number]> = [], v = new THREE.Vector3();
    for (const o of this._built.values()) {
      if (!isDock(o.placed.kind) || !o.finished) continue;
      const piles = o.group.userData.wetPiles as Array<[number, number]> | undefined;
      if (!piles) continue;
      o.group.updateMatrixWorld();
      for (const [x, z] of piles) { v.set(x, 0, z).applyMatrix4(o.group.matrixWorld); pts.push([v.x, v.z]); }
    }
    setWaterPiles(pts);
  }

  /** The harbor boat lies 12 ft off the T-head, past the declared lot: it stays out of sight when anything else built (a second pier, a wall) reaches its box. Checked again only when the set of structures changes. */
  private _harborClear(b: Built, h: { g: THREE.Group; clearKey?: string; clear?: boolean }): boolean {
    const key = this._built.size + ':' + b.group.position.x.toFixed(2) + ':' + b.group.position.z.toFixed(2) + ':' + b.group.rotation.y.toFixed(2);
    if (h.clearKey === key && h.clear !== undefined) return h.clear;
    h.clearKey = key;
    b.group.updateMatrixWorld(true);
    const mine = new THREE.Box3().setFromObject(h.g);
    mine.min.y = -50; mine.max.y = 50;   // (plan view: a hull over a deck is a clip whatever the height)
    const tmp = new THREE.Box3();
    let clear = true;
    for (const o of this._built.values()) {
      if (o === b) continue;
      for (const c of o.group.children) {
        const m = c as THREE.Mesh;
        if (!m.isMesh || !m.geometry) continue;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
        tmp.min.y = -50; tmp.max.y = 50;
        if (tmp.intersectsBox(mine)) { clear = false; break; }
      }
      if (!clear) break;
    }
    h.clear = clear;
    return clear;
  }

  /** The boats at a dock: the stockpile's boats in the slips, nearest dock first, hidden when the water is skimmed over (the family hauls them out). */
  private _dockLife(b: Built, game: GameState): void {
    const boats = b.group.userData.boats as Array<{ g: THREE.Group; kind: 'jon_boat' | 'skiff'; wet?: boolean }> | undefined;
    if (!boats) return;
    const open = b.finished && lakeIce(game) === 'open', want = open ? boatsAtDock(game) : { jon_boat: 0, skiff: 0 };
    // the marina's harbor boat is scenery that a busy harbor draws (three or more boats afloat); it is not a stockpile good and changes no rule
    const harbor = b.group.userData.harbor as { g: THREE.Group; wet: boolean; clearKey?: string; clear?: boolean } | undefined;
    if (harbor) harbor.g.visible = open && harbor.wet && want.jon_boat + want.skiff >= 3 && this._harborClear(b, harbor);
    // earlier docks take their slips first
    let taken: Record<string, number> = { jon_boat: 0, skiff: 0 };
    for (const o of this._built.values()) {
      if (o === b) break;
      if (isDock(o.placed.kind)) for (const bt of (o.group.userData.boats ?? []) as Array<{ g: THREE.Group; kind: string }>) if (bt.g.visible) taken[bt.kind]++;
    }
    const used: Record<string, number> = { jon_boat: 0, skiff: 0 };
    for (const bt of boats) { if (bt.wet === false) { bt.g.visible = false; continue; } used[bt.kind]++; bt.g.visible = taken[bt.kind] + used[bt.kind] <= want[bt.kind]; }   // (a berth with no water under it holds its boat in the shed)
    taken = { jon_boat: 0, skiff: 0 };
  }

  /**
   * The micro-hydro line (penstock along the ground to the intake weir on the creek, from the sim's site) and the turbine's spin. The line is built
   * once the plant is finished; the weir goes when a flood takes it (`utilities.broken`). The rotor turns with the day's output.
   */
  private _renewableLife(b: Built, game: GameState, dt: number): void {
    const st = game.structures.find(x => x.id === b.placed.id);
    if (!st) return;
    const broken = game.utilities.broken.includes(st.id);
    if (b.placed.kind === 'micro_hydro') {
      let line = b.group.userData.hydroLine as THREE.Group | undefined;
      if (b.finished && !line) {
        const site = hydroSiteAt(game, st.x, st.z);
        if (site && site.lenM >= 12) {
          const c = Math.cos(-b.group.rotation.y), s = Math.sin(-b.group.rotation.y);
          // world -> the group's frame (position and a turn about y)
          const loc = (x: number, z: number, y: number): [number, number, number] => { const dx = x - b.group.position.x, dz = z - b.group.position.z; return [dx * c + dz * s, y - b.group.position.y, -dx * s + dz * c]; };
          const back = new THREE.Vector3(0, 0, -(HYDRO_HOUSE.D / 2 + 3.2 * M)).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.group.rotation.y).add(b.group.position);
          const n = 14, pts: Array<[number, number, number]> = [];
          for (let k = 0; k <= n; k++) { const f = k / n, x = back.x + (site.intake[0] - back.x) * f, z = back.z + (site.intake[1] - back.z) * f; pts.push(loc(x, z, this.groundAt(x, z))); }
          const creek = this.parcel.creek, iy = creekY(creek, site.intake[0], site.intake[1]);
          const w = loc(site.intake[0], site.intake[1], iy);
          line = hydroLine(pts, { x: w[0], y: w[1], z: w[2], half: creek.halfWidth, yaw: (b.group.rotation.y ? -b.group.rotation.y : 0) - (creek.frame ? Math.atan2(creek.frame.s, creek.frame.c) : 0) });
          b.group.add(line);
          b.group.userData.hydroLine = line;
        }
      }
      const weir = line?.userData.weir as THREE.Object3D | undefined;
      if (weir) weir.visible = !broken;
      return;
    }
    // the wind turbine: the rotor appears when the tower is up and turns with the output (a furled, calm or broken one stands still)
    const rotor = b.group.userData.rotor as THREE.Object3D | undefined;
    if (!rotor) return;
    rotor.visible = b.finished;
    const t = (b.group.userData.windT as number | undefined) ?? -1;
    const tk = Math.floor(game.clock.t * 4);
    if (tk !== t) {
      const d = windDay(game, st, { broken });
      b.group.userData.windOmega = d.state === 'running' ? 1 + 5 * d.kw / TURBINE.RATED_KW : d.state === 'iced' ? 0.6 : d.state === 'calm' ? 0.35 : 0;
      b.group.userData.windT = tk;
    }
    rotor.rotation.z -= dt * ((b.group.userData.windOmega as number) ?? 0);
  }

  /** The pond's fish and crayfish: shown in proportion to the stock (the first meshes in each draw order show first). */
  private _pondLife(b: Built, game: GameState): void {
    const p = game.farm?.ponds?.[b.placed.id];
    const trout = b.finished && p ? Math.min(1, p.trout / 400) : 0, cray = b.finished && p ? Math.min(1, p.crayfish / 1200) : 0;
    for (const o of b.group.children) {
      const m = o as THREE.Mesh, name = (m.material as THREE.Material | undefined)?.name;
      if (name !== 'kit_fish' && name !== 'kit_crayfish') continue;
      const k = name === 'kit_fish' ? trout : cray, n = m.userData.vertexCount as number;
      m.visible = k > 0.001;
      // whole fish only: 18 trout and 14 crayfish are built, so round to one
      const per = n / (name === 'kit_fish' ? POND_TROUT : POND_CRAYFISH);
      m.geometry.setDrawRange(0, Math.max(1, Math.round(n * k / per)) * per);
    }
  }

  /** A point in a building's local frame (y above its floor) in world coordinates (QA camera poses). */
  localToWorld(id: string, lx: number, ly: number, lz: number): { x: number; y: number; z: number } | null {
    const b = this._built.get(id);
    if (!b) return null;
    const v = new THREE.Vector3(lx, ly + KIT[b.placed.kind].floorY, lz).applyEuler(new THREE.Euler(0, b.placed.rot * Math.PI / 2, 0));
    return { x: b.placed.x + v.x, y: b.padY + v.y, z: b.placed.z + v.z };
  }

  /** A world point in a building's local frame. */
  private _local(b: Built, x: number, z: number): [number, number] {
    const th = b.placed.rot * Math.PI / 2, c = Math.cos(th), s = Math.sin(th);
    const dx = x - b.placed.x, dz = z - b.placed.z;
    return [dx * c - dz * s, dx * s + dz * c];
  }

  /** Finished buildings: walls (between doorways), partitions and furniture block; unfinished ones block their footprint. */
  private _buildingBlocked(x: number, z: number, r: number): boolean {
    for (const b of this._built.values()) {
      if (b.under) continue;                 // bunker rooms are below the walker (going down is a later step)
      const def = KIT[b.placed.kind];
      const reach = Math.max(def.cellsX, def.cellsZ) * CELL + 1;
      if (Math.abs(x - b.placed.x) > reach || Math.abs(z - b.placed.z) > reach) continue;
      const cs = b.group.userData.colliders as Collider[] | undefined;
      if (b.finished && cs) {
        const [lx, lz] = this._local(b, x, z);
        if (hitsColliders(cs, lx, lz, Math.min(r, INDOOR_R))) return true;
      } else if (!b.cover && this.onBuilding(x, z, r, false) && footprintHas(b, x, z, r)) return true;
    }
    return false;
  }

  /** The finished buildings with a floor raised a step or two off the ground (a house on its foundation, not a tower's cab), as circles that hold the footprint, the porch and its steps: where the people of a raid stand on boards (`walkHeight`). Read once per scene. */
  raisedFloors(): Array<{ x: number; z: number; r: number }> {
    const out: Array<{ x: number; z: number; r: number }> = [];
    for (const b of this._built.values()) {
      const def = KIT[b.placed.kind];
      if (!b.finished || b.cover || b.under || def.climbs || def.floorY <= 0.02 || def.floorY > 0.35) continue;
      out.push({ x: b.placed.x, z: b.placed.z, r: Math.hypot(def.cellsX * CELL / 2, def.cellsZ * CELL / 2 + def.porch + 0.9) });
    }
    return out;
  }

  /**
   * Walking height: the floor inside (and on the porch of) a finished
   * building, the ground elsewhere.
   */
  walkHeight = (x: number, z: number): number => {
    for (const b of this._built.values()) {
      if (!b.finished || b.cover) continue;
      const def = KIT[b.placed.kind];
      const [lx, lz] = this._local(b, x, z);
      const hw = def.cellsX * CELL / 2, hd = def.cellsZ * CELL / 2;
      // a stair or a ramp: up the steps (or the grade) from its low end
      if (def.climbs) { if (Math.abs(lx) < hw && Math.abs(lz) < hd) return b.padY + treadHeight(b.placed.kind, b.opts.rise ?? 0, def.cellsZ * CELL, lz); continue; }
      if (Math.abs(lx) < hw && lz > -hd && lz < hd + def.porch && def.floorY > 0.02) return b.padY + def.floorY;
      // the steps down off the deck: ease from the floor to the ground instead of dropping the whole rise at the edge
      if (def.floorY > 0.1 && Math.abs(lx) < hw && lz >= hd + def.porch && lz < hd + def.porch + 0.9) return entryRampHeight(b.padY + def.floorY, this.groundAt(x, z), lz - hd - def.porch);
      // a building whose floor is its graded pad (greenhouse gravel, a garage slab): stand on the pad, not the raw slope under it
      if (Math.abs(lx) < hw && Math.abs(lz) < hd && def.category !== 'bunker' && (def.category !== 'food' || b.placed.kind === 'greenhouse' || b.placed.kind === 'greenhouse_heated' || b.placed.kind === 'sheep_barn')) return b.padY + Math.max(0, def.floorY);
    }
    return this._driveY(x, z) ?? this.groundAt(x, z);
  };

  // ── Walking below (walk mode) ─────────────────────────────────────────
  /** The walk camera is down in a bunker. */
  private _below = false;
  /** The stairwell whose headhouse the walker is in (only from there do the stairs lead down). */
  private _house: string | null = null;
  get walkingBelow(): boolean { return this._below; }

  /** The finished bunker room under (x, z), with (x, z) in its frame. */
  private _roomAt(x: number, z: number, pad = 0): { b: Built; lx: number; lz: number } | null {
    for (const b of this._built.values()) {
      if (!b.under || !b.finished) continue;
      const def = KIT[b.placed.kind];
      const [lx, lz] = this._local(b, x, z);
      if (Math.abs(lx) < def.cellsX * CELL / 2 - pad && Math.abs(lz) < def.cellsZ * CELL / 2 - pad) return { b, lx, lz };
    }
    return null;
  }

  /** A finished escape tunnel the walker is in (below ground): its floor, and how near the exit ladder. */
  private _tunnelAt(x: number, z: number): { floor: number; toExit: number; run: PerimeterRun } | null {
    for (const r of this._runs) {
      if ((r.kind !== 'escape_tunnel' && r.kind !== 'underground_passage') || r.finishedAt === null) continue;
      const { d, s } = closestOnLine(r.pts, x, z);
      if (d >= VAULT_W / 2 - 0.03) continue;
      const path = this._pathOf(r);
      return { floor: floorAt(path, s), toExit: path[path.length - 1].s - s, run: r };
    }
    return null;
  }

  /** Walk-mode floor: down in the bunker, its floor (the stair's treads in a stairwell); up top, the surface. */
  tourHeight = (x: number, z: number): number => {
    if (this._below) { const t = this._tunnelAt(x, z); if (t && !this._roomAt(x, z)) return t.floor; }
    const r = this._roomAt(x, z);
    if (r && r.b.placed.kind === 'bunker_stairs') {
      const pr = stairProfile(KIT.bunker_stairs, r.b.opts.depth ?? DEPTH);
      if (this._below || r.lz > pr.zHouse || this._house === r.b.placed.id) return r.b.under!.datum + pr.yAt(r.lz);
    }
    if (this._below) return r ? r.b.under!.datum : this.groundAt(x, z) - DEPTH;
    return this.walkHeight(x, z);
  };

  /** Walk mode: below, only bunker rooms are floor (walls and furniture block); up top, the usual. */
  tourBlocked = (x: number, z: number, r: number): boolean => {
    if (!this._below) {
      // a stairwell's headhouse has walls to walk in through the door
      for (const b of this._built.values()) {
        if (b.placed.kind !== 'bunker_stairs' || !b.finished) continue;
        const [lx, lz] = this._local(b, x, z);
        const zh = stairProfile(KIT.bunker_stairs, b.opts.depth ?? DEPTH).zHouse, hw = KIT.bunker_stairs.cellsX * CELL / 2;
        if (hitsColliders((b.group.userData.colliders as Collider[]).filter(c => c.z1 > zh - 0.01), lx, lz, Math.min(r, INDOOR_R))) return true;
        // the headhouse's back wall stops anyone coming over the buried stair from behind
        if (this._house !== b.placed.id && Math.abs(lx) < hw + r && lz > zh - 0.04 - r && lz < zh + 0.03) return true;
      }
      return this.walkBlocked(x, z, r);
    }
    const here = this._roomAt(x, z, 0.0);
    if (!here) return !this._tunnelAt(x, z);       // below ground: rooms and escape tunnels are all there is
    for (const b of this._built.values()) {
      if (!b.under || !b.finished) continue;
      const def = KIT[b.placed.kind], reach = Math.max(def.cellsX, def.cellsZ) * CELL + 0.3;
      if (Math.abs(x - b.placed.x) > reach || Math.abs(z - b.placed.z) > reach) continue;
      const [lx, lz] = this._local(b, x, z);
      if (hitsColliders(b.group.userData.colliders as Collider[], lx, lz, Math.min(r, INDOOR_R))) return true;
    }
    return false;
  };

  /** Level changes: down a stairwell past its headhouse, or down / up a hatch's ladder. */
  tourPortal = (x: number, z: number): { x: number; z: number } | null => {
    // the escape tunnel's ladder: up and out from below, and only from below (from outside the hatch is just woods floor)
    if (this._below) {
      const t = this._tunnelAt(x, z);
      if (t && t.toExit < 0.05) {
        const p = t.run.pts, [ex, ez] = p[p.length - 1], [px, pz] = p[p.length - 2], l = Math.hypot(ex - px, ez - pz);
        this._below = false;
        return { x: ex + (ex - px) / l * 0.18, z: ez + (ez - pz) / l * 0.18 };
      }
    }
    const r = this._roomAt(x, z);
    if (!r || r.b.placed.kind !== 'bunker_stairs') this._house = null;
    if (!r) return null;
    const kind = r.b.placed.kind, b = r.b;
    const toWorld = (lx: number, lz: number) => { const p = b.group.localToWorld(new THREE.Vector3(lx, 0, lz)); return { x: p.x, z: p.z }; };
    if (kind === 'bunker_stairs') {
      const pr = stairProfile(KIT.bunker_stairs, b.opts.depth ?? DEPTH);
      if (!this._below && this._house === b.placed.id && r.lz < pr.zHouse - 0.02) this._below = true;
      else if (this._below && r.lz > pr.zHouse + 0.02) this._below = false;
      this._house = r.lz > pr.zHouse - 0.06 || this._below ? b.placed.id : null;
      return null;
    }
    if (kind === 'bunker_floorhatch') {
      // down through the opening in the house floor (the lid swings up as you step on it), up from the foot of the last flight
      const plan = hatchPlan(b.opts.depth ?? 0.89), [fx, fz] = plan.foot, f = plan.flights[2];
      if (!this._below) {
        if (r.lx > plan.hole.x0 && r.lx < plan.hole.x1 && r.lz > plan.hole.z0 && r.lz < plan.hole.z1) { this._below = true; this._walkHatch = b.placed.id; return toWorld(fx, fz - 0.05); }
      } else if (Math.abs(r.lx - f.x) < FLIGHT_W / 2 && r.lz > plan.flights[2].zTo - 0.012) {
        this._below = false; this._walkHatch = null;
        return toWorld(plan.top[0], plan.top[1]);
      }
      return null;
    }
    if (kind === 'bunker_hatch') {
      const inShaft = Math.abs(r.lx) < SHAFT_HALF * 0.8 && Math.abs(r.lz) < SHAFT_HALF * 0.8;
      if (!inShaft) return null;
      // climb down to the foot of the ladder, or up and out in front of the collar
      this._below = !this._below;
      return this._below ? toWorld(0, 0.13) : toWorld(0, KIT.bunker_hatch.cellsZ * CELL / 2 + 0.1);
    }
    return null;
  };

  /**
   * Is a wall in the way of a glance from (x0, z0) to (x1, z1)? Presentation only (people turn their heads toward a neighbor): thin building colliders
   * (walls and shelves; chunky furniture does not hide a person), a perimeter wall or a retaining wall. Sampled every 0.1 unit between the two (the ends
   * excluded), so a glance across the yard costs a handful of point tests.
   */
  sightBlocked = (x0: number, z0: number, x1: number, z1: number): boolean => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(L / 0.1);
    for (let k = 1; k < n; k++) {
      const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n;
      if (this._wallAt(x, z)) return true;
    }
    return false;
  };
  private _wallCols = new WeakMap<object, Collider[]>();
  private _wallAt(x: number, z: number): boolean {
    for (const b of this._built.values()) {
      if (b.under || !b.finished) continue;
      const def = KIT[b.placed.kind];
      const reach = Math.max(def.cellsX, def.cellsZ) * CELL + 1;
      if (Math.abs(x - b.placed.x) > reach || Math.abs(z - b.placed.z) > reach) continue;
      const cs = b.group.userData.colliders as Collider[] | undefined;
      if (!cs) continue;
      let thin = this._wallCols.get(cs);
      if (!thin) { thin = cs.filter(c => Math.min(c.x1 - c.x0, c.z1 - c.z0) < 0.07); this._wallCols.set(cs, thin); }
      const [lx, lz] = this._local(b, x, z);
      if (hitsColliders(thin, lx, lz, 0.01)) return true;
    }
    return this._perimeterBlocked(x, z, 0.02) || this.walls.blocks(x, z);
  }

  /** Walk mode: can a body of radius r stand at (x, z)? Creek water and tree trunks block. */
  walkBlocked = (x: number, z: number, r: number): boolean => {
    if (this.stream.depthAt(x, z) > 0.04) return true;
    if (this._buildingBlocked(x, z, r)) return true;
    if (this._perimeterBlocked(x, z, Math.min(r, INDOOR_R))) return true;
    if (this.walls.blocks(x, z)) return true;     // a retaining wall (the cut a road runs in): over only at its stairs
    if (Math.hypot(x - this.camp.x, z - this.camp.z) < 0.4 + r) return true;
    if (this._yardAt(x, z, r)) return true;
    // trunks: only the ones in the cells around the point (a spatial hash, `_trunks`); this runs millions of times when a cutscene's people are routed, and
    // a scan of every tree on the parcel made one scene's routing take over three minutes
    const cells = this._trunks(), fx = Math.floor(x), fz = Math.floor(z);
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
      const arr = cells.get((fx + ix) * 4099 + (fz + iz));
      if (!arr) continue;
      for (const t of arr) {
        const dx = t.x - x, dz = t.z - z, tr = r + (0.07 * t.scale + 0.03) - 0.03;
        if (dx * dx + dz * dz < tr * tr) return true;
      }
    }
    return false;
  };

  /**
   * The drone's keep-out (fly mode): is the point inside a standing wall, a gate pier or a retaining wall? (The walker is stopped by `walkBlocked`; the
   * drone only ever tested buildings, so it could fly through the walls beside the gate and the cut the road runs in.) Above a wall's top it is free.
   */
  tourSolid = (x: number, y: number, z: number): boolean => {
    const g = this.groundAt(x, z);
    if (this.walls.blocks(x, z) && y < g + 0.9) return true;
    for (const run of this._runs) {
      if (underground(run.kind) || PERIMETER[run.kind].vehicleWay) continue;
      const th = run.kind === 'container_wall' || run.kind === 'container_stack' ? 0.21 : run.kind === 'stone_wall' || run.kind === 'concrete_wall' ? 0.15 : 0;
      if (th <= 0) continue;
      const { d, s } = closestOnLine(run.pts, x, z);
      if (d > th + 0.08 || y > g + PERIMETER[run.kind].height + 0.05) continue;
      const built = run.finishedAt !== null ? wallLength(run) : wallLength(run) * runProgress(run);
      if (solidSpans(run, built).some(([a, b]) => s >= a - 0.01 && s <= b + 0.01)) return true;
    }
    return false;
  };

  /** Is (x, z) within `pad` of a solid yard prop (woodpile, picnic table, grill, tub)? Camp-local test (the yard turns with the camp). */
  private _yardAt(x: number, z: number, pad: number, y = 0): boolean {
    const dx = x - this.camp.x, dz = z - this.camp.z;
    if (dx * dx + dz * dz > 2.6 * 2.6) return false;
    const c = Math.cos(this.camp.rot), s = Math.sin(this.camp.rot);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    return y > 0 ? yardSolidLocal(lx, y - this._campGroup.position.y, lz, pad) : yardBlockedLocal(lx, lz, pad);
  }

  /** Is the point inside a parcel tree's crown or a solid yard prop (camera keep-out)? */
  crownAt = (x: number, y: number, z: number): boolean => {
    if (this._yardAt(x, z, 0.04, Math.max(0.001, y))) return true;
    for (const t of this.treeSpecs) {
      const r = (t.kind === 'conifer' ? 0.78 : 0.9) * t.scale * t.sx + 0.12;
      const dx = t.x - x, dz = t.z - z;
      if (dx * dx + dz * dz > r * r) continue;
      const top = t.y + 3 * t.scale * t.sy;
      if (y > t.y + 0.25 * t.scale && y < top + 0.1) return true;
    }
    // weeping willows on the banks (fronds hang to the ground: a lens under one is black)
    for (const w of [...this.stream.willowSpots(), ...this.lakes.willowSpots()]) if ((w.x - x) ** 2 + (w.z - z) ** 2 < w.r * w.r && y < this.groundAt(w.x, w.z) + 1.6) return true;
    // willow clumps (tall, 0.5 u) and sage / understory (low) are keep-out too, so a walk or QA eye lens is never inside a crown
    for (const o of this._lowObstacles) {
      if (o.h === undefined || o.h < 0.2) continue;
      const dx = o.x - x, dz = o.z - z;
      if (dx * dx + dz * dz < (o.r + 0.05) * (o.r + 0.05) && y < this.groundAt(o.x, o.z) + o.h + 0.05) return true;
    }
    return false;
  };

  /** Distance from (x, z) to the nearest parcel tree crown edge (≈ 0.8 × scale crown radius). */
  treeClearance(x: number, z: number): number {
    let best = Infinity;
    for (const t of this.treeSpecs) best = Math.min(best, Math.hypot(t.x - x, t.z - z) - 0.8 * t.scale);
    return best;
  }

  /**
   * QA: an open eye-level spot near (x, z) — out of the creek and at least
   * `clear` from any crown — searched in a growing spiral.
   */
  openSpotNear(x: number, z: number, clear = 1.5): [number, number] {
    for (let r = 0; r < 30; r += 0.5) {
      for (let a = 0; a < Math.PI * 2; a += 0.4) {
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.parcel.isCreek(px, pz) || creekDist(this.parcel.creek, px, pz) < 1.5) continue;
        if (this.treeClearance(px, pz) > clear && !this._lowObstacles.some(o => Math.hypot(o.x - px, o.z - pz) < o.r + 0.9) && !this._yardAt(px, pz, 0.45) && !this.onBuilding(px, pz, 0.3) && !this.onAccess(px, pz, 0.7) && !this.onCamp(px, pz, 0.35) && !this.onPerimeterLine(px, pz, 0.6) && !this.crownAt(px, 0.3, pz) && !this.crownAt(px, 1.0, pz) && ![...this.stream.willowSpots(), ...this.lakes.willowSpots()].some(w => Math.hypot(w.x - px, w.z - pz) < w.r + 0.5)) return [px, pz];
      }
    }
    return [x, z];
  }

  /** The day of the year the seasons are drawn for (the wildlife wears its winter coat and its antlers by it). */
  private _seasonDoy = 180;
  /** Per frame: seasons (eased toward the calendar / pinned season) then terrain uniforms. */
  tick(dt: number, doy: number, totalDays: number, mode: SeasonMode, overlay?: ClimateOverlay, waterLock = 0): void {
    this._seasonDoy = doy;
    this._poolTunnelLights();
    // underground (walking in a bunker, a QA pose inside a room): no daylight, only the lamps
    const cam = this._ws.camera.position;
    const below = cam.y < this.groundAt(cam.x, cam.z) - 0.12;
    this._ws.outdoorLight += ((below ? 0.04 : 1) - this._ws.outdoorLight) * Math.min(1, dt * 6);
    const p = this.seasons.update({ locationId: this.climate, doy, totalDays, mode, dt, overlay });
    writeSeasonUniforms(p, climateFor(this.climate));
    writeWaterLock(waterLock);
    this.terrain.update();
    this.ridges.update((this._ws.scene.fog as THREE.FogExp2 | null)?.density ?? 0, this._ws.weatherDark?.() ?? 0);
    this._clock += dt;
    ForestRenderer.setWindTime(this._clock);
    ForestRenderer.setGust(this.air.wind);
    this.cover.setWind(this.air.wind);
    if (this._coverGround !== this.terrain.version) { this._coverGround = this.terrain.version; this.cover.invalidate(); if (this._links && this._linkGame) this._syncLinks(this._linkGame); }   // (the ground was re-graded: the cards, litter and stones planned on it are planned again)
    this.cover.update(dt, this._ws.camera);
    this._syncWaterPiles();
    updateWaterGlobals(this._ws.scene, this._clock);
    // Wood smoke: the stove is lit when it's cold, and for cooking morning and evening
    const a = this.air, h = a.hour;
    const cooking = (h > 5.5 && h < 8.5) || (h > 17 && h < 21) ? 0.55 : 0;
    const heating = Math.min(1, p.cold * 1.2 + p.snow * 0.5 + (seasonState.visual === 'summer' ? 0 : 0.25));
    const fire = Math.max(cooking, heating * (h > 23 || h < 5 ? 0.5 : 1));
    const wx = 0.08 + a.wind * 0.45, wz = 0.03 + a.wind * 0.12;   // prevailing westerlies off the range
    this._updateLights(dt);
    this._updateBuildingLod(dt);
    this._updateBuildingBatch(dt);
    this.walls.update(this._ws.camera.position, this._quality ?? 'medium', this.groundAt, dt);
    if (this.walls.version !== this._wallVer) { this._wallVer = this.walls.version; this.paths.invalidate(); }
    for (const { smoke, finished } of this._built.values()) smoke?.update(this._clock, finished ? fire : 0, wx, wz, a.daylight * a.dim, a.viewportH);
    if (seasonState.plants !== this._plantSeason) {
      this._plantSeason = seasonState.plants;
      this.stream.setSeason(this._plantSeason);
      this.lakes.setSeason(this._plantSeason);
      this.pond.setSeason(this._plantSeason);
    }
  }

  dispose(): void {
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('webglcontextrestored', this._onCtxRestored, true);
    this._ws.scene.remove(this._batch.group); this._batch.dispose(); if (this._warmT) { window.clearTimeout(this._warmT); this._warmT = 0; }
    if (this._springBox) disposeSpringBox(this._springBox);
    this.terrain.dispose();
    this.ridges.dispose();
    for (const { group, smoke } of this._built.values()) {
      this._ws.scene.remove(group);
      if (smoke) { this._ws.scene.remove(smoke.points); smoke.dispose(); }
      group.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    }
    this._built.clear();
    this.truck.dispose();
    this.roadLife.dispose(); this._sideLife?.dispose();
    setRoadSightProbe(null);
    this.plow.dispose();
    this._ws.scene.remove(this._roads);
    this._roads.traverse(o => (o as THREE.Mesh).geometry?.dispose());
    this.forest.dispose();
    this.rocks.dispose();
    this.cliffs.dispose();
    this.cover.dispose();
    this.farTrees.dispose();
    this._props?.dispose();
    this.stream.dispose();
    this.family.dispose();
    this.bunkerFolk.dispose();
    this.dogs.dispose();
    this.cats.dispose();
    this.fleet.dispose();
    this.dust.dispose();
    this.wildlife.dispose();
    this.livestock.dispose();
    this.guardPosts.dispose();
    this._yard.dispose();
    this.atmos.dispose();
    this.paths.dispose();
    this.lived.dispose();
    this.lakes.dispose();
    this.pond.dispose();
    this._ws.scene.remove(this._root);
    this._root.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose?.();
    });
  }
}

/** Is (x, z) inside this building's footprint (plus r)? */
function footprintHas(b: Built, x: number, z: number, r: number): boolean {
  const f = b.fpBody;
  return x > f.x0 - r && x < f.x1 + r && z > f.z0 - r && z < f.z1 + r;
}

/** A human-scale reference figure (QA scale check and the person at the creek): an adult from the figure kit, standing, at the near level of detail. */
/** The adult figure's height, authored (figure units). */
const ADULT_FIG_H = 0.549;
export function scaleFigure(x: number, z: number, y = 0): THREE.Group {
  const g = new THREE.Group();
  const layer = new FigureLayer(new THREE.Scene(), 1, 'scale_figure', { lod: 'near' });
  layer.setWear(0, wearForRole(seedOf('scale-figure'), 'adult', { season: 'fall', climate: 'mild', age: 34 }));
  layer.setPose(0, { x: 0, y: 0, z: 0, rot: 0, scale: PERSON_H / (ADULT_FIG_H * FIG_SCALE), pose: FIG_POSE.STAND, phase: 0, amp: 0 });
  layer.setTime(2.2);
  layer.commit(1, true);
  g.add(layer.meshes.near, layer.meshes.mid, layer.meshes.far, layer.blobs);
  g.position.set(x, y, z);
  g.userData.type = 'scale_figure';
  return g;
}

const LIME = new THREE.MeshBasicMaterial({ color: 0xece8d8, transparent: true, opacity: 0.85, depthWrite: false });
/** The staked footprint: lines (vertex alpha 0.9) and a faint filled pad (alpha 0.26) in ONE mesh, so a staked piece still costs one draw call and reads from the air. */
const LIME_FILL = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false });
/** Lime lines around a footprint (local coordinates), about 25 cm wide, just above the ground. */
function planMark(def: KitPieceDef, ground?: (lx: number, lz: number) => number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'planMark';
  if (def.level === 'cover') {
    // a dome's footprint is a circle, laid on the hill in short strips (the square it is inscribed in is not marked)
    const R = def.cellsX * CELL / 2 - 0.03, n = Math.max(32, Math.round(R * 18)), len = 2 * Math.PI * R / n;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) * 2 * Math.PI / n, x = R * Math.sin(a), z = R * Math.cos(a);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.04, len * 1.04).rotateX(-Math.PI / 2), LIME);
      m.position.set(x, (ground?.(x, z) ?? 0) + 0.02, z);
      m.rotation.y = a;
      m.renderOrder = 1;
      g.add(m);
    }
    return g;
  }
  // the four sides as ribbons laid on the ground (a vertex every half unit at the ground's height there, in the group's own frame): on a slope a flat
  // strip would hang in the air on one side and sink into the hill on the other
  const hx = def.cellsX * CELL / 2, hz = def.cellsZ * CELL / 2, w = 0.04, lift = 0.012, gr = ground ?? (() => 0);
  const pos: number[] = [], idx: number[] = [], col: number[] = [];
  const LINE = [0.93, 0.91, 0.84, 0.9], FILL = [0.78, 0.9, 0.55, 0.26];
  // the filled pad first (a coarse grid at the ground's height, half a unit apart), then the lines over it
  {
    const nx = Math.max(1, Math.ceil(2 * hx / 0.5)), nz = Math.max(1, Math.ceil(2 * hz / 0.5));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = -hx + 2 * hx * i / nx, z = -hz + 2 * hz * j / nz;
      pos.push(x, gr(x, z) + lift * 0.6, z); col.push(...FILL);
      if (i > 0 && j > 0) { const a = j * (nx + 1) + i; idx.push(a - nx - 2, a - 1, a - nx - 1, a - nx - 1, a - 1, a); }
    }
  }
  const side = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 0.5)), nx = -(z1 - z0) / len * w / 2, nz = (x1 - x0) / len * w / 2;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, base = pos.length / 3;
      pos.push(x - nx, gr(x - nx, z - nz) + lift, z - nz, x + nx, gr(x + nx, z + nz) + lift, z + nz); col.push(...LINE, ...LINE);
      if (i > 0) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
    }
  };
  side(-hx - w / 2, -hz, hx + w / 2, -hz); side(hx + w / 2, hz, -hx - w / 2, hz); side(-hx, hz - w / 2, -hx, -hz + w / 2); side(hx, -hz + w / 2, hx, hz - w / 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, LIME_FILL);
  m.renderOrder = 1;
  g.add(m);
  return g;
}

