import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { runCli } from '../src/cli.js';

/** Collect what the CLI wrote, without spawning a process. */
async function run(argv, stdinText = '') {
  const out = [];
  const err = [];
  const stdout = new Writable({ write(c, _e, cb) { out.push(c.toString()); cb(); } });
  const stderr = new Writable({ write(c, _e, cb) { err.push(c.toString()); cb(); } });
  const code = await runCli(argv, Readable.from([stdinText]), stdout, stderr);
  return { code, out: out.join(''), err: err.join('') };
}

const DATA = '{"id":1,"status":200,"ms":10}\n{"id":2,"status":500,"ms":120}\n';

test('filters and projects from stdin', async () => {
  const r = await run(['--where', 'status >= 400', '--select', 'id,ms'], DATA);
  assert.equal(r.code, 0);
  assert.equal(r.out, '{"id":2,"ms":120}\n');
});

test('--count prints one row and --stats reports seen/matched', async () => {
  const r = await run(['--count', '--stats'], DATA);
  assert.equal(r.out, '{"count":2}\n');
  assert.equal(r.err, '{"seen":2,"matched":2}\n');
});

test('--avg over an expression', async () => {
  const r = await run(['--avg', 'ms'], DATA);
  assert.deepEqual(JSON.parse(r.out), { avg: 65 });
});

test('--help prints usage and exits 0', async () => {
  const r = await run(['--help']);
  assert.equal(r.code, 0);
  assert.match(r.out, /usage:/);
  assert.match(r.out, /--where/);
});

test('an unknown option fails loudly', async () => {
  await assert.rejects(() => run(['--nope']), /unknown option --nope/);
});

test('a missing option value is an error, not an empty string', async () => {
  await assert.rejects(() => run(['--where']), /--where needs a value/);
});

test('a bad --limit is rejected', async () => {
  await assert.rejects(() => run(['--limit', '-3']), /non-negative integer/);
});

test('malformed input lines are reported on stderr and skipped', async () => {
  const r = await run(['--count'], '{"a":1}\nnot json\n{"a":2}\n');
  assert.equal(r.out, '{"count":2}\n');
  assert.match(r.err, /line 2: /);
});

test('--pretty emits a JSON array', async () => {
  const r = await run(['--pretty', '--limit', '1'], DATA);
  assert.deepEqual(JSON.parse(r.out), [{ id: 1, status: 200, ms: 10 }]);
});

test('a syntax error in --where surfaces as a thrown SyntaxError', async () => {
  await assert.rejects(() => run(['--where', 'a &&']), /unexpected token/);
});
