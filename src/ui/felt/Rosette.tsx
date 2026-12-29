/** A fair ribbon drawn by hand in SVG: a pleated rosette, two tails with a swallow cut, the place in the middle. No image files. */
import type { CSSProperties } from 'react';

export type RibbonKind = 'best' | 'blue' | 'red' | 'white';
const COLOR: Record<RibbonKind, { a: string; b: string; tail: string; ink: string; mark: string }> = {
  best: { a: '#6b4596', b: '#8a63b5', tail: '#5a3880', ink: '#3a2358', mark: 'Best' },
  blue: { a: '#2456a6', b: '#3f78cc', tail: '#1d468a', ink: '#17386e', mark: '1st' },
  red: { a: '#a8322c', b: '#cc534a', tail: '#8c2823', ink: '#6e1d19', mark: '2nd' },
  white: { a: '#d9d5c8', b: '#f4f1e8', tail: '#c8c3b4', ink: '#5a5648', mark: '3rd' },
};
export const RIBBON_NAME: Record<RibbonKind, string> = { best: 'Best of show', blue: 'Blue ribbon', red: 'Red ribbon', white: 'White ribbon' };

export function Rosette({ kind, size = 56, style }: { kind: RibbonKind; size?: number; style?: CSSProperties }) {
  const c = COLOR[kind], n = 18, pts = (r0: number, r1: number) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? r0 : r1; return `${(32 + Math.cos(a) * r).toFixed(1)},${(30 + Math.sin(a) * r).toFixed(1)}`; }).join(' ');
  return (
    <svg width={size} height={size * 1.45} viewBox="0 0 64 93" role="img" aria-label={RIBBON_NAME[kind]} style={style}>
      <path d="M22 44 L12 88 L21 81 L29 90 L34 48 Z" fill={c.tail} />
      <path d="M42 44 L52 88 L43 81 L35 90 L30 48 Z" fill={c.a} />
      <polygon points={pts(24, 29)} fill={c.a} />
      {Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return <line key={i} x1={32 + Math.cos(a) * 15} y1={30 + Math.sin(a) * 15} x2={32 + Math.cos(a) * 26} y2={30 + Math.sin(a) * 26} stroke={c.tail} strokeWidth={1.2} />; })}
      <polygon points={pts(18, 21)} fill={c.b} />
      <circle cx={32} cy={30} r={14.5} fill="#f3e6c0" stroke="#c9a24a" strokeWidth={1.6} />
      <text x={32} y={kind === 'best' ? 33.8 : 34.4} textAnchor="middle" fontSize={kind === 'best' ? 10.5 : 12} fontWeight={700} fontFamily="Georgia, serif" fill={c.ink}>{c.mark}</text>
    </svg>
  );
}
