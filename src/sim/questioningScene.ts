/**
 * The questioning of a prisoner as a short 3D scene (backlog: it was only a Hud conversation). Presentation only: `sim/interrogation.ts` has already
 * decided what he said (and changed humanity, trust and stock); this lays the same exchange (`interrogationScene`: the question in the questioner's voice, then
 * the sim's own words about the answer, told as narration) over a timeline that the battle renderer, the props and the camera operator already play. Pure and
 * seeded; it adds no mechanic and touches no saved state. The scene is its own small `Battle` (`scene.kind === 'questioning'`), never a part of a raid's.
 *
 *   the prisoner  kneels with his hands held in front of him (`bound`), turned toward the questioners
 *   the questioners  one or two adults of the household, who walk up and stop facing him (a harsh question is asked standing closer)
 *   the lantern  a hand lantern on the ground by him at night (kind: higher and warmer; harsh: low and dim)
 *   the staging  kind: the first questioner kneels to his level; harsh: he stands over him, leaning in, and the prisoner turns his face away at each question
 *   the camera  `beat` roles: `prisoner` (the group, low), `question` (over the questioner's shoulder), `aim` (close on his face as he answers)
 */
import type { Battle, BattleEvent, BattleUnit } from './battleTypes';
import { interrogationScene, type Exchange } from './aftermathScenes';
import type { Approach, Question } from './interrogation';

const WALK = 0.8;
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface QuestioningInput {
  /** The prisoner's name and the household's adults (one or two, in the order they speak). */
  prisoner: { id: string; name: string };
  questioners: ReadonlyArray<{ personId: string }>;
  /** Where he kneels, and the yaw (atan2(dx, dz)) from him toward the people who face him. */
  spot: { x: number; z: number; face: number };
  night: boolean;
  question: Question;
  approach: Approach;
  /** What `interrogate` returned: whether he told the truth, and the sim's own lines. */
  result: { ok: boolean; lines: readonly string[] };
  seed: number;
}

export const PRISONER_UNIT = 'pq';
export const questionerUnit = (i: number) => `hq${i}`;

/** The exchange the scene speaks: the Hud's own `interrogationScene`, so the words are the ones the player reads in the log. */
export function questioningExchange(inp: Pick<QuestioningInput, 'prisoner' | 'question' | 'approach' | 'result' | 'seed'>): Exchange[] {
  return interrogationScene(inp.prisoner.name, inp.question, inp.approach, inp.result, inp.seed);
}

export function questioningBattle(inp: QuestioningInput): Battle {
  const qs = inp.questioners.slice(0, 2), { x, z, face } = inp.spot;
  const fx = Math.sin(face), fz = Math.cos(face), px = Math.cos(face), pz = -Math.sin(face);   // toward the questioners; across (the questioner's right)
  const harsh = inp.approach === 'harsh';
  const stand = (i: number) => {
    const d = (harsh ? 0.4 : 0.55) + i * 0.08, side = i === 0 ? 0.13 : -0.3;
    return { x: r2(x + fx * d + px * side), z: r2(z + fz * d + pz * side) };
  };
  // (a man from the crew in work clothes: no helmet, no rifle, so the picture shows a prisoner and not a soldier on a knee)
  const tone = [...inp.prisoner.name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 5;
  const units: BattleUnit[] = [{ id: PRISONER_UNIT, side: 'raider', x: r2(x), z: r2(z), look: { style: 'crowd', role: 'rabble', torch: false, tone } }];
  const ev: BattleEvent[] = [{ t: 0, kind: 'bound', unit: PRISONER_UNIT, face: r2(face) }];
  ev.push({ t: 0, kind: 'rope', x: r2(x), z: r2(z), face: r2(face) });   // (the cord around his wrists, a few small parts at his hands)
  if (inp.night) ev.push({ t: 0, kind: 'lantern', x: r2(x - px * 0.22 + fx * 0.2), z: r2(z - pz * 0.22 + fz * 0.2), harsh });
  let arrive = 0;
  qs.forEach((q, i) => {
    const id = questionerUnit(i), end = stand(i), from = { x: r2(x + fx * 1.25 + px * (i === 0 ? 0.4 : -0.6)), z: r2(z + fz * 1.25 + pz * (i === 0 ? 0.4 : -0.6)) };
    units.push({ id, side: 'home', personId: q.personId, x: from.x, z: from.z, post: 'open', civilian: true });
    ev.push({ t: r2(0.4 + i * 0.35), kind: 'move', unit: id, x: end.x, z: end.z, walk: true });
    const there = 0.4 + i * 0.35 + Math.hypot(end.x - from.x, end.z - from.z) / WALK;
    arrive = Math.max(arrive, there);
    // the staging that tells the two approaches apart beyond how close they stand: kind, the first questioner gets down on a knee to him; harsh, he stands over him
    if (i === 0) ev.push({ t: r2(there + 0.1), kind: 'stance', unit: id, how: harsh ? 'loom' : 'kneel' });
  });
  ev.push({ t: 0.1, kind: 'beat', role: 'prisoner', unit: PRISONER_UNIT, with: qs.map((_, i) => questionerUnit(i)) });
  const talk = questioningExchange(inp);
  let t = arrive + 0.9;
  for (const line of talk) {
    if (line.who === 'you') {
      ev.push({ t: r2(t), kind: 'beat', role: 'question', unit: PRISONER_UNIT, with: qs.map((_, i) => questionerUnit(i)) });
      ev.push({ t: r2(t + 0.2), kind: 'say', text: line.text, who: questionerUnit(0), ctx: 'questioning' });
      t += 3.6;
    } else {
      if (!ev.some(e => e.kind === 'beat' && e.role === 'aim')) ev.push({ t: r2(t - 0.2), kind: 'beat', role: 'aim', unit: PRISONER_UNIT, with: qs.map((_, i) => questionerUnit(i)) });
      ev.push({ t: r2(t), kind: 'say', text: line.text, ctx: 'questioning' });   // (narration: the sim's words about his answer, told in the third person)
      t += 2.6 + Math.min(2, line.text.length / 70);
    }
  }
  const dur = r2(t + 1.4);
  ev.push({ t: dur, kind: 'end', result: 'repelled' });
  ev.sort((a, b) => a.t - b.t);
  return { night: inp.night, units, events: ev, duration: dur, scene: { kind: 'questioning', approach: inp.approach, prisoner: PRISONER_UNIT, name: inp.prisoner.name } };
}
