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
