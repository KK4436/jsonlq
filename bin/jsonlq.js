#!/usr/bin/env node
/**
 * CLI entry point. Reads JSONL from a file or stdin.
 */
import { runCli } from '../src/cli.js';

runCli(process.argv.slice(2), process.stdin, process.stdout, process.stderr).then(
  (code) => { if (typeof code === 'number') process.exitCode = code; },
  (err) => { process.stderr.write('jsonlq: ' + (err?.message ?? String(err)) + '\n'); process.exitCode = 1; },
);
