/**
 * jsonlq —— streaming JSON Lines query engine (zero dependencies).
 *
 * ```js
 * import { runStream, readJsonl } from 'jsonlq';
 * const { rows } = await runStream({ where: 'status >= 500', select: ['path', 'ms'] }, readJsonl('app.jsonl'));
 * ```
 * @module jsonlq
 */
export { parse } from './parser.js';
export { tokenize } from './lexer.js';
export { evaluate } from './eval.js';
export { createPipeline, run, runStream, project, validateSelect } from './query.js';
export { readJsonl, formatRows } from './io.js';
