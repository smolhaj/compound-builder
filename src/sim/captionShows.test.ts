import { describe, expect, it } from 'vitest';
import { trueToCount, captionFor, namedIn, plainCaption, shownIn, type Seen } from './captionShows';
import { planSiege, sceneCaption, type SceneKind } from './siege';
import type { EncounterKind } from './encounters';

const lines = (part: 'lead' | 'fight' | 'tail'): string[] => {
  const out = new Set<string>();
  for (const kind of ['gang', 'militia', 'looters', 'patrol'] as EncounterKind[]) for (const hour of [2, 13]) for (const size of [3, 6, 11]) for (let seed = 0; seed < 14; seed++) {
    const plan = planSiege({ kind, size, temper: 'hard', hour, seed, fought: true, fightSeconds: 60, armed: seed % 2 === 0 });
    for (const sc of plan.scenes) for (const k of ['gate', 'probe', 'harass', 'fires', 'assault'] as SceneKind[]) for (const ending of [undefined, 'fled', 'overrun'] as const) out.add(sceneCaption(plan, { ...sc, kind: k, ...(ending ? { ending } : {}) }, part, seed));
  }
  return [...out];
};
const none: Seen = { crew: 0, family: 0, truck: false, fire: false };

describe('what a raid caption names', () => {
  it('every line names somebody or something, or says that nobody is there', () => {
    for (const part of ['lead', 'fight', 'tail'] as const) for (const l of lines(part)) {
      const n = namedIn(l);
      expect(n.crew || n.family || n.fire || /empty/.test(l), l).toBe(true);
      expect(n.crew && n.family, l).toBe(false);
    }
  });
  it('the approach is about the crew (or the fire it lit), never the family', () => {
    for (const l of lines('lead')) { const n = namedIn(l); expect(n.family, l).toBe(false); expect(n.crew || n.fire, l).toBe(true); }
  });
  it('sorts the sides, the trucks and the fires', () => {
    expect(namedIn('Men walk back to the truck in ones and twos, still shouting.')).toEqual({ crew: true, family: false, truck: true, fire: false });
    expect(namedIn('The shooting stops. Somebody counts heads.')).toMatchObject({ crew: false, family: true });
    expect(namedIn('The crew is running for the road. The wall stays manned.')).toMatchObject({ crew: true, family: false });
    expect(namedIn('The family walks back down the county road. Nobody at the house moves for a few minutes.')).toMatchObject({ crew: true, family: false });
    expect(namedIn('A fire at the roadside, then a second one. Smoke drifts across the drive.')).toMatchObject({ crew: false, fire: true });
    expect(namedIn('Fire from the ditch, then nothing for a minute.')).toMatchObject({ crew: true, fire: false });
  });
  it('a plain line is true of every frame it is put under, and a true line is left alone', () => {
    for (const part of ['lead', 'fight', 'tail'] as const) for (const s of [none, { ...none, crew: 2 }, { ...none, family: 1 }, { ...none, crew: 1, family: 3 }]) for (const inside of [false, true]) for (let k = 0; k < 6; k++) expect(shownIn(namedIn(plainCaption(s, part, inside, k)), s), plainCaption(s, part, inside, k)).toBe(true);
    const l = 'Men walk back to the truck in ones and twos, still shouting.';
    expect(captionFor(l, { ...none, crew: 1, truck: true }, 'tail')).toBe(l);
    expect(captionFor(l, { ...none, crew: 1 }, 'tail')).toBe('They go back the way they came.');
    expect(captionFor(l, none, 'tail')).toBe('Nobody is left in sight.');
  });
  it('nobody is said to be at the gate or along the wall who is out in the field', () => {
    const l = 'A man at the gate calls for the owner by name.', far = { ...none, crew: 5, gate: false, wall: false };
    expect(namedIn(l).gate).toBe(true);
    expect(captionFor(l, far, 'fight')).not.toBe(l); expect(captionFor(l, { ...far, gate: true }, 'fight')).toBe(l);
    expect(captionFor('Each man stops at a set spot along the fence.', far, 'lead')).toBe('They are out there, watching the house.');
    expect(namedIn('Men break from the treeline and run for the wall.').wall).toBeUndefined();
  });
  it('the head count is that of the crew', () => {
    const l = 'A truck idles at the mailbox. Two men get out with a flashlight and a duffel bag.';
    expect(trueToCount(l, 2)).toBe(l); expect(trueToCount(l, 8)).toBe('A truck idles at the mailbox. men get out with a flashlight and a duffel bag.'.replace('. men', '. Men'));
    expect(trueToCount('Two men fire from the ditch while two more cross the road.', 2)).toBe('Two men fire from the ditch.');
    for (const part of ['lead', 'fight', 'tail'] as const) for (const q of lines(part)) { const t = trueToCount(q, 7); expect(t, q).toMatch(/^[A-Z]/); if (!/two more|last two/i.test(t)) expect(t, q).not.toMatch(/\btwo (men|of them)|pair of scouts/i); }
  });
});
