import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, T } from '../src/lexer.js';

const kinds = (src) => tokenize(src).filter((t) => t.kind !== T.EOF).map((t) => t.kind + ':' + t.value);

test('numbers: integer and decimal forms lex as numbers', () => {
  assert.deepEqual(kinds('42 3.5'), ['num:42', 'num:3.5']);
});

test('a leading dot is a punctuation token, so the parser can reject ".5" with a position', () => {
  assert.deepEqual(kinds('.5'), ['punct:.', 'num:5']);
});

test('strings: both quote styles and the recognized escapes', () => {
  assert.deepEqual(kinds("'a' \"b\""), ['str:a', 'str:b']);
  assert.deepEqual(kinds('"line\\nbreak"'), ['str:line\nbreak']);
  assert.deepEqual(kinds("'tab\\there'"), ['str:tab\there']);
});

test('unterminated string fails with its position', () => {
  assert.throws(() => tokenize("'oops"), /unterminated string at 0/);
});

test('comments run to end of line', () => {
  assert.deepEqual(kinds('1 # this is ignored\n2'), ['num:1', 'num:2']);
});

test('two-character operators beat one-character ones', () => {
  assert.deepEqual(kinds('a==b'), ['id:a', 'punct:==', 'id:b']);
  assert.deepEqual(kinds('a!=b'), ['id:a', 'punct:!=', 'id:b']);
  assert.deepEqual(kinds('a!~b'), ['id:a', 'punct:!~', 'id:b']);
});

test('identifiers accept _ and $ and digits after the first char', () => {
  assert.deepEqual(kinds('_a$b9'), ['id:_a$b9']);
});

test('an unknown character is a syntax error, not a silent skip', () => {
  assert.throws(() => tokenize('a @ b'), /unexpected character "@" at 2/);
});
