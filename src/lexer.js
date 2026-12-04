/**
 * Tokenizer for the query language. Position-aware so parser errors can point at the offending char.
 * @module jsonlq/lexer
 */

/** Token kinds. */
export const T = {
  NUM: 'num', STR: 'str', ID: 'id', PUNCT: 'punct', EOF: 'eof',
};

const PUNCT = new Set(['(', ')', ',', '.', '[', ']', '+', '-', '*', '/', '%', '==', '!=', '<', '<=', '>', '>=', '!', '&&', '||', '~', '!~']);
const TWO_CHAR = new Set(['==', '!=', '<=', '>=', '&&', '||', '~', '!~']);

/**
 * @param {string} src
 * @returns {{kind:string,value:any,pos:number}[]}
 */
export function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c >= '0' && c <= '9') {
      const start = i;
      while (i < src.length && /[0-9]/.test(src[i])) i++;
      if (src[i] === '.') { i++; while (i < src.length && /[0-9]/.test(src[i])) i++; }
      const raw = src.slice(start, i);
      toks.push({ kind: T.NUM, value: Number(raw), pos: start });
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      const start = i++;
      let value = '';
      while (i < src.length && src[i] !== quote) {
        if (src[i] === '\\') {
          const n = src[i + 1];
          value += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n === '\\' ? '\\' : n;
          i += 2;
          continue;
        }
        value += src[i++];
      }
      if (i >= src.length) throw new SyntaxError('unterminated string at ' + start);
      i++;
      toks.push({ kind: T.STR, value, pos: start });
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      const start = i;
      while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) i++;
      toks.push({ kind: T.ID, value: src.slice(start, i), pos: start });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR.has(two)) { toks.push({ kind: T.PUNCT, value: two, pos: i }); i += 2; continue; }
    if (PUNCT.has(c)) { toks.push({ kind: T.PUNCT, value: c, pos: i }); i++; continue; }
    throw new SyntaxError('unexpected character ' + JSON.stringify(c) + ' at ' + i);
  }
  toks.push({ kind: T.EOF, value: null, pos: src.length });
  return toks;
}
