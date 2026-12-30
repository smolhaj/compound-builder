import type { CSSProperties } from 'react';

/** The gate card's window (border-box: the height limit has to count the padding, or a long card is 6 px taller than the window and loses its first and last line: play 189). */
export const gateBox: CSSProperties = { boxSizing: 'border-box', position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 502, maxWidth: 'calc(100vw - 32px)', background: 'rgba(24,22,18,0.97)', color: '#eee', border: '1px solid rgba(255,255,255,0.16)', borderRadius: 12, padding: '18px 20px', zIndex: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.55)', fontSize: 13.5, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' };
