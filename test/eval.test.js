import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/eval.js';
import { parse } from '../src/parser.js';

/** Evaluate an expression against a record. */
const ev = (src, rec = {}) => evaluate(parse(src), rec);

test('missing fields evaluate to undefined and never throw', () => {
  assert.equal(ev('nope', {}), undefined);
  assert.equal(ev('a.b.c', {}), undefined);
  assert.equal(ev('a.b', { a: null }), undefined);
});

test('comparison against a missing field is false, not a crash', () => {
  assert.equal(ev('missing > 3', {}), false);
  assert.equal(ev('missing == null', {}), true);
});

test('numeric comparison and loose equality across string/number', () => {
  assert.equal(ev('status >= 500', { status: 503 }), true);
  assert.equal(ev("n == 42", { n: '42' }), true);
});

test('~ is substring containment and !~ is its negation', () => {
  assert.equal(ev('path ~ "/api/"', { path: '/v1/api/x' }), true);
  assert.equal(ev('path !~ "/api/"', { path: '/v1/api/x' }), false);
});

test('+ concatenates when either side is a string', () => {
  assert.equal(ev("a + b", { a: 'x', b: 1 }), 'x1');
  assert.equal(ev('1 + 2', {}), 3);
});

test('division by zero yields null instead of Infinity', () => {
  assert.equal(ev('1 / 0', {}), null);
  assert.equal(ev('1 % 0', {}), null);
});

test('string functions and num coercion', () => {
  assert.equal(ev("lower(name)", { name: 'ABC' }), 'abc');
  assert.equal(ev('num("42")', {}), 42);
  assert.equal(ev('num("nope")', {}), null);
  assert.equal(ev('len(items)', { items: [1, 2, 3] }), 3);
  assert.equal(ev('round(1.2345, 2)', {}), 1.23);
});

test('has() checks own properties only', () => {
  assert.equal(ev("has(a, 'x')", { a: { x: 1 } }), true);
  assert.equal(ev("has(a, 'y')", { a: { x: 1 } }), false);
  assert.equal(ev("has(a, 'toString')", { a: {} }), false);
});

test('prototype keys are unreachable through member access or has()', () => {
  assert.equal(ev('a.__proto__', { a: {} }), undefined);
  assert.equal(ev("has(a, '__proto__')", { a: {} }), false);
  assert.equal(ev("a['constructor']", { a: {} }), undefined);
});

test('an unknown function is a clear error', () => {
  assert.throws(() => ev('nope(1)'), /unknown function nope\(\)/);
});
