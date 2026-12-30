/**
 * A fight at the compound, as a timeline you watch (the user: "you watch the
 * family/compound residents actually go and defend the compound … automated
 * so you're just watching"). sim/battle.ts builds one from the game state;
 * the world plays it back (residents run to their posts, alarms, lights,
 * shots, mines, wounds, a breach). Times are seconds of playback.
 */
export type Side = 'home' | 'raider';

/** How a raider is drawn in the cutscene (sim/raiderKinds.ts): the crew's style, the part he plays, and whether he carries a light. Cosmetic only. */
export interface RaiderLook {
  style: 'scouts' | 'crowd' | 'crew' | 'families' | 'opportunists';
  role: 'scout' | 'shouter' | 'rabble' | 'leader' | 'soldier' | 'parent' | 'kid' | 'driver' | 'looter';
  torch: boolean;
  /** Picks a color from the style's palette. */
  tone: number;
}

export interface BattleUnit {
  id: string;
  side: Side;
  /** A resident's person id (home side). */
  personId?: string;
  /** Where they start (world x/z, same units as structures). */
  x: number;
  z: number;
  /** A post: a watch tower, a window of a building, the wall, a sandbag position (for the picture). */
  post?: 'tower' | 'building' | 'wall' | 'sandbags' | 'open';
  /** Height above ground when on a post (tower ≈ 0.9). */
  y?: number;
  /** Keeps low: down on one knee whenever they are not on the move (the pair that tests the line). */
  low?: boolean;
  /** What they're wearing (drawn: a plate carrier, a soft vest, a helmet). */
  armor?: { plate: boolean; soft: boolean; helmet: boolean };
  /** Not a person: a remote turret on a tower (drawn as part of the tower, not as a figure). */
  machine?: 'turret';
  /** A raider's job in the breach (sim/breachMeans.ts): the one at the wheel of the truck, the one carrying the satchel charge. Set on the sim's own units. */
  job?: 'driver' | 'sapper';
  /** The raider is in the truck until it arrives (or is stopped): draw him in the cab, not as a walker. */
  inVehicle?: boolean;
  /** The crew's named leader (the first raider, `r0`): `name` is what the scene and the card call him. */
  leader?: boolean;
  /** A defender's makeup (sim/defenderTraits.ts): what the sim used for panic, heroics and last words, so the scene can draw the same person. Home units with a person only. */
  traits?: { trauma: number; stress: number; grief: number; experience: number; veteran: boolean; firstFight: boolean; courage: 'freezes' | 'steady' | 'heroic'; kin: Array<{ id: string; name: string; rel: string; unit?: string }>; history: string[] };
  /** A raider's role and look in the cutscene (set by `decorateRaiders`). */
  look?: RaiderLook;
  /** A resident who is not fighting: a child pulled indoors, a hand on the porch (`sim/defenderMoments.ts`). */
  civilian?: boolean;
  /** Drawn but not part of the fight, so the cutscene camera never frames it (a guard at the post, a child in the yard). */
  bystander?: boolean;
}

export type BattleEvent =
  | { t: number; kind: 'alarm'; what: 'dog' | 'sensor' | 'tripwire' | 'camera' | 'watch' }
  /** `masts`: floodlights on towers (sim/towers.ts), aimed at `aim`; absent, the yard lights come on around the house. */
  | { t: number; kind: 'lights'; masts?: Array<{ x: number; z: number; y: number }>; aim?: { x: number; z: number } }
  /** `walk`: at a walking pace (the wake). `near`: go to the point `r` away from another unit's place now, at angle `a` (a body that fell where it fell). */
  | { t: number; kind: 'move'; unit: string; x: number; z: number; y?: number; /** Go to this point first (the foot of a ladder), then on to (x, z): the climb (sim/cutLive.ts). */ via?: { x: number; z: number }; /** The head of that ladder, clear of the platform's edge: he rises to it at full height, then steps across (never up through the planks). */ top?: { x: number; z: number }; walk?: boolean; near?: { unit: string; r: number; a: number } }
  | { t: number; kind: 'shot'; from: string; to: string; hit: boolean; auto?: boolean }
  | { t: number; kind: 'mine'; x: number; z: number; hits: string[] }
  /** A raider hurt getting over the wall (the wire, the thorns, the ditch, the sharpened logs): `what` is what caught him. */
  | { t: number; kind: 'snag'; unit: string; x: number; z: number; what: string }
  /** `part`: where the round struck (shrapnel has none); `stopped`: armor caught it (a bruise, not a wound). */
  | { t: number; kind: 'wound'; unit: string; sev: number; part?: 'head' | 'torso' | 'arm' | 'leg'; stopped?: boolean }
  /** `executed`: killed on the ground after the fight was lost (a ruthless crew). */
  | { t: number; kind: 'death'; unit: string; executed?: boolean }
  /**
   * The sim spared this defender's `death` (sim/battle.ts `applyCasualties`: the drag-to-cover mercy, the small-family cap, Cozy): in the game he lives, gravely
   * wounded. Written next to the `death` event it belongs to (same `t`), which stays for every count that read it; the cutscene shows him down and carried to
   * cover by `by`, the nearest defender on his feet (absent when nobody was near: he crawls). Presentation reads it (sim/dragOff.ts); no outcome does.
   */
  | { t: number; kind: 'dragged'; unit: string; by?: string }
  /** Carried off by the raiders (a ruthless crew takes the children). */
  | { t: number; kind: 'taken'; unit: string; by: string }
  /**
   * The line is broken. `x`/`z` is the real break point: on the drawn wall segment or gate (`where`), not a radius. `method`: how (sim/breachMeans.ts);
   * absent on a battle from before save v87 (then the point is the old abstract line). */
  | { t: number; kind: 'breach'; x: number; z: number; method?: 'climb' | 'ram' | 'charge'; where?: BreachWhere }
  /** The defenders fall back to the `ring`-th inner ring (of `of`): the crew has broken the line before it. */
  | { t: number; kind: 'fallback'; ring: number; of: number; x: number; z: number }
  /** A wounded defender carried in to the sickbay by `by`. */
  | { t: number; kind: 'carry'; unit: string; by?: string }
  /** A crew working the steel door of a tunnel (sim/doorBreach.ts): `open` is the moment it gives. */
  | { t: number; kind: 'door'; what: 'hand tools' | 'a ram' | 'a cutting torch' | 'a charge' | 'an open door'; open: boolean; x?: number; z?: number }
  | { t: number; kind: 'flee'; unit: string }
  /** A line spoken in the fight: `who` is the unit speaking (a resident or a raider), absent for narration. */
  | { t: number; kind: 'say'; text: string; who?: string; /** The moment it belongs to (sim/raidDialogue.ts): approach, first_shots, retreat, ... */ ctx?: string }
  | { t: number; kind: 'throw'; from: string; x: number; z: number; what: 'grenade' }
  | { t: number; kind: 'rocket'; from: string; x: number; z: number; y?: number }
  | { t: number; kind: 'explosion'; x: number; z: number; y?: number; radius: number; hits: string[]; wrecks?: 'post' | 'wall' }
  | { t: number; kind: 'cover'; unit: string; x: number; z: number; walk?: boolean; near?: { unit: string; r: number; a: number } }
  /**
   * Presentation only (sim/raidDrama.ts): a held beat. `aim`/`fall` slow the playback (`rate` for `secs` of battle time) and the camera cuts to `unit`;
   * `vigil` / `tend` / `prisoner` / `carry` cut to the people gathered around `unit` (`with`) in the quiet after the fight.
   */
  | { t: number; kind: 'beat'; role: 'aim' | 'fall' | 'vigil' | 'tend' | 'prisoner' | 'carry' | 'question'; unit?: string; with?: string[]; rate?: number; secs?: number }
  /**
   * The questioning of a prisoner (sim/questioningScene.ts, presentation only): `bound` puts `unit` on his knees with his hands held in front of him, and
   * `lantern` sets a hand lantern on the ground at (x, z) (lit at night). The beat role `question` cuts to the over-the-shoulder shot of `unit` (`with` = the questioners).
   */
  | { t: number; kind: 'bound'; unit: string; /** The way he faces (atan2(dx, dz)): toward the people who question him. */ face?: number }
  | { t: number; kind: 'lantern'; x: number; z: number; /** A harsh questioning: the lantern sits lower and dimmer. */ harsh?: boolean }
  /** The cord around a bound man's wrists, drawn at his hands (x, z: where he kneels; face: the way he faces). Presentation only. */
  | { t: number; kind: 'rope'; x: number; z: number; face: number }
  /** How a questioner holds himself once he has stopped: `kneel` down to the prisoner's level, or `loom` over him, leaning in. */
  | { t: number; kind: 'stance'; unit: string; how: 'kneel' | 'loom' }
  /** `by` takes `unit` up in their arms (a wounded friend, or the fallen) and walks; `lower` sets them down where the carrier stands. `lay`: down on the ground, alive. */
  | { t: number; kind: 'lift'; unit: string; by: string }
  | { t: number; kind: 'lower'; unit: string }
  | { t: number; kind: 'lay'; unit: string }
  /** Hands up, weapon down (a beaten crew's man, or a family held at gunpoint): stands where they are with their hands raised. */
  | { t: number; kind: 'surrender'; unit: string }
  /** Changing magazines (or thumbing rounds into a tube) / clearing a jam: no shots for `secs`. */
  | { t: number; kind: 'reload'; unit: string; secs: number }
  | { t: number; kind: 'jam'; unit: string; secs: number }
  /** First aid under fire: a tourniquet, a chest seal, or just hands pressing on it. */
  | { t: number; kind: 'aid'; unit: string; by: string; what: 'tourniquet' | 'chest seal' | 'pressure'; /** The helper is already in place (the cutscene router walked them there): do not move them. */ still?: boolean }
  /**
   * Invasion presentation (cinematic only; sim/breach.ts): a raiders' truck runs at the wall from (fromX, fromZ) and hits it at (x, z) `secs` later
   * (this event's `t` is the start of the run), or a charge is planted at (x, z) and goes off `fuse` seconds later. The sim's own `breach` event
   * is what lets the crew in; these only show how the wall came down.
   */
  | { t: number; kind: 'ram'; fromX: number; fromZ: number; x: number; z: number; secs: number; /** false: the truck did not get through (see `why`); it stops at (stopX, stopZ). Absent = it did. */ ok?: boolean; why?: string; stopX?: number; stopZ?: number; driver?: string; /** The way it drives, start to stop (the road and the drive: sim/roadSide.ts). Absent: a straight line. */ way?: Array<[number, number]>; /** It goes for a gate: the opening's width (the leaves are knocked in as it hits). Absent: the wall itself. */ gate?: number }
  | { t: number; kind: 'charge'; x: number; z: number; fuse: number; /** false: the charge went off and the wall held (or the carrier was down before it was planted: then it never goes off). */ ok?: boolean; why?: string; carrier?: string }
  /** The wall run is open here from now on (a live gap, drawn until the cutscene ends): run id, distance along it, width. */
  | { t: number; kind: 'gap'; runId: string; at: number; w: number; x: number; z: number }
  /**
   * The house door (cutscene only): `open` by hand, `close` / bar behind the family, `kick` / `shoot` / `charge` by the crew (`ok` false: it holds, the leaf only shudders).
   * (x, z) is the doorway and (nx, nz) the way out of the house through it. Closed means nobody passes (sim/cutNav.ts barriers).
   */
  | { t: number; kind: 'house_door'; x: number; z: number; nx: number; nz: number; action: 'open' | 'close' | 'kick' | 'shoot' | 'charge'; ok: boolean; by?: string }
  /**
   * A ladder stands from the ground at (fx, fz) up to (x, z) at height `h` (cutscene only): the climbers' prop. Nobody is above the ground except on a real
   * surface (a roof, a tower, a built deck or fighting step) or on a ladder like this one (sim/standingSurfaces.ts, sim/cutLive.ts `elevateOnProps`).
   */
  | { t: number; kind: 'ladder'; x: number; z: number; h: number; fx: number; fz: number; /** The climber the ladder is for: once he has used it and left (or is down) it is laid flat and picked up. */ unit?: string }
  /** Goes to ground at (x, z): a closet or the cellar hatch (not drawn until found), a corner, under a bed. */
  | { t: number; kind: 'hide'; unit: string; x: number; z: number; how: 'closet' | 'cellar' | 'corner' | 'under_bed' }
  /** Rooted to the spot, hands to the face. */
  | { t: number; kind: 'freeze'; unit: string; /** Cutscene only (sim/cutNav.ts): the raider who is walking up to seize them; they stand with their hands up until he has them. */ by?: string }
  /** Covers another with their own body. */
  | { t: number; kind: 'shield'; unit: string; over: string }
  /** Pulled out of hiding by a raider (`kick`: the door gave, `order`: told to come out with their hands up). */
  | { t: number; kind: 'found'; unit: string; by: string; how: 'kick' | 'order' }
  /** Raid depth (save v87, sim/raidOrders.ts): the family's order takes effect; the stage the defenders now hold. */
  | { t: number; kind: 'order'; order: RaidOrderKind; stage: RaidStage; units: string[] }
  /** A raid's extra outcomes (sim/raidOutcomes.ts). */
  | { t: number; kind: 'hostage'; unit: string; by: string; demand?: string }
  | { t: number; kind: 'spare'; unit: string; by: string; why: 'child' | 'complied' | 'unfound' }
  | { t: number; kind: 'fire'; structure: string; x: number; z: number; by?: string }
  | { t: number; kind: 'loot'; by: string; what: string; n: number; from: 'yard' | 'house' }
  | { t: number; kind: 'parley'; offer: 'tribute' | 'passage'; accepted: boolean; what?: string }
  | { t: number; kind: 'withdraw'; units: string[]; carrying: string[]; why: 'leader_down' | 'greed' | 'losses' | 'tribute' }
  | { t: number; kind: 'rally'; unit: string }
  /** Raid openers (sim/raidOpeners.ts, save v88). `scout`: two men go ahead of the crew (`spotted`: the watch saw them; otherwise `intel`: the crew knows its weakest way in). */
  | { t: number; kind: 'scout'; units: string[]; spotted: boolean; intel: boolean }
  /** A diversion: the `decoys` shoot and make noise from `from` until `until` s, while the rest come at another side; `pulled` are the defenders who ran to the noise. */
  | { t: number; kind: 'diversion'; decoys: string[]; from: { x: number; z: number }; until: number; pulled: string[] }
  /** The crew takes a person at work outside the wall: `ran` got in, the others were hurt, taken or killed. */
  | { t: number; kind: 'ambush'; unit: string; by: string; fate: 'ran' | 'hurt' | 'taken' | 'killed' }
  /** A defender locks up (`freeze`: stands frozen for `secs`) or bolts for the shelter, because someone fell near them (sim/defenderTraits.ts). `kin`: it was one of their own. */
  | { t: number; kind: 'panic'; unit: string; how: 'freeze' | 'shelter'; secs: number; kin: boolean }
  /** A defender steps in: `cover` shields someone hurt while they are dragged in, `drag` carries them, `avenge` goes at the one who shot their own. */
  | { t: number; kind: 'heroic'; unit: string; act: 'cover' | 'drag' | 'avenge'; for?: string }
  /** A man carries a white flag (a cloth on a stick) from now on: the envoy of a parley. */
  | { t: number; kind: 'flag'; unit: string }
  /** After the fight (sim/raidDrama.ts): `unit` works with a tool in hand for `secs` (a shovel at the grave, a rake over the stain, a hammer at the wall). */
  | { t: number; kind: 'tool'; unit: string; what: 'shovel' | 'rake' | 'hammer' | 'sledge' | 'saw' | 'torch'; secs: number }
  /** The grave at (x, z): `dig` opens the pit over `secs`; `lower` the fallen lies in it; `fill` heaps the mound over `secs` and `unit` (the fallen) is under it. */
  | { t: number; kind: 'grave'; x: number; z: number; stage: 'dig' | 'lower' | 'fill'; secs: number; unit?: string }
  /** Sand raked over the blood within a hand's breadth of (x, z) for `secs`. */
  | { t: number; kind: 'clean'; x: number; z: number; secs: number }
  /** Planks nailed across the breach in the wall at (x, z), `w` wide, the wall running at `heading`, over `secs`. */
  | { t: number; kind: 'repair'; x: number; z: number; w: number; heading: number; secs: number }
  /** A flare goes up and lights the yard for `secs`. */
  | { t: number; kind: 'flare'; x: number; z: number; by: string; secs: number }
  /**
   * Presentation only (sim/dome/domeBeats.ts): a raider works at a dome's shell at (x, z) with `what`. `holds`: the shell shrugs it off (sparks, a scuff, a chip);
   * false: it is really giving (a saw through polycarbonate). Never changes an outcome.
   */
  | { t: number; kind: 'probe'; unit: string; what: 'rifle' | 'sledge' | 'saw' | 'torch' | 'pry'; x: number; z: number; /** Unit vector pointing out of the dome at the spot. */ ox: number; oz: number; tier: 'earthen' | 'geodesic' | 'glass' | 'arcology'; holds: boolean; secs?: number }
  /** A raider fires at the shell (presentation only, no wound, no hit on anyone: sim/dome/domeBeats.ts). `bounce`: the round glances off, or comes back at the shooter, who is rocked for `down` seconds (never a wound). (x, z) is the point on the shell; (ox, oz) the outward unit vector. */
  | { t: number; kind: 'dome_shot'; unit: string; x: number; z: number; ox: number; oz: number; tier: 'earthen' | 'geodesic' | 'glass' | 'arcology'; bounce: 'glance' | 'back'; down?: number }
  /**
   * A heavy weapon is used against a sealed dome (presentation only, sim/dome/heavyFire.ts): `unit` fires `weapon` from (fx, fz) at the shell point (x, z) at height `y`,
   * (ox, oz) the outward unit vector. It marks nobody and nothing: the shell takes no damage, the household is never hit. `prop`: the tank or truck that is driven up for it
   * (shown for `hold` seconds, then gone).
   */
  | { t: number; kind: 'heavy'; unit: string; weapon: 'rpg' | 'tank' | 'hmg' | 'amr' | 'mortar' | 'thermite' | 'charge' | 'vbied'; x: number; z: number; y: number; ox: number; oz: number; fx: number; fz: number; hold: number }
  /** Someone at the shell makes a sign at the crew (presentation only): a wave-off, a pointing at the gate, a raised fist, facing (x, z). */
  | { t: number; kind: 'gesture'; unit: string; what: 'wave' | 'point' | 'fist'; x: number; z: number; secs: number }
  | { t: number; kind: 'end'; result: 'repelled' | 'fled' | 'breached' | 'overrun' };

export type RaidOrderKind = 'hold' | 'fallback' | 'counter';
/** Where the defenders make their stand: the wall, the cover in the yard, the main house. */
export type RaidStage = 'wall' | 'yard' | 'house';

/** The drawn wall segment or gate that gives way (sim/breachMeans.ts `wallTarget`). */
export interface BreachWhere {
  runId: string;
  /** The wall kind (a PerimeterKind). */
  kind: string;
  /** A gate: the leaves went, not the wall. */
  gate: boolean;
  /** Distance along the run, and the width of the opening (world units). */
  at: number;
  w: number;
  x: number;
  z: number;
  /** Direction of the wall there (radians about +y), and the unit vector pointing from inside to outside. */
  heading: number;
  out: { x: number; z: number };
  /** Distance from the house. */
  dist: number;
}

/** A vehicle left standing in the scene (the opportunists' pickup): where, and which way its nose points (radians about +y, front toward +z). */
export interface BattleVehicle { kind: 'pickup'; x: number; z: number; rot: number }

/** What the invasion presentation decided for a scene (sim/breach.ts, sim/houseAssault.ts). Cinematic only. */
export interface InvasionMeta {
  /** `climb`: the crew went over the wall (no truck, no blast): only the house fight is staged. */
  method: 'ram' | 'charge' | 'climb';
  /** The break, for the camera: where the wall falls, which way is out, and the stretch of the scene it is shown in (s). */
  breach?: { x: number; z: number; ox: number; oz: number; from: number; to: number; at: number; /** The truck's whole run-in (a ram only, presentation: the camera follows the truck from where it starts). */ run?: { t0: number; secs: number; fromX: number; fromZ: number; way?: Array<[number, number]> } };
  /** The house the crew fights in, if it was found: its footprint box (world units), the door and the inside point just past it. */
  house?: { x0: number; z0: number; x1: number; z1: number; door: { x: number; z: number }; inside: { x: number; z: number } };
  /** The stretch of the battle played inside the house (s): the camera goes to the cutaway view for it. */
  interior?: { from: number; to: number; /** A stretch of it in which the crew is still crossing the yard and nothing happens indoors: the camera is with the crew. */ away?: { from: number; to: number } };
}
/** What became of a defender left on the ground when the crew broke the line (sim/breachFates.ts). */
export type BreachFateKind = 'killed' | 'finished' | 'wounded' | 'taken' | 'held' | 'fled'
  /** Found and left alone (a child, or an unarmed adult who complied, by a merciful crew; sim/crewMercy.ts). */
  | 'spared'
  /** Never found: a hiding family the crew did not break in to (a barricaded room, or they left first). */
  | 'hid';

/**
 * The explicit data of a fought raid (save v87): every number the result card, the scene and the aftermath read, from the live sim (sim/battle.ts),
 * never invented by the scene. Absent on a battle made before v87 and on a peacetime break-in.
 */
export interface RaidFacts {
  /** `breached`: raiders in the yard (still beatable); `overrun`: the houses fell. `repelled`/`fled`: never past the line, or beaten back out of it. */
  result: 'repelled' | 'fled' | 'breached' | 'overrun';
  /** The crew got through the line at some point (even if it was then beaten back out of the yard). */
  linePassed: boolean;
  /** (raid fairness) How many of the family went to a hiding place when the line fell (a bunker, a tunnel, an inner ring). */
  hid?: number;
  /** Raiders in the yard were driven back out (result `repelled` or `fled` after the line was passed). */
  beatenBack: boolean;
  /** The furthest stage the crew reached: the wall, the yard, the main house. */
  reached: RaidStage;
  /** How the line was broken and where, with every attempt (a failed ram, a charge that did not go). */
  breach?: { method: 'climb' | 'ram' | 'charge'; where: BreachWhere | null; t: number; attempts: Array<{ how: 'ram' | 'charge'; ok: boolean; why: string; t: number; odds: number }>; crewHad: { truck: boolean; satchels: number } };
  /** The family's orders as they took effect, and the stage they held at the end. */
  orders: Array<{ t: number; order: RaidOrderKind; stage: RaidStage }>;
  stage: RaidStage;
  /** The crew's temper, its disposition (`hostile` kills everyone it finds and sometimes takes captives; `merciful` spares children and the unarmed who comply) and its leader. */
  temper: 'desperate' | 'hard' | 'savage';
  disposition: 'hostile' | 'merciful';
  /** The kind of crew (looters, gang, militia, patrol, requisition, ...). */
  crew?: string;
  leader: { unit: string; name: string; down: boolean; downAt?: number } | null;
  /** The outer wall's distance from the house (world units), for what stands beyond each stage. */
  wallR: number;
  /** A defender who shot a man with his hands up (sim/crewMercy.ts `snapOdds`). */
  snaps: Array<{ shooter: string; victim: string }>;
  /** Explicit losses, by kind: what the yard cost and what the houses cost. */
  loss: { yard: string[]; house: string[]; people: { killed: number; wounded: number; taken: number; held: number; spared: number } };
  loot: Array<{ what: string; n: number; from: 'yard' | 'house' }>;
  hostages: Array<{ unit: string; by: string; demand?: string }>;
  fires: Array<{ structure: string; x: number; z: number }>;
  /** How the raid began and the air it was fought in (sim/raidOpeners.ts, sim/raidConditions.ts). */
  opener?: { kind: 'scouts' | 'demand' | 'worker_ambush' | 'diversion'; spotted?: boolean; intel?: boolean; victims?: Array<{ unit: string; fate: 'ran' | 'hurt' | 'taken' | 'killed' }>; decoys?: string[]; pulled?: string[] };
  env?: { storm: string | null; flares: number; smoke: boolean };
  /** The human moments of the fight (panic, heroics, last words), for the report. */
  moments?: Array<{ t: number; kind: 'panic' | 'heroic' | 'last_words'; unit: string; text?: string }>;
  /** A talked end in the middle of the fight, or a part of the crew pulling out. */
  ending?: { kind: 'tribute' | 'passage' | 'partial_retreat' | 'rout'; at: number; what?: string; units?: string[] };
  /** The result in plain words, for the card. */
  text: string;
}

/**
 * How the crew behaves toward people it finds (sim/mercy.ts reads it). The sim agent fills it from the crew's temper; until then the scene derives a
 * plain reading from the crew's style, and fixtures carry explicit data in tests.
 */
export interface MercyData {
  /** Hostile crews kill everyone they find (and sometimes take a few captives); merciful crews spare children and unarmed adults who comply, never armed ones. */
  temper: 'hostile' | 'merciful';
  /** Hostile: the chance a found person is taken alive instead of killed (the crew takes "a few"). */
  captiveChance?: number;
  /** Merciful: the chance an unarmed adult who complies is spared (default 0.85). */
  spareChance?: number;
  /** Per defender (unit id): what kind of person they are when a raider surrenders to them. */
  defenders?: Record<string, { grieving?: boolean; angry?: boolean }>;
}
/** What the crew does at the end of the scene (the ending beats the picture can show). Absent = the plain ending. */
export interface Aftermath {
  /** Specific things carried off: item ids ('food', 'fuel', 'meds', 'guns', 'radio', ...). */
  loot?: string[];
  /** A hostile crew sets a fire as it leaves. */
  arson?: 'house' | 'barn' | 'both';
  /** Unit ids dragged off as captives (a hostile crew's "few"). */
  captives?: string[];
  /** A negotiated end instead of a fight to the finish: the family pays `item` (tribute) or the crew is let through (passage). */
  terms?: { kind: 'tribute' | 'passage'; item?: string };
}

export interface Battle {
  /** A short scene that is not a raid (sim/questioningScene.ts): the overlay and the camera read it. Absent for every raid. */
  scene?: { kind: 'questioning'; approach: 'kind' | 'harsh'; prisoner: string; name: string };
  /** Nobody is fighting yet: the crew stands at the road while the gate card is up (sim/promptScene.ts), drawn held on its first frame, every man turned toward `toward`. Absent for every raid. */
  waiting?: { toward: { x: number; z: number }; trucks: BattleVehicle[] };
  /** A small fire on the ground for the whole scene (a night of fires, sim/siege.ts): where. */
  burn?: Array<{ x: number; z: number }>;
  /** Crew temper toward the people it finds (see MercyData): a fixture override; the live sim's is `raid.disposition`. */
  mercy?: MercyData;
  /** The scene's ending beats. */
  aftermath?: Aftermath;
  /** The live raid facts (save v87). */
  raid?: RaidFacts;
  /** A fight at a dome that holds against everything a crew can bring (the arcology): nobody on the home side fires, is hit or takes cover, and there is nothing for the player to order. Set by sim/dome/domeBeats.ts. */
  sealed?: boolean;
  invasion?: InvasionMeta;
  /** Night or day (lights matter at night). */
  night: boolean;
  /** Who gave up (sim/surrender.ts): raiders (the crew, or a hurt man who could not run) and defenders (held at gunpoint at a breach). The picture draws hands up and a dropped weapon. */
  surrendered?: { raiders: string[]; defenders: string[] };
  /** Every defender still on the ground when a breach ended, and what became of them (sim/breachFates.ts): never standing unhurt among raiders. */
  fates?: Array<{ unit: string; fate: BreachFateKind }>;
  /** (staged copies only, never saved) Did the crew get into the house (sim/houseAssault.ts `houseEntered`)? False with the line broken: the yard was theirs and the door held. */
  inHouse?: boolean;
  /** A parked vehicle (sim/raiderKinds.ts). */
  vehicle?: BattleVehicle;
  units: BattleUnit[];
  /** In time order. */
  events: BattleEvent[];
  duration: number;
}
