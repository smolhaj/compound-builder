/** The breakdown is read from the fight's own record: it must agree with the sim's result, in every tier. */
import { describe, expect, it } from 'vitest';
import { TIER_CREWS, TIER_NAMES, tierGame, familyDeaths } from './defenseTierKit';
import { planBattle } from './battle';
import { raidBreakdown, raidHeadline } from './raidBreakdown';

describe('raid breakdown matches the sim', () => {
  it('agrees with result, deaths and the wall in every tier and crew', () => {
    let saw = 0, fortressLines = 0;
    for (const tier of TIER_NAMES) for (const [cn, c] of Object.entries(TIER_CREWS)) for (let i = 0; i < 6; i++) {
      const g = tierGame(1 + i, 'standard', tier);
      const b = planBattle(g, c.n, 300 + i, c.o);
      const bd = raidBreakdown(g, b)!;
      const tag = `${tier}/${cn}/${i}`;
      expect(bd, tag).not.toBeNull();
      expect(bd.result, tag).toBe(b.result);
      // every raider who went down is counted once, whoever dropped him
      const raiderDeaths = b.events.filter(e => e.kind === 'death' && e.unit.startsWith('r')).length;
      expect(bd.kills.total, tag).toBe(raiderDeaths);
      expect(bd.kills.towers + bd.kills.turrets + bd.kills.guards + bd.kills.family + bd.kills.dogs + bd.kills.bled, tag).toBe(raiderDeaths);
      // the family's dead are the report's dead; guards are counted apart
      expect(bd.familyKilled, tag).toBe(familyDeaths(g, b));
      expect(bd.familyKilled, tag).toBe(b.raid!.loss.people.killed);
      // the wall line says "held" exactly when the line was never passed (and there was a wall)
      const wall = bd.lines.find(l => l.layer === 'wall')!;
      if (tier === 'none') expect(wall.held, tag).toBe(false);
      else expect(wall.held, tag).toBe(!b.raid!.linePassed);
      // no guards or dogs line without guards or dogs; no tower kills without towers
      if (tier !== 'fortress') expect(bd.lines.some(l => l.layer === 'guards'), tag).toBe(false);
      if (tier === 'none' || tier === 'fence' || tier === 'stone_wall') expect(bd.kills.towers, tag).toBe(0);
      // the headline matches the result
      if (b.result === 'overrun') expect(bd.headline, tag).toMatch(/overran/);
      if (b.result === 'breached') expect(bd.headline, tag).toMatch(/yard/);
      if (b.result === 'repelled' || b.result === 'fled') expect(bd.headline, tag).toMatch(/held|drove|back/);
      expect(bd.lines.length, tag).toBeGreaterThan(2);
      // no clause repeats inside a line ("breached through the game fence (woven wire) by a truck" twice), and no two lines are alike
      for (const l of bd.lines) {
        const names = l.text.match(/\b(?:the )?[a-z ]+ \([a-z ]+\)/g) ?? [];
        expect(new Set(names.map(n => n.trim())).size, `${tag}: ${l.text}`).toBe(names.length);
      }
      expect(new Set(bd.lines.map(l => l.text)).size, tag).toBe(bd.lines.length);
      saw++; if (tier === 'fortress') fortressLines += bd.lines.filter(l => l.layer === 'guards' || l.layer === 'cameras').length;
    }
    expect(saw).toBe(TIER_NAMES.length * Object.keys(TIER_CREWS).length * 6);
    expect(fortressLines).toBeGreaterThan(0);
  }, 90_000);

  it('a fortress credits towers or guards for kills somewhere; a bare lot never does', () => {
    let hi = 0, bareHi = 0;
    for (let i = 0; i < 12; i++) {
      const gf = tierGame(1 + (i % 8), 'standard', 'fortress'), bf = planBattle(gf, 8, 500 + i, TIER_CREWS.gang8.o);
      const kf = raidBreakdown(gf, bf)!.kills; hi += kf.towers + kf.guards + kf.turrets;
      const gb = tierGame(1 + (i % 8), 'standard', 'none'), bb = planBattle(gb, 8, 500 + i, TIER_CREWS.gang8.o);
      const kb = raidBreakdown(gb, bb)!.kills; bareHi += kb.towers + kb.guards;
    }
    expect(hi).toBeGreaterThan(0);
    expect(bareHi).toBe(0);
  }, 60_000);
});

describe('the card title names the real wall', () => {
  it('replaces "The fence held" with the outermost layer', async () => {
    const { retitle } = await import('./raidCutscene');
    const g = tierGame(1, 'standard', 'stone_wall'), b = planBattle(g, 6, 300, TIER_CREWS.looters6.o);
    const bd = raidBreakdown(g, b)!;
    expect(bd.wall).toMatch(/stone/);
    expect(retitle('The fence held', bd)).toBe(`The ${bd.wall} held`);
    expect(retitle('The fence held, but 2 hurt', bd)).toBe(`The ${bd.wall} held, but 2 hurt`);
    expect(retitle('They overran the place', bd)).toBe('They overran the place');
    const g0 = tierGame(1, 'standard', 'none'), bd0 = raidBreakdown(g0, planBattle(g0, 6, 300, TIER_CREWS.looters6.o))!;
    expect(retitle('The fence held', bd0)).toBe('The line held');
  });
  it('a layer never needed reads as stood ready (held), not failed, when the crew broke off', () => {
    let seen = false;
    for (let i = 0; i < 12 && !seen; i++) {
      const g = tierGame(1 + (i % 8), 'cozy', 'fortress'), b = planBattle(g, 5, 700 + i, TIER_CREWS.looters6.o);
      if (b.result !== 'fled' && b.result !== 'repelled') continue;
      const bd = raidBreakdown(g, b)!;
      for (const l of bd.lines.filter(x => /stood ready|broke off|raised the alarm/.test(x.text))) { expect(l.held).toBe(true); seen = true; }
    }
    expect(seen).toBe(true);
  });
});

describe('breach line wording', () => {
  it('names a wall once when the breach was in that same wall', () => {
    const g = tierGame(1, 'standard', 'fence');
    for (let i = 0; i < 40; i++) {
      const b = planBattle(g, TIER_CREWS.gang8.n, 700 + i, TIER_CREWS.gang8.o);
      const w = raidBreakdown(g, b)?.lines.find(l => l.layer === 'wall');
      if (w && /was breached/.test(w.text)) expect(w.text).not.toMatch(/breached through the game fence \(woven wire\)/);
    }
  }, 60_000);
});

describe('the headline never claims a clean hold over a loss (playthru82)', () => {
  const base = { result: 'repelled' as const, linePassed: false, wallHeld: true, familyKilled: 0, guardsKilled: 0, wounded: 0 };
  it('clean hold', () => { expect(raidHeadline(base)).toBe('The wall held and the defenders did the rest.'); });
  it('hold with a death', () => {
    const h = raidHeadline({ ...base, familyKilled: 1 });
    expect(h).toMatch(/held, but one of the family was killed/); expect(h).not.toMatch(/did the rest/);
    expect(raidHeadline({ ...base, guardsKilled: 1, familyKilled: 1, wounded: 2 })).toMatch(/2 defenders were killed and 2 hurt/);
  });
  it('hold with wounded', () => {
    expect(raidHeadline({ ...base, wounded: 1 })).toBe('The wall held, but one defender was hurt.');
    expect(raidHeadline({ ...base, result: 'fled', wounded: 3 })).toMatch(/3 defenders were hurt/);
  });
  it('driven back out of the yard keeps its cost', () => {
    expect(raidHeadline({ ...base, linePassed: true, familyKilled: 1 })).toBe('You drove them back out of the yard, but one of the family was killed.');
  });
  it('breached and overrun', () => {
    expect(raidHeadline({ ...base, result: 'breached', linePassed: true, familyKilled: 1 })).toBe('They broke the line and reached the yard; the houses held.');
    expect(raidHeadline({ ...base, result: 'overrun', linePassed: true })).toBe('They broke the line and overran the houses.');
  });
});

describe('the held-fence card words (encounters)', () => {
  it('says nothing for a clean hold and names deaths and the hurt otherwise', async () => {
    const { heldCost } = await import('./raidFacts');
    expect(heldCost(0, 0)).toEqual({ title: '', text: '' });
    expect(heldCost(2, 0).title).toBe(', but 2 hurt');
    expect(heldCost(0, 1)).toEqual({ title: ', but 1 killed', text: ' 1 person on the place was killed in the fight.' });
    expect(heldCost(2, 1).title).toBe(', but 1 killed and 2 hurt');
  });
});
