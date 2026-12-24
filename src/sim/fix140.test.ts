import { describe, expect, it } from 'vitest';
import { newGame } from './state';
import { buildOff } from './guidance';
import { fixBasicsDuplicatesRow, type FixBasics } from './fixBasics';
import { unfenced } from './siege';
import { hasFence, planRun } from './perimeter';

describe('fix 140', () => {
  it('a log house is greyed with a reason on open ground, and not on a wooded lot', () => {
    const g = newGame(3); g.stock.logs = 0;
    g.site.timber = 0.2;
    expect(buildOff(g, 'log_house')).toMatch(/open ground/);
    expect(buildOff(g, 'cottage') ?? '').not.toMatch(/open ground/);
    g.site.timber = 1.2;
    expect(buildOff(g, 'log_house') ?? '').not.toMatch(/open ground/);
  });
  it('the combined basics button is hidden when the card already has a food-shelf row and a motel row', () => {
    const plan: FixBasics = { steps: [{ id: 'food', label: 'f', usd: 1 }, { id: 'motel', label: 'm', usd: 2 }], total: 3, food: [], crewId: null };
    expect(fixBasicsDuplicatesRow(plan, [{ act: { act: { type: 'shop', tab: 'food' } } }, { act: { act: { type: 'rent', kind: 'motel' } } }])).toBe(true);
    expect(fixBasicsDuplicatesRow(plan, [{ act: { act: { type: 'shop', tab: 'tools' } } }, { act: { act: { type: 'rent', kind: 'motel' } } }])).toBe(false);
  });
  it('captions never say fence on a place with no fence', () => {
    for (const l of ['Each man stops at a set spot along the fence.', 'The crew falls back along the fence line at a walk.', 'The scouts touch the wire and wait to see who comes out.', 'A man stops at the corner post and shakes it.', 'Two men lie in the ditch along the far fence, close.', 'The last two men leave the fence together.'])
      expect(unfenced(l)).not.toMatch(/fence|wire/i);
  });
  it('hasFence is false with nothing built and true once a wall has work done', () => {
    const g = newGame(3); g.perimeter = [];
    expect(hasFence(g)).toBe(false);
    const r = planRun(g, 'woven_wire', [[0, 0], [5, 0]], []); r.done = r.hours; if (!g.perimeter.includes(r)) g.perimeter.push(r);
    expect(hasFence(g)).toBe(true);
  });
});
