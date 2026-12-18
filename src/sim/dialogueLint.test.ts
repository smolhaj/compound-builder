/**
 * Dialogue lint (docs/dialogue/STYLE.md): the lines the game speaks or narrates in raids, cutscenes, aftermath, parleys, scouts and the felt layer
 * hold no cliche and no announcement of what the picture shows; no pool lists a line twice.
 * Add a phrase to BANNED when a new cliche turns up in a frame.
 */
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { planSiege, sceneCaption } from './siege';
import { LINES } from './raidDialogue';

const RAW = import.meta.glob<string>('/src/sim/*.ts', { query: '?raw', import: 'default', eager: true });
const source = (f: string): string => RAW[`/src/sim/${f}`] ?? '';
const FILES = [
  'raidDialogue', 'raidLinesDome', 'raidLinesInterior', 'raidLinesMoments', 'raidLinesPeople', 'raiderKinds', 'momentVoices', 'raiderStory', 'aftermathScenes',
  'parleyChoices', 'scoutPlans', 'interrogation', 'defenderTraits', 'siege', 'battle', 'rescue', 'raidDrama', 'raidEnding', 'dilemmas', 'dilemmaReact',
].map(f => `${f}.ts`);

/** [pattern, why] */
export const BANNED: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:into|out of) the dark\b/i, 'movie-trailer cliche'],
  [/\bcalm before the storm\b/i, 'cliche'],
  [/\bsilence (?:falls|settles|hangs|stretches)\b/i, 'purple narration'],
  [/\bchill(?:s)? (?:runs?|down)\b/i, 'purple narration'],
  [/\b(?:eerie|eerily|ominous|sinister|haunting|deafening|deathly|menacing|unspeakable)\b/i, 'adjective doing the work of the scene'],
  [/\bvery (?:still|quiet)\b/i, 'stock narration'],
  [/\bdark gets\b/i, 'purple narration'],
  [/\byour own heart\b/i, 'cliche'],
  [/\ba long moment\b/i, 'stock narration'],
  [/\bin good order\b/i, 'stock narration'],
  [/\bgood run\b/i, 'stock last words'],
  [/\bslide(?:s)? back into\b/i, 'cliche'],
  [/Something(?:'|’)s on fire/i, 'announces what the picture shows'],
  [/\bDamn dogs\b/i, 'stock quip'],
  [/\bthey are not here to fight\b/i, 'explains the scene'],
  [/\bsame hand signals\b/i, 'purple narration'],
];

function strings(file: string): Array<{ text: string; line: number }> {
  const sf = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true);
  const out: Array<{ text: string; line: number }> = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push({ text: n.text, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
    else if (ts.isTemplateExpression(n)) out.push({ text: n.getText().slice(1, -1), line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1 });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out.filter(s => /\s/.test(s.text));
}

describe('dialogue lint', () => {
  it('sees the files it lints', () => { for (const f of FILES) expect(source(f).length, f).toBeGreaterThan(100); });

  it('no banned phrase in any spoken or narrated line', () => {
    const bad: string[] = [];
    for (const f of FILES) for (const s of strings(f)) for (const [re, why] of BANNED) if (re.test(s.text)) bad.push(`${f}:${s.line} (${why}) ${s.text}`);
    expect(bad).toEqual([]);
  });

  it('swearing is allowed but sparing: no pool of five or more lines is mostly strong swearing', () => {
    const swear = /\b(?:fuck\w*|shit\w*|son of a bitch|jesus christ)\b/i, bad: string[] = [];
    for (const role of ['raider', 'defender'] as const) for (const [ctx, pool] of Object.entries(LINES[role])) for (const [key, lines] of Object.entries(pool ?? {})) {
      if (!lines || lines.length < 5 || /curse|taunt/.test(ctx)) continue;   // (the curse and taunt moments are swearing by design)
      const n = lines.filter(l => swear.test(l)).length;
      if (n / lines.length > 0.5) bad.push(`${role}/${ctx}/${key}: ${n} of ${lines.length}`);
    }
    expect(bad).toEqual([]);
  });

  it('no pool lists the same line twice', () => {
    const bad: string[] = [];
    for (const f of FILES) {
      const sf = ts.createSourceFile(f, source(f), ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node) => {
        if (ts.isArrayLiteralExpression(n) && n.elements.length > 2 && n.elements.every(e => (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && /\s/.test(e.text))) {
          const seen = new Set<string>();
          for (const e of n.elements as ts.NodeArray<ts.StringLiteral>) { if (seen.has(e.text)) bad.push(`${f}:${sf.getLineAndCharacterOfPosition(e.getStart()).line + 1} ${e.text}`); seen.add(e.text); }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(bad).toEqual([]);
  });

  it('no caption repeats within one raid (every scene, every part), for several crews, hours and seeds', () => {
    const bad: string[] = [];
    for (const kind of ['gang', 'looters', 'militia'] as const) for (const hour of [2.25, 13]) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const plan = planSiege({ kind, size: 10, temper: 'hard', hour, seed, fought: true, fightSeconds: 90, armed: true });
      const seen = new Map<string, string>();
      for (const sc of plan.scenes) for (const part of ['lead', 'fight', 'tail'] as const) {
        const c = sceneCaption(plan, sc, part, seed);
        const at = `${kind}/${hour}/#${seed} scene ${sc.index} ${part}`;
        if (seen.has(c)) bad.push(`${at} repeats ${seen.get(c)}: ${c}`);
        seen.set(c, at);
      }
    }
    expect(bad).toEqual([]);
  });
});
