// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { useWorldStore } from '../../store/worldStore';
import { renderToStaticMarkup } from 'react-dom/server';
import { useGameStore } from '../../store/gameStore';
import { newGame } from '../../sim/state';
import { FinishCard } from './FinishPicker';

// shared modules: an earlier file may have left the HUD hidden or scaled
beforeEach(() => { Object.assign(useWorldStore.getInitialState(), { hudHidden: false, uiScale: 1 }); });

describe('the look palette and a decision card (playthru 82)', () => {
  it('is shown while a house is armed, and hidden while a gate decision is open', () => {
    const g = newGame(11);
    Object.assign(useGameStore.getInitialState(), { game: g, tool: 'modular_home', selected: null });
    expect(renderToStaticMarkup(<FinishCard />)).toContain('finish-card');
    const g2 = structuredClone(g);
    g2.gate.pending = { id: 'q', kind: 'shelter', day: 0, title: 'Neighbors at the door', dossier: [], size: 2, armed: false, strength: 0, wants: {}, stances: ['open', 'refuse'] } as never;
    Object.assign(useGameStore.getInitialState(), { game: g2 });
    expect(renderToStaticMarkup(<FinishCard />)).toBe('');
  });
});

describe('the ask-to-stay card (playthru 82)', () => {
  it('offers to let guests stay for good, not "until it has passed"', async () => {
    const { GateCard } = await import('../GateCard');
    const g = newGame(11);
    g.gate.pending = { id: 'q', kind: 'shelter', day: 0, title: 'The Ortizes ask to stay', dossier: ['x'], size: 2, armed: false, strength: 0, wants: {}, stances: ['take_in', 'turn_away'], people: [], shelter: { nid: 'n1', why: 'settle', days: 0, settle: true } } as never;
    Object.assign(useGameStore.getInitialState(), { game: g, tool: null, selected: null });
    const html = renderToStaticMarkup(<GateCard />);
    expect(html).toContain('Let them stay');
    expect(html).not.toContain('until it has passed');
    expect(html).not.toContain('Their own place stays theirs');
  });
});
