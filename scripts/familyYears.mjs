/** Reads two runs of scripts/familyYears.test.ts and prints the before/after table: node scripts/familyYears.mjs before.jsonl after.jsonl */
import { readFileSync } from 'node:fs';

const read = f => readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const A = read(process.argv[2]), B = read(process.argv[3]);
const keep = new Set(A.map(r => r.seed).filter(x => B.some(r => r.seed === x)));
const sum = xs => xs.reduce((a, b) => a + b, 0);
const avg = xs => (xs.length ? sum(xs) / xs.length : 0);
const med = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const usd = n => '$' + n.toLocaleString('en-US');
const POP = new Set(['gate', 'raid', 'card']);
const cardDays = r => r.ev.filter(e => POP.has(e[1])).map(e => e[0]);
const quiet = r => { let a = 0, best = 0; for (const d of [...cardDays(r), r.days]) { best = Math.max(best, d - a); a = d; } return best; };
const busy = r => { const d = cardDays(r); let best = 0; for (let i = 0, j = 0; i < d.length; i++) { while (d[i] - d[j] >= 30) j++; best = Math.max(best, i - j + 1); } return best; };
const kind = (rs, k) => sum(rs.map(r => r.cards.filter(c => c.includes(k)).length));
const atYear = (rs, y) => { const xs = rs.filter(r => r.cash[y - 1] !== undefined).map(r => r.cash[y - 1]); return usd(med(xs)) + ' (' + xs.length + ' games)'; };

const ROWS = [
  ['games (wiped)', rs => rs.length + ' (' + rs.filter(r => r.wiped).length + ')'],
  ['mean days played', rs => Math.round(avg(rs.map(r => r.days)))],
  ['deaths in year 1', rs => sum(rs.map(r => r.year1))],
  ['deaths in all', rs => sum(rs.map(r => r.deaths))],
  ['median cash after year 1', rs => atYear(rs, 1)],
  ['median cash after year 5', rs => atYear(rs, 5)],
  ['median cash after year 15', rs => atYear(rs, 15)],
  ['births', rs => sum(rs.map(r => r.births))],
  ['weddings', rs => sum(rs.map(r => r.weddings))],
  ['children grown', rs => sum(rs.map(r => r.grown.length))],
  ['best skill at 18, mean', rs => avg(rs.flatMap(r => r.grown.map(g => Math.max(...g)))).toFixed(2)],
  ['all eight skills at 18, mean sum', rs => avg(rs.flatMap(r => r.grown.map(sum))).toFixed(1)],
  ['longest spell with no card, mean (worst)', rs => Math.round(avg(rs.map(quiet))) + ' (' + Math.max(0, ...rs.map(quiet)) + ') days'],
  ['most cards in any 30 days, mean', rs => avg(rs.map(busy)).toFixed(1)],
  ['family cards', rs => kind(rs, 'courtship') + ' courtship, ' + kind(rs, 'apprentice') + ' apprentice'],
];
for (const d of ['all', 'cozy', 'standard', 'hardcore']) {
  const pick = rs => rs.filter(r => keep.has(r.seed) && (d === 'all' || r.difficulty === d));
  console.log('\n**' + d + '**\n\n| | before | after |\n|---|---|---|');
  for (const [name, f] of ROWS) console.log('| ' + name + ' | ' + f(pick(A)) + ' | ' + f(pick(B)) + ' |');
}
