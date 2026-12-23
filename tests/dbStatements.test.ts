import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * The edge functions reach the database through Supabase's transaction pooler with one
 * connection per copy. A statement with no ${value} lets postgres.js send the next waiting
 * statement right behind it, the pooler loses that second answer and the request hangs for
 * 20 s (supabase/functions/game/db.ts tells the story). So: every statement carries a value.
 * This reads the functions' code and fails on any that does not.
 */

/** Tags a statement is written with: the connection (`sql`) and a transaction's handle (`tx`, `t`, `q`). */
const TAGS = new Set(['sql', 'tx', 't', 'q']);

const isStatement = (n: ts.Node): n is ts.TaggedTemplateExpression =>
  ts.isTaggedTemplateExpression(n) && ts.isIdentifier(n.tag) && TAGS.has(n.tag.text);

/** A piece of SQL text put into a statement (${sql`now()`}, ${sql('column')}, a choice between two) brings no value with it. */
function bringsValue(e: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(e)) return bringsValue(e.expression);
  if (isStatement(e)) return ts.isTemplateExpression(e.template) && e.template.templateSpans.some((s) => bringsValue(s.expression));
  if (ts.isConditionalExpression(e)) return bringsValue(e.whenTrue) && bringsValue(e.whenFalse);
  if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && TAGS.has(e.expression.text)) {
    // sql('name') names a column; sql(rows) / sql(row, 'a', 'b') lists values.
    return !e.arguments.every((a) => ts.isStringLiteralLike(a));
  }
  return true;
}

export interface Found { line: number; text: string; hasValue: boolean }

/** Every statement in a source text (the pieces inside another statement belong to it and are not listed). */
export function statementsIn(source: string, name = 'x.ts'): Found[] {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const found: Found[] = [];
  const visit = (n: ts.Node, inside: boolean) => {
    const here = isStatement(n);
    if (here && !inside) {
      found.push({
        line: file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1,
        text: n.getText(file).replace(/\s+/g, ' ').slice(0, 90),
        hasValue: ts.isTemplateExpression(n.template) && n.template.templateSpans.some((s) => bringsValue(s.expression)),
      });
    }
    ts.forEachChild(n, (c) => visit(c, inside || here));
  };
  visit(file, false);
  return found;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? filesUnder(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('database statements in the edge functions', () => {
  it('tells a statement with a value from one without', () => {
    const src = [
      'await sql`select 1`;',
      "await sql`select value from app_secrets where key = ${'net_pepper'}`;",
      'await tx`delete from rooms where phase = \'finished\'`;',
      'await sql<Row[]>`select * from t limit 5`;',
      'await sql`update t set at = ${late ? sql`now()` : sql`at`}`;',
      "await sql`select ${sql('name')} from t`;",
      'await sql`insert into t ${sql(rows)}`;',
      'await sql`update t set at = ${late ? sql`now()` : sql`at`} where id = ${id}`;',
      "const s = `not a statement`; html`<p>neither</p>`; // sql`a comment`",
    ].join('\n');
    expect(statementsIn(src).map((s) => [s.line, s.hasValue])).toEqual([
      [1, false], [2, true], [3, false], [4, false], [5, false], [6, false], [7, true], [8, true],
    ]);
  });

  it('every statement carries at least one ${value}', () => {
    const root = join(__dirname, '..', 'supabase', 'functions');
    const files = filesUnder(root);
    const all = files.flatMap((f) => statementsIn(readFileSync(f, 'utf8'), f).map((s) => ({ ...s, file: relative(root, f).replace(/\\/g, '/') })));
    // The scan really reads the functions: the game alone has hundreds of statements.
    expect(all.length).toBeGreaterThan(300);
    const bare = all.filter((s) => !s.hasValue).map((s) => `${s.file}:${s.line}  ${s.text}`);
    expect(bare, 'Give each of these a ${value} (for example  limit ${100}  or  key = ${\'name\'}): see supabase/functions/game/db.ts').toEqual([]);
  });
});
