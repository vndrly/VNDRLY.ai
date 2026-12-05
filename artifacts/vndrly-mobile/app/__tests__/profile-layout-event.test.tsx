import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { expect, it } from 'vitest';

// Native Fabric releases its pooled layout event after dispatch. React may run
// a functional state update later, so exercise the actual screen callbacks with
// that event lifetime (react-native-web does not pool events).
const source = readFileSync(`${__dirname}/../(tabs)/profile.tsx`, 'utf8');
const file = ts.createSourceFile('profile.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const handlers: string[] = [];
function visit(node: ts.Node) {
  if (ts.isJsxAttribute(node) && node.name.getText(file) === 'onLayout' && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
    handlers.push(node.initializer.expression.getText(file));
  }
  ts.forEachChild(node, visit);
}
visit(file);

it('captures Profile layout coordinates before native events are released', () => {
  expect(handlers).toHaveLength(2);
  let state = { card: 0, row: 0 };
  for (const [index, expression] of handlers.entries()) {
    const pending: Array<(value: typeof state) => typeof state> = [];
    const javascript = ts.transpile(`const handler = ${expression};`, { target: ts.ScriptTarget.ES2022 });
    const handler = new Function('setPreferencePosition', `${javascript}; return handler;`)((update: (value: typeof state) => typeof state) => pending.push(update));
    const event = { nativeEvent: { layout: { y: (index + 1) * 100 } } as { layout: { y: number } } | null };
    handler(event);
    event.nativeEvent = null;
    for (const update of pending) state = update(state);
  }
  expect(state).toEqual({ card: 100, row: 200 });
});
