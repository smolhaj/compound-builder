/** Land page → What the land gives: game, forage and water by season, and the priced choices (sim/landReadout.ts). */
import type { GameState } from '../sim/state';
import { landGives } from '../sim/landReadout';
import { Row, Section } from './hud/common';

const usd = (n: number) => (n > 0 ? `$${n.toLocaleString('en-US')}` : 'no extra cost');

export function LandGivesPanel({ game }: { game: GameState }) {
  const g = landGives(game);
  return <>
    <Section title="Game and fish">{g.game.map(r => <Row key={r.label} label={r.label} value={r.value} tone={r.tone} />)}</Section>
    <Section title="Foraging">{g.forage.map(r => <Row key={r.label} label={r.label} value={r.value} tone={r.tone} />)}</Section>
    <Section title="Water">{g.water.map(r => <Row key={r.label} label={r.label} value={r.value} tone={r.tone} />)}</Section>
    <Section title="Choices">{g.choices.map(c => <Row key={c.label} label={c.label} value={`${c.have ? 'have it' : usd(c.usd)}: ${c.note}`} tone={c.have ? 'good' : undefined} />)}</Section>
  </>;
}
