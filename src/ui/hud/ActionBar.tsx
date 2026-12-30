/**
 * Layout A bottom action bar (docs/UX_AUDIT.md 11.2): one slim bar with a button for every panel (Build, People,
 * Supplies, Utilities, Land, Defense, Outside, Projects, Years, Log), then the view toggles (Walls, Cutaway, X-ray,
 * Underground), the camera modes (Diorama, Walk, Fly, Tour), the View settings and Hide. Clicking a panel button opens its
 * drawer (DrawerHost); a button whose panel has nothing to show yet is dimmed, never hidden. Alerts carry a glyph, so color
 * is never the only signal. Narrow windows drop the labels, then fold views and cameras into two menus (`barMode`).
 */
import { warmDrawer } from './drawers/pieces';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useWorldStore } from '../../store/worldStore';
import { useDrawerStore } from '../../store/drawerStore';
import { BarIcon, type BarIconId } from './actionIcons';
import { BAR_H, DRAWERS, EDGE, GROUP_LABEL, barBottom, barMode, type DrawerDef, type DrawerGroup, type DrawerId } from './drawerRegistry';
import { CAMERAS, CAMERA_TIP, VIEWS } from './viewOptions';
import { HoverHost, Tip } from './HoverCard';
import { stripCue, stripStep, type StripCue } from './stripCue';
import { T, tv } from './tokens';
import { TONE, type Tone } from './style';

const GLYPH: Record<Tone, string> = { good: '', warn: T.glyph.warn, bad: T.glyph.bad };
const VIEW_ICON = { full: 'walls', cutaway: 'cutaway', xray: 'xray' } as const;
const CAM_ICON = { diorama: 'diorama', walk: 'walk', fly: 'fly', cinematic: 'tour' } as const;

const base: CSSProperties = { fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit', cursor: 'pointer', border: 0, borderRadius: tv.radius('control'), color: tv.color('text'), background: 'transparent', boxSizing: 'border-box', position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', padding: 0 };
/** A click should not leave a focus ring on the button (the keyboard still gets one). */
const noFocus = (e: { preventDefault: () => void }) => e.preventDefault();
/** Width the bar's other buttons take on a phone (separators, Views and Camera menus, View settings, hide): what the panel strip leaves free. */
const PHONE_REST = 198;
/** Room kept at each end of the phone strip for its scroll arrow, so an arrow never sits on top of an icon. */
const CUE_W = 16;
/** A Tip with HoverHost's props, so a strip that clips can swap one for the other (`up` and `align` do not apply: the card sits next to the button, inside the window). */
function PortalTip({ card, children, scale, delay }: { card: ReactNode; children: ReactNode; scale?: number; delay?: number; up?: boolean; align?: string; touch?: boolean }) {
  return <Tip card={card} scale={scale} delay={delay} up touch={false}>{children}</Tip>;
}
/** The bottom bar's cards come up above the buttons after a real pause, and never on a touch screen. */
const BAR_TIP_DELAY = 650;
const GROUPS: readonly DrawerGroup[] = ['run', 'people', 'protect', 'records'];
const sep = <span aria-hidden style={{ width: 1, height: 26, background: T.color.line, margin: '0 6px', flex: 'none' }} />;

/**
 * The phone's panel buttons: a sideways-scrolling strip with an edge fade and a small arrow on each side that has more
 * buttons to reach (the arrows are buttons too, so a mouse can click them). Nothing is drawn when everything fits.
 */
function PanelStrip({ maxWidth, children }: { maxWidth: number; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [cue, setCue] = useState<StripCue>({ left: false, right: false });
  const measure = useCallback(() => {
    const e = el.current; if (!e) return;
    const c = stripCue(e.scrollLeft, e.clientWidth, e.scrollWidth);
    setCue(o => (o.left === c.left && o.right === c.right ? o : c));
  }, []);
  useLayoutEffect(measure);
  useEffect(() => { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }, [measure]);
  const go = (dir: 1 | -1) => el.current?.scrollBy({ left: dir * stripStep(el.current.clientWidth), behavior: 'smooth' });
  const edge = (side: 'left' | 'right'): CSSProperties => ({ position: 'absolute', top: 0, bottom: 0, [side]: 0, width: CUE_W, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 0, cursor: 'pointer', background: 'transparent', color: tv.color('text'), fontSize: 22, fontWeight: T.weight.semi, lineHeight: 1, fontFamily: 'inherit' });
  /** The buttons fade out under an arrow (a mask, so the bar's own translucent panel shows through untouched). */
  const fade = `linear-gradient(to right, ${cue.left ? `transparent 0, #000 ${CUE_W}px` : '#000 0'}, ${cue.right ? `#000 calc(100% - ${CUE_W}px), transparent 100%` : '#000 100%'})`;
  return <div style={{ position: 'relative', display: 'flex', minWidth: 0, maxWidth }}>
    <div ref={el} data-testid="bar-panels" onScroll={measure} style={{ display: 'flex', alignItems: 'center', gap: 2, overflowX: 'auto', scrollbarWidth: 'none', minWidth: 0, ...(cue.left || cue.right ? { WebkitMaskImage: fade, maskImage: fade } : {}) }}><span aria-hidden style={{ flex: `0 0 ${CUE_W - 2}px` }} />{children}<span aria-hidden style={{ flex: `0 0 ${CUE_W - 2}px` }} /></div>
    {cue.left && <button type="button" data-testid="bar-panels-more-left" aria-label="Scroll to earlier panels" onMouseDown={noFocus} onClick={() => go(-1)} style={edge('left')}><span aria-hidden>‹</span></button>}
    {cue.right && <button type="button" data-testid="bar-panels-more-right" aria-label="Scroll to more panels" onMouseDown={noFocus} onClick={() => go(1)} style={edge('right')}><span aria-hidden>›</span></button>}
  </div>;
}

export function ActionBar({ alerts, why = {}, dim, fresh, tickerOn }: { alerts: Partial<Record<DrawerId, Tone>>; /** One line per marked tab: what the mark is about (the hover card shows it under "Needs you now"). */ why?: Partial<Record<DrawerId, string>>; dim: ReadonlySet<DrawerId>; fresh: ReadonlySet<DrawerId>; tickerOn: boolean }) {
  const w = useWorldStore();
  const open = useDrawerStore(s => s.open), toggle = useDrawerStore(s => s.toggle), boardPage = useDrawerStore(s => s.pages.board);
  const scale = w.uiScale;
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1512 : window.innerWidth));
  useEffect(() => { const f = () => setVw(window.innerWidth); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  const mode = barMode(vw / scale);
  const [menu, setMenu] = useState<'look' | 'camera' | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('pointerdown', down); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [menu]);

  const hidden0 = w.hudHidden;
  const labels = mode === 'labels';
  const panelBtn = (d: DrawerDef) => {
    const on = d.id === 'log' ? open === 'board' && boardPage === 'log' : d.id === 'board' ? open === 'board' && boardPage !== 'log' : open === d.id, alert = alerts[d.id], isNew = fresh.has(d.id) && !on, faded = dim.has(d.id) && !on && !alert;
    const Host = mode === 'menus' ? PortalTip : HoverHost;   // the phone strip scrolls and clips, so its cards are portaled to the page
    return <Host key={d.id} up scale={scale} align="center" delay={BAR_TIP_DELAY} touch={false} card={<>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: tv.font('title'), fontWeight: T.weight.semi }}>
        <BarIcon id={d.id} /><span>{d.title}</span>
        <kbd style={{ marginLeft: 'auto', fontFamily: T.font.mono, fontSize: tv.font('fine'), border: `1px solid ${T.color.lineStrong}`, borderRadius: 4, padding: '1px 6px', color: tv.color('dim') }}>{d.key}</kbd>
      </div>
      <div style={{ color: tv.color('dim') }}>{d.blurb}</div>
      {alert && <div style={{ color: tv.color(alert) }}>{GLYPH[alert]} {alert === 'bad' ? 'Needs you now' : 'Worth a look'}{why[d.id] ? `: ${why[d.id]}` : ''}</div>}
      {isNew && <div style={{ color: tv.color('info') }}>{T.glyph.info} New: this just became useful</div>}
      {faded && <div style={{ color: tv.color('dim') }}>Nothing to show here yet. It fills in as you play.</div>}
    </>}>
      <button type="button" data-testid={`bar-${d.id}`} data-open={on ? '1' : '0'} aria-pressed={on} aria-label={`${d.title} (${d.key})`} onPointerEnter={() => warmDrawer(d.id)} onMouseDown={noFocus} onClick={() => toggle(d.id)}
        style={{ ...base, flexDirection: 'column', gap: 2, width: labels ? 54 : 36, height: 40, background: on ? tv.color('accent') : 'transparent', color: on ? tv.color('onAccent') : tv.color('text'), opacity: faded ? 0.62 : 1, fontSize: tv.font('fine'), fontWeight: T.weight.semi, lineHeight: 1, boxShadow: on ? tv.shadow(1) : 'none' }}>
        <BarIcon id={d.id as BarIconId} size={labels ? 17 : 18} />
        {labels && <span>{d.label}</span>}
        {alert && <span aria-hidden data-testid={`bar-${d.id}-alert`} style={{ position: 'absolute', top: 1, right: 3, fontSize: 12, lineHeight: 1, color: on ? tv.color('onAccent') : TONE[alert], textShadow: on ? 'none' : '0 0 3px rgba(0,0,0,.9)' }}>{GLYPH[alert]}</span>}
        {isNew && !alert && <span aria-hidden data-testid={`new-${d.id}`} style={{ position: 'absolute', top: 3, right: 5, width: 6, height: 6, borderRadius: 3, background: tv.color('info') }} />}
      </button>
    </Host>;
  };

  const small = (key: string, icon: BarIconId, label: string, tip: string, on: boolean, click: () => void, testid?: string): ReactNode =>
    <HoverHost key={key} up scale={scale} align="center" delay={BAR_TIP_DELAY} touch={false} card={<><div style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi }}>{label}</div><div style={{ color: tv.color('dim') }}>{tip}</div></>}>
      <button type="button" data-testid={testid} aria-pressed={on} aria-label={label} onMouseDown={noFocus} onClick={click}
        style={{ ...base, width: 32, height: 32, background: on ? tv.color('accent') : 'transparent', color: on ? tv.color('onAccent') : tv.color('text') }}><BarIcon id={icon} size={17} /></button>
    </HoverHost>;

  const views = VIEWS.map(([v, label, tip]) => small(v, VIEW_ICON[v], label, tip, w.buildingView === v, () => w.setBuildingView(v), `bar-view-${v}`));
  const underground = small('ug', 'underground', 'Underground', 'See-through ground, bunker rooms cut open (U). It switches itself off when you put the bunker tool down.', w.underground, () => w.setUnderground(!w.underground), 'bar-underground');
  const cams = CAMERAS.map(([m, label]) => small(m, CAM_ICON[m], label, CAMERA_TIP[m], w.cameraMode === m, () => w.setCameraMode(m), `bar-cam-${m}`));
  /** The View button says what it is: icon over the word on a phone (where the bar has no room for more), icon alone on a wide bar. Its card stays away while its own box is open. */
  const viewBtn = <HoverHost key="view" up scale={scale} align="center" delay={BAR_TIP_DELAY} touch={false} off={w.viewOpen} card={<><div style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi }}>View settings</div><div style={{ color: tv.color('dim') }}>Season and weather look, graphics quality, frame rate, sightline and terrain overlays, blueprint, property line, photo mode</div></>}>
    <button type="button" data-testid="view-toggle" aria-pressed={w.viewOpen} aria-label="View settings" onMouseDown={noFocus} onClick={() => w.setViewOpen(!w.viewOpen)}
      style={{ ...base, flexDirection: 'column', gap: 2, width: mode === 'menus' ? 40 : 32, height: mode === 'menus' ? 40 : 32, fontSize: tv.font('fine'), fontWeight: T.weight.semi, lineHeight: 1, background: w.viewOpen ? tv.color('accent') : 'transparent', color: w.viewOpen ? tv.color('onAccent') : tv.color('text') }}>
      <BarIcon id="view" size={mode === 'menus' ? 16 : 17} />{mode === 'menus' && <span aria-hidden>View</span>}
    </button>
  </HoverHost>;
  const hideSmall = small('hide', w.hudHidden ? 'show' : 'hide', w.hudHidden ? 'Show panels (H)' : 'Hide panels (H)', 'Hide or show the panels to see the whole map (H)', w.hudHidden, () => w.setHudHidden(!w.hudHidden), 'bar-hide');
  /** While the panels are hidden (the start on a phone) the way back says so in words: an eye icon alone left a new phone player with a bare map and no Build button. */
  const hideBtn = hidden0 ? <HoverHost key="hide" up scale={scale} align="center" delay={BAR_TIP_DELAY} touch={false} card={<><div style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi }}>Show panels (H)</div><div style={{ color: tv.color('dim') }}>Bring back Build, Family, Shop and the other panels.</div></>}>
    <button type="button" data-testid="bar-hide" aria-pressed aria-label="Show panels (H)" onMouseDown={noFocus} onClick={() => w.setHudHidden(false)}
      style={{ ...base, height: 32, gap: 5, padding: '0 10px', background: tv.color('accent'), color: tv.color('onAccent'), fontSize: tv.font('sm'), fontWeight: T.weight.semi }}><BarIcon id="show" size={17} />Panels</button>
  </HoverHost> : hideSmall;

  const popBtn = (id: 'look' | 'camera', icon: BarIconId, label: string, on: boolean, items: ReactNode) => <span key={id} style={{ position: 'relative', display: 'inline-flex' }}>
    <button type="button" data-testid={`bar-${id}-menu`} aria-expanded={menu === id} aria-label={label} title={label} onMouseDown={noFocus} onClick={() => setMenu(m => (m === id ? null : id))}
      style={{ ...base, width: 40, height: 32, gap: 2, background: on || menu === id ? tv.color('accent') : 'transparent', color: on || menu === id ? tv.color('onAccent') : tv.color('text') }}><BarIcon id={icon} size={17} /><span aria-hidden style={{ fontSize: 12 }}>▴</span></button>
    {menu === id && <div role="menu" data-testid="bar-popover" style={{ position: 'absolute', bottom: 'calc(100% + 8px)', left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 4, padding: 6, background: 'rgba(20,22,18,0.97)', border: `1px solid ${T.color.lineStrong}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2) }}>{items}</div>}
  </span>;

  const hidden = hidden0;
  return (
    <div ref={root} data-testid="action-bar" role="toolbar" aria-label="Panels and views" data-mode={mode}
      style={{ position: 'fixed', bottom: barBottom(tickerOn), left: '50%', transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'bottom center', zIndex: 3,
        height: BAR_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 2, padding: '0 8px', maxWidth: `${(vw - 2 * EDGE) / scale}px`,
        background: tv.color('panel'), border: `1px solid ${T.color.line}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2), color: tv.color('text'), fontFamily: tv.font('family'), width: 'max-content' }}>
      {!hidden && <>
        {/* on a phone the panel buttons do not all fit: they scroll sideways inside their own strip (the bar's popovers stay unclipped), with an edge cue */}
        {mode === 'menus'
          ? <PanelStrip maxWidth={Math.max(120, (vw - 2 * EDGE) / scale - 16 - PHONE_REST)}>{DRAWERS.filter(d => d.bar !== false).map(panelBtn)}</PanelStrip>
          : <div data-testid="bar-panels" style={{ display: 'flex', alignItems: 'flex-end', gap: labels ? 10 : 6 }}>
            {GROUPS.map(g => <div key={g} data-testid={`bar-group-${g}`} role="group" aria-label={GROUP_LABEL[g]} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 3, ...(g !== GROUPS[0] ? { borderLeft: `1px solid ${T.color.line}`, paddingLeft: labels ? 8 : 4 } : {}) }}>
              {labels && <span style={{ fontSize: tv.font('fine'), color: tv.color('dim'), whiteSpace: 'nowrap', lineHeight: 1, letterSpacing: 0.3, paddingLeft: 2 }}>{GROUP_LABEL[g]}</span>}
              <div style={{ display: 'flex', gap: 2 }}>{DRAWERS.filter(d => d.bar !== false && d.group === g).map(panelBtn)}</div>
            </div>)}
          </div>}{sep}
      </>}
      {mode === 'menus'
        ? <>{popBtn('look', 'look', 'Views: Walls, Cutaway, X-ray, Underground', w.buildingView !== 'full' || w.underground, <>{views}{underground}</>)}{popBtn('camera', 'camera', 'Camera: Diorama, Walk, Fly, Tour', w.cameraMode !== 'diorama', <>{cams}</>)}</>
        : <>{views}{underground}{sep}{cams}</>}
      {sep}{viewBtn}{hideBtn}
    </div>
  );
}
