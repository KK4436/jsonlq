/**
 * Argument parsing and output for the `jsonlq` binary. Split from bin/ so it is testable
 * with fake streams instead of a child process.
 * @module jsonlq/cli
 */
import { readFileSync } from 'node:fs';
import { runStream } from './query.js';
import { readJsonl, formatRows } from './io.js';

export const USAGE = `jsonlq — streaming query for JSON Lines (zero dependencies)

usage:
  jsonlq [options] [file]

  cat app.jsonl | jsonlq --where 'status >= 400' --select path,ms --limit 20

options:
  -w, --where <expr>      filter expression, evaluated per record
  -s, --select <paths>    comma-separated projection (dotted paths allowed)
  -l, --limit <n>         stop after n matching records
      --count             count matching records
      --sum <expr>        sum of an expression
      --avg <expr>        average of an expression
      --min <expr>        minimum of an expression
      --max <expr>        maximum of an expression
      --group <expr>      count per distinct value of an expression
      --pretty            pretty-print the result array instead of JSONL
      --stats             print {seen, matched} to stderr
  -h, --help              this text
      --version           print version

expression language:
  fields      path.to.value  items[0]
  operators   == != < <= > >= ~ !~ && || ! + - * / %
  literals    numbers, 'strings', true, false, null
  functions   len lower upper num str has startswith endswith contains abs round

examples:
  jsonlq --where 'level == "error" && ms > 100' --select ts,msg
  jsonlq --group 'status' --where 'path ~ "/api/"'
  jsonlq --avg 'ms' --where 'ok == true'
`;

/**
 * @param {string[]} argv
 * @param {NodeJS.ReadableStream} stdin
 * @param {NodeJS.WritableStream} stdout
 * @param {NodeJS.WritableStream} stderr
 * @returns {Promise<number>}
 */
export async function runCli(argv, stdin, stdout, stderr) {
  const q = { };
  let file = null;
  let pretty = false;
  let stats = false;

  const need = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(flag + ' needs a value');
    return argv[i + 1];
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { stdout.write(USAGE); return 0; }
    else if (a === '--version') { stdout.write(version() + '\n'); return 0; }
    else if (a === '-w' || a === '--where') { q.where = need(i, a); i++; }
    else if (a === '-s' || a === '--select') { q.select = need(i, a).split(',').map((s) => s.trim()).filter(Boolean); i++; }
    else if (a === '-l' || a === '--limit') { q.limit = Number(need(i, a)); i++; }
    else if (a === '--count') q.aggregate = 'count';
    else if (a === '--sum') { q.aggregate = 'sum'; q.aggregateExpr = need(i, a); i++; }
    else if (a === '--avg') { q.aggregate = 'avg'; q.aggregateExpr = need(i, a); i++; }
    else if (a === '--min') { q.aggregate = 'min'; q.aggregateExpr = need(i, a); i++; }
    else if (a === '--max') { q.aggregate = 'max'; q.aggregateExpr = need(i, a); i++; }
    else if (a === '--group') { q.aggregate = 'group'; q.aggregateExpr = need(i, a); i++; }
    else if (a === '--pretty') pretty = true;
    else if (a === '--stats') stats = true;
    else if (a.startsWith('-') && a !== '-') throw new Error('unknown option ' + a);
    else if (file === null) file = a;
    else throw new Error('more than one input file given');
  }

  if (q.limit !== undefined && (!Number.isInteger(q.limit) || q.limit < 0)) throw new Error('--limit needs a non-negative integer');

  const input = file ? file : stdin;
  const records = readJsonl(input, { onError: (line, err) => stderr.write('jsonlq: line ' + line + ': ' + err.message + '\n') });
  const { rows, aggregate } = await runStream(q, records);
  stdout.write(formatRows(rows, { pretty }));
  if (stats && aggregate) stderr.write(JSON.stringify(aggregate) + '\n');
  return 0;
}

function version() {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    return pkg.version;
  } catch { return '0.0.0'; }
}
