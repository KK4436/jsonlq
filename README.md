# jsonlq

[![ci](https://github.com/KK4436/jsonlq/actions/workflows/ci.yml/badge.svg)](https://github.com/KK4436/jsonlq/actions/workflows/ci.yml)
[![node](https://img.shields.io/badge/node-%3E%3D20-339933)](#install)
[![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](#design-notes)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

> Streaming query for JSON Lines. No dependencies, no build step, no `jq` binary to install — a filter language you can read in one screen, and a filter path that runs in constant memory.

```bash
cat app.jsonl | jsonlq --where 'status >= 500 && ms > 100' --select ts,path,ms
```

```jsonl
{"ts":1767225600123,"path":"/api/orders","ms":187.4}
{"ts":1767225600891,"path":"/api/users","ms":203.1}
```

## Why another one

`jq` is excellent and I use it daily. It is also a 1 MB C binary you have to install, and its aggregate forms (`group_by`, `add`) read the whole stream into memory before producing a value. For log triage — "what are the slow endpoints in this 4 GB file" — that is the wrong shape.

`jsonlq` makes three trade-offs on purpose:

| Trade-off | What it buys |
|---|---|
| A **small fixed language** instead of a general one | the grammar fits in 20 lines, errors carry a character offset, and no expression can allocate unbounded memory |
| **Streaming by construction** (one shared pipeline for sync and async) | the filter/project path is O(1) in memory; aggregates keep only running counters, or one counter per group key |
| **Fail-soft input** | a truncated line is reported on stderr and skipped — a query over a 10 GB log should not die on line 8,000,000 |

## Install

```bash
npm install -g jsonlq        # CLI
npm install jsonlq           # library
npx jsonlq --help            # no install at all
```

Requires Node ≥ 20. No dependencies, no postinstall script.

## Usage

```bash
jsonlq [options] [file]        # file omitted -> stdin

-w, --where <expr>      filter expression
-s, --select <paths>    comma-separated projection, dotted paths allowed
-l, --limit <n>         stop after n matching records
    --count             count matches
    --sum <expr>        sum of an expression
    --avg <expr>        average
    --min <expr>        minimum
    --max <expr>        maximum
    --group <expr>      count per distinct value (sorted by count desc)
    --pretty            pretty JSON array instead of JSONL
    --stats             write {seen, matched} to stderr
```

Real examples:

```bash
# slow endpoints only, projected
jsonlq -w 'status >= 500 && ms > 100' -s ts,path,ms app.jsonl

# the five slowest-looking requests per status, as a table
jsonlq --group 'status' app.jsonl

# error rate, as a number
jsonlq -w 'level == "error"' --count app.jsonl --stats

# nested projection keeps structure
jsonlq -s user.id,user.email,req.headers.host app.jsonl

# top offenders by total time
jsonlq --sum 'ms' --group 'path' app.jsonl   # (group runs first; see roadmap)
```

## The expression language

```ebnf
expr    := or
or      := and ( '||' and )*
and     := not ( '&&' not )*
not     := '!' not | cmp
cmp     := add ( ( '==' | '!=' | '<' | '<=' | '>' | '>=' | '~' | '!~' ) add )?
add     := mul ( ( '+' | '-' ) mul )*
mul     := unary ( ( '*' | '/' | '%' ) unary )*
unary   := '-' unary | postfix
postfix := primary ( '.' IDENT | '[' expr ']' )*
primary := NUMBER | STRING | 'true' | 'false' | 'null'
         | IDENT '(' args ')' | IDENT | '(' expr ')'
```

| Group | Operators / names | Notes |
|---|---|---|
| comparison | `== != < <= > >=` | `==` is loose across string/number (`"42" == 42`) |
| text | `~` `!~` | substring containment, not regex |
| logic | `&& \|\| !` | `&&` binds tighter than `\|\|` |
| arithmetic | `+ - * / %` and unary `-` | `+` concatenates when either side is a string; `/0` yields `null` |
| functions | `len lower upper num str has startswith endswith contains abs round` | one flat namespace |

Semantics worth knowing:

- A **missing field is `undefined`**, and every comparison against `undefined` is false — so `missing > 3` filters the record out instead of throwing.
- `has(obj, 'key')` checks **own** properties; `__proto__`, `constructor` and `prototype` are unreachable through member access, so a hostile record cannot walk the prototype chain.
- A projection drops fields whose value is `undefined` rather than emitting `{"missing":{}}`.

## Performance

`node bench/bench.js 300000` — 300,000 records, 23.0 MB, Node 24 on win32/x64:

| scenario | rows out | seconds | lines/s | MB/s |
|---|---:|---:|---:|---:|
| full scan (no filter) | 300,000 | 0.008 | 39,082,856 | 2995.4 |
| filter + project | 18,119 | 0.035 | 8,660,508 | 663.8 |
| filter (string contains) | 112,968 | 0.057 | 5,297,321 | 406.0 |
| aggregate: group by path | 4 | 0.022 | 13,882,076 | 1064.0 |
| aggregate: avg ms | 1 | 0.016 | 18,976,172 | 1454.4 |

**Measurement scope, stated honestly:** the harness times the *query engine* over already-parsed objects. `JSON.parse` and disk I/O are excluded — on a real 300 MB file those dominate, and the end-to-end number is roughly an order of magnitude lower. The bench exists to make **engine regressions** visible as a number, not to advertise a file-processing rate.

## Library API

```js
import { run, runStream, readJsonl, formatRows, createPipeline, parse } from 'jsonlq';

// synchronous, over an array
const { rows, aggregate } = run({ where: 'status >= 500', select: ['path', 'ms'] }, records);

// streaming, over a file — constant memory
const { rows } = await runStream({ where: 'ms > 100' }, readJsonl('app.jsonl'));

// or drive it yourself
const p = createPipeline({ aggregate: 'sum', aggregateExpr: 'ms' });
for await (const rec of readJsonl('app.jsonl')) {
  const step = p.push(rec);
  if (step.done) break;
}
const total = p.finish();
```

## Design notes

- **One pipeline, two drivers.** `createPipeline` owns the semantics; `run` (sync) and `runStream` (async) are thin loops over it. There is no second copy of the filter logic to drift out of sync — this is why the CLI can stream without the library giving up its synchronous API.
- **The parser is recursive descent, not a Pratt parser,** because the grammar has exactly one precedence level per operator class and no user-defined operators. Fewer moving parts to test.
- **Errors carry positions.** `unexpected token "&&" at 7` beats `SyntaxError: unexpected token`.
- **No regex in `~`.** A user-supplied pattern is a catastrophic-backtracking hazard and a ReDoS vector; substring contains covers the log-triage case, and `startswith/endswith/contains` cover the rest.

## Tests

```bash
node test/run.js                 # 51 tests, ~0.2 s, zero dependencies
```

| File | Covers |
|---|---|
| `lexer.test.js` | token kinds, escapes, comments, two-char operators, unknown-char error with position |
| `parser.test.js` | precedence (`&&` over `\|\|`, `*` over `+`), postfix chaining, call args, trailing-input rejection |
| `eval.test.js` | undefined-field semantics, loose equality, `~`, division by zero, prototype-key guard, function namespace |
| `query.test.js` | filter/project/limit, count/sum/avg/min/max/group, empty aggregate → `null`, sync vs stream equivalence, early `done` |
| `io.test.js` | blank-line skipping, malformed-line reporting, non-object rejection, output formatting |
| `cli.test.js` | flag parsing, errors for missing values, `--stats`, `--pretty`, stderr line numbers — all with fake streams, no child process |

CI runs the suite on Node 20 / 22 / 24 and does a CLI smoke test against a real file.

> The entry point is a 5-line `test/run.js` rather than `node --test` with a glob: on Node 20 the glob is not expanded by the runner, so the CI matrix would fail on exactly the version you least want to break. That failure is how this file came to exist.

## Roadmap

- [ ] `--group` composed with `--sum/--avg` (per-key aggregates, not just counts)
- [ ] `--sort <expr>` with an external merge for inputs larger than memory
- [ ] regex mode behind an explicit `--allow-regex` (opt-in ReDoS risk)
- [ ] gzip/brotli input (`--gzip`) without adding a dependency

## License

MIT © jsonlq contributors
