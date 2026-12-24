/**
 * Small first-time-player feedback (docs/DECISIONS.md, "Onboarding fixes"): the reason a spot is refused, next to the pointer; a one-line
 * toast for a refused click (never a modal); and the new-game welcome card (the clock starts paused).
 */
import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { KIT } from '../../game/buildkit/kit';
import { useWorldStore } from '../../store/worldStore';
import { useBattleStore } from '../../store/battleStore';
import { useCutsceneView } from '../../store/cutsceneStore';
import { panel } from './style';
import { T, tv } from './tokens';
import { TOP_BAR } from './drawerRegistry';
import { useDrawerStore } from '../../store/drawerStore';
import { GUIDE_STEPS, ROOF_STEP_SHORT_OF_BEDS, openingStep, stepButton, stepCounter } from './firstDayGuide';
import { useGuideStore, wireGuideContext } from '../../store/guideStore';
import { HOME_BEDS, isHome } from '../../sim/blueprints';
import { daysOfFood } from '../../sim/needs';

/** The refusal reason beside the pointer while a build tool is armed and the spot under it is not allowed. */
export function CursorHint() {
  const tool = useGameStore(g => g.tool), why = useGameStore(g => g.toolProblem);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const armed = !!tool && !!KIT[tool];
  useEffect(() => {
    if (!armed) return;
    const move = (e: PointerEvent) => setAt(e.target instanceof HTMLCanvasElement ? { x: e.clientX, y: e.clientY } : null);
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [armed]);
  if (!armed || !why || !at) return null;   // (a stale position is ignored once the tool is put away)
  const right = at.x > window.innerWidth - 340;
  return <div data-testid="cursor-hint" style={{ position: 'fixed', left: right ? undefined : at.x + 16, right: right ? window.innerWidth - at.x + 16 : undefined, top: at.y + 18, maxWidth: 300, pointerEvents: 'none', zIndex: 20, background: 'rgba(120,30,24,0.92)', color: '#fff', borderRadius: 6, padding: '4px 8px', fontSize: 12.5, boxShadow: '0 1px 4px rgba(0,0,0,0.5)' }}>{why}</div>;
}

/** What to do while a line tool (wall, fence, pipe, tunnel) is armed: one clear bar, big enough to read, with the live length and cost under it. */
export const LINE_TOOL_HELP = 'Click points along the line. Double-click to finish. Esc to cancel';
export function LineToolBar() {
  const tool = useGameStore(g => g.tool), live = useGameStore(g => g.toolProblem), welcome = useGameStore(g => g.welcome);
  if (!tool || !tool.startsWith('fence:')) return null;
  return <div data-testid="line-tool-bar" role="status" style={{ ...panel, position: 'fixed', top: welcome ? 168 : 100, left: '50%', transform: 'translateX(-50%)', zIndex: 16, pointerEvents: 'none', border: '2px solid #ffd27a', padding: '10px 18px', maxWidth: 'min(640px, calc(100vw - 40px))', textAlign: 'center', boxShadow: '0 4px 18px rgba(0,0,0,0.5)' }}>
    <div style={{ fontSize: 17, fontWeight: 700, color: '#ffe3a3' }}>{LINE_TOOL_HELP}</div>
    {live && <div style={{ fontSize: 13, marginTop: 4, color: '#e8dcc0' }}>{live}</div>}
  </div>;
}

/** A one-line notice under the top bar that fades by itself. */
export function ToastLine() {
  const t = useGameStore(g => g.toast), welcome = useGameStore(g => g.welcome);
  if (!t) return null;
  return <div key={t.id} role="status" data-testid="toast" style={{ ...panel, position: 'fixed', top: welcome ? 118 : 62, left: '50%', transform: 'translateX(-50%)', zIndex: 25, pointerEvents: 'none', border: '1px solid #c8603f', maxWidth: 'min(520px, calc(100vw - 40px))', textAlign: 'center' }}>{t.text}</div>;
}

/**
 * The new game starts paused: one line says what to do first. Classic floats it over everything; layout A (`queued`) draws it as a
 * card in the overlay queue (sim/overlayQueue.ts: it waits for any decision, the recap and the new-game screen) under the top bar.
 */
export function WelcomeCard({ queued = false }: { queued?: boolean }) {
  const on = useGameStore(g => g.welcome), setWelcome = useGameStore(g => g.setWelcome), setSpeed = useGameStore(g => g.setSpeed);
  const scale = useWorldStore(w => w.uiScale);
  const fighting = useBattleStore(b => !!b.battle), cut = useCutsceneView(c => !!c.view), raiding = fighting || cut;   // a raid is playing: the welcome waits (it is still there after)
  if (!on || raiding) return null;
  if (queued) return <GuideCard scale={scale} />;
  return <div data-testid="welcome" style={{ ...panel, position: 'fixed', left: '50%', ...(typeof window !== 'undefined' && window.innerWidth < 800 ? { bottom: 70 } : { top: 62 }), transform: 'translateX(-50%)', zIndex: 15, display: 'flex', gap: 10, alignItems: 'center', border: '1px solid #b9a36a', maxWidth: 'min(560px, calc(100vw - 40px))' }}>
    <span>Welcome. The clock is paused: look around, then follow the <b>Get operational</b> goals on the left, one at a time. Press play when you are ready.</span>
    <button style={{ cursor: 'pointer' }} onClick={() => setSpeed(1)}>Start</button>
    <button style={{ cursor: 'pointer' }} title="Close this and keep the clock paused" onClick={() => setWelcome(false)}>×</button>
  </div>;
}

/** The welcome card for layout A: three short steps (welcome, the top bar, the bottom bar), skippable at any point. Ringing the bar buttons is a style rule while step 3 is up. */
/** How long the welcome tips stay up on their own (ms of being on screen). */
export const WELCOME_MS = 180_000;
wireGuideContext();
function GuideCard({ scale }: { scale: number }) {
  const setSpeed = useGameStore(g => g.setSpeed), setWelcome = useGameStore(g => g.setWelcome);
  // a roof for everyone: staked homes count (a start with a trailer that sleeps four is still a family of five without a bed)
  const hasHome = useGameStore(g => g.game.structures.reduce((n, x) => n + (isHome(x.kind) ? HOME_BEDS[x.kind] ?? 0 : 0), 0) >= g.game.people.length), someBeds = useGameStore(g => g.game.structures.some(x => isHome(x.kind) && (HOME_BEDS[x.kind] ?? 0) > 0)), foodDays = useGameStore(g => daysOfFood(g.game)), running = useGameStore(g => g.game.clock.speed > 0);
  // the steps are done by doing them: a home staked, the supplies panel opened (or plenty of food), the clock started
  const openedSupplies = useGuideStore(g => g.openedSupplies);
  const skipped = useGuideStore(g => g.skipped), skip = useGuideStore(g => g.skip), tool = useGameStore(g => g.tool);
  const i = Math.max(openingStep({ hasHome, openedSupplies, foodDays: Number.isFinite(foodDays) ? foodDays : 999, running }) ?? GUIDE_STEPS.length - 1, skipped);
  useEffect(() => { if (running) setWelcome(false); }, [running, setWelcome]);
  useEffect(() => { const id = setTimeout(() => setWelcome(false), WELCOME_MS); return () => clearTimeout(id); }, [setWelcome]);
  const [first] = useState(i);   // (the step shown at first sight numbers the counter)
  const step = GUIDE_STEPS[i];
  if (tool) return null;   // a build tool is armed: the card would sit over the placement
  const btn = { cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit', padding: '5px 12px', borderRadius: tv.radius('control'), border: `1px solid ${T.color.lineStrong}`, background: tv.color('control'), color: tv.color('text') } as const;
  const main = { ...btn, fontWeight: T.weight.semi, border: 0, background: tv.color('accent'), color: tv.color('onAccent') } as const;
  const go = stepButton(step.id);
  const parts = (step.id === 'roof' && someBeds ? ROOF_STEP_SHORT_OF_BEDS : step.text).split(/\*\*(.+?)\*\*/g);
  return <div data-testid="welcome" data-step={step.id} style={{ position: 'fixed', left: '50%', top: TOP_BAR.top + T.size.bar * scale + TOP_BAR.gap, transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'top center', zIndex: 6, display: 'flex', flexDirection: 'column', gap: 8,
    background: tv.color('panel'), border: `1px solid ${tv.color('accent')}`, borderRadius: tv.radius('panel'), boxShadow: tv.shadow(2), padding: '10px 12px', color: tv.color('text'), fontFamily: tv.font('family'), fontSize: tv.font('body'), width: 'max-content', maxWidth: 'min(520px, calc(100vw - 800px))', minWidth: 300 }}>
    {step.ring && <style>{step.ring.map(t => `[data-testid="${t}"]`).join(',') + ' { outline: 2px solid ' + tv.color('accent') + '; outline-offset: 2px; border-radius: 8px; }'}</style>}
    <span>{parts.map((p, n) => (n % 2 ? <b key={n}>{p}</b> : p))}</span>
    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <span style={{ color: tv.color('dim'), fontSize: tv.font('fine'), marginRight: 'auto' }}>{stepCounter(i, first)}</span>
      {i < GUIDE_STEPS.length - 1 && <button type="button" data-testid="welcome-skip" onMouseDown={e => e.preventDefault()} style={{ ...btn, border: 0, background: 'transparent', color: tv.color('dim'), textDecoration: 'underline', padding: '5px 6px' }} onClick={skip}>Skip this step</button>}
      <button type="button" data-testid={go.drawer ? 'welcome-open' : 'welcome-start'} onMouseDown={e => e.preventDefault()} style={main} onClick={() => (go.drawer ? useDrawerStore.getState().show(go.drawer) : setSpeed(1))}>{go.label}</button>
      <button type="button" aria-label="Skip the tips" title="Skip the tips and keep the clock paused (Esc)" onMouseDown={e => e.preventDefault()} style={{ ...btn, padding: '5px 9px' }} onClick={() => setWelcome(false)}>{'\u00D7'}</button>
    </span>
  </div>;
}
