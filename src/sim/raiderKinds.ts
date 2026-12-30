/**
 * Who is out there (raid depth, user decision 1: distinct raider types with their own looks, tactics and captions). Pure and seeded.
 *
 * The siege planner already knows the crew's kind (looters, gang, militia, patrol, requisition), its size, its temper and whether it
 * is armed. This module reads those into a CREW STYLE the cutscene can draw and describe, so a night with a loud mob of hungry men does
 * not look like a night with a disciplined crew, and a pair of scouts at the wire does not look like either:
 *
 *   scouts         two lean figures in dark clothes, no light, low and slow: they are counting the people and the dogs
 *   crowd          a loud rabble with torches and flashlights, bright mismatched clothes, shouting; they rush
 *   crew           a disciplined squad: the same colors, plate and helmets, no lights, they spread out and flank
 *   families       desperate households: parents with packs, kids at the back, lanterns, hands out; nobody has to die
 *   opportunists   a few men with a pickup and a bag, work jackets, a flashlight, grabbing what is near the road
 *
 * `decorateRaiders` stamps every raider unit of a battle with its role and look (the renderer reads `BattleUnit.look`) and, for a
 * flanking crew, swings half of them around the house so they come from two sides. Nothing here changes who wins a fight or what it
 * costs: the battle sim decided that; this is what the cutscene shows.
 */
import type { Battle, BattleEvent, BattleUnit, RaiderLook } from './battleTypes';
import type { RaiderTemper } from './battle';
import type { EncounterKind } from './encounters';
import { mulberry32 } from './rng';

export type CrewStyle = 'scouts' | 'crowd' | 'crew' | 'families' | 'opportunists';
export type Tactic = 'probing' | 'rushing' | 'flanking' | 'distraction' | 'pleading';
export type SceneKindLike = 'gate' | 'probe' | 'harass' | 'fires' | 'assault';

export const STYLE_NAME: Record<CrewStyle, string> = {
  scouts: 'Scouts', crowd: 'A loud crowd', crew: 'A disciplined crew', families: 'Desperate families', opportunists: 'Opportunists with a truck',
};

/** What the crew is, from what the encounter says. The dead are not a crew (null). */
export function crewStyle(kind: EncounterKind, size: number, temper: RaiderTemper | undefined, armed: boolean, seed: number): CrewStyle | null {
  if (kind === 'horde') return null;
  const r = mulberry32(seed * 7331 + size * 17 + 5);
  const t = temper ?? 'desperate';
  if (kind === 'patrol' || kind === 'requisition' || kind === 'militia') return 'crew';
  if (kind === 'gang') return t === 'desperate' && size >= 6 && r() < 0.55 ? 'crowd' : 'crew';
  if (kind === 'looters') {
    if (t === 'desperate' && (!armed || r() < 0.3)) return 'families';
    return armed || size <= 3 ? 'opportunists' : 'crowd';
  }
  return 'crowd';
}

/** The style a scene shows: a probe is always two scouts (a family does not send them), a night of fires is a crowd's work. */
export function sceneStyle(crew: CrewStyle, scene: SceneKindLike): CrewStyle {
  if (crew === 'families') return crew;
  if (scene === 'probe') return 'scouts';
  return crew;
}

/** How the scene is played. */
export function sceneTactic(crew: CrewStyle, scene: SceneKindLike, seed: number): Tactic {
  if (scene === 'probe') return 'probing';
  if (scene === 'fires') return 'distraction';
  if (crew === 'families') return 'pleading';
  const r = mulberry32(seed * 977 + 13);
  if (crew === 'crew') return scene === 'assault' ? (r() < 0.7 ? 'flanking' : 'rushing') : 'flanking';
  if (crew === 'scouts') return 'probing';
  if (crew === 'crowd' || crew === 'opportunists') return scene === 'harass' ? 'distraction' : 'rushing';
  return 'rushing';
}

/** The roles in a crew of `n`, and how each is dressed and lit. */
export function raiderLooks(style: CrewStyle, n: number, night: boolean, seed: number): RaiderLook[] {
  const r = mulberry32(seed * 6151 + n * 3 + 11);
  const out: RaiderLook[] = [];
  for (let i = 0; i < n; i++) {
    switch (style) {
      case 'scouts': out.push({ style, role: 'scout', torch: false, tone: 0 }); break;
      case 'crowd': out.push({ style, role: i === 0 ? 'shouter' : 'rabble', torch: night ? r() < 0.55 : false, tone: Math.floor(r() * 6) }); break;
      case 'crew': out.push({ style, role: i === 0 ? 'leader' : 'soldier', torch: false, tone: 0 }); break;
      case 'families': {
        // a couple of adults to every two children, the children behind
        const kid = n >= 3 && i >= Math.ceil(n / 2);
        out.push({ style, role: kid ? 'kid' : 'parent', torch: night && !kid && i % 2 === 0, tone: Math.floor(r() * 6) });
        break;
      }
      default: out.push({ style, role: i === 0 ? 'driver' : 'looter', torch: night && r() < 0.6, tone: Math.floor(r() * 6) });
    }
  }
  return out;
}

/** Turn a point round `(cx, cz)` by `a` radians. */
function swing(x: number, z: number, cx: number, cz: number, a: number): { x: number; z: number } {
  const dx = x - cx, dz = z - cz, c = Math.cos(a), s = Math.sin(a);
  return { x: Math.round((cx + dx * c - dz * s) * 100) / 100, z: Math.round((cz + dx * s + dz * c) * 100) / 100 };
}

/**
 * Stamp the raiders of a battle with a role and a look and play the scene's tactic. Returns a new battle; the input is untouched.
 * Flanking: every second raider swings around the house by about 30 degrees (to alternate sides), start point and every move with it,
 * so the crew comes at the line from two directions. Kids of a family stay at the back.
 */
export function decorateRaiders(b: Battle, style: CrewStyle, tactic: Tactic, night: boolean, seed: number, park?: { x: number; z: number; rot: number } | null): Battle {
  const raiders = b.units.filter(u => u.side === 'raider' && !u.machine);
  if (!raiders.length) return b;
  const looks = raiderLooks(style, raiders.length, night, seed);
  const home = b.units.filter(u => u.side === 'home' && !u.machine);
  const cx = home.length ? home.reduce((a, u) => a + u.x, 0) / home.length : 0, cz = home.length ? home.reduce((a, u) => a + u.z, 0) / home.length : 0;
  const side = new Map<string, number>();
  if (tactic === 'flanking' && home.length) raiders.forEach((u, i) => { if (i % 2 === 1) side.set(u.id, ((i >> 1) % 2 ? 1 : -1) * 0.52); });
  let k = 0;
  const units: BattleUnit[] = b.units.map(u => {
    if (u.side !== 'raider' || u.machine) return u;
    const look = looks[k++];
    const a = side.get(u.id);
    const p = a ? swing(u.x, u.z, cx, cz, a) : null;
    return { ...u, ...(p ?? {}), look };
  });
  const events: BattleEvent[] = side.size ? b.events.map(e => {
    const a = 'unit' in e && e.unit ? side.get(e.unit) : undefined;
    if (!a) return e;
    if (e.kind === 'move' || e.kind === 'cover' || e.kind === 'snag') return { ...e, ...swing(e.x, e.z, cx, cz, a) };
    return e;
  }) : b.events;
  // opportunists come in a pickup: it stands behind them, on the road they came by (`park`, sim/roadSide.ts) or straight behind them, nose toward the house
  let vehicle = b.vehicle;
  // (so does a crowd, whose captions speak of its truck; it is drawn only where the road runs)
  if ((style === 'opportunists' || style === 'crowd') && home.length && !vehicle && park) vehicle = { kind: 'pickup', x: Math.round(park.x * 100) / 100, z: Math.round(park.z * 100) / 100, rot: park.rot };
  if (style === 'opportunists' && home.length && !vehicle) {
    const rx = raiders.reduce((a, u) => a + u.x, 0) / raiders.length, rz = raiders.reduce((a, u) => a + u.z, 0) / raiders.length;
    const dx = rx - cx, dz = rz - cz, l = Math.hypot(dx, dz) || 1;
    vehicle = { kind: 'pickup', x: Math.round((rx + (dx / l) * 3) * 100) / 100, z: Math.round((rz + (dz / l) * 3) * 100) / 100, rot: Math.atan2(-dx, -dz) + 0.35 };
  }
  return { ...b, units, events, ...(vehicle ? { vehicle } : {}) };
}

// ─────────────────────────────────────────────────────────────────────────
// Words
// ─────────────────────────────────────────────────────────────────────────


/** One caption line for a crew's part of a scene, or null to fall back to the plain line. */
/** `rot` is the scene's place in the siege: it shifts the pick so two scenes of one raid do not use the same line. */
export function styleCaption(style: CrewStyle, tactic: Tactic, part: 'lead' | 'fight' | 'tail', night: boolean, seed: number, rot = 0, baseSeed = seed): string | null {
  const r = mulberry32(seed * 4663 + (part === 'lead' ? 1 : part === 'fight' ? 2 : 3) + style.length);
  const L: Record<CrewStyle, { lead: string[]; fight: string[]; tail: string[] }> = {
    scouts: {
      lead: night ? ['Two men in the ditch at the edge of the field. No lights. One has binoculars.', 'Two men lie in the ditch along the far fence, close enough to count the windows.', 'Two men lie flat at the edge of the field. One has a pair of binoculars.'] : ['Two men on foot work along the ditch. Neither talks.', 'A pair of scouts at the tree line, looking at the house through binoculars.', 'Two men crouch at the corner of the field. One writes something down.'],
      fight: night ? ['The scouts touch the wire and wait to see who comes out.', 'Two men along the fence. Neither has fired.', 'One of them feels along the wire while the other keeps watch.'] : ['The scouts test the fence and watch who comes to the window.', 'Two men work along the ditch, looking for the thin spot in the watch.', 'One scout watches the tower. The other looks for a way through the fence.'],
      tail: ['The scouts leave along the ditch. They saw the gate, the tower and the barn.', 'The ditch is empty. They have seen where the watch stands.', 'Two men walk away across the field, not hurrying.'],
    },
    crowd: {
      lead: night ? ['A crowd with torches and flashlights, shouting and banging on a truck door.', 'Torches on the county road. The shouting gets to the house first.', 'Men lean on the horn of a truck and shout for someone to come out.'] : ['A crowd climbs out of the trucks, shouting and waving what they carry.', 'Loud voices on the drive. Nobody seems to be giving orders.', 'A crowd of men in work coats stands in the road, arguing over who goes first.'],
      fight: ['The crowd rushes the fence together, shouting.', 'They come in a rush with torches up. Most of the noise is shouting.', 'Half of them run at the fence and the rest follow late.'],
      tail: ['The crowd breaks up on the road. Men shout at each other about who ran first.', 'The shouting moves down the road. A torch lies burning in the ditch.', 'Men walk back to the trucks in ones and twos, still shouting.'],
    },
    crew: {
      lead: ['They come along the fence in pairs, in matching coats. Nobody speaks.', 'Each man stops at a set spot along the fence.', 'A man at each corner of the field, rifles low, none of them moving.'],
      fight: ['The crew fires from two sides, one pair moving while the other shoots.', 'A squad swings wide along the fence toward the back of the house.', 'Two men fire from the ditch while two more cross the road.'],
      tail: ['They pull back to the road in pairs, one covering the other.', 'The crew falls back along the fence line at a walk.', 'The last two men leave the fence together. Neither turns around.'],
    },
    families: {
      lead: night ? ['Lanterns on the road and children\'s voices. The adults walk slowly, hands out.', 'A woman stands at the gate with a child on her hip and says nothing.', 'A man and a woman at the end of the drive, hands open, a boy between them.'] : ['Men and women with packs, children behind them. No rifles in sight.', 'A family on foot at the end of the drive. They look underfed.', 'Two adults and three children stand in the road with a handcart.'],
      fight: ['They hold up their hands and ask for water. The children stay behind the cart.', 'A man at the gate asks for food. A child is crying.', 'A woman holds up an empty water jug.'],
      tail: ['They turn and walk back down the road.', 'The family walks back down the county road. Nobody at the house moves for a few minutes.', 'The adults pick up the children and the handcart and leave.'],
    },
    opportunists: {
      lead: ['A pickup rolls up the drive, a couple of men in the bed.', 'A truck idles at the mailbox. Two men get out with a flashlight and a duffel bag.', 'A truck stops short of the mailbox and two men walk the rest of the way.'],
      fight: ['They work the fence line near the truck, grabbing for anything they can carry.', 'Two men go for the nearest shed. The truck is running.', 'A man drags a gas can toward the truck while another watches the house.'],
      tail: ['They turn back toward the road, the driver last.', 'They leave the way they came. One of them keeps looking back.', 'They go back to the road, spread out and not talking.'],
    },
  };
  void tactic;
  if (r() < 0.35) return null;
  const pool = L[style][part];
  const base = mulberry32(baseSeed * 4663 + (part === 'lead' ? 1 : part === 'fight' ? 2 : 3) + style.length)();
  return pool[(Math.floor(base * pool.length) + rot) % pool.length];
}
