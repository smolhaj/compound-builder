/**
 * The page must load in the browser's own module order. Vitest and the production bundle load modules in other orders, so an import cycle in which a module
 * uses an import while it is still loading ("Cannot access 'X' before initialization") passes every test and the build, and the dev page (every `scripts/*Shots.mjs`
 * and `playQa` run) stays blank. This walks the static imports from `src/main.tsx` the way the ES module loader does and fails on such a use.
 * Fix one by calling the import inside a function, or by moving the shared constant to a small module without imports.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { LONG_TEST_MS } from '../src/testTime';

const SRC = resolve(__dirname, '../src');
const find = (from: string, spec: string): string | null => {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  return [base, base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx'].find(f => /\.tsx?$/.test(f) && existsSync(f) && statSync(f).isFile()) ?? null;
};
interface Mod { deps: string[]; /** local name of an import → where it comes from. */ names: Map<string, { file: string; name: string }>; /** Imports and own functions used while the module runs. */ eager: Map<string, number>; hoisted: Set<string>; lazy: string[] }

function read(file: string): Mod {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const m: Mod = { deps: [], names: new Map(), eager: new Map(), hoisted: new Set(), lazy: [] };
  const fns = new Map<string, ts.Node>();   // top-level functions by name: one called while the module runs is run too
  for (const s of sf.statements) {
    if ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier)) {
      if (ts.isImportDeclaration(s) ? s.importClause?.isTypeOnly : s.isTypeOnly) continue;
      const to = find(file, s.moduleSpecifier.text); if (!to) continue;
      m.deps.push(to);
      if (ts.isImportDeclaration(s) && s.importClause) {
        if (s.importClause.name) m.names.set(s.importClause.name.text, { file: to, name: 'default' });
        const b = s.importClause.namedBindings;
        if (b && ts.isNamedImports(b)) for (const e of b.elements) if (!e.isTypeOnly) m.names.set(e.name.text, { file: to, name: (e.propertyName ?? e.name).text });
      }
    }
    if (ts.isFunctionDeclaration(s) && s.name) { m.hoisted.add(s.name.text); fns.set(s.name.text, s); }
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) fns.set(d.name.text, d.initializer);
  }
  const ran = new Set<string>();
  const walk = (n: ts.Node, body = false): void => {
    if (ts.isExportDeclaration(n) /* a re-export is only a link */ || ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isImportDeclaration(n)) return;
    if (!body && (ts.isFunctionLike(n))) {
      // a function given to a call at the top level (`.map(k => …)`) or called on the spot runs now; any other waits
      const p = ts.isParenthesizedExpression(n.parent) ? n.parent.parent : n.parent;
      if (!(ts.isCallExpression(p) && !ts.isMethodDeclaration(n))) return;
      if (/^(create|subscribe|lazy|memo|forwardRef|setTimeout)/.test(p.expression.getText())) return;
    }
    if (ts.isPropertyDeclaration(n) && !n.modifiers?.some(q => q.kind === ts.SyntaxKind.StaticKeyword)) return;
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      if (ts.isPropertyAccessExpression(p) && p.name === n) return;
      if ((ts.isPropertyAssignment(p) || ts.isBindingElement(p) || ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isJsxAttribute(p) || ts.isFunctionDeclaration(p)) && p.name === n) return;
      if (m.names.has(n.text) && !m.eager.has(n.text)) m.eager.set(n.text, sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
      if (ts.isCallExpression(p) && p.expression === n && fns.has(n.text) && !ran.has(n.text)) { ran.add(n.text); const f = fns.get(n.text)!; f.forEachChild(c => walk(c)); }
      return;
    }
    n.forEachChild(c => walk(c));
  };
  for (const s of sf.statements) if (!ts.isFunctionDeclaration(s)) walk(s);
  const dyn = (n: ts.Node): void => { if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(n.arguments[0])) { const to = find(file, (n.arguments[0] as ts.StringLiteral).text); if (to) m.lazy.push(to); } n.forEachChild(dyn); };
  dyn(sf);
  return m;
}

it('no module uses an import while that import is still loading (browser order from main.tsx)', { timeout: LONG_TEST_MS }, () => {
  const mods = new Map<string, Mod>(), done = new Set<string>(), open = new Set<string>(), bad: string[] = [], lazy: string[] = [];
  const get = (f: string): Mod => { let m = mods.get(f); if (!m) mods.set(f, m = read(f)); return m; };
  const load = (f: string): void => {
    if (done.has(f) || open.has(f)) return;
    open.add(f); const m = get(f); m.deps.forEach(load);
    for (const [name, line] of m.eager) { const from = m.names.get(name)!; if (open.has(from.file) && from.file !== f && !get(from.file).hoisted.has(from.name)) bad.push(`${relative(SRC, f)}:${line} uses ${name} of ${relative(SRC, from.file)}, which is still loading`); }
    open.delete(f); done.add(f); lazy.push(...m.lazy);
  };
  load(resolve(SRC, 'main.tsx'));
  while (lazy.length) load(lazy.shift()!);   // (each lazy chunk after the page: GameCanvas, showcase)
  expect(done.size).toBeGreaterThan(500);
  expect(bad).toEqual([]);
});
