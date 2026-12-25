import { creekDist, creekU, creekAt } from '../sim/creekLine';
import { fromCompass, quarterTurns, toCompass, turnWords } from '../sim/compass';
import { parcelFor, roadPlanFor } from '../sim/roadState';
import { pinSeed } from '../sim/lotSeed';
import { countyRoad, pastRoadEnd } from '../game/region/countyRoad';
import { pickCamp } from '../game/parcel/campSpot';
import { useEffect, useMemo, useRef } from 'react';
import { profileChart, siteLot, terrainFacts } from '../sim/lotListing';

import { siteFacts, type Site } from '../sim/site';
import { hasFarmPond } from '../sim/farmPond';
import { feetText, lengthText } from '../sim/units';

const C = { line: 'rgba(255,255,255,0.09)', dim: 'rgba(238,238,238,0.62)', gold: '#d8c9a0', good: '#a8d080', bad: '#f0a080', ground: '#7c6a4c', groundTop: '#a89868', water: '#4d86b8' };

/** The ground's cross-section through the camp pad: land, water, the pad and the road end. */
export function ProfileSvg({ site }: { site: Site }) {
  const ch = useMemo(() => profileChart(site, 64), [site]);
  if (!ch) return null;
  const W = 300, Hh = 106, top = 14, bot = 72, L = ch.lengthM || 1;
  const range = Math.max(ch.maxM, 24);
  const X = (d: number) => 4 + (d / L) * (W - 8), Y = (m: number) => bot - (m / range) * (bot - top);
  const line = ch.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.yM).toFixed(1)}`).join(' ');
  const area = `${line} L${X(L)},${bot + 6} L${X(0)},${bot + 6} Z`;
  const exag = ((bot - top) / range) / ((W - 8) / L);
  // (a water level under the chart's floor draws as no water, not a rect of negative height)
  const lake = ch.waterM !== null ? Math.min(bot + 6, Math.max(top, Y(ch.waterM))) : null;
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" role="img" aria-label="Cross-section of the land" style={{ display: 'block', background: 'rgba(0,0,0,0.18)', borderRadius: 6 }}>
      {lake !== null && <rect x={X(0)} y={lake} width={X(L) - X(0)} height={bot + 6 - lake} fill={C.water} opacity={0.55} />}
      <path d={area} fill={C.ground} opacity={0.85} />
      <path d={line} fill="none" stroke={C.groundTop} strokeWidth={1.4} />
      {ch.pts.map((p, i) => p.wet && lake === null ? <circle key={i} cx={X(p.d)} cy={Y(p.yM) - 1} r={1.6} fill={C.water} /> : null)}
      {/* the camp pad */}
      <g transform={`translate(${X(ch.padAt)},${Y(ch.pts[Math.min(ch.pts.length - 1, Math.round(ch.padAt / L * (ch.pts.length - 1)))].yM)})`}>
        <path d="M0,0 L0,-9" stroke={C.gold} strokeWidth={1.2} /><path d="M0,-9 L7,-7 L0,-5 Z" fill={C.gold} />
      </g>
      <text x={4} y={Hh - 4} fontSize={12} fill={C.dim}>{ch.axis === 'W-E' ? 'back of the place' : turnWords('south', site)}</text>
      <text x={W - 4} y={Hh - 4} fontSize={12} fill={C.dim} textAnchor="end">{ch.axis === 'W-E' ? 'county road' : turnWords('north', site)}</text>
      <text x={W / 2} y={Hh - 21} fontSize={12} fill={C.dim} textAnchor="middle">{lengthText(L)}{exag > 1.25 ? ` · height ×${exag.toFixed(1)}` : ''}</text>
      <text x={4} y={11} fontSize={12} fill={C.gold}>{feetText(ch.maxM)}</text>
    </svg>
  );
}

/** A small isometric view of the lot (shaded quads, back to front; no WebGL: the card is a button in a list). North is up-left (up-right corner is east); the county road is the gray line along its own side. */
export function LotPreview({ site, width = 240, height = 120 }: { site: Site; width?: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lot = useMemo(() => siteLot(site), [site]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !lot) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = width * dpr; cv.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const f = lot.field, r = site.home, W0 = r.x1 - r.x0, D0 = r.z1 - r.z0;
    // (the grid is laid on the compass: a place whose road is on the north shows its road on the north)
    const q = quarterTurns(site), odd = q % 2 === 1, W = odd ? D0 : W0, D = odd ? W0 : D0, mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2;
    const at = (i: number, j: number): [number, number] => { const [dx, dz] = fromCompass(q, W * (i / N - 0.5), D * (j / M - 0.5)); return [mx + dx, mz + dz]; };
    const N = 36, M = Math.max(12, Math.min(48, Math.round(N * D / W)));
    const hs: number[][] = [];
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= M; j++) { const row: number[] = []; for (let i = 0; i <= N; i++) { const [gx, gz] = at(i, j), h = f.h(gx, gz); row.push(h); lo = Math.min(lo, h); hi = Math.max(hi, h); } hs.push(row); }
    const lake = f.lake ? f.lake.y : null;
    // isometric: x east (right-down), z south (left-down); the ground drawn at its true height scaled so the relief reads (about 45 % of the depth)
    const cos = Math.cos(Math.PI / 6), sin = 0.5, span = Math.max(1, hi - lo);
    const k = Math.min(3, Math.max(0.6, (Math.min(W, D) * 0.45) / span)) * 0.5;
    const raw = (i: number, j: number, h: number): [number, number] => { const u = i / N * W, v = j / M * D; return [(u - v) * cos, (u + v) * sin - (h - lo) * k]; };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [i, j] of [[0, 0], [N, 0], [0, M], [N, M]]) for (const h of [lo, hi]) { const [x, y] = raw(i, j, h); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sc = Math.min((width - 10) / (x1 - x0), (height - 10) / (y1 - y0));
    const P = (i: number, j: number, h: number): [number, number] => { const [x, y] = raw(i, j, h); return [5 + (x - x0) * sc + ((width - 10) - (x1 - x0) * sc) / 2, 5 + (y - y0) * sc + ((height - 10) - (y1 - y0) * sc) / 2]; };
    const cr = f.creek;
    // back to front: the far corner is (0, 0), the near one (N, M)
    for (let d = 0; d < N + M - 1; d++) for (let j = Math.max(0, d - N + 1); j <= Math.min(M - 1, d); j++) {
      const i = d - j;
      const h00 = hs[j][i], h10 = hs[j][i + 1], h01 = hs[j + 1][i], h11 = hs[j + 1][i + 1], h = (h00 + h10 + h01 + h11) / 4;
      const dx = (h10 + h11 - h00 - h01) / 2 / (W / N), dz = (h01 + h11 - h00 - h10) / 2 / (D / M), slope = Math.hypot(dx, dz);
      const wet = lake !== null && h < lake + 0.02;
      const [x, z] = at(i + 0.5, j + 0.5);
      const inCreek = !!cr && creekDist(cr, x, z) < cr.halfWidth + 0.6 && h < cr.bedY(creekU(cr, x, z)) + 0.7;
      // light from the north-west: faces that fall toward the viewer (south-east) are in shade
      const lit = Math.max(0.55, Math.min(1.35, 1.0 + 0.9 * (-dx * 0.6 - dz * 0.5)));
      let col: string;
      if (wet || inCreek) col = `rgb(${Math.round(64 * lit)},${Math.round(124 * lit)},${Math.round(182 * lit)})`;
      else if (slope > 0.75) col = `rgb(${Math.round(150 * lit)},${Math.round(136 * lit)},${Math.round(118 * lit)})`;
      else if (slope > 0.3) col = `rgb(${Math.round(104 * lit)},${Math.round(120 * lit)},${Math.round(72 * lit)})`;
      else col = `rgb(${Math.round(132 * lit)},${Math.round(160 * lit)},${Math.round(92 * lit)})`;
      const lvl = (hh: number) => (wet ? Math.max(lake!, hh) : hh);
      const a = P(i, j, lvl(h00)), b = P(i + 1, j, lvl(h10)), c = P(i + 1, j + 1, lvl(h11)), e = P(i, j + 1, lvl(h01));
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(e[0], e[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // the county road along its side of the place
    ctx.strokeStyle = 'rgba(214,208,196,0.95)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let k = 0; k <= 24; k++) { const [e, s] = toCompass(q, r.x1 - mx, D0 * (k / 24 - 0.5)), i = (e / W + 0.5) * N, j = (s / D + 0.5) * M, p = P(i, j, f.h(r.x1, mz + D0 * (k / 24 - 0.5))); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.stroke();
    // the camp pad
    const pad = lot.stats.pad, [pe, ps] = toCompass(q, pad[0] - mx, pad[1] - mz), pp = P((pe / W + 0.5) * N, (ps / D + 0.5) * M, f.h(pad[0], pad[1]));
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pp[0], pp[1]); ctx.lineTo(pp[0], pp[1] - 9); ctx.stroke();
    ctx.fillStyle = '#d8c9a0'; ctx.beginPath(); ctx.arc(pp[0], pp[1] - 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }, [lot, site, width, height]);
  if (!lot) return null;
  return <canvas ref={ref} style={{ width: '100%', aspectRatio: `${width} / ${height}`, display: 'block', borderRadius: 6, background: 'rgba(0,0,0,0.18)' }} aria-label="A small view of the land" />;
}

/** The plan of a listing from above, north up: its own woods, creek, county road, the drive's line and the house site, read from the very ground the game will build. */
export function LotPlan({ site, seed }: { site: Site; seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const S = 132, dpr = Math.min(2, window.devicePixelRatio || 1), q = quarterTurns(site), r = site.home;
    cv.width = cv.height = S * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const p = parcelFor(site, seed), plan = roadPlanFor(site, seed, p), county = countyRoad(site.region, pinSeed(site, seed), site.layout), camp = pickCamp(p, r);
    const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2, span = Math.max(r.x1 - r.x0, r.z1 - r.z0) + 30, k = S / span;
    const px = (x: number, z: number): [number, number] => { const [e, s] = toCompass(q, x - mx, z - mz); return [S / 2 + e * k, S / 2 + s * k]; };
    const n = 44, c = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const [dx, dz] = fromCompass(q, ((i + 0.5) * c - S / 2) / k, ((j + 0.5) * c - S / 2) / k), x = mx + dx, z = mz + dz, g = p.natural(x, z);
      const wet = p.openWater(x, z, 0.8), t = Math.min(1, g.forest * 1.15);
      ctx.fillStyle = wet ? '#4d86b8' : `rgb(${Math.round(140 - 82 * t)},${Math.round(154 - 62 * t)},${Math.round(98 - 44 * t)})`;
      ctx.fillRect(i * c, j * c, c + 0.6, c + 0.6);
    }
    const line = (pts: Array<[number, number]>, col: string, w: number) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((a, i) => { const [X, Y] = px(a[0], a[1]); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.stroke(); };
    if (p.hasStream && !(p.relief === 'bajada' && !p.creekHome)) line(Array.from({ length: 80 }, (_, i) => creekAt(p.creek, -40 + i * 2)), '#5f9ccf', 2.2);
    line(Array.from({ length: 70 }, (_, i): [number, number] => { const z = mz - 100 + i * 3; return [county.x(z), z]; }).filter(a => !pastRoadEnd(county, a[1])), '#e2dccb', 3);
    if (county.end?.kind === 'dead') { const [ex, ey] = px(county.x(county.end.z), county.end.z); ctx.fillStyle = '#e2dccb'; ctx.beginPath(); ctx.arc(ex, ey, 3.4, 0, Math.PI * 2); ctx.fill(); }
    if (county.side) { const sd = county.side; line(Array.from({ length: 51 }, (_, i): [number, number] => { const a = Math.max(sd.x0, mx - span), b = Math.min(sd.x1, mx + span), x = a + (b - a) * i / 50; return [x, sd.z(x)]; }), '#e2dccb', 2.6); }
    line(plan.pts.map(a => [a.x, a.z]), '#c9b88e', 1.6);
    line([[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1], [r.x0, r.z0]], 'rgba(255,240,200,0.75)', 1);
    const [hx, hy] = px(camp.x, camp.z);
    ctx.fillStyle = '#b5452f'; ctx.fillRect(hx - 3.5, hy - 3, 7, 6); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(hx - 3.5, hy - 3, 7, 6);
    ctx.fillStyle = 'rgba(20,24,20,0.7)'; ctx.fillRect(3, 3, 17, 22); ctx.fillStyle = '#fff'; ctx.font = '700 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', 11.5, 23);
    ctx.beginPath(); ctx.moveTo(11.5, 5); ctx.lineTo(15, 12); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
  }, [site, seed]);
  return <canvas ref={ref} style={{ width: 132, height: 132, borderRadius: 6, alignSelf: 'center' }} role="img" aria-label={`Plan of the place, north up. ${siteFacts(site, hasFarmPond({ site, seed }))[0].value}`} />;
}

/** The terrain block of a listing card: the preview, the cross-section and the plain-language rows. */
export function LotTerrain({ site }: { site: Site }) {
  if (!site.lot) return null;
  const facts = terrainFacts(site);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: `1px solid ${C.line}`, paddingTop: 6 }}>
      <LotPreview site={site} />
      <ProfileSvg site={site} />
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 10, rowGap: 3, fontSize: 12.5 }}>
        {facts.map(f => [
          <span key={f.label + 'l'} style={{ color: C.dim }}>{f.label}</span>,
          <span key={f.label + 'v'} style={{ color: f.tone === 'good' ? C.good : f.tone === 'bad' ? C.bad : '#eee' }}>{f.value}</span>,
        ])}
      </div>
    </div>
  );
}

