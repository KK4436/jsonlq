#!/usr/bin/env node
/**
 * Portable test entry point.
 *
 * `node --test "test/*.test.js"` only works where the shell (or Node ≥ 21) expands the glob:
 * Node 20 treats it as a literal filename and fails with MODULE_NOT_FOUND. Importing the
 * files explicitly works on every supported version and needs no dependencies.
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort();
for (const f of files) await import(pathToFileURL(join(dir, f)).href);
