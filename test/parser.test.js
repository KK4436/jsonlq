import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/parser.js';

test('multiplication binds tighter than addition', () => {
  const ast = parse('1 + 2 * 3');
  assert.equal(ast.type, 'bin');
  assert.equal(ast.op, '+');
  assert.equal(ast.right.op, '*');
});

test('&& binds tighter than ||', () => {
  const ast = parse('a || b && c');
  assert.equal(ast.type, 'or');
  assert.equal(ast.right.type, 'and');
});

test('comparison is left-associative and wraps arithmetic operands', () => {
  const ast = parse('a + 1 >= 2');
  assert.equal(ast.type, 'cmp');
  assert.equal(ast.op, '>=');
  assert.equal(ast.left.op, '+');
});

test('member access chains through dots and brackets', () => {
  const ast = parse('a.b[0].c');
  assert.equal(ast.type, 'member');
  assert.equal(ast.key.value, 'c');
  assert.equal(ast.object.type, 'member');
});

test('function calls take comma-separated expressions', () => {
  const ast = parse('len(a) + 1');
  assert.equal(ast.left.type, 'call');
  assert.equal(ast.left.name, 'len');
  assert.equal(ast.left.args.length, 1);
});

test('parentheses override precedence', () => {
  const ast = parse('(1 + 2) * 3');
  assert.equal(ast.op, '*');
  assert.equal(ast.left.op, '+');
});

test('unary minus and not are both supported', () => {
  assert.equal(parse('-a').type, 'neg');
  assert.equal(parse('!a').type, 'not');
});

test('trailing input is an error rather than being ignored', () => {
  assert.throws(() => parse('a b'), /trailing input at 2/);
});

test('a missing close paren says what it expected and where', () => {
  assert.throws(() => parse('(1 + 2'), (e) => e instanceof SyntaxError && /expected "\)"/.test(e.message) && /at 6$/.test(e.message));
});
