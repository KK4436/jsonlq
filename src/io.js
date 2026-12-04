/**
 * Streaming line reader: yields parsed records without holding the file in memory.
 * @module jsonlq/io
 */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

/**
 * Read JSON Lines from a stream/file, skipping blank lines.
 * Malformed lines are reported through `onError` and then skipped — a query over a
 * 10 GB log should not die because one line is truncated.
 *
 * @param {string|NodeJS.ReadableStream} input path or readable
 * @param {{onError?: (line:number, error:Error, text:string)=>void, crlf?: boolean}} [opts]
 * @returns {AsyncGenerator<object>}
 */
export async function* readJsonl(input, opts = {}) {
  const stream = typeof input === 'string' ? createReadStream(input, { encoding: 'utf8' }) : input;
  const rl = createInterface({ input: stream, crlfDelay: opts.crlf ? 1000 : 100 });
  let line = 0;
  for await (const raw of rl) {
    line++;
    const text = raw.trim();
    if (text === '') continue;
    let rec;
    try { rec = JSON.parse(text); } catch (e) {
      if (opts.onError) opts.onError(line, e, text);
      continue;
    }
    if (rec === null || typeof rec !== 'object' || Array.isArray(rec)) {
      if (opts.onError) opts.onError(line, new TypeError('not a JSON object'), text);
      continue;
    }
    yield rec;
  }
}

/**
 * Serialize rows: compact one-per-line by default, pretty array with `pretty`.
 * @param {object[]} rows
 * @param {{pretty?: boolean}} [opts]
 */
export function formatRows(rows, opts = {}) {
  if (opts.pretty) return JSON.stringify(rows, null, 2) + '\n';
  if (rows.length === 0) return '';
  return rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
}
