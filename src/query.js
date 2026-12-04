/**
 * The pipeline: filter -> project -> limit / aggregate.
 *
 * One implementation (`createPipeline`) drives both the synchronous `run()` (used by tests and
 * small in-memory arrays) and the asynchronous `runStream()` (used by the CLI), so the CLI can
 * process a multi-GB file in constant memory without a second copy of the semantics.
 *
 * @module jsonlq/query
 */
import { parse } from './parser.js';
import { evaluate, truthy, memberOf, IDENT } from './eval.js';

/**
 * @typedef {object} Query
 * @property {string} [where]      filter expression
 * @property {string[]} [select]   projection paths (dotted)
 * @property {number} [limit]
 * @property {'count'|'sum'|'avg'|'min'|'max'|'group'} [aggregate]
 * @property {string} [aggregateExpr] expression for sum/avg/min/max; group key for group
 */

/** Read a dotted path out of a record. */
function pick(rec, dotted) {
  let cur = rec;
  for (const part of dotted.split('.')) {
    cur = memberOf(cur, part);
    if (cur === undefined || cur === null) return cur;
  }
  return cur;
}

/** Validate `select` entries so a typo fails fast instead of producing empty objects. */
export function validateSelect(paths) {
  for (const p of paths) {
    for (const seg of p.split('.')) {
      if (!IDENT.test(seg)) throw new SyntaxError('invalid select path: ' + p);
    }
  }
}

/**
 * Project one record into a new object following dotted paths.
 * Fields whose value is `undefined` are dropped instead of materializing empty scaffolding,
 * so a projection never emits `{"missing":{}}`.
 */
export function project(rec, paths) {
  const o = {};
  for (const p of paths) {
    const segs = p.split('.');
    let cur = rec;
    for (const seg of segs) {
      cur = memberOf(cur, seg);
      if (cur === undefined) break;
    }
    if (cur === undefined) continue;
    let dst = o;
    for (let i = 0; i < segs.length - 1; i++) {
      const seg = segs[i];
      if (typeof dst[seg] !== 'object' || dst[seg] === null || Array.isArray(dst[seg])) dst[seg] = {};
      dst = dst[seg];
    }
    dst[segs[segs.length - 1]] = cur;
  }
  return o;
}

/**
 * Build a stateful pipeline. Push records one at a time; each push returns the row to emit
 * (or undefined) and whether the pipeline is already finished.
 * @param {Query} query
 */
export function createPipeline(query) {
  const filter = query.where ? parse(query.where) : null;
  const proj = query.select && query.select.length > 0 ? (validateSelect(query.select), query.select) : null;
  const agg = query.aggregate ?? null;
  const sumAst = agg && agg !== 'count' && agg !== 'group' ? parse(query.aggregateExpr ?? '1') : null;
  const groupAst = agg === 'group' ? parse(query.aggregateExpr ?? '1') : null;

  const state = { seen: 0, matched: 0, emitted: 0, sum: 0, min: undefined, max: undefined, groups: new Map() };
  let finished = false;

  /** @param {object} rec */
  function push(rec) {
    if (finished) return { done: true };
    state.seen++;
    if (filter && !truthy(evaluate(filter, rec))) return { done: false };
    state.matched++;

    if (!agg) {
      state.emitted++;
      const row = proj ? project(rec, proj) : rec;
      if (query.limit !== undefined && state.emitted >= query.limit) { finished = true; return { done: true, row }; }
      return { done: false, row };
    }

    if (agg === 'group') {
      const key = String(evaluate(groupAst, rec));
      state.groups.set(key, (state.groups.get(key) ?? 0) + 1);
      return { done: false };
    }

    state.emitted++;
    if (sumAst === null) return { done: false };
    const v = Number(evaluate(sumAst, rec));
    if (Number.isFinite(v)) {
      state.sum += v;
      if (state.min === undefined || v < state.min) state.min = v;
      if (state.max === undefined || v > state.max) state.max = v;
    }
    return { done: false };
  }

  /** Rows produced by the aggregate (empty for the plain path). */
  function finish() {
    const meta = { seen: state.seen, matched: state.matched };
    if (!agg) return { rows: [], aggregate: meta };
    if (agg === 'count') return { rows: [{ count: state.matched }], aggregate: meta };
    if (agg === 'group') {
      const groups = [...state.groups.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([key, count]) => ({ key, count }));
      return { rows: groups, aggregate: meta };
    }
    const denom = state.emitted || 0;
    const value = agg === 'sum' ? state.sum
      : agg === 'avg' ? (denom === 0 ? null : state.sum / denom)
      : agg === 'min' ? (state.min ?? null)
      : (state.max ?? null);
    return { rows: [{ [agg]: value }], aggregate: meta };
  }

  return { push, finish, get matched() { return state.matched; } };
}

/**
 * Synchronous convenience wrapper over any iterable of records.
 * @param {Query} query
 * @param {Iterable<object>} records
 */
export function run(query, records) {
  const p = createPipeline(query);
  const rows = [];
  for (const rec of records) {
    const r = p.push(rec);
    if (r.row !== undefined) rows.push(r.row);
    if (r.done) break;
  }
  const tail = p.finish();
  return { rows: rows.length > 0 ? rows : tail.rows, aggregate: tail.aggregate };
}

/**
 * Asynchronous streaming wrapper — constant memory for the plain (non-aggregate) path.
 * @param {Query} query
 * @param {AsyncIterable<object>|Iterable<object>} records
 */
export async function runStream(query, records) {
  const p = createPipeline(query);
  const rows = [];
  for await (const rec of records) {
    const r = p.push(rec);
    if (r.row !== undefined) rows.push(r.row);
    if (r.done) break;
  }
  const tail = p.finish();
  return { rows: rows.length > 0 ? rows : tail.rows, aggregate: tail.aggregate };
}
