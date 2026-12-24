/**
 * The compass: a small rose in the bottom right corner with its red point to true north, whichever side of the place the
 * county road is on (sim/compass.ts). A click turns the Diorama camera north up. The canvas turns it every frame through
 * `compassBus.ts`, straight on the element, so a moving camera never re-renders the HUD.
 */
import { useEffect, useRef } from 'react';
import { useWorldStore } from '../../store/worldStore';
import { barBottom } from './drawerRegistry';
import { T, tv } from './tokens';
import { compassBus } from './compassBus';
import { bearingWord } from '../../sim/compass';

export function Compass({ tickerOn }: { tickerOn: boolean }) {
  const scale = useWorldStore(s => s.uiScale), diorama = useWorldStore(s => s.cameraMode === 'diorama');
  const rose = useRef<SVGGElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => compassBus.listen(deg => {
    rose.current?.setAttribute('transform', `rotate(${-deg} 22 22)`);
    const say = `Compass: looking ${bearingWord(deg)}${diorama ? '. Click to turn north up' : ''}`;
    if (btn.current && btn.current.title !== say) { btn.current.title = say; btn.current.setAttribute('aria-label', say); }
  }), [diorama]);
  return <button ref={btn} type="button" data-testid="compass" aria-label="Compass" onMouseDown={e => e.preventDefault()} onClick={() => compassBus.faceNorth?.()}
    style={{ position: 'fixed', right: T.edge, bottom: barBottom(tickerOn), width: 44, height: 44, padding: 0, zIndex: 2, transform: `scale(${scale})`, transformOrigin: 'bottom right', border: `1px solid ${T.color.line}`, borderRadius: 22, background: tv.color('panel'), opacity: 0.85, cursor: diorama ? 'pointer' : 'default' }}>
    <svg width={42} height={42} viewBox="0 0 44 44" aria-hidden style={{ display: 'block' }}>
      <g ref={rose}>
        {[90, 180, 270].map(a => <line key={a} x1={22} y1={4} x2={22} y2={8} stroke={T.color.dim} strokeWidth={1.4} transform={`rotate(${a} 22 22)`} />)}
        <path d="M22 13.5 L26.2 23 L17.8 23 Z" fill={T.color.bad} />
        <path d="M22 34 L26.2 23 L17.8 23 Z" fill={T.color.dim} />
        <text x={22} y={11.8} textAnchor="middle" fontSize={10.5} fontWeight={700} fill={T.color.text} fontFamily="inherit">N</text>
      </g>
    </svg>
  </button>;
}
