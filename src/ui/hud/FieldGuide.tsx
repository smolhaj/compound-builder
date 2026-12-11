/**
 * The Field Guide drawer: the player manual (src/manual), searchable, one section at a time. It renders the same generated
 * text as docs/MANUAL.md, so the game and the document cannot disagree. Tables become one small card per row (the drawer is narrow).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { searchEsc } from './escStack';
import { useDrawerStore } from '../../store/drawerStore';
import { buildManual, searchManual } from '../../manual/build';
import { inline, parseMd, type Block } from '../../manual/md';
import { T, tv } from './tokens';
import { KIT } from '../../game/buildkit/kit';
import { chipStyleFor } from './fieldGuideStyle';
import { buildGuideIndex, contextEntries, findNeeds, type Entry } from '../../manual/entries';
import { useGuideStore, wireGuideContext } from '../../store/guideStore';

wireGuideContext();
const rowBtn = { display: 'block', width: '100%', textAlign: 'left', fontFamily: 'inherit', fontWeight: 'inherit', fontSize: tv.font('fine'), lineHeight: 1.4, margin: '0 0 6px', padding: '6px 8px', border: 0, borderRadius: tv.radius('control'), background: tv.color('raised'), color: tv.color('text'), cursor: 'pointer' } as const;

const Spans = ({ text }: { text: string }) => <>{inline(text).map((s, i) => s.bold ? <strong key={i}>{s.text}</strong> : s.italic ? <em key={i}>{s.text}</em> : s.code ? <code key={i} style={{ fontFamily: T.font.mono }}>{s.text}</code> : <span key={i}>{s.text}</span>)}</>;

function BlockView({ b }: { b: Block }): ReactNode {
  const dim = { color: tv.color('dim') };
  switch (b.t) {
    case 'h3': return <div style={{ fontSize: tv.font('title'), fontWeight: T.weight.semi, margin: '14px 0 4px' }}><Spans text={b.text} /></div>;
    case 'p': return <p style={{ margin: '6px 0', lineHeight: 1.45 }}><Spans text={b.text} /></p>;
    case 'ul': return <ul style={{ margin: '6px 0', paddingLeft: 18, lineHeight: 1.45 }}>{b.items.map((i, k) => <li key={k}><Spans text={i} /></li>)}</ul>;
    case 'table': return <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '6px 0' }}>
      {b.rows.map((r, k) => <div key={k} data-testid="guide-row" style={{ background: tv.color('raised'), borderRadius: tv.radius('control'), padding: '6px 8px' }}>
        <div style={{ fontWeight: T.weight.semi }}><Spans text={r[0]} /></div>
        {r.slice(1).map((c, j) => c && <div key={j} style={{ fontSize: tv.font('fine'), lineHeight: 1.4 }}><span style={dim}>{b.head[j + 1]}: </span><Spans text={c} /></div>)}
      </div>)}
    </div>;
  }
}

export function FieldGuide() {
  const manual = useMemo(() => buildManual(), []);
  const ix = useMemo(() => buildGuideIndex(manual.sections), [manual]);
  const [sectionId, setSection] = useState(manual.sections[0].id);
  const [q, setQ] = useState('');
  const [scrollTo, setScrollTo] = useState<{ id: string } | null>(null);
  const [seenTarget, setSeenTarget] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const ctx = useGuideStore(g => g.ctx), target = useGuideStore(g => g.target), setTarget = useGuideStore(g => g.setTarget);
  const section = manual.sections.find(s => s.id === sectionId) ?? manual.sections[0];
  const entries = useMemo(() => ix.entries.filter(e => e.section === section.id), [ix, section]);
  const hits = useMemo(() => (q.trim().length >= 2 ? searchManual(manual.sections, q) : null), [manual, q]);
  const needHits = useMemo(() => (q.trim().length >= 3 ? findNeeds(ix, q, 3) : []), [ix, q]);
  const now = useMemo(() => contextEntries(ix, { ...ctx, buildingName: ctx.building ? KIT[ctx.building]?.name ?? null : null }), [ix, ctx]);
  const go = (id: string) => { setSection(id); setQ(''); top.current?.scrollIntoView?.({ block: 'start' }); };
  const jump = (e: Entry) => { setSection(e.section); setQ(''); setScrollTo({ id: e.id }); };
  // opened for an entry (the Guide link in a drawer): adjust state while rendering, then clear the request in the store
  if (target && target !== seenTarget) {
    setSeenTarget(target);
    const e = ix.resolve(target);
    if (e) { setSection(e.section); setQ(''); setScrollTo({ id: e.id }); }
  }
  useEffect(() => { if (target) setTarget(null); }, [target, setTarget]);
  useEffect(() => {
    if (!scrollTo) return;
    const id = scrollTo.id;
    const el = [...(top.current?.parentElement?.querySelectorAll('[data-entry]') ?? [])].find(x => x.getAttribute('data-entry') === id);
    (el as HTMLElement | undefined)?.scrollIntoView?.({ block: 'start' });
  }, [scrollTo, sectionId]);

  const link = (e: Entry, key: string | number, extra?: ReactNode) => <button key={key} type="button" data-testid="guide-link" onClick={() => jump(e)} style={rowBtn}>
    <div style={{ color: tv.color('accent'), fontWeight: T.weight.semi }}>{e.title}</div>
    <div style={{ color: tv.color('dim') }}>{extra ?? e.sectionTitle}</div>
  </button>;

  return <div data-testid="field-guide" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
    <input data-testid="guide-search" type="search" value={q} placeholder="Search, or say what is wrong (try: well, gate, my water is bad)" aria-label="Search the manual"
      onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (searchEsc(q) === 'clear') setQ(''); else { (e.target as HTMLElement).blur(); useDrawerStore.getState().close(); } } }}
      style={{ fontFamily: 'inherit', fontWeight: 'inherit', lineHeight: 'inherit', fontSize: tv.font('sm'), padding: '5px 8px', margin: '0 0 8px', borderRadius: tv.radius('control'), border: `1px solid ${T.color.line}`, background: tv.color('control'), color: tv.color('text') }} />
    {hits ? <div data-testid="guide-hits">
      {needHits.length > 0 && <div data-testid="guide-needs" style={{ marginBottom: 8 }}>
        <div style={{ color: tv.color('dim'), fontSize: tv.font('fine'), marginBottom: 6 }}>This may be what you mean</div>
        {needHits.map((h, i) => link(h.entry, i, `${h.entry.sectionTitle}: "${h.phrase}"`))}
      </div>}
      <div style={{ color: tv.color('dim'), fontSize: tv.font('fine'), marginBottom: 6 }}>{hits.length === 0 ? 'Nothing matches. Try one word.' : `${hits.length}${hits.length >= 40 ? '+' : ''} matches`}</div>
      {hits.map((h, i) => <button key={i} type="button" onClick={() => go(h.section)} style={rowBtn}>
        <div style={{ color: tv.color('accent'), fontWeight: T.weight.semi }}>{h.title}</div>
        <div>{h.text.length > 220 ? `${h.text.slice(0, 217)}...` : h.text}</div>
      </button>)}
    </div> : <>
      {now.length > 0 && <div data-testid="guide-now" style={{ marginBottom: 10 }}>
        <div style={{ color: tv.color('dim'), fontSize: tv.font('fine'), marginBottom: 4 }}>In the game now</div>
        {now.map((e, i) => link(e, i))}
      </div>}
      <details data-testid="guide-sections-fold" style={{ marginBottom: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: tv.font('fine'), color: tv.color('dim'), marginBottom: 6 }}>All {manual.sections.length} sections (now: {section.title})</summary>
      <div role="group" aria-label="Manual sections" data-testid="guide-sections" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 }}>
        {manual.sections.map(s => <button key={s.id} type="button" title={s.about} data-testid={`guide-chip-${s.id}`} aria-pressed={s.id === section.id} onClick={() => go(s.id)} style={chipStyleFor(s.id === section.id)}>{s.title}</button>)}
      </div>
      </details>
      <div ref={top} style={{ fontSize: tv.font('display'), fontWeight: T.weight.semi }}>{section.title}</div>
      <div style={{ color: tv.color('dim'), marginBottom: 4 }}>{section.about}</div>
      {entries.map(e => <div key={e.id} data-entry={e.id}>
        {parseMd(e.title === e.sectionTitle ? e.md : `### ${e.title}\n${e.md}`).map((b, i) => <BlockView key={i} b={b} />)}
        {e.see.length > 0 && <div data-testid="guide-see" style={{ fontSize: tv.font('fine'), color: tv.color('dim'), margin: '4px 0 8px', display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          See also:{e.see.map(r => ix.resolve(r)).filter((t): t is Entry => !!t).map(t => <button key={t.id} type="button" onClick={() => jump(t)} style={{ ...chipStyleFor(false), minHeight: 22, padding: '2px 8px', fontSize: tv.font('fine') }}>{t.title}</button>)}
        </div>}
      </div>)}
    </>}
  </div>;
}
