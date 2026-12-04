/**
 * Evaluate an AST against one record (a plain object).
 * Missing fields evaluate to undefined; comparisons against undefined are false.
 * @module jsonlq/eval
 */

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** Only these path segments may be reached via a string key, so `__proto__` cannot be walked. */
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

function memberOf(obj, key) {
  if (obj === null || typeof obj !== 'object') return undefined;
  if (typeof key === 'number') return Array.isArray(obj) ? obj[key] : undefined;
  if (typeof key !== 'string' || UNSAFE.has(key)) return undefined;
  return obj[key];
}

function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (v === 0 || v === '' || Number.isNaN(v)) return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

const FUNCS = {
  len: (v) => (v == null ? 0 : Array.isArray(v) || typeof v === 'string' ? v.length : typeof v === 'object' ? Object.keys(v).length : String(v).length),
  lower: (v) => String(v ?? '').toLowerCase(),
  upper: (v) => String(v ?? '').toUpperCase(),
  num: (v) => { const n = Number(v); return Number.isNaN(n) ? null : n; },
  str: (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)),
  has: (obj, key) => obj !== null && typeof obj === 'object' && !UNSAFE.has(String(key)) && Object.prototype.hasOwnProperty.call(obj, key),
  startswith: (v, p) => String(v ?? '').startsWith(String(p ?? '')),
  endswith: (v, p) => String(v ?? '').endsWith(String(p ?? '')),
  contains: (v, p) => Array.isArray(v) ? v.includes(p) : String(v ?? '').includes(String(p ?? '')),
  abs: (v) => Math.abs(Number(v) || 0),
  round: (v, digits) => { const d = Number(digits ?? 0); const f = 10 ** d; return Math.round((Number(v) || 0) * f) / f; },
};

function compare(op, a, b) {
  switch (op) {
    case '==': return looseEqual(a, b);
    case '!=': return !looseEqual(a, b);
    case '<': return a != null && b != null && a < b;
    case '<=': return a != null && b != null && a <= b;
    case '>': return a != null && b != null && a > b;
    case '>=': return a != null && b != null && a >= b;
    case '~': return String(a ?? '').includes(String(b ?? ''));
    case '!~': return !String(a ?? '').includes(String(b ?? ''));
    default: throw new Error('unknown operator ' + op);
  }
}

function looseEqual(a, b) {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return false;
}

/**
 * @param {object} ast
 * @param {object} rec
 */
export function evaluate(ast, rec) {
  switch (ast.type) {
    case 'lit': return ast.value;
    case 'field': return memberOf(rec, ast.name);
    case 'member': return memberOf(evaluate(ast.object, rec), evaluate(ast.key, rec));
    case 'not': return !truthy(evaluate(ast.expr, rec));
    case 'or': return truthy(evaluate(ast.left, rec)) || truthy(evaluate(ast.right, rec));
    case 'and': return truthy(evaluate(ast.left, rec)) && truthy(evaluate(ast.right, rec));
    case 'cmp': return compare(ast.op, evaluate(ast.left, rec), evaluate(ast.right, rec));
    case 'neg': return -(Number(evaluate(ast.expr, rec)) || 0);
    case 'bin': {
      const a = evaluate(ast.left, rec);
      const b = evaluate(ast.right, rec);
      if (ast.op === '+') return typeof a === 'string' || typeof b === 'string' ? String(a ?? '') + String(b ?? '') : (Number(a) || 0) + (Number(b) || 0);
      if (ast.op === '-') return (Number(a) || 0) - (Number(b) || 0);
      if (ast.op === '*') return (Number(a) || 0) * (Number(b) || 0);
      if (ast.op === '/') { const d = Number(b) || 0; return d === 0 ? null : (Number(a) || 0) / d; }
      if (ast.op === '%') { const d = Number(b) || 0; return d === 0 ? null : (Number(a) || 0) % d; }
      throw new Error('unknown operator ' + ast.op);
    }
    case 'call': {
      const fn = FUNCS[ast.name];
      if (!fn) throw new Error('unknown function ' + ast.name + '()');
      return fn(...ast.args.map((a) => evaluate(a, rec)));
    }
    default: throw new Error('unknown node ' + ast.type);
  }
}

export { truthy, memberOf, IDENT };
