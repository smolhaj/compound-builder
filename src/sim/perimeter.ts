/**
 * Perimeter: fences, hedges, walls, berms and ditches drawn as lines and
 * built by the family (docs/DECISIONS.md; user's list: barbed wire, thorn
 * hedges, shipping-container walls, moats). Each kind is costed per world
 * unit of length (≈ 6 m): person-hours and materials, all taken when work
 * on the run starts. Thorn hedges are planted, then grow for years before
 * they stop anything. Pure (tested).
 *
 * What a run does is described by `blocks` (how well it stops people,
 * animals and vehicles, 0–1) and `sight` (how much view it cuts, 0–1) at
 * `height` — the threat and sightline systems read these.
 */
import { hasAll, shortfall, waitingFor, type MaterialId, type Stock } from './materials';
import { log } from './economy';
import { chronicleUpkeep } from './lineage';
import { payUpkeep, wearTools, workSpeed } from './tools';
import { handFactor } from './hands';
import type { GameState } from './state';
import { openDoorways } from './compounds';
import { COUNTY, PERMIT_FEE, countyWorks } from './paperwork';
import { topBonus } from './wallTops';
import { pluralize } from './words';
import { cuYdText, lengthText } from './units';

export type PerimeterKind = 'split_rail' | 'barbed_wire' | 'woven_wire' | 'thorn_hedge' | 'log_palisade' | 'container_wall' | 'earth_berm' | 'ditch' | 'creek_bars' | 'chain_link' | 'wrought_iron' | 'iron_barbed' | 'steel_wall' | 'electric_steel' | 'water_pipe' | 'power_cable' | 'escape_tunnel' | 'covered_walkway' | 'underground_passage' | 'concrete_wall' | 'wall_walk' | 'stone_wall' | 'container_stack' | 'tunnel_bridge' | 'slope_tunnel' | 'rock_tunnel' | 'bar_fence' | 'drain_channel' | 'moat' | 'covered_bridge'
  /** The shell of a dome as the raid sim sees it (sim/dome/siege.ts `withDomeShell`): never drawn as a run, never in the Build menu, never saved. */
  | 'shell_earthen' | 'shell_geodesic' | 'shell_glass' | 'shell_arcology'
  | 'link_walk_earthen' | 'link_walk_geodesic' | 'link_walk_glass' | 'link_walk_arcology';

export interface PerimeterDef {
  id: PerimeterKind;
  name: string;
  blurb: string;
  /** Per world unit of length (≈ 6 m). */
  hours: number;
  materials: Partial<Stock>;
  /** Height above the ground (world units; a ditch is negative depth). */
  height: number;
  /** How well it stops each kind of crossing, 0–1. The one place a new wall tier's stopping power lives: add a key here (and to `runStops`' callers) to extend it, e.g. per-species animal blocks. */
  blocks: { people: number; animals: number; vehicles: number };
  /** Share of the view it cuts (at full growth). */
  sight: number;
  /** Years to full growth (hedges); 0 = full strength when built. */
  growYears: number;
  /**
   * A way out that only opens from inside (the escape tunnel): nothing from
   * outside can enter by it, whatever it brings. See `canEnter`.
   */
  egressOnly?: boolean;
  /**
   * A passage that opens from both sides (the underground passage between
   * yards): it is a way in wherever a hatch of it lies outside a wall, which
   * is why each end has a lockable blast door. See `canEnter` and
   * sim/compounds.ts.
   */
  twoWay?: boolean;
  /** Drawn only in the underground view (the passage): nothing shows from outside. */
  hidden?: boolean;
  /** An enclosed steel walkway above ground between two walled yards (lights need power). */
  walkway?: boolean;
  /** A patrol walkway on top of a finished wall (sim/walkway.ts): not a wall itself, it rides on the run named by `hostId`. */
  wallTop?: boolean;
  /** A spanning tube: it crosses a gorge, ravine or creek bed on trusses (needs real low ground under it: sim/terrainFx.routeProblem). */
  span?: boolean;
  /** Vehicles drive through it (the doors at each end open to the fleet). */
  vehicleWay?: boolean;
  /** Driven through rock (sim/terrain.ts `BORE`): needs hill over it, is not drawn between its portals, and cannot be dropped. */
  bore?: boolean;
  /** A timber bridge over water (a creek or a moat): a gated way across, not a wall (sim/waterWorks.ts). */
  bridge?: boolean;
  /** A dome's shell stands in the raid sim as a closed ring with its airlocks as gates (sim/dome/siege.ts): not a plantable wall. */
  shell?: boolean;
  /** Firearms and missiles do not get through it (the arcology's panels, owner decision 4): nothing is climbed, rammed or shot through. */
  impervious?: boolean;
  /** Footing poured deep enough that a tunnel can't go under it (concrete and steel tiers); cheaper fences need a buried skirt. */
  deepFooting?: boolean;
}

export const PERIMETER: Record<PerimeterKind, PerimeterDef> = {
  split_rail: { id: 'split_rail', name: 'Split-rail fence', blurb: 'Keeps stock in and marks the line. Stops no one.', hours: 3, materials: { lumber: 0.08 }, height: 0.2, blocks: { people: 0.1, animals: 0.5, vehicles: 0.2 }, sight: 0, growYears: 0 },
  barbed_wire: { id: 'barbed_wire', name: 'Barbed-wire fence', blurb: 'Four strands on steel T-posts. Slows walkers, turns cattle.', hours: 2.5, materials: { wire: 0.08, hardware: 0.06 }, height: 0.22, blocks: { people: 0.35, animals: 0.6, vehicles: 0.25 }, sight: 0, growYears: 0 },
  woven_wire: { id: 'woven_wire', name: 'Game fence (woven wire)', blurb: '8 ft woven wire on wood posts: deer, coyotes and dogs stay out.', hours: 4, materials: { wire: 0.2, lumber: 0.2 }, height: 0.4, blocks: { people: 0.5, animals: 0.95, vehicles: 0.3 }, sight: 0.1, growYears: 0 },
  thorn_hedge: { id: 'thorn_hedge', name: 'Thorn hedge', blurb: 'Hawthorn and wild rose whips, double row. Cheap, but 4 years to become a wall you can\'t see through, and even grown it turns walkers rather than a crew that means it.', hours: 2, materials: { seedlings: 0.5 }, height: 0.42, blocks: { people: 0.6, animals: 0.75, vehicles: 0.6 }, sight: 0.85, growYears: 4 },
  log_palisade: { id: 'log_palisade', name: 'Log palisade', blurb: 'Your own logs set upright in a trench and pointed. Heavy work and nearly free, but it only turns a crowd: a crew with ladders is over it, and a rifle round goes through some of the logs. Stone, steel and concrete hold a crew that has no truck or charge.', hours: 14, materials: { logs: 3 }, height: 0.5, blocks: { people: 0.6, animals: 0.95, vehicles: 0.7 }, sight: 1, growYears: 0 },
  container_wall: { id: 'container_wall', name: 'Container wall', blurb: 'Used 40 ft shipping containers end to end (each is also storage). Fast with a rented crane; costly.', hours: 3, materials: { container: 0.5 }, height: 0.43, blocks: { people: 0.9, animals: 1, vehicles: 1 }, sight: 1, growYears: 0 },
  earth_berm: { id: 'earth_berm', name: 'Earth berm', blurb: 'A 6.5 ft bank of earth. Stops vehicles and bullets and hides what\'s behind it. Weeks of shovel work.', hours: 30, materials: {}, height: 0.3, blocks: { people: 0.35, animals: 0.2, vehicles: 0.9 }, sight: 1, growYears: 0 },
  water_pipe: { id: 'water_pipe', name: 'Water line (buried)', blurb: 'PEX pipe in a trench below the frost line (4 ft) so it never freezes. Joins wells, cisterns and towers to the houses.', hours: 5, materials: { pipe: 0.2 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0 },
  power_cable: { id: 'power_cable', name: 'Power cable (buried)', blurb: 'Direct-burial cable in conduit, 24 in down. Joins the solar, batteries and generator to the buildings.', hours: 3, materials: { cable: 0.2 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0 },
  escape_tunnel: { id: 'escape_tunnel', name: 'Escape tunnel', blurb: 'A long poured-concrete vault you walk upright in (200 ft to half a mile and more, on under the neighbors\' land if need be) from a bunker room to a hidden hatch far out in the woods, away from any fighting. A way out for the family, never a way in: a blast door barred from the bunker side, and an exit lid with no handle outside, its hinges and drop-bolts on the underside, buried under soil, leaves and fallen branches.', hours: 36, materials: { culvert: 1, excavator: 0.3 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0, egressOnly: true },
  creek_bars: { id: 'creek_bars', name: 'Creek bars (steel)', blurb: 'Vertical steel bars set in the bed and banks right across the creek, 6 in apart: water, ice-free flow, fish and driftwood pass; a person can\'t swim, wade or climb through. Without one at each place the creek crosses your line, the creek is the way in around any wall or gate.', hours: 14, materials: { rebar: 0.7, hardware: 0.1 }, height: 0.3, blocks: { people: 0.92, animals: 0.6, vehicles: 1 }, sight: 0, growYears: 0 },
  chain_link: { id: 'chain_link', name: 'Chain-link fence', blurb: '6 ft galvanized chain-link on steel posts. A real fence: climbable and cuttable, but it turns most people round. First step up from woven wire.', hours: 5, materials: { wire: 0.25, hardware: 0.2 }, height: 0.3, blocks: { people: 0.55, animals: 0.97, vehicles: 0.35 }, sight: 0.05, growYears: 0 },
  wrought_iron: { id: 'wrought_iron', name: 'Wrought-iron fence', blurb: 'Forged pickets with spear points set in a low stone footing, 6.5 ft tall. Hard to climb, impossible to cut with hand tools, and it lets you see out.', hours: 14, materials: { rebar: 0.8, hardware: 0.3, concrete: 0.4 }, height: 0.34, blocks: { people: 0.68, animals: 0.98, vehicles: 0.5 }, sight: 0.1, growYears: 0, deepFooting: true },
  iron_barbed: { id: 'iron_barbed', name: 'Wrought iron with barbed wire', blurb: 'The iron fence with three strands of barbed wire on outward-leaning arms. Going over it costs skin.', hours: 17, materials: { rebar: 0.8, hardware: 0.3, concrete: 0.4, wire: 0.12 }, height: 0.38, blocks: { people: 0.78, animals: 0.98, vehicles: 0.55 }, sight: 0.1, growYears: 0, deepFooting: true },
  steel_wall: { id: 'steel_wall', name: 'Reinforced steel wall', blurb: '9 ft steel plate panels bolted to concrete-filled posts on a poured footing, razor wire along the top. Stops vehicles and most tools; they need explosives or a lot of time.', hours: 26, materials: { rebar: 1.6, concrete: 1, roofing: 3.2, hardware: 0.6, wire: 0.1 }, height: 0.47, blocks: { people: 0.93, animals: 1, vehicles: 0.9 }, sight: 0.6, growYears: 0, deepFooting: true },
  electric_steel: { id: 'electric_steel', name: 'Electrified steel wall', blurb: 'The steel wall with an energized wire on stand-offs along the top and warning signs. Needs power (a battery bank is enough): without it, it is only a steel wall. A shock drops a man; it rarely kills, but a gate left open or a child who climbs is at risk.', hours: 32, materials: { rebar: 1.6, concrete: 1, roofing: 3.2, hardware: 0.6, wire: 0.1, cable: 0.3 }, height: 0.5, blocks: { people: 0.97, animals: 1, vehicles: 0.9 }, sight: 0.6, growYears: 0, deepFooting: true },
  concrete_wall: { id: 'concrete_wall', name: 'Poured-concrete wall', blurb: 'An 11 ft reinforced concrete wall on a deep poured footing, smooth-faced with a capped top: no handholds, no tunnel under it, and it stops a truck. The top of the chain. The county requires a permit for a wall this tall.', hours: 44, materials: { rebar: 3.4, concrete: 9, hardware: 0.3 }, height: 0.58, blocks: { people: 0.97, animals: 1, vehicles: 1 }, sight: 0.95, growYears: 0, deepFooting: true },
  covered_walkway: { id: 'covered_walkway', name: 'Covered walkway (steel)', blurb: 'An enclosed steel walkway on trusses between two walled yards: 6.5 ft wide, 8.5 ft high, glass and mesh sides, a roof, handrails and pendant lights. The family goes house to house under cover. It is a wall in its own right (steel and mesh); the lights need power, and without it the walk is dark at night.', hours: 18, materials: { rebar: 0.7, hardware: 0.25, roofing: 0.3, cable: 0.1 }, height: 0.43, blocks: { people: 0.8, animals: 1, vehicles: 0.4 }, sight: 0.15, growYears: 0, walkway: true },
  underground_passage: { id: 'underground_passage', name: 'Underground passage', blurb: 'A buried concrete passage between two yards (or from a yard to a hatch out in the woods). Nothing shows from outside. Both ways: so each end has a lockable blast hatch, and a hatch that comes up outside a wall is a way in if raiders ever find it. Can be dug under, and it floods.', hours: 28, materials: { culvert: 0.8, excavator: 0.25 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0, twoWay: true, hidden: true },
  wall_walk: { id: 'wall_walk', name: 'Wall-top walkway', blurb: 'A steel patrol deck along the top of a container, steel or concrete wall: 4 ft wide with a handrail and a kick plate, steps up at each corner and gate. Guards walk it and see over the whole line; a post on it fights like a tower post. Added in place on a finished wall; it stays on through a wall upgrade.', hours: 8, materials: { rebar: 0.5, roofing: 0.4, hardware: 0.2 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0, wallTop: true },
  stone_wall: { id: 'stone_wall', name: 'Stone-and-timber wall', blurb: 'An 11 ft wall of fieldstone laid in mortar, tapering up from a wide footing, with a timber coping and a post at every joint: the castle wall of the old stockades. Hard to climb or breach with hand tools, stops a truck, and costs stone and time instead of containers. A patrol walkway can ride on it.', hours: 38, materials: { fieldstone: 4, lumber: 0.3, concrete: 1 }, height: 0.55, blocks: { people: 0.94, animals: 1, vehicles: 0.95 }, sight: 0.9, growYears: 0, deepFooting: true },
  container_stack: { id: 'container_stack', name: 'Stacked containers', blurb: 'Containers two high, end to end: a 16 ft wall that no ladder from the yard reaches, and each box is still storage. It takes twice the boxes of a single row and a crane that can lift to the second tier. Take the colors you like; black reads as one dark wall.', hours: 6, materials: { container: 1 }, height: 0.86, blocks: { people: 0.95, animals: 1, vehicles: 1 }, sight: 1, growYears: 0 },
  tunnel_bridge: { id: 'tunnel_bridge', name: 'Tunnel-bridge (enclosed steel)', blurb: 'A rust-red steel tube on trusses across a gorge, ravine or creek bed, joining the outer road or motor court to the compound, with a steel door at each end. Vehicles drive through; on foot or by truck it is the one way over the gap. A crew has to come by it (door by door) or ford and climb the gorge, and you can drop it. Needs real low ground to span: 10 ft or more under the deck, no longer than 660 ft. The county wants a permit.', hours: 30, materials: { rebar: 2.4, roofing: 4, hardware: 0.6, concrete: 1.2, cable: 0.1 }, height: 0.55, blocks: { people: 0.9, animals: 1, vehicles: 0.9 }, sight: 0.9, growYears: 0, walkway: true, span: true, vehicleWay: true },
  slope_tunnel: { id: 'slope_tunnel', name: 'Slope tunnel (enclosed steel)', blurb: 'The same rust-red tube laid down a hillside, following the ground, with a steel door at each end: the secured way from the compound down to a lower yard or road on a slope of 20% or more. Vehicles drive through.', hours: 22, materials: { rebar: 1.4, roofing: 2.6, hardware: 0.4, concrete: 0.8 }, height: 0.5, blocks: { people: 0.9, animals: 1, vehicles: 0.85 }, sight: 0.85, growYears: 0, walkway: true, vehicleWay: true },
  rock_tunnel: { id: 'rock_tunnel', name: 'Rock tunnel (bored)', blurb: 'A vehicle tunnel driven through a rock face or spur: a lined concrete arch 14 ft wide and 16 ft under the crown, a stone portal at each end with wing walls, a steel blast door in each portal. The deck runs at one even grade (15% at most) from the court at the foot of the face to the compound above it, so it is long (up to 790 ft): the rock does the walls\' work, and only the two doors are a way in. It is no wall on the surface: the rock is its wall, and a crew must come by it, door by door, or climb the face; it cannot be dropped, only held. Needs real hill over it (6.5 ft over the crown everywhere, 20 ft somewhere); the ends may lie in an earth-sheltered cutting up to 80 ft long. The county wants a permit.', hours: 90, materials: { rebar: 3, concrete: 24, hardware: 0.3, cable: 0.1, excavator: 1.2 }, height: 0, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0, walkway: true, vehicleWay: true, bore: true, deepFooting: true },
  bar_fence: { id: 'bar_fence', name: 'Black bar fence', blurb: 'Plain black steel bars, 8 ft tall, welded to top and bottom rails and set in a low concrete curb, with no spear points to catch a coat: the fence of an embassy or a good estate. You can see through it, but it is hard to climb and cannot be cut with hand tools. Used for the motor court in front of the gate.', hours: 13, materials: { rebar: 0.95, hardware: 0.22, concrete: 0.3 }, height: 0.4, blocks: { people: 0.7, animals: 0.98, vehicles: 0.5 }, sight: 0.04, growYears: 0, deepFooting: true },
  drain_channel: { id: 'drain_channel', name: 'Drainage channel', blurb: 'A 3.5 ft stone-lined swale with a perforated pipe under a gravel bed and a grating at each end, laid along the contour above a building cut into a slope, or along the foot of a wall on the downhill side. It takes the runoff of the cut away before it turns the pad to mud in the thaw and in storms. A truck crosses it at a culvert; it stops no one.', hours: 6, materials: { pipe: 0.25, concrete: 0.12 }, height: -0.05, blocks: { people: 0, animals: 0, vehicles: 0.2 }, sight: 0, growYears: 0 },
  moat: { id: 'moat', name: 'Moat (water ditch)', blurb: 'A dug ditch 10 ft deep and 20 ft wide, filled from the creek or a pond through a channel. No truck crosses; a man wades or swims it in the cold, under fire.', hours: 56, materials: { fieldstone: 0.15 }, height: -0.4, blocks: { people: 0.45, animals: 0.85, vehicles: 1 }, sight: 0, growYears: 0 },
  covered_bridge: { id: 'covered_bridge', name: 'Covered bridge (timber)', blurb: 'A roofed timber truss bridge over a creek or your moat, with a plank gate at each end: the one way across. Wood burns and gives way to a ram sooner than steel, but it is cheap, and a crew has to come single file.', hours: 24, materials: { lumber: 2.4, roofing: 1.2, hardware: 0.5 }, height: 0.4, blocks: { people: 0, animals: 0, vehicles: 0 }, sight: 0, growYears: 0, bridge: true },
  ditch: { id: 'ditch', name: 'Ditch / dry moat', blurb: 'A 6.5 ft deep, 10 ft wide ditch. No vehicle crosses; the spoil can build a berm.', hours: 40, materials: {}, height: -0.33, blocks: { people: 0.45, animals: 0.3, vehicles: 1 }, sight: 0, growYears: 0 },
  // the shells of the domes (sim/dome/): the raid sim lays a ring of one of these where a dome stands, with the airlocks as its gates. Hours and materials are nominal (never planted).
  shell_earthen: { id: 'shell_earthen', name: 'Earthen dome shell', blurb: 'Plastered earthbag courses on a stem wall.', hours: 0, materials: {}, height: 0.5, blocks: { people: 0.95, animals: 1, vehicles: 1 }, sight: 0.9, growYears: 0, shell: true },
  shell_geodesic: { id: 'shell_geodesic', name: 'Geodesic dome shell', blurb: 'Twin-wall polycarbonate in an aluminum frame.', hours: 0, materials: {}, height: 1.4, blocks: { people: 0.7, animals: 1, vehicles: 0.8 }, sight: 0.1, growYears: 0, shell: true },
  shell_glass: { id: 'shell_glass', name: 'Glass dome shell', blurb: 'Laminated glass in a steel gridshell on a concrete ring beam.', hours: 0, materials: {}, height: 3.2, blocks: { people: 0.9, animals: 1, vehicles: 1 }, sight: 0.1, growYears: 0, shell: true },
  // the walkway of a dome link (sim/dome/links.ts): a sealed tube clad in the shell of the dome it joins (the stronger of the two), so it takes that tier's wall,
  // ram, blast and weather rating. Materials per world unit (20 ft) are the tier's shell goods for a 34 sq ft cross-section tube (a test holds them to sim/dome/cost.ts); hours are PROPOSED.
  link_walk_earthen: { id: 'link_walk_earthen', name: 'Earth-covered walkway', blurb: 'A sealed adobe corridor under a sod roof, the same shell as an earthen dome.', hours: 30, materials: { dome_earthbag: 6.8, hardware: 0.2, cable: 0.1 }, height: 0.44, blocks: { people: 0.95, animals: 1, vehicles: 1 }, sight: 0.6, growYears: 0, walkway: true },
  link_walk_geodesic: { id: 'link_walk_geodesic', name: 'Polycarbonate walkway', blurb: 'A sealed tube of twin-wall polycarbonate in a triangulated aluminum frame, the same shell as a geodesic dome.', hours: 20, materials: { dome_geodesic_kit: 0.68, hardware: 0.2, cable: 0.1 }, height: 0.44, blocks: { people: 0.7, animals: 1, vehicles: 0.8 }, sight: 0.1, growYears: 0, walkway: true },
  link_walk_glass: { id: 'link_walk_glass', name: 'Glass walkway', blurb: 'A sealed tube of laminated glass in a steel gridshell, the same shell as a glass dome.', hours: 24, materials: { dome_glass_kit: 0.68, hardware: 0.2, cable: 0.1 }, height: 0.44, blocks: { people: 0.9, animals: 1, vehicles: 1 }, sight: 0.1, growYears: 0, walkway: true },
  link_walk_arcology: { id: 'link_walk_arcology', name: 'Armored walkway', blurb: 'A sealed tube of armored polycarbonate-composite panels on a space frame, with a solid armored band: the same shell as an arcology.', hours: 44, materials: { dome_arcology_kit: 0.68, hardware: 0.2, cable: 0.1 }, height: 0.52, blocks: { people: 1, animals: 1, vehicles: 1 }, sight: 0.1, growYears: 0, walkway: true, impervious: true },
  shell_arcology: { id: 'shell_arcology', name: 'Arcology dome shell', blurb: 'Armored polycarbonate-composite panels on a space frame.', hours: 0, materials: {}, height: 9, blocks: { people: 1, animals: 1, vehicles: 1 }, sight: 0.1, growYears: 0, shell: true, impervious: true },
};

export const PERIMETER_ORDER: readonly PerimeterKind[] = ['split_rail', 'barbed_wire', 'woven_wire', 'thorn_hedge', 'log_palisade', 'container_wall', 'earth_berm', 'ditch', 'creek_bars', 'chain_link', 'wrought_iron', 'iron_barbed', 'steel_wall', 'electric_steel', 'concrete_wall', 'covered_walkway', 'stone_wall', 'container_stack', 'tunnel_bridge', 'slope_tunnel', 'rock_tunnel', 'bar_fence', 'moat', 'covered_bridge'];
/** Lines that carry utilities (drawn with the same tool, under Water & power). */
export const UTILITY_LINES: readonly PerimeterKind[] = ['water_pipe', 'power_cable', 'drain_channel'];

export type Pt = [number, number];

/** A gap left in a run for a gate (distance along the run, width). */
export interface Gate {
  at: number;
  w: number;
  /** The gap is filled by a gatehouse garage (sim/garage.ts): no gate leaves are drawn, and the garage holds the line here. */
  garage?: boolean;
  /** A sally port: a small side door in a ring wall (sim/rings.ts SALLY): a weak spot a crew funnels to, and a way for the defenders to counterattack. */
  sally?: boolean;
  /** A gap knocked through the wall for the cutscene (game/battle/liveBreach.ts): drawn as bare open ground, never saved. */
  breach?: boolean;
}

/** How a container wall looks (cosmetic: the same wall, price and strength). `mixed` is the old four-color cycle. */
export type ContainerLook = 'black' | 'rust' | 'red' | 'blue' | 'green' | 'tan' | 'mixed';
export const CONTAINER_LOOKS: ReadonlyArray<{ id: ContainerLook; name: string }> = [
  { id: 'black', name: 'Black' }, { id: 'rust', name: 'Rust' }, { id: 'red', name: 'Red' }, { id: 'blue', name: 'Blue' }, { id: 'green', name: 'Green' }, { id: 'tan', name: 'Tan' }, { id: 'mixed', name: 'Mixed' },
];
export const CONTAINER_KINDS: readonly PerimeterKind[] = ['container_wall', 'container_stack'];
export const isContainerKind = (k: PerimeterKind): boolean => CONTAINER_KINDS.includes(k);

export interface PerimeterRun {
  id: string;
  kind: PerimeterKind;
  /** A container wall's paint (optional: older runs are `mixed`). */
  look?: ContainerLook;
  pts: Pt[];
  gates: Gate[];
  /** Person-hours done of `hours`. */
  done: number;
  hours: number;
  /** Materials taken from the stockpile (work can start). */
  supplied: boolean;
  /** A county permit (tall walls): the review ends at this game time. */
  permitAt?: number;
  /** Game time it was finished (planted, for hedges), or null. */
  finishedAt: number | null;
  /** A buried skirt (steel and concrete down to 4 m) is finished at this game time (`addSkirt`). */
  skirtAt?: number;
  /** Underground passage: its hatches are unlocked (a way in if one is outside the walls). Default locked. */
  unlocked?: boolean;
  /** Underground passage: raiders (or a dig) found it; its hatches are far easier to find. */
  revealed?: boolean;
  /** An upgrade of this finished run: the old tier keeps working until this one is done, then goes (its materials half back). */
  replaces?: string;
  /** The kind being replaced (an upgrade is drawn beside it: a container wall is wide, so the new wall stands further off). */
  replacesKind?: PerimeterKind;
  /** A tunnel-bridge that was dropped (collapsed on purpose or by a blast): it is a plan again until rebuilt. */
  dropped?: boolean;
  /** A tunnel brought down at its portal (a sapper's charge, `collapseCorridor`): still standing, choked with rubble until a contractor clears it (`clearsAt`, game time). */
  collapsed?: { at: number; rubbleM3: number; clearsAt: number | null };
  /** A wall-top walkway: the wall run it stands on (follows the wall through an upgrade; sim/walkway.ts). */
  hostId?: string;
  /** Razor wire coiled along the top (`addRazor`, sim/razor.ts): a little harder to get over. */
  razor?: boolean;
  /** An electric fence on outriggers along the top (`addElectric`, sim/wallTops.ts): live while there is power; never with razor. */
  electric?: boolean;
  /** …with a sealed battery that keeps it live for a few days of mains outage. */
  backup?: boolean;
  /** Game time the mains went out (set by the daily tick while it is out; drives the backup battery). */
  darkSince?: number;
  /** Home-installed with no certificate (nobody to certify it): the inspector may fine it. */
  noCert?: boolean;
  /** Brush grown up against the wall, 0–1 (sim/wallTops.ts): hides climbers, shades cameras, shorts the fence. */
  brush?: number;
  /** The county ordered the razor coils down once (peacetime zoning). */
  razorOrdered?: boolean;
}

/**
 * How well a run keeps bears, cougars, wolves and coyotes out (0–1; sim/wildlife.ts reads it through
 * `enclosure(s, t, 'predators')`). Solid stuff stops them: palisade, container, chain link, wrought iron,
 * steel; wire that stops a deer (game fence) does not stop a bear, and split rail and barbed wire are only a
 * line to step through. `animals` above is what a run does to hooved game (≥ 0.9 keeps deer out).
 */
export const PREDATOR_BLOCK: Record<PerimeterKind, number> = {
  split_rail: 0.02, barbed_wire: 0.1, woven_wire: 0.35, thorn_hedge: 0.75, log_palisade: 0.97, container_wall: 1, earth_berm: 0.2, ditch: 0.2,
  creek_bars: 0.95, chain_link: 0.9, wrought_iron: 0.97, iron_barbed: 0.98, steel_wall: 1, electric_steel: 1, water_pipe: 0, power_cable: 0, escape_tunnel: 0, covered_walkway: 1, underground_passage: 0, concrete_wall: 1, wall_walk: 0, stone_wall: 1, container_stack: 1, tunnel_bridge: 1, slope_tunnel: 1, rock_tunnel: 1, bar_fence: 0.97, drain_channel: 0, moat: 0.5, covered_bridge: 0, shell_earthen: 1, shell_geodesic: 1, shell_glass: 1, shell_arcology: 1, link_walk_earthen: 1, link_walk_geodesic: 1, link_walk_glass: 1, link_walk_arcology: 1,
};

/** The next tier up, where there is one (upgraded in place: sim `upgradeRun`). */
export const UPGRADE_NEXT: Partial<Record<PerimeterKind, PerimeterKind>> = {
  split_rail: 'barbed_wire', barbed_wire: 'woven_wire', woven_wire: 'chain_link', chain_link: 'wrought_iron',
  bar_fence: 'steel_wall', wrought_iron: 'iron_barbed', iron_barbed: 'steel_wall', steel_wall: 'electric_steel', electric_steel: 'concrete_wall',
  // shipping containers join the chain: the containers go (their steel is worth something) and a steel wall takes their place
  container_wall: 'steel_wall',
  // the log palisade's next step is a stone wall (the stockade becomes a castle wall)
  log_palisade: 'stone_wall',
};
/**
 * What a wall stands on so it is closed to the ground (no gap to crawl or
 * walk under, on a slope or in a dip): every people-stopping fence and wall
 * tier has one, drawn following the terrain (perimeterGeometry). Palisade
 * logs are set in a trench, a hedge is rooted, a berm and a ditch are the
 * ground itself, and creek bars are set in the bed.
 */
export type Footing = 'plinth' | 'curb' | 'mound' | 'trench';
export function footingOf(kind: PerimeterKind): Footing | null {
  const d = PERIMETER[kind];
  if (d.walkway || d.twoWay || d.egressOnly || d.height <= 0 || d.blocks.people <= 0) return null;
  switch (kind) {
    case 'container_wall': case 'container_stack': case 'concrete_wall': case 'stone_wall': return 'plinth';
    case 'log_palisade': return 'trench';
    case 'thorn_hedge': case 'earth_berm': case 'creek_bars': return null;
    case 'split_rail': case 'barbed_wire': return 'mound';
    default: return 'curb';
  }
}
/** Share of the old tier's materials that comes back when its upgrade is finished. */
export const SALVAGE = 0.5;

/** A run that goes under the ground (the escape tunnel, the underground passage, a rock bore): not a wall on the surface, so it stops no walk, blocks no view and clears no trees along its line (only its portals and hatches show). */
export const underground = (kind: PerimeterKind): boolean => kind === 'escape_tunnel' || kind === 'underground_passage' || !!PERIMETER[kind].bore;

/** Is there power for an energized wire or a walkway's lights? (a lit building, or the grid while it works) */
export const fenceLive = (s: GameState): boolean => s.utilities.lit.length > 0 || (s.utilities.grid && s.disaster.tracks.grid > 0.5);

/** How well a run stops people right now: an electrified wall with no power is just a steel wall. */
export function peopleBlock(s: GameState, r: Pick<PerimeterRun, 'kind'>): number {
  if (r.kind === 'electric_steel' && !fenceLive(s)) return PERIMETER.steel_wall.blocks.people;
  const base = PERIMETER[r.kind].blocks.people;
  if ((r as PerimeterRun).electric) return base + topBonus(s, r as PerimeterRun, base);
  return (r as { razor?: boolean }).razor && base >= RAZOR.MIN_BLOCK ? Math.min(RAZOR.CAP, base + RAZOR.PEOPLE) : base;
}

/**
 * How much punishment a wall takes before a crew is through (hit points, a rough relative scale: a split-rail fence is 10, poured concrete 250).
 * `blocks.people` says whether a stretch turns a person around at all; this says how long it holds against a crew that means it (ladders, bolt
 * cutters, a pry bar, a vehicle). Balance pass "wall quality matters": a log palisade used to score within noise of a concrete wall because both
 * "stop" 85-97 % of people and the ring saturated; now the posture's barrier, the climb rate in the battle sim and the give-up time all read this.
 */
export const WALL_HP: Partial<Record<PerimeterKind, number>> = {
  split_rail: 10, barbed_wire: 25, woven_wire: 40, thorn_hedge: 45, chain_link: 55, earth_berm: 60, log_palisade: 70, creek_bars: 85,
  bar_fence: 90, wrought_iron: 90, covered_walkway: 90, iron_barbed: 105, container_wall: 140, container_stack: 190, stone_wall: 200,
  steel_wall: 210, electric_steel: 220, concrete_wall: 250,
  // a dome's shell: twin-wall polycarbonate is cut with snips, laminated glass takes a crew with axes and a long while, the arcology's panels are not a wall a crew can work
  shell_earthen: 190, shell_geodesic: 175, shell_glass: 190, shell_arcology: 1000,
  // a dome link's walkway wears its tier's shell (the same hit points)
  link_walk_earthen: 190, link_walk_geodesic: 175, link_walk_glass: 190, link_walk_arcology: 1000,
};
/** The toughest wall in the table (concrete): the top of the scale. */
export const WALL_HP_TOP = 250;
/** Hit points of a wall kind (an unknown one counts as the weakest). */
export const wallHp = (kind: PerimeterKind): number => WALL_HP[kind] ?? WALL_HP.split_rail!;
/**
 * 0-1 how good a run of this kind is as a barrier against a determined crew: its hit points on the scale of the top wall. A wall that grows
 * (a hedge) has only the grown share of it. The posture's wall strength is the people-block times this, so the tiers spread from about 5 % (split rail)
 * to 97 % (concrete) and a free palisade no longer reads as a $2,800 a unit wall.
 */
export const wallToughness = (kind: PerimeterKind, growth = 1): number => Math.min(1, wallHp(kind) / WALL_HP_TOP) * growth;
/** The share of the people-block that counts toward the ring's wall strength: a floor (any wall slows a walker) rising to the full block at the top tier. */
export const holdScale = (kind: PerimeterKind): number => 0.3 + 0.7 * wallToughness(kind);
/** Walls a crew cannot get over with ladders and hand tools in the time it will stay: they need a truck or a charge (breachMeans.ts) or they give up. */
export const needsMeans = (kind: PerimeterKind): boolean => wallHp(kind) >= 190;
/**
 * Multiplier on how fast a crew at the line gets over a wall kind (1 = the old flat rate; the sim's climb chance per second is 0.02 per raider at the line
 * times this). Tougher walls hold much longer; a wall that needs means is almost never climbed. `growth` is a hedge's grown share.
 */
/** How fast a crew with ladders and hand tools gets through a dome's shell (PROPOSED, docs/design/dome_raids.md): the older hit-point rule let a 16-man crew cut laminated glass in a minute. */
export const SHELL_CLIMB_K: Partial<Record<PerimeterKind, number>> = { shell_earthen: 0.5, shell_geodesic: 0.25, shell_glass: 0.05, link_walk_earthen: 0.5, link_walk_geodesic: 0.25, link_walk_glass: 0.05 };
export const climbRateK = (kind: PerimeterKind, growth = 1): number => (SHELL_CLIMB_K[kind] !== undefined && !PERIMETER[kind].impervious ? SHELL_CLIMB_K[kind]! : PERIMETER[kind].impervious ? 0 : needsMeans(kind) ? 0.12 : Math.max(0.35, Math.min(1.6, 60 / Math.max(10, wallHp(kind) * Math.max(0.2, growth)))));
/** Extra seconds a crew spends at a wall before the first can be across (ladders, cutters): longer for a tougher wall. */
export const climbHoldS = (kind: PerimeterKind, growth = 1): number => Math.min(8, wallHp(kind) * growth / 30);

/**
 * Razor wire along the top of a wall or fence (docs/DECISIONS.md, "Motor court, bar fence and razor wire"): concertina coils on brackets. Priced per
 * 6 m in the table (`wire` and `hardware`; the family hangs it in `HOURS` hours a run from the stockpile), it adds `PEOPLE` to what the run stops
 * (to `CAP`), only on a run that already stops people (`MIN_BLOCK`). Walls that carry their own wire (steel, electrified) take none.
 */
export const RAZOR = {
  PEOPLE: 0.06, CAP: 0.99, MIN_BLOCK: 0.5,
  /** Per 6 m of run. */
  MATERIALS: { wire: 0.14, hardware: 0.05 } as Partial<Record<MaterialId, number>>,
  HOURS: 1.6,
  HOSTS: ['chain_link', 'wrought_iron', 'bar_fence', 'container_wall', 'container_stack', 'stone_wall', 'concrete_wall', 'log_palisade'] as readonly PerimeterKind[],
} as const;

export function runLength(pts: readonly Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

/** Length that is built wall (gates excluded). */
export function wallLength(run: Pick<PerimeterRun, 'pts' | 'gates'>): number {
  return Math.max(0, runLength(run.pts) - run.gates.reduce((a, g) => a + g.w, 0));
}

/** Materials for a run (whole units, rounded up per material). */
export function runBill(kind: PerimeterKind, len: number): Partial<Stock> {
  const out: Partial<Stock> = {};
  for (const [k, v] of Object.entries(PERIMETER[kind].materials) as Array<[MaterialId, number]>) out[k] = Math.max(1, Math.ceil(v * len - 1e-9));
  // the passage: a lockable blast hatch at each end
  if (kind === 'underground_passage') Object.assign(out, { passage_hatch: 2, concrete: 3 });
  // the steel door at each end of a tunnel-bridge or slope tunnel
  if (kind === 'tunnel_bridge' || kind === 'slope_tunnel') out.blast_door = 2;
  // a bore: the steel door in each portal, and the stone of the two portals and their wing walls (flat, whatever the length)
  if (kind === 'rock_tunnel') Object.assign(out, { blast_door: 2, fieldstone: 12 });
  // the tunnel's two locks: a blast door at the bunker end, the egress hatch at the far end
  if (kind === 'escape_tunnel') Object.assign(out, { blast_door: 1, egress_hatch: 1, concrete: 4 });
  return out;
}

/**
 * Can someone come in by this run from `side`? Fences and walls are not
 * ways in at all (they are barriers: see runStops); the escape tunnel is a
 * way in only from inside the compound, and never from outside: no
 * breaching, no tools, no numbers change that.
 */
export function canEnter(r: Pick<PerimeterRun, 'kind'>, side: 'inside' | 'outside'): boolean {
  const d = PERIMETER[r.kind];
  if (d.twoWay) return true;   // the underground passage: the hatches are the guarded weak points (sim/compounds.ts)
  if (!d.egressOnly) return false;
  return side === 'inside';
}

// ── buried skirt: steel and concrete sunk below the wall so a tunnel can't go under it ──
export const SKIRT_DAYS = 6;
/** Per world unit of wall (≈ 6 m). */
export const SKIRT_PER_UNIT: Partial<Stock> = { rebar: 0.5, concrete: 0.7 };
export function skirtBill(len: number): Partial<Stock> {
  const out: Partial<Stock> = {};
  for (const [k, v] of Object.entries(SKIRT_PER_UNIT) as Array<[MaterialId, number]>) out[k] = Math.max(1, Math.ceil(v * len - 1e-9));
  return out;
}
/** Does this run have a skirt (or a deep footing built in) by time `t`? */
export function hasSkirt(r: Pick<PerimeterRun, 'kind' | 'skirtAt' | 'finishedAt'>, t: number): boolean {
  if (r.finishedAt === null) return false;
  if (PERIMETER[r.kind].deepFooting) return true;
  return r.skirtAt !== undefined && t >= r.skirtAt;
}
/** Why a run can't take a skirt (null = it can). */
export function skirtProblem(s: GameState, r: PerimeterRun): string | null {
  const d = PERIMETER[r.kind];
  if (r.finishedAt === null) return 'not finished yet';
  if (d.blocks.people <= 0 || d.height <= 0 || d.walkway) return 'a skirt goes under a fence or wall';
  if (d.deepFooting) return 'its footing already goes deep';
  if (r.skirtAt !== undefined) return 'already has one';
  if (!hasAll(s.stock, skirtBill(wallLength(r)))) return waitingFor(shortfall(s.stock, skirtBill(wallLength(r))));
  return null;
}
/** Add a buried skirt to a finished run: the materials go now, the crew has it in the ground in a few days. */
export function addSkirt(s: GameState, id: string): string | null {
  const r = s.perimeter.find(x => x.id === id);
  if (!r) return 'no such run';
  const why = skirtProblem(s, r);
  if (why) return why;
  for (const [k, n] of Object.entries(skirtBill(wallLength(r))) as Array<[MaterialId, number]>) s.stock[k] -= n;
  r.skirtAt = s.clock.t + SKIRT_DAYS;
  log(s, `Burying a steel-and-concrete skirt under the ${PERIMETER[r.kind].name.toLowerCase()} (${lengthText(wallLength(r) * 6)}). Done in ${pluralize(SKIRT_DAYS, 'day')}.`);
  return null;
}

export function runHours(kind: PerimeterKind, len: number): number {
  return PERIMETER[kind].hours * len;
}

/** Earth in a berm and dug out of a ditch, per world unit of length (≈ 6 m), m³. */
export const BERM_M3 = 36, DITCH_M3 = 24;
/** Net earth a tunnel's cut-and-cover leaves over, per unit length (the culvert's volume), m³. */
export const TUNNEL_M3 = 12;
/** The rock a finished bore leaves on the spoil pile per unit of length, m³ (sim/terrain.ts `BORE.M3`). */
export const BORE_SPOIL_M3 = 100;
/** Share of a berm's hours saved when its earth comes off the spoil pile (pushed up, not dug). */
export const SPOIL_SAVES = 0.6;

/** Extra person-hours per unit length for the stretch of a tunnel under someone else's land (dug by hand, at night, no excavator). */
export const OFF_PARCEL_HOURS = 40;

/** Plan a run (mutates the draft). `offLen`: how much of it lies beyond the parcel (tunnels only). `quiet`: no log line (a batch logs once). */
export function planRun(s: GameState, kind: PerimeterKind, pts: Pt[], gates: Gate[] = [], offLen = 0, quiet = false): PerimeterRun {
  const len = wallLength({ pts, gates });
  const hours = runHours(kind, len) + (kind === 'escape_tunnel' ? OFF_PARCEL_HOURS * offLen : 0);
  const run: PerimeterRun = { id: `p${s.nextId++}`, kind, pts, gates, done: 0, hours, supplied: false, finishedAt: null };
  s.perimeter.push(run);
  if (!quiet) log(s, `Laid out ${lengthText(len * 6)} of ${PERIMETER[kind].name.toLowerCase()}.`);
  if (PERIMETER[kind].walkway) openDoorways(s, run);
  // a wall this tall needs a county permit: the fee now, a review before work starts
  if ((PERMIT_FEE[kind] ?? 0) > 0 && countyWorks(s) && s.paper.permits) {
    const fee = Math.round(PERMIT_FEE[kind] * (0.6 + 0.4 * COUNTY[s.site.region].strict) / 10) * 10, days = Math.round(7 * COUNTY[s.site.region].strict);
    s.money -= fee; run.permitAt = s.clock.t + days;
    log(s, `Applied for a county permit for the ${PERIMETER[kind].name.toLowerCase()}: $${fee.toLocaleString('en-US')}, about ${pluralize(days, 'day')} to review.`);
  }
  return run;
}

export const runFinished = (r: PerimeterRun): boolean => r.finishedAt !== null;

/** Why a run can't be upgraded (null = it can). */
export function upgradeProblem(s: GameState, r: PerimeterRun): string | null {
  if (!runFinished(r)) return 'not finished yet';
  const next = UPGRADE_NEXT[r.kind];
  if (!next) return 'nothing better to upgrade to';
  if (s.perimeter.some(x => x.replaces === r.id && !runFinished(x))) return 'an upgrade is already under way';
  return null;
}

/** Upgrade a finished run in place: lay out the next tier over the same line (it works the old one until it's done). */
export function upgradeRun(s: GameState, id: string): string | null {
  const r = s.perimeter.find(x => x.id === id);
  if (!r) return 'no such run';
  const why = upgradeProblem(s, r);
  if (why) return why;
  const next = UPGRADE_NEXT[r.kind]!;
  const run = planRun(s, next, r.pts.map(p => [p[0], p[1]] as Pt), r.gates.map(g => ({ ...g })));
  run.replaces = r.id;
  run.replacesKind = r.kind;
  log(s, `Upgrading the ${PERIMETER[r.kind].name.toLowerCase()} to ${PERIMETER[next].name.toLowerCase()}. The old one stands until the new one is up.`);
  return null;
}

/** Why work on a run can't go on (null = it can). */
export function runBlocked(s: GameState, r: PerimeterRun): string | null {
  if (runFinished(r)) return 'finished';
  if (PERIMETER[r.kind].wallTop) {
    const host = s.perimeter.find(x => x.id === r.hostId);
    if (!host) return 'The wall it stands on is gone';
    if (!runFinished(host)) return 'Waiting for the wall to be finished';
  }
  if (r.permitAt !== undefined && s.clock.t < r.permitAt) return `Waiting on the county permit (${pluralize(Math.ceil(r.permitAt - s.clock.t), 'day')})`;
  if (r.supplied) return null;
  const bill = runBill(r.kind, wallLength(r));
  if (hasAll(s.stock, bill)) return null;
  const miss = shortfall(s.stock, bill);
  return waitingFor(miss);
}

/**
 * Add person-hours to a run (takes its materials first). Returns the person-hours actually worked (a hired crew bills that:
 * it brings its own tools, so `crew` skips the family's tool upkeep and wear and works at full speed).
 */
export function addRunWork(s: GameState, r: PerimeterRun, hours: number, crew = false): number {
  if (runFinished(r)) return 0;
  if (!r.supplied) {
    const bill = runBill(r.kind, wallLength(r));
    if (!hasAll(s.stock, bill)) return 0;
    for (const [k, n] of Object.entries(bill) as Array<[MaterialId, number]>) s.stock[k] -= n;
    r.supplied = true;
    // a berm takes what it can from the spoil pile (bunker digs, ditches): much less shovel work
    if (r.kind === 'earth_berm' && s.stock.spoil > 0) {
      const need = BERM_M3 * wallLength(r), use = Math.min(s.stock.spoil, need);
      s.stock.spoil -= use;
      r.hours *= 1 - SPOIL_SAVES * use / need;
      log(s, `The berm takes ${cuYdText(use)} off the spoil pile.`);
    }
  }
  // the family's shovel, pliers and so on (sim/tools.ts)
  if (!crew) hours = payUpkeep(s, hours);
  const task = { kind: 'fence', run: r.kind } as const, m = crew ? 1 : workSpeed(s, task) * handFactor(s, r.kind);
  if (m <= 0) return 0;
  const before = r.done;
  r.done = Math.min(r.hours, r.done + hours * m);
  const used = (r.done - before) / m;
  if (!crew) wearTools(s, task, used);
  if (r.done >= r.hours - 1e-9) {
    r.finishedAt = s.clock.t;
    if (r.kind === 'ditch') s.stock.spoil += Math.round(DITCH_M3 * wallLength(r));
    if (r.kind === 'escape_tunnel' || r.kind === 'underground_passage') s.stock.spoil += Math.round(TUNNEL_M3 * wallLength(r));
    if (r.kind === 'rock_tunnel') s.stock.spoil += Math.round(BORE_SPOIL_M3 * wallLength(r));
    const d = PERIMETER[r.kind];
    // an upgrade replaces the old tier, and some of its materials come back
    if (r.replaces) {
      const old = s.perimeter.find(x => x.id === r.replaces);
      if (old) {
        for (const [k, q] of Object.entries(runBill(old.kind, wallLength(old))) as Array<[MaterialId, number]>) s.stock[k] += Math.floor(q * SALVAGE);
        s.perimeter = s.perimeter.filter(x => x.id !== old.id);
        chronicleUpkeep(s, `The ${PERIMETER[old.kind].name.toLowerCase()} was upgraded to a ${d.name.toLowerCase()}.`);
        // a wall-top walkway rides on the new wall (the deck is lifted and set back on the new tier)
        for (const w of s.perimeter) if (w.hostId === old.id) w.hostId = r.id;
      }
      r.replaces = undefined;
    }
    log(s, d.growYears ? `${d.name} planted. Give it ${pluralize(d.growYears, 'year')}.` : `${d.name} ${r.kind === 'water_pipe' || r.kind === 'power_cable' || r.kind === 'drain_channel' ? 'laid' : 'finished'}.`);
  }
  return used;
}

/** Built fraction 0–1 (drawn along the run). */
export function runProgress(r: PerimeterRun): number {
  return r.hours > 0 ? r.done / r.hours : 1;
}

/** Growth 0–1 (hedges grow over years after planting; others are full when finished). */
export function runGrowth(r: PerimeterRun, t: number): number {
  const d = PERIMETER[r.kind];
  if (!runFinished(r)) return d.growYears ? 0 : runProgress(r);
  if (!d.growYears) return 1;
  return Math.min(1, Math.max(0.05, (t - (r.finishedAt ?? t)) / (d.growYears * 365)));
}

/** How well a run stops `who` now (0–1): its rating × growth (× built). */
export function runStops(r: PerimeterRun, who: keyof PerimeterDef['blocks'], t: number): number {
  return PERIMETER[r.kind].blocks[who] * (runFinished(r) ? runGrowth(r, t) : 0);
}

/** The next run the family can work on. */
export function nextRun(s: GameState): PerimeterRun | null {
  for (const r of s.perimeter) if (!runFinished(r) && runBlocked(s, r) === null) return r;
  return null;
}


/** The weakest known wall kind: what a run of a kind this build does not know (an old or hand-edited save) is treated as. */
export const WEAKEST_WALL: PerimeterKind = 'split_rail';
/**
 * The game with every run of an unknown kind read as the weakest known one, so the raid code (which looks each kind up in `PERIMETER`) can never
 * throw on odd data. Returns the same object when every kind is known (no copy, no cost).
 */
export function withKnownWalls<T extends { perimeter: PerimeterRun[] }>(s: T): T {
  if (!Array.isArray(s.perimeter) || s.perimeter.every(r => r && r.kind in PERIMETER && Array.isArray(r.pts) && Array.isArray(r.gates))) return s;
  return { ...s, perimeter: s.perimeter.filter(r => !!r).map(r => ({ ...r, kind: r.kind in PERIMETER ? r.kind : WEAKEST_WALL, pts: Array.isArray(r.pts) ? r.pts : [], gates: Array.isArray(r.gates) ? r.gates : [] })) };
}

/** True when a fence or wall that stops people stands on the place (a ditch-only or empty place has none): raid captions only say "the fence" when it is true. */
export function hasFence(s: { perimeter: PerimeterRun[] }): boolean {
  return s.perimeter.some(r => { const d = PERIMETER[r.kind]; return !!d && d.height > 0 && d.blocks.people > 0 && !d.egressOnly && r.done > 0; });
}
