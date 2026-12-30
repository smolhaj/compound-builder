// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadAllPieces } from '../lazyPiece';
import { renderToStaticMarkup } from 'react-dom/server';
import { Hud } from '../Hud';
import { useGameStore } from '../../store/gameStore';
import { useWorldStore } from '../../store/worldStore';
import { useDrawerStore } from '../../store/drawerStore';
import { newGame } from '../../sim/state';
import { RoadAlert } from '../RoadPanel';
import { buildAsk, weeklyOf } from '../../sim/weekAsk';

Object.defineProperty(globalThis, 'location', { value: { search: '' }, configurable: true });   // the Hud reads ?clean
const setup = (layout: 'a' | 'classic', open: 'family' | 'build' | null = null) => {
  const g = newGame(11);
  Object.assign(useGameStore.getInitialState(), { game: g, tool: null, selected: null, hudFocus: null });
  Object.assign(useWorldStore.getInitialState(), { layout, hudHidden: false, uiScale: 1, viewOpen: false });
  Object.assign(useDrawerStore.getInitialState(), { open });
  return renderToStaticMarkup(<Hud />);
};

beforeAll(async () => { await loadAllPieces(); });   // (the drawers' panels load when first opened; a string render cannot wait for them)

describe('Hud under layout A (server-rendered)', () => {
  beforeEach(() => { Object.assign(useWorldStore.getInitialState(), { layout: 'classic' }); });
  it('Classic keeps its tab strips, toolbar and no action bar', () => {
    const html = setup('classic');
    expect(html).toContain('data-tab="family"'); expect(html).toContain('data-tab="build"'); expect(html).not.toContain('data-testid="action-bar"');
    expect(html).toContain('data-testid="view-toggle"'); expect(html).not.toContain('data-drawer');
  });
  it('A shows the action bar and the top bar, with both drawer hosts present but hidden while closed', () => {
    const html = setup('a');
    expect(html).toContain('data-testid="action-bar"'); expect(html).toContain('data-testid="top-bar-a"');
    expect(html).not.toContain('data-tab="family"'); expect(html).not.toContain('show-all-tabs');
    expect((html.match(/data-drawer="/g) ?? []).length).toBe(3);   // left, right and the Board
    expect(html.match(/data-drawer="[a-z]+" style="[^"]*display:none/g)?.length).toBe(3);
    expect((html.match(/data-testid="view-toggle"/g) ?? []).length).toBe(1);
  });
  it('Supplies with a weekly ask waiting opens on the Season page with the page drawn, not on an empty drawer', () => {
    const g = newGame(11); weeklyOf(g).ask = buildAsk(g, 'supper', 1);
    Object.assign(useGameStore.getInitialState(), { game: g, tool: null, selected: null, hudFocus: null });
    Object.assign(useWorldStore.getInitialState(), { layout: 'a', hudHidden: false, uiScale: 1, viewOpen: false });
    Object.assign(useDrawerStore.getInitialState(), { open: 'supplies', pages: {} });
    const html = renderToStaticMarkup(<Hud />);
    expect(html).toMatch(/<div data-page="season">/); expect(html).toContain('The year');
  });
  it('A with People open shows the Family body in one visible drawer with a header and close button', () => {
    const html = setup('a', 'family');
    expect(html).toContain('data-testid="drawer-head-family"'); expect(html).toContain('data-testid="drawer-close"');
    expect(html.match(/data-drawer="right" style="[^"]*display:flex/)).not.toBeNull();
    expect(html.match(/data-drawer="left" style="[^"]*display:none/)).not.toBeNull();
    expect(html).toContain('Work and money');   // the Classic Family body, unchanged
  });
  it('A with Build open shows the Build body in the one drawer', () => {
    const html = setup('a', 'build');
    expect(html).toContain('data-testid="drawer-head-build"'); expect(html.match(/data-drawer="left" style="[^"]*display:flex/)).not.toBeNull();
  });
  it('the A Build drawer is the searchable catalog with chips and cards; Classic keeps the grouped list', () => {
    const html = setup('a', 'build');
    expect(html).toContain('data-testid="build-search"'); expect(html).toContain('data-testid="build-chips"'); expect(html).toContain('data-testid="build-ops"');
    expect((html.match(/data-testid="build-card"/g) ?? []).length).toBeGreaterThan(40);
    for (const c of ['Shelter', 'Water', 'Power', 'Food', 'Defense', 'Walls', 'Tools']) expect(html).toContain(`>${c}</button>`);
    const classic = setup('classic');
    expect(classic).not.toContain('build-card'); expect(classic).toContain('Home &amp; work');
  });
  it('A: Board is a drawer page, drawers carry sub-page chips, and Classic has no chips', () => {
    const html = setup('a', 'family');
    expect(html).toContain('data-drawer="board"'); expect(html).toContain('data-testid="layout-a-style"');
    expect(html).toContain('data-testid="page-chips"'); expect(html).toContain('data-testid="page-chip-medical"');
    expect(html).toContain('data-page="medical"'); expect(html).toContain('data-testid="bar-board"');
    const c = setup('classic');
    expect(c).not.toContain('data-page='); expect(c).not.toContain('page-chips'); expect(c).not.toContain('layout-a-style');
  });
  it('the road alert is a banner under the top bar in A and a card at the bottom in Classic', () => {
    const g = newGame(11);
    (g as unknown as { road: unknown }).road = { hail: { id: 'h', text: 'A man at the fence.', want: [], offer: [], begging: false, haggled: false } };
    Object.assign(useGameStore.getInitialState(), { game: g });
    Object.assign(useWorldStore.getInitialState(), { layout: 'a', uiScale: 1 });
    const a = renderToStaticMarkup(<RoadAlert />);
    expect(a).toContain('data-testid="road-hail"'); expect(a).toContain('translateX(-50%)'); expect(a).not.toContain('bottom:');
    Object.assign(useWorldStore.getInitialState(), { layout: 'classic' });
    const c = renderToStaticMarkup(<RoadAlert />);
    expect(c).toContain('bottom:'); expect(c).not.toContain('translateX(-50%)');
  });
});
