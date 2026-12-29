import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { newGame } from '../src/sim/state';
import { step } from '../src/sim/engine';
import { setAutopilot } from '../src/sim/autopilot';
const W = (...a: unknown[]) => appendFileSync('/tmp/claude-0/fair168/zz.txt', a.map(x => JSON.stringify(x)).join(' ') + '\n');
it('x', { timeout: 600000 }, () => { let g = newGame(11, 105, 2027); g.money = 60000; setAutopilot(g, 'steward'); for (let d = 0; d < 530; d++) { g.money = Math.max(g.money, 20000); g = step(g, 1); g.gate.pending = null; if (d > 497) W(d, g.log.filter(l => l.t > d - 0.3).map(l => l.text), g.fair?.at, g.fair?.plan, g.fair?.out?.day, g.fair?.went); } });
