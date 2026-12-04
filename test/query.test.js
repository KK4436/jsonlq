import test from 'node:test';
import assert from 'node:assert/strict';
import { run, runStream, createPipeline, project, validateSelect } from '../src/query.js';

const RECORDS = [
  { id: 1, status: 200, path: '/a', ms: 10, ok: true },
  { id: 2, status: 500, path: '/b', ms: 120, ok: false },
  { id: 3, status: 404, path: '/c', ms: 30, ok: false },
  { id: 4, status: 503, path: '/d', ms: 90, ok: false },
];

test('where filters and select projects', () => {
  const { rows } = run({ where: 'status >= 500', select: ['id', 'ms'] }, RECORDS);
  assert.deepEqual(rows, [{ id: 2, ms: 120 }, { id: 4, ms: 90 }]);
});

test('limit stops early and reports only what it emitted', () => {
  const { rows } = run({ where: 'status >= 400', select: ['id'], limit: 2 }, RECORDS);
  assert.deepEqual(rows, [{ id: 2 }, { id: 3 }]);
});

test('count counts matches, not lines', () => {
  const { rows, aggregate } = run({ aggregate: 'count', where: 'ok == false' }, RECORDS);
  assert.deepEqual(rows, [{ count: 3 }]);
  assert.deepEqual(aggregate, { seen: 4, matched: 3 });
});

test('sum / avg / min / max over an expression', () => {
  assert.deepEqual(run({ aggregate: 'sum', aggregateExpr: 'ms' }, RECORDS).rows, [{ sum: 250 }]);
  assert.deepEqual(run({ aggregate: 'avg', aggregateExpr: 'ms' }, RECORDS).rows, [{ avg: 62.5 }]);
  assert.deepEqual(run({ aggregate: 'min', aggregateExpr: 'ms' }, RECORDS).rows, [{ min: 10 }]);
  assert.deepEqual(run({ aggregate: 'max', aggregateExpr: 'ms' }, RECORDS).rows, [{ max: 120 }]);
});

test('group counts per distinct value, ordered by count desc then key', () => {
  const { rows } = run({ aggregate: 'group', aggregateExpr: 'status >= 500 ? 1 : 0' === '' ? '1' : 'ok' }, RECORDS);
  assert.deepEqual(rows, [{ key: 'false', count: 3 }, { key: 'true', count: 1 }]);
});

test('avg of zero rows is null, not NaN', () => {
  assert.deepEqual(run({ aggregate: 'avg', aggregateExpr: 'ms', where: 'status > 999' }, RECORDS).rows, [{ avg: null }]);
});

test('projection builds nested objects and keeps missing paths as undefined', () => {
  const o = project({ a: { b: { c: 1 } }, z: 2 }, ['a.b.c', 'missing.path']);
  assert.deepEqual(o.a, { b: { c: 1 } });
  assert.equal('missing' in o, false);
});

test('select with an invalid path is rejected up front', () => {
  assert.throws(() => validateSelect(['a-b']), /invalid select path/);
  assert.throws(() => run({ select: ['a b'] }, RECORDS), /invalid select path/);
});

test('the streaming entry point yields the same rows as the sync one', async () => {
  const q = { where: 'ms > 20', select: ['id'] };
  const sync = run(q, RECORDS);
  async function* gen() { for (const r of RECORDS) yield r; }
  const streamed = await runStream(q, gen());
  assert.deepEqual(streamed.rows, sync.rows);
});

test('the pipeline reports done as soon as limit is reached', () => {
  const p = createPipeline({ limit: 1 });
  assert.deepEqual(p.push({ a: 1 }), { done: true, row: { a: 1 } });
  assert.deepEqual(p.push({ a: 2 }), { done: true });
});
