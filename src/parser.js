/**
 * Recursive-descent parser producing a small AST.
 *
 * expr   := or
 * or     := and ('||' and)*
 * and    := not ('&&' not)*
 * not    := ('!')? cmp
 * cmp    := add (('=='|'!='|'<'|'<='|'>'|'>='|'~'|'!~') add)?
 * add    := mul (('+'|'-') mul)*
 * mul    := unary (('*'|'/'|'%') unary)*
 * unary  := '-' unary | postfix
 * postfix:= primary ('.' ID | '[' NUM ']')*
 * primary:= NUM | STR | 'true' | 'false' | 'null' | ID '(' args ')' | ID | '(' expr ')'
 *
 * @module jsonlq/parser
 */
import { tokenize, T } from './lexer.js';

const CMP = new Set(['==', '!=', '<', '<=', '>', '>=', '~', '!~']);

class Parser {
  /** @param {{kind:string,value:any,pos:number}[]} toks */
  constructor(toks) { this.toks = toks; this.i = 0; }
  peek() { return this.toks[this.i]; }
  next() { return this.toks[this.i++]; }
  eat(value) {
    const t = this.peek();
    if (t.kind === T.PUNCT && t.value === value) { this.i++; return true; }
    return false;
  }
  expect(value) {
    if (!this.eat(value)) {
      const t = this.peek();
      throw new SyntaxError('expected ' + JSON.stringify(value) + ' but saw ' + JSON.stringify(t.value ?? t.kind) + ' at ' + t.pos);
    }
  }
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let left = this.parseAnd();
    while (this.peek().kind === T.PUNCT && this.peek().value === '||') { this.next(); left = { type: 'or', left, right: this.parseAnd() }; }
    return left;
  }
  parseAnd() {
    let left = this.parseNot();
    while (this.peek().kind === T.PUNCT && this.peek().value === '&&') { this.next(); left = { type: 'and', left, right: this.parseNot() }; }
    return left;
  }
  parseNot() {
    const t = this.peek();
    if (t.kind === T.PUNCT && t.value === '!') { this.next(); return { type: 'not', expr: this.parseCmp() }; }
    return this.parseCmp();
  }
  parseCmp() {
    const left = this.parseAdd();
    const t = this.peek();
    if (t.kind === T.PUNCT && CMP.has(t.value)) { this.next(); return { type: 'cmp', op: t.value, left, right: this.parseAdd() }; }
    return left;
  }
  parseAdd() {
    let left = this.parseMul();
    for (;;) {
      const t = this.peek();
      if (t.kind === T.PUNCT && (t.value === '+' || t.value === '-')) { this.next(); left = { type: 'bin', op: t.value, left, right: this.parseMul() }; }
      else return left;
    }
  }
  parseMul() {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (t.kind === T.PUNCT && (t.value === '*' || t.value === '/' || t.value === '%')) { this.next(); left = { type: 'bin', op: t.value, left, right: this.parseUnary() }; }
      else return left;
    }
  }
  parseUnary() {
    const t = this.peek();
    if (t.kind === T.PUNCT && t.value === '-') { this.next(); return { type: 'neg', expr: this.parseUnary() }; }
    return this.parsePostfix();
  }
  parsePostfix() {
    let node = this.parsePrimary();
    for (;;) {
      if (this.eat('.')) {
        const t = this.next();
        if (t.kind !== T.ID) throw new SyntaxError('expected field name after . at ' + t.pos);
        node = { type: 'member', object: node, key: { type: 'lit', value: t.value } };
        continue;
      }
      if (this.eat('[')) {
        const idx = this.parseExpr();
        this.expect(']');
        node = { type: 'member', object: node, key: idx };
        continue;
      }
      return node;
    }
  }
  parseArgs() {
    const args = [];
    if (this.eat(')')) return args;
    for (;;) {
      args.push(this.parseExpr());
      if (this.eat(',')) continue;
      this.expect(')');
      return args;
    }
  }
  parsePrimary() {
    const t = this.next();
    if (t.kind === T.NUM) return { type: 'lit', value: t.value };
    if (t.kind === T.STR) return { type: 'lit', value: t.value };
    if (t.kind === T.ID) {
      if (t.value === 'true') return { type: 'lit', value: true };
      if (t.value === 'false') return { type: 'lit', value: false };
      if (t.value === 'null') return { type: 'lit', value: null };
      if (this.peek().kind === T.PUNCT && this.peek().value === '(') {
        this.next();
        return { type: 'call', name: t.value, args: this.parseArgs() };
      }
      return { type: 'field', name: t.value };
    }
    if (t.kind === T.PUNCT && t.value === '(') {
      const e = this.parseExpr();
      this.expect(')');
      return e;
    }
    throw new SyntaxError('unexpected token ' + JSON.stringify(t.value ?? t.kind) + ' at ' + t.pos);
  }
}

/**
 * Parse a query expression into an AST.
 * @param {string} src
 */
export function parse(src) {
  const p = new Parser(tokenize(src));
  const ast = p.parseExpr();
  const t = p.peek();
  if (t.kind !== T.EOF) throw new SyntaxError('trailing input at ' + t.pos);
  return ast;
}
