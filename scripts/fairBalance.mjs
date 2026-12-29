/** Before and after table for the county fair, from two choice logs of scripts/longCard.test.ts (QUIET=...): node scripts/fairBalance.mjs before.jsonl after.jsonl */
import { readFileSync } from 'node:fs';

const [A, B] = process.argv.slice(2).map(f => readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
const POP = new Set(['gate', 'raid', 'card']);
const id = r => r.key.split('|').slice(1).join('|');
const after = new Map(B.map(r => [id(r), r]));
const pairs = A.filter(r => after.has(id(r))).map(r => [r, after.get(id(r))]);

/** The longest stretch of days with no card (`any`: with nothing at all happening). */
function spell(r, any) {
  const days = r.ev.filter(e => POP.has(e[1]) || (any && e[1] !== 'told')).map(e => e[0]).sort((x, y) => x - y);
  let most = 0, from = 0;
  for (const d of [...days, r.days]) { most = Math.max(most, d - from); from = d; }
  return most;
}
const known = v => v.filter(x => x !== null && x !== undefined);
const med = v => { const s = known(v).sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const avg = v => { const s = known(v); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; };
const usd = x => (x === null ? '-' : `$${(x / 1000).toFixed(1)}k`);
const f1 = x => (x === null ? '-' : x.toFixed(1));
/** Cash and mood compare the same game in both arms, at the years both reached. */
const at = (k, y, side, ps) => ps.filter(([p, q]) => p[k][y] !== undefined && q[k][y] !== undefined).map(p => p[side][k][y]);

console.log('| games | cash y3 / y5 / y10 / y14, mean | mood, mean of years 1 to 14 | deaths a game | wiped by year 15 | days lived, mean | longest spell with no card, median (worst) | with nothing at all, median | fairs a game | ribbons (blue) a fair | net cash a fair |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const g of ['cozy', 'standard', 'hardcore', 'all']) {
  const ps = pairs.filter(([p]) => g === 'all' || p.diff === g);
  if (!ps.length) continue;
  for (const side of [0, 1]) {
    const rs = ps.map(p => p[side]);
    const cash = [3, 5, 10, 14].map(y => usd(avg(at('cash', y, side, ps)))).join(' / ');
    const mood = avg(Array.from({ length: 14 }, (_, y) => at('mood', y + 1, side, ps)).flat());
    const deaths = avg(rs.map(r => r.ev.filter(e => e[1] === 'life' && e[2].startsWith('-')).reduce((x, e) => x - Number(e[2]), 0)));
    const card = rs.map(r => spell(r, false)), any = rs.map(r => spell(r, true));
    const sum = k => rs.reduce((x, r) => x + (r.fair ? r.fair[k] : 0), 0), went = sum('went');
    const fair = side && went ? `${f1(went / rs.length)} | ${f1(sum('ribbons') / went)} (${f1(sum('blue') / went)}) | $${Math.round(sum('net') / went)}` : '- | - | -';
    console.log(`| ${g} (${rs.length}), ${side ? 'after' : 'before'} | ${cash} | ${f1(mood)} | ${f1(deaths)} | ${rs.filter(r => r.wiped).length} | ${Math.round(avg(rs.map(r => r.days)))} | ${med(card)} (${Math.max(...card)}) | ${med(any)} | ${fair} |`);
  }
}
const all = k => B.reduce((x, r) => x + (r.fair ? r.fair[k] : 0), 0);
console.log(`\n${pairs.length} pairs; best of show ${all('best')} times; an empty house gone through ${all('burgled')} times.`);
