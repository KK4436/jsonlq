#!/usr/bin/env node
/**
 * Benchmark harness. Generates a synthetic log in memory (no fixtures to download),
 * then measures the three paths a CLI actually takes: full scan, filtered projection,
 * and a grouped aggregate. Prints lines/s and MB/s so a regression is visible as a number.
 *
 *   node bench/bench.js [lines]
 */
import { createPipeline } from '../src/query.js';

const LINES = Number(process.argv[2] ?? 200_000);
const PATHS = ['/api/users', '/api/orders', '/static/app.js', '/health'];
const LEVELS = ['debug', 'info', 'warn', 'error'];

/** Deterministic PRNG so two runs are comparable. */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(42);
const RECORDS = new Array(LINES);
let bytes = 0;
for (let i = 0; i < LINES; i++) {
  const rec = {
    ts: 1767225600000 + i * 7,
    level: LEVELS[Math.floor(rnd() * LEVELS.length)],
    path: PATHS[Math.floor(rnd() * PATHS.length)],
    status: rnd() < 0.9 ? 200 : 500,
    ms: Math.round(rnd() * 250 * 10) / 10,
  };
  RECORDS[i] = rec;
  bytes += JSON.stringify(rec).length + 1;
}

/** Run one scenario and report throughput. */
function measure(label, query) {
  const t0 = process.hrtime.bigint();
  const p = createPipeline(query);
  let out = 0;
  for (const rec of RECORDS) {
    const r = p.push(rec);
    if (r.row !== undefined) out++;
    if (r.done) break;
  }
  const tail = p.finish();
  const secs = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    label,
    secs,
    rows: out + tail.rows.length,
    linesPerSec: Math.round(RECORDS.length / secs),
    mbPerSec: Math.round((bytes / 1048576) / secs * 10) / 10,
  };
}

const scenarios = [
  measure('full scan (no filter)', {}),
  measure('filter + project', { where: 'status >= 500 && ms > 100', select: ['path', 'ms'] }),
  measure('filter (string contains)', { where: 'path ~ "/api/" && level != "debug"', select: ['ts'] }),
  measure('aggregate: group by path', { aggregate: 'group', aggregateExpr: 'path' }),
  measure('aggregate: avg ms', { aggregate: 'avg', aggregateExpr: 'ms' }),
];

const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

process.stdout.write(
  'jsonlq bench — ' + LINES.toLocaleString('en-US') + ' records, ' + (bytes / 1048576).toFixed(1) + ' MB\n' +
  'node ' + process.version + ' on ' + process.platform + '/' + process.arch + '\n' +
  'scope: query engine only — records are already-parsed objects (JSON.parse and disk I/O excluded)\n\n' +
  pad('scenario', 30) + padL('rows', 9) + padL('seconds', 10) + padL('lines/s', 12) + padL('MB/s', 8) + '\n' +
  '-'.repeat(69) + '\n' +
  scenarios.map((s) => pad(s.label, 30) + padL(s.rows, 9) + padL(s.secs.toFixed(3), 10) + padL(s.linesPerSec.toLocaleString('en-US'), 12) + padL(s.mbPerSec, 8)).join('\n') + '\n',
);
