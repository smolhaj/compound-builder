/** Every box the cutscene's camera keeps out of, for a world as it stands: the game's buildings and walls, the trees, and everything solid the scene draws round the house. */
import type * as THREE from 'three';
import type { GameState } from '../../sim/state';
import type { HomesteadWorld } from '../HomesteadWorld';
import { DRIVE_W } from '../region/access';
import { ranchGateBoxes } from './nearLine';
import { YARD, YARD_CORDS, YARD_LIGHT_H } from '../props/yardGeometry';
import { carBoxes, coverBoxes, livedPostBoxes, obstaclesOf, treeBoxes, yardCordBoxes, yardPoleBoxes, type Box } from './cameraObstacles';
import { sceneSolids } from './sceneSolids';

/** Objects of the scene that are no prop: the ground and its layers, the sky, water, plants (they have boxes of their own), the battle's own cast, and whatever walks or drives. */
export const NOT_PROPS = /^(terrain|distant_|stream|regional_|farm_pond|water|ground_cover|building_batch|family$|bunker-folk$|paths|path_|felt_(flood|decals|farm_glow|plume)|snow_drifts|contact_shadows|night_beacons|cliff_walls|battle|road_life|stock_|dome_(air|links|plant)|dome-portals|structure-damage|vehicle_port|gate_leaves|planMark|floodpool|.*:(near|mid|far|blobs)$|.*_shadow$)/;
/** How far from the house the scene is read: the yard, the ring and the gate. */
export const SOLID_REACH = 45;

/** Is this branch of the scene left out of the solids? (`own`: what the game's own boxes cover.) People are drawn as a set of meshes with a `:blobs` one beside them. */
export function notSolid(world: HomesteadWorld, scene: THREE.Object3D): (o: THREE.Object3D) => boolean {
  const own = world.solidsKnown(), folk = new Set(scene.children.filter(c => c.name.endsWith(':blobs')).map(c => c.name.slice(0, -6)));
  return o => own.has(o) || NOT_PROPS.test(o.name) || (folk.has(o.name) && o.name !== '');
}

export function cutObstaclesOf(world: HomesteadWorld, scene: THREE.Object3D, g: GameState, home: { x: number; z: number }, noCover = false): Box[] {
  return [
    ...obstaclesOf(g), ...treeBoxes(world.treeSpecs, home, 70), ...yardCordBoxes(world.camp, YARD_CORDS), ...yardPoleBoxes(world.camp, YARD.poles, YARD_LIGHT_H),
    ...livedPostBoxes(world.lived.plan.props), ...carBoxes(world.parkedCars()), ...ranchGateBoxes(g, DRIVE_W), ...world.roadBridgeBoxes(),
    ...yardPoleBoxes(world.camp, [{ x: YARD.line.x0, z: YARD.line.z }, { x: YARD.line.x1, z: YARD.line.z }], YARD.line.h + 0.02),
    ...sceneSolids(scene.children, { ground: world.roadTopAt, around: { x: home.x, z: home.z, r: SOLID_REACH }, skip: notSolid(world, scene) }),
    ...(noCover ? [] : coverBoxes(world.lowCover, home, 70)),
  ];
}
