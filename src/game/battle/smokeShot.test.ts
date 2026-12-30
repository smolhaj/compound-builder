import { expect, it } from 'vitest';
import { Director, seenIn } from './director';
import { boxes, cast, ground, house } from './cameraShotsKit';
import { mulberry32 } from '../../sim/rng';

it('"Smoke. Do you smell that?" is said over the fire, even a second after the last cut', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const d = new Director(seed), bx = boxes(), actors = cast(mulberry32(seed)), fires = [{ x: 1.5, z: 34 }];
    d.setObstacles(bx); d.marks = { trucks: [], fires };
    d.update(0, actors, [], house, ground);
    const s = d.update(1, actors, [{ t: 1, kind: 'say', who: 'h0', text: 'Smoke. Do you smell that?' } as never], house, ground);
    expect(seenIn(s, actors, { trucks: [], fires }, bx, ground).fire, `seed ${seed} ${s.kind}`).toBe(true);
    expect(d.update(3, actors, [], house, ground), `seed ${seed}`).toBe(s);
  }
});
