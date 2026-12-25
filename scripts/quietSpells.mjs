/**
 * Reads the choice log of `scripts/longCard.test.ts` (QUIET=/tmp/q.jsonl) and prints, per game: the longest spell with no real choice (gate card,
 * decision card or a button on the card), the longest with no card at all, cards per year, popups in the busiest 30 days, cash and people.
 *   node scripts/quietSpells.mjs before.jsonl [after.jsonl] [--spells] [--limit=120]
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2), files = args.filter(a => !a.startsWith('--')), SPELLS = args.includes('--spells');
const LIMIT = Number(args.find(a => a.startsWith('--limit='))?.slice(8) ?? 120);
const POPUP = new Set(['gate', 'raid', 'card']), REAL = new Set(['gate', 'raid', 'card', 'press']);
const usd = n => (n == null ? '-' : `$${Math.round(n / 1000)}k`);

/** The stretches between the days in `days`, from day 0 to the end. */
function gaps(days, end) {
  const out = [];
  let a = 0;
  for (const d of [...days, end]) { out.push([a, d]); a = d; }
  return out;
}
const longest = (days, end) => gaps(days, end).reduce((m, g) => (g[1] - g[0] > m[1] - m[0] ? g : m), [0, 0]);
/** The most entries inside any 30 days. */
function busiest(days) {
  let best = 0;
  for (let i = 0, j = 0; i < days.length; i++) { while (days[i] - days[j] >= 30) j++; best = Math.max(best, i - j + 1); }
  return best;
}

for (const f of files) {
  console.log(`\n${f}`);
  for (const r of readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))) {
    const of = set => r.ev.filter(e => set.has(e[1])).map(e => e[0]);
    const real = of(REAL), pop = of(POPUP), up = longest(pop, r.days), any = longest(real, r.days);
    const per = Array.from({ length: Math.ceil(r.days / 365) }, (_, y) => pop.filter(d => Math.floor(d / 365) === y).length);
    const long = gaps(pop, r.days).filter(g => g[1] - g[0] > LIMIT);
    console.log(`${r.key} (${r.gate}, floor ${usd(r.floor)}) day ${r.days}${r.wiped ? ' WIPED' : ''}`);
    console.log(`   no choice at all ${any[1] - any[0]}d (from d${any[0]}); no card ${up[1] - up[0]}d (from d${up[0]}); spells with no card over ${LIMIT}d: ${long.length}; busiest 30 days ${busiest(pop)} cards`);
    console.log(`   cards a year ${per.join(' ')}; cash y5 ${usd(r.cash[5])} y10 ${usd(r.cash[10])} y20 ${usd(r.cash[20] ?? r.cash[19])}; people y5 ${r.people[5] ?? '-'} y10 ${r.people[10] ?? '-'} y20 ${r.people[20] ?? r.people[19] ?? '-'}`);
    if (!SPELLS) continue;
    const at = d => [...r.shut].reverse().find(x => x[0] <= d)?.[1] ?? '?';
    for (const [a, b] of long) {
      const inside = {};
      for (const [d, k, id] of r.ev) {
        if (d <= a || d >= b) continue;
        const n = k === 'ask' ? 'weekly asks' : k === 'press' ? 'card presses' : `${k} ${id}`;
        inside[n] = (inside[n] ?? 0) + 1;
      }
      const why = [...new Set([at(a), ...r.shut.filter(x => x[0] > a && x[0] < b).map(x => x[1])])];
      console.log(`   d${a} to d${b} (${b - a}d) [${why.join(' > ')}]: ${Object.entries(inside).map(([k, n]) => (n > 1 ? `${k} x${n}` : k)).join(', ') || 'nothing'}`);
    }
  }
}
