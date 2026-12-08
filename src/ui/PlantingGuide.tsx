/** The planting guide (sim/regionCalendar.ts): this region's frost dates, what to plant when on a year bar, and what fails here. Read-only. */
import { calendarOf, type GameState } from '../sim/state';
import { plantingGuide, type PlantWindow } from '../sim/regionCalendar';
import { seasonCue } from '../sim/seasonCues';
import { dateText } from '../sim/farmPlan';
import { Note, Row, Section } from './hud/common';
import { DIM, TONE } from './hud/style';
import { pluralize } from '../sim/words';

const MARK_COLOR: Record<string, string> = { thaw: '#b09870', last_frost: '#7fb8e0', first_frost: '#7fb8e0', first_snow: '#e8eef4' };
const pct = (d: number): number => ((d - 1) / 365) * 100;

/** One bar over the year: the span (it wraps past New Year), the frost ticks and today. */
function YearBar({ w, color, marks, today }: { w: { from: number; to: number }; color: string; marks: Array<{ id: string; doy: number }>; today: number }) {
  const spans: Array<[number, number]> = w.from <= w.to ? [[w.from, w.to]] : [[w.from, 365], [1, w.to]];
  return <div style={{ position: 'relative', height: 9, background: 'rgba(255,255,255,0.07)', borderRadius: 2, margin: '2px 0 3px' }}>
    {spans.map(([a, b], i) => <div key={i} style={{ position: 'absolute', left: `${pct(a)}%`, width: `${Math.max(0.8, pct(b + 1) - pct(a))}%`, top: 0, bottom: 0, background: color, borderRadius: 2, opacity: 0.85 }} />)}
    {marks.map(m => <div key={m.id} style={{ position: 'absolute', left: `${pct(m.doy)}%`, top: -1, bottom: -1, width: 1, background: MARK_COLOR[m.id] ?? '#fff', opacity: 0.8 }} />)}
    <div title="Today" style={{ position: 'absolute', left: `${pct(today)}%`, top: -2, bottom: -2, width: 2, background: '#fff' }} />
  </div>;
}

export function PlantingGuide({ game }: { game: GameState }) {
  const gd = plantingGuide(game), { doy } = calendarOf(game.clock), sc = seasonCue(game);
  const marks = gd.markers.map(m => ({ id: m.id, doy: m.doy }));
  const row = (w: PlantWindow) => {
    const now = w.from <= w.to ? doy >= w.from && doy <= w.to : doy >= w.from || doy <= w.to;
    return <div key={w.id} style={{ marginBottom: 5 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12.5 }}>
        <span style={{ fontWeight: 600 }}>{w.label}</span>
        <span style={{ color: now ? TONE.good : DIM, fontVariantNumeric: 'tabular-nums' }}>{now ? 'now: ' : ''}{dateText(w.from)} to {dateText(w.to)}</span>
      </div>
      <YearBar w={w} color={w.field ? '#c8b060' : '#78b060'} marks={marks} today={doy} />
      <div style={{ fontSize: 12, color: DIM, lineHeight: 1.3 }}>{w.note}</div>
    </div>;
  };
  return <>
    <Section title={`Planting guide: ${gd.name}`}>
      <Row label="Last spring frost" value={`${dateText(gd.lastFrost)} (half of years are later)`} />
      <Row label="First fall frost" value={`${dateText(gd.firstFrost)} (half of years are earlier)`} />
      <Row label="Frost-free" value={`${pluralize(gd.frostFree, 'day')} · zone ${gd.zone}`} />
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12, color: DIM, margin: '3px 0 6px' }}>
        {gd.markers.map(m => <span key={m.id}><span style={{ display: 'inline-block', width: 2, height: 9, background: MARK_COLOR[m.id], marginRight: 4, verticalAlign: 'middle' }} />{m.label} {dateText(m.doy)}</span>)}
        <span><span style={{ display: 'inline-block', width: 2, height: 9, background: '#fff', marginRight: 4, verticalAlign: 'middle' }} />Today</span>
      </div>
      <div style={{ fontSize: 12, color: DIM, margin: '0 0 6px' }}>Now: <span style={{ color: sc.cue.tone ? TONE[sc.cue.tone] : undefined }}>{sc.cue.label}</span>; next, {sc.next.label.toLowerCase()} in {pluralize(sc.days, 'day')}.</div>
      {gd.windows.map(row)}
    </Section>
    <Section title="What fails here">
      {gd.fails.map((f, i) => <Note key={i} tone={i < 2 ? 'warn' : undefined}>{f}</Note>)}
    </Section>
  </>;
}
