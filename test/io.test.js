import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readJsonl, formatRows } from '../src/io.js';

const streamOf = (text) => Readable.from([text]);

test('reads objects, skips blank lines', async () => {
  const got = [];
  for await (const r of readJsonl(streamOf('{"a":1}\n\n{"a":2}\n'))) got.push(r);
  assert.deepEqual(got, [{ a: 1 }, { a: 2 }]);
});

test('a malformed line is reported and skipped, not fatal', async () => {
  const errors = [];
  const got = [];
  for await (const r of readJsonl(streamOf('{"a":1}\n{oops\n{"a":3}\n'), { onError: (line, err, text) => errors.push([line, text]) })) got.push(r);
  assert.deepEqual(got, [{ a: 1 }, { a: 3 }]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0][0], 2);
});

test('a non-object line is rejected (arrays and scalars are not records)', async () => {
  const errors = [];
  const got = [];
  for await (const r of readJsonl(streamOf('[1,2]\n"str"\n42\n{"ok":true}\n'), { onError: () => errors.push(1) })) got.push(r);
  assert.deepEqual(got, [{ ok: true }]);
  assert.equal(errors.length, 3);
});

test('formatRows is JSONL by default and an array when pretty', () => {
  assert.equal(formatRows([]), '');
  assert.equal(formatRows([{ a: 1 }, { a: 2 }]), '{"a":1}\n{"a":2}\n');
  assert.equal(formatRows([{ a: 1 }], { pretty: true }), '[\n  {\n    "a": 1\n  }\n]\n');
});
