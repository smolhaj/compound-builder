import { describe, expect, it } from 'vitest';
import { foldKey, pushLog } from './logDigest';
import type { LogEntry } from './state';

describe('log digest', () => {
  it('folds a freeze / replumb loop into two counted lines', () => {
    const log: LogEntry[] = [];
    for (let i = 0; i < 43; i++) {
      pushLog(log, 10 + i * 365, "The pipes froze and burst in the trailer: no running water until they're fixed.");
      pushLog(log, 10 + i * 365 + 1, 'The trailer is plumbed: water on tap.');
    }
    expect(log).toHaveLength(2);
    expect(log.find(e => e.text.startsWith('The pipes'))!.text).toContain('(x43, days 11 to 15341)');
    expect(log.find(e => e.text.startsWith('The trailer'))!.fold!.n).toBe(43);
  });
  it('folds fog and forecast mornings but never a storm or a changed warning', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 20; d++) {
      pushLog(log, d, 'Valley fog this morning, 40 ft below the camp: a white sea down the hollow, clear air up here.');
      pushLog(log, d, 'Forecast: a gray, overcast day tomorrow; solar will be poor.');
    }
    pushLog(log, 21, 'A storm is coming.');
    pushLog(log, 22, 'A storm is coming.');
    expect(log.filter(e => e.text.startsWith('A storm'))).toHaveLength(2);
    expect(log.filter(e => e.fold?.n === 20)).toHaveLength(2);   // one group per line per season, not two overlapping day ranges
    expect(log.filter(e => e.text.startsWith('Forecast')).map(e => e.fold!.n)).toEqual([20]);
    expect(foldKey('Ash forecast: about 2 in')).toBeNull();
  });
  it('does not fold across a long gap and keeps the cap', () => {
    const log: LogEntry[] = [];
    pushLog(log, 0, 'Fog this morning: the camp is in it, sight 100 ft. The watch cannot see the drive until it lifts.');
    pushLog(log, 200, 'Fog this morning: the camp is in it, sight 100 ft. The watch cannot see the drive until it lifts.');
    expect(log).toHaveLength(2);
    for (let i = 0; i < 100; i++) pushLog(log, 300 + i, `Line ${i}`);
    expect(log).toHaveLength(60);
  });
});

describe('log digest: more repeating weather', () => {
  it('folds the snow-shut road and a held-up truck', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 6; d++) pushLog(log, d, `Snow has shut the road up to the place (${6 - d} more days): deliveries wait at the bottom of the hill.`);
    for (let d = 0; d < 4; d++) pushLog(log, 10 + d, 'The delivery truck was held up at the roadblock on the county road.');
    expect(log).toHaveLength(2);
    expect(log.every(e => (e.fold?.n ?? 0) > 1)).toBe(true);
  });
});

describe('log digest: a long run is a few dated lines', () => {
  it('180 forecast mornings make one dated line per season (two), never overlapping day ranges', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 180; d += 2) pushLog(log, d, 'Forecast: low cloud tomorrow; solar will be poor.');
    expect(log).toHaveLength(2);
    expect(log[0].text).toMatch(/\(x46, days 1 to 91\)$/);
    expect(log[1].text).toMatch(/\(x44, days 93 to 179\)$/);
  });
  it('the first month: fog and forecast lines interleaved with other news stay one group each', () => {
    const log: LogEntry[] = [];
    for (let d = 3; d < 30; d += 1) {
      if (d % 3 === 0) pushLog(log, d, 'Fog this morning: the camp is in it, sight 100 ft. The watch cannot see the drive until it lifts.');
      if (d % 4 === 0) pushLog(log, d, `Somebody did a chore (${d}).`);
    }
    const fog = log.filter(e => e.text.startsWith('Fog'));
    expect(fog).toHaveLength(1);
    expect(fog[0].fold!.n).toBe(9);
  });
});

describe('log digest: a short standing trade route', () => {
  const short = (who: string, have: number) => `You were short for ${who}: ${have} of the 6 sacks of staples they wanted.`;
  it('folds a daily "short" line per household and keeps both households apart', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 30; d++) { pushLog(log, d, short('the Hales', 1)); pushLog(log, d, short('the Moores', 2)); }
    const hales = log.filter(e => e.text.includes('the Hales')), moores = log.filter(e => e.text.includes('the Moores'));
    expect(hales).toHaveLength(1);
    expect(moores).toHaveLength(1);
    expect(hales[0].text).toMatch(/\(x30, days 1 to 30\)$/);
  });
  it('shows the latest numbers, and a different line (supplier lost) is never folded', () => {
    const log: LogEntry[] = [];
    pushLog(log, 0, short('the Hales', 1));
    pushLog(log, 7, short('the Hales', 3));
    pushLog(log, 7.5, 'the Hales found another supplier.');
    expect(log).toHaveLength(2);
    expect(log[0].text).toContain('3 of the 6');
    expect(log[0].text).toMatch(/\(x2, days 1 to 8\)$/);
    expect(foldKey('the Hales found another supplier.')).toBeNull();
  });
  it('a long run is one dated line per season, the first line is plain', () => {
    const log: LogEntry[] = [];
    pushLog(log, 0, short('the Hales', 1));
    expect(log[0].text).toBe(short('the Hales', 1));
    for (let d = 1; d < 365; d++) pushLog(log, d, short('the Hales', 1));
    expect(log.length).toBeLessThanOrEqual(5);
  });
});

describe('log digest: daily-life noise measured on long runs', () => {
  it('folds frost warnings per season, re-surfaces the newest one at the bottom with the latest day', () => {
    const log: LogEntry[] = [];
    pushLog(log, 100, 'Frost likely tonight (the signs, about 1 in 3). Cover the beds if they are up.');
    expect(log[0].text).toBe('Frost likely tonight (the signs, about 1 in 3). Cover the beds if they are up.');
    for (let d = 101; d < 130; d++) { pushLog(log, d, 'Frost likely tonight (the radio, 9 in 10). Cover the beds if they are up.'); if (d % 7 === 0) pushLog(log, d, 'A raid is coming.'); }
    const frost = log.filter(e => e.text.startsWith('Frost'));
    expect(frost).toHaveLength(1);
    expect(frost[0].text).toMatch(/the radio, 9 in 10.*\(x30, days 101 to 130\)$/);   // the latest wording and day, so it is the newest news
    expect(log[log.length - 1]).toBe(frost[0]);
    expect(log.filter(e => e.text === 'A raid is coming.')).toHaveLength(4);
  });
  it('keeps each animal, each child and each kind of moment on its own line', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 10; d++) {
      pushLog(log, d, `A cottontail froze at the edge of the north field.`);
      pushLog(log, d, 'A squirrel scolded the family from the nearest tree.');
      pushLog(log, d, 'Pete waters the beds and checks the animals\' water, mostly without being asked.');
      pushLog(log, d, 'Mia splits kindling, walks the dogs and helps at the pens, mostly without being asked.');
      pushLog(log, d, 'Carried the last of the delivery in from the road.');
    }
    expect(log).toHaveLength(5);
    expect(log.every(e => e.fold!.n === 10)).toBe(true);
  });
  it('folds the motion light (682 times in a pandemic run) and a household that keeps no-showing, per household', () => {
    const log: LogEntry[] = [];
    for (let d = 0; d < 20; d++) {
      pushLog(log, d, 'The motion light came on in the night: just a deer walking by. An AI sensor module would ignore animals.');
      pushLog(log, d, 'The Kowalskis did not show for the load today; you will try again tomorrow.');
      pushLog(log, d, 'The Hendersons did not show for the load today; you will try again tomorrow.');
    }
    pushLog(log, 21, 'You dropped the standing order with The Kowalskis: three no-shows.');
    expect(log).toHaveLength(4);
    expect(log.filter(e => e.fold?.n === 20)).toHaveLength(3);
  });
  it('never folds a warning or a decision line', () => {
    for (const t of ['A storm is coming.', 'The hens are off lay and the animals are bawling. Who was supposed to feed them?', 'The water filter is clogged.', 'Fog rolled in.', 'Raiders at the gate.']) expect(foldKey(t)).toBeNull();
  });
});
