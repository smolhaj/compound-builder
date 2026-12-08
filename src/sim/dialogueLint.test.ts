/**
 * Dialogue lint (docs/dialogue/STYLE.md): the lines the game speaks or narrates in raids, cutscenes, aftermath, parleys, scouts and the felt layer
 * hold no cliche, no strong profanity and no announcement of what the picture shows; no pool lists a line twice.
 * Add a phrase to BANNED when a new cliche turns up in a frame.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const FILES = [
  'raidDialogue', 'raidLinesDome', 'raidLinesInterior', 'raidLinesMoments', 'raidLinesPeople', 'raiderKinds', 'momentVoices', 'raiderStory', 'aftermathScenes',
  'parleyChoices', 'scoutPlans', 'interrogation', 'defenderTraits', 'siege', 'battle', 'rescue', 'raidDrama', 'raidEnding',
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
  [/\bfuck|\bshit\b|\bson of a bitch\b|\bjesus\b|\bchrist\b|\bholy\b/i, 'profanity beyond mild'],
  [/\bgoddamn/i, 'profanity beyond mild'],
  [/Something(?:'|’)s on fire/i, 'announces what the picture shows'],
  [/\bDamn dogs\b/i, 'stock quip'],
  [/\bthey are not here to fight\b/i, 'explains the scene'],
  [/\bsame hand signals\b/i, 'purple narration'],
];

function strings(file: string): Array<{ text: string; line: number }> {
  const path = join(__dirname, file);
  const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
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
  it('no banned phrase in any spoken or narrated line', () => {
    const bad: string[] = [];
    for (const f of FILES) for (const s of strings(f)) for (const [re, why] of BANNED) if (re.test(s.text)) bad.push(`${f}:${s.line} (${why}) ${s.text}`);
    expect(bad).toEqual([]);
  });

  it('no pool lists the same line twice', () => {
    const bad: string[] = [];
    for (const f of FILES) {
      const path = join(__dirname, f);
      const sf = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (n: ts.Node) => {
        if (ts.isArrayLiteralExpression(n) && n.elements.length > 2 && n.elements.every(e => ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e))) {
          const seen = new Set<string>();
          for (const e of n.elements as ts.NodeArray<ts.StringLiteral>) { if (seen.has(e.text)) bad.push(`${f}:${sf.getLineAndCharacterOfPosition(e.getStart()).line + 1} ${e.text}`); seen.add(e.text); }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    expect(bad).toEqual([]);
  });
});
