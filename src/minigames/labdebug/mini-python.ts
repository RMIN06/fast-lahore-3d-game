// A very small Python: enough for the programs of the lab puzzle. It really
// runs them, so what stands in the terminal is what the lines on the screen do,
// and a test can prove every answer. Errors read like the real ones.

/** 3.0 and 3 are two things in Python, but not in JavaScript. */
class Float {
  constructor(readonly n: number) {}
}
interface Fn {
  params: string[];
  body: Line[];
}
type Value = number | Float | string | boolean | null | Value[] | Fn;

export interface Run {
  /** What was printed, line by line. */
  out: string[];
  /** "NameError: name 'x' is not defined" */
  error?: string;
  /** Line of the error, from 1. */
  line?: number;
  /** It would never have stopped. */
  endless?: boolean;
}

class Fault extends Error {
  constructor(
    readonly kind: string,
    text: string,
    public line = 0,
  ) {
    super(text);
  }
}
class Endless extends Error {}

/** Lines that are done before we say "it never stops". */
const PATIENCE = 6000;

interface Line {
  text: string;
  n: number;
  body: Line[];
}

// --------------------------------------------------------------------- lines

const HEADS = /^(for|while|if|elif|else|def)\b/;

function blocks(code: readonly string[]): Line[] {
  const root: Line[] = [];
  const open: { indent: number; body: Line[] }[] = [{ indent: 0, body: root }];
  let head: Line | undefined;
  code.forEach((raw, i) => {
    const text = raw.trim();
    if (!text || text.startsWith('#')) return;
    const indent = raw.length - raw.trimStart().length;
    const n = i + 1;
    if (head) {
      if (indent <= open.at(-1)!.indent)
        throw new Fault('IndentationError', 'expected an indented block', n);
      open.push({ indent, body: head.body });
      head = undefined;
    }
    while (open.length > 1 && indent < open.at(-1)!.indent) open.pop();
    if (indent !== open.at(-1)!.indent)
      throw new Fault('IndentationError', 'unexpected indent', n);
    const line: Line = { text, n, body: [] };
    open.at(-1)!.body.push(line);
    if (HEADS.test(text)) {
      if (!text.endsWith(':'))
        throw new Fault('SyntaxError', "expected ':'", n);
      head = line;
    }
    // Python reads everything before it runs anything.
    check(line);
  });
  return root;
}

// --------------------------------------------------------------------- words

type Kind = 'number' | 'string' | 'name' | 'sign' | 'end';
interface Token {
  kind: Kind;
  text: string;
}
const TOKENS =
  /\s*(?:(\d+(?:\.\d+)?)|("[^"]*"|'[^']*')|([A-Za-z_]\w*)|(\*\*|\/\/|==|!=|<=|>=|[-+*/%<>=()[\],.:]))/y;

function words(text: string, n: number): Token[] {
  const out: Token[] = [];
  TOKENS.lastIndex = 0;
  while (TOKENS.lastIndex < text.trimEnd().length) {
    const at = TOKENS.lastIndex;
    const m = TOKENS.exec(text);
    if (!m) {
      if (/["']/.test(text.slice(at)))
        throw new Fault('SyntaxError', 'unterminated string literal', n);
      throw new Fault('SyntaxError', 'invalid syntax', n);
    }
    const [, number, string, name, sign] = m;
    if (number) out.push({ kind: 'number', text: number });
    else if (string) out.push({ kind: 'string', text: string.slice(1, -1) });
    else if (name) out.push({ kind: 'name', text: name });
    else out.push({ kind: 'sign', text: sign! });
  }
  return out;
}

// --------------------------------------------------------------- expressions

type Node =
  | { t: 'value'; v: Value }
  | { t: 'name'; name: string }
  | { t: 'list'; items: Node[] }
  | { t: 'tuple'; items: Node[] }
  | { t: 'two'; op: string; a: Node; b: Node }
  | { t: 'not' | 'minus'; a: Node }
  | { t: 'call'; f: Node; args: Node[]; end?: Node }
  | { t: 'at'; a: Node; i: Node }
  | { t: 'dot'; a: Node; name: string };

const LEVELS: readonly (readonly string[])[] = [
  ['or'],
  ['and'],
  ['==', '!=', '<', '>', '<=', '>=', 'in'],
  ['+', '-'],
  ['*', '/', '//', '%'],
];
const WORDS = new Set(
  'for while if elif else def return in and or not break continue pass'.split(
    ' ',
  ),
);

class Reader {
  private i = 0;
  constructor(
    private readonly list: Token[],
    private readonly n: number,
  ) {}
  private bad(): never {
    throw new Fault('SyntaxError', 'invalid syntax', this.n);
  }
  get next(): Token {
    return this.list[this.i] ?? { kind: 'end', text: '' };
  }
  is(text: string) {
    const { next } = this;
    return next.kind !== 'string' && next.text === text;
  }
  take(text: string) {
    if (!this.is(text)) return false;
    this.i += 1;
    return true;
  }
  must(text: string) {
    if (!this.take(text)) this.bad();
  }
  end() {
    if (this.next.kind !== 'end') this.bad();
  }
  /** `a, b` without brackets. */
  tuple(): Node {
    const first = this.expression();
    if (!this.is(',')) return first;
    const items = [first];
    while (this.take(',')) items.push(this.expression());
    return { t: 'tuple', items };
  }
  expression(level = 0): Node {
    if (level === 2 && this.take('not'))
      return { t: 'not', a: this.expression(2) };
    const ops = LEVELS[level];
    if (!ops) return this.unary();
    let a = this.expression(level + 1);
    for (;;) {
      const op = ops.find((o) => this.is(o));
      if (!op) return a;
      this.i += 1;
      a = { t: 'two', op, a, b: this.expression(level + 1) };
    }
  }
  private unary(): Node {
    if (this.take('-')) return { t: 'minus', a: this.unary() };
    const a = this.postfix();
    return this.take('**') ? { t: 'two', op: '**', a, b: this.unary() } : a;
  }
  private postfix(): Node {
    let a = this.atom();
    for (;;) {
      if (this.take('(')) {
        const args: Node[] = [];
        let end: Node | undefined;
        while (!this.take(')')) {
          if (args.length || end) this.must(',');
          const arg = this.expression();
          if (arg.t === 'name' && arg.name === 'end' && this.take('='))
            end = this.expression();
          else args.push(arg);
        }
        a = { t: 'call', f: a, args, ...(end ? { end } : {}) };
      } else if (this.take('[')) {
        const i = this.expression();
        this.must(']');
        a = { t: 'at', a, i };
      } else if (this.take('.')) {
        const { kind, text } = this.next;
        if (kind !== 'name') this.bad();
        this.i += 1;
        a = { t: 'dot', a, name: text };
      } else return a;
    }
  }
  private atom(): Node {
    const { kind, text } = this.next;
    this.i += 1;
    if (kind === 'number')
      return {
        t: 'value',
        v: text.includes('.') ? new Float(Number(text)) : Number(text),
      };
    if (kind === 'string') return { t: 'value', v: text };
    if (kind === 'name') {
      if (text === 'True' || text === 'False')
        return { t: 'value', v: text === 'True' };
      if (text === 'None') return { t: 'value', v: null };
      if (WORDS.has(text)) this.bad();
      return { t: 'name', name: text };
    }
    if (text === '(') {
      const a = this.tuple();
      this.must(')');
      return a;
    }
    if (text === '[') {
      const items: Node[] = [];
      while (!this.take(']')) {
        if (items.length) this.must(',');
        items.push(this.expression());
      }
      return { t: 'list', items };
    }
    return this.bad();
  }
}

// ---------------------------------------------------------------- statements

type Order =
  | { t: 'for'; name: string; list: Node }
  | { t: 'while' | 'if' | 'elif'; test: Node }
  | { t: 'else' | 'break' | 'continue' | 'pass' }
  | { t: 'def'; name: string; params: string[] }
  | { t: 'return'; value: Node | undefined }
  | { t: 'set'; to: Node; op: string; value: Node }
  | { t: 'do'; value: Node };

const read = new WeakMap<Line, Order>();
function check(line: Line): Order {
  let order = read.get(line);
  if (!order) read.set(line, (order = orderOf(line)));
  return order;
}

function orderOf({ text, n }: Line): Order {
  const bad = () => new Fault('SyntaxError', 'invalid syntax', n);
  const r = new Reader(words(text, n), n);
  const name = () => {
    const { kind, text: t } = r.next;
    if (kind !== 'name' || WORDS.has(t)) throw bad();
    r.take(t);
    return t;
  };
  const head = () => {
    r.must(':');
    r.end();
  };
  if (r.take('for')) {
    const v = name();
    r.must('in');
    const list = r.tuple();
    head();
    return { t: 'for', name: v, list };
  }
  for (const t of ['while', 'if', 'elif'] as const)
    if (r.take(t)) {
      const test = r.expression();
      if (r.is('='))
        throw new Fault(
          'SyntaxError',
          "invalid syntax. Maybe you meant '=='?",
          n,
        );
      head();
      return { t, test };
    }
  if (r.take('else')) {
    head();
    return { t: 'else' };
  }
  for (const t of ['break', 'continue', 'pass'] as const)
    if (r.take(t)) {
      r.end();
      return { t };
    }
  if (r.take('def')) {
    const f = name();
    r.must('(');
    const params: string[] = [];
    while (!r.take(')')) {
      if (params.length) r.must(',');
      params.push(name());
    }
    head();
    return { t: 'def', name: f, params };
  }
  if (r.take('return')) {
    const value = r.next.kind === 'end' ? undefined : r.tuple();
    r.end();
    return { t: 'return', value };
  }
  const first = r.tuple();
  for (const op of ['+', '-', '*', '/'])
    // `+=` arrives as two signs.
    if (r.take(op)) {
      r.must('=');
      const value = r.expression();
      r.end();
      return { t: 'set', to: first, op, value };
    }
  if (r.take('=')) {
    const ok = (a: Node): boolean =>
      a.t === 'name' || a.t === 'at' || (a.t === 'tuple' && a.items.every(ok));
    if (!ok(first)) throw bad();
    const value = r.tuple();
    r.end();
    return { t: 'set', to: first, op: '', value };
  }
  r.end();
  return { t: 'do', value: first };
}

// -------------------------------------------------------------------- values

const isNumber = (v: Value): v is number | Float | boolean =>
  typeof v === 'number' || typeof v === 'boolean' || v instanceof Float;
const num = (v: number | Float | boolean) =>
  v instanceof Float ? v.n : Number(v);
const typeName = (v: Value): string =>
  v === null
    ? 'NoneType'
    : typeof v === 'number'
      ? 'int'
      : typeof v === 'boolean'
        ? 'bool'
        : typeof v === 'string'
          ? 'str'
          : v instanceof Float
            ? 'float'
            : Array.isArray(v)
              ? 'list'
              : 'function';
const truth = (v: Value) =>
  isNumber(v)
    ? num(v) !== 0
    : typeof v === 'string' || Array.isArray(v)
      ? v.length > 0
      : v !== null;
function show(v: Value, inside = false): string {
  if (v === null) return 'None';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'string') return inside ? `'${v}'` : v;
  if (v instanceof Float)
    return Number.isInteger(v.n) && Math.abs(v.n) < 1e16
      ? `${v.n}.0`
      : String(v.n);
  if (Array.isArray(v)) return `[${v.map((x) => show(x, true)).join(', ')}]`;
  return typeof v === 'number' ? String(v) : '<function>';
}
function same(a: Value, b: Value): boolean {
  if (isNumber(a) && isNumber(b)) return num(a) === num(b);
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => same(x, b[i]!));
  return a === b;
}

const wrongTypes = (op: string, a: Value, b: Value) =>
  new Fault(
    'TypeError',
    `unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`,
  );

function two(op: string, a: Value, b: Value): Value {
  if (op === '==') return same(a, b);
  if (op === '!=') return !same(a, b);
  if (op === 'in') {
    if (typeof b === 'string' && typeof a === 'string') return b.includes(a);
    if (Array.isArray(b)) return b.some((x) => same(x, a));
    throw new Fault(
      'TypeError',
      `argument of type '${typeName(b)}' is not iterable`,
    );
  }
  if (op === '<' || op === '>' || op === '<=' || op === '>=') {
    let k: number;
    if (isNumber(a) && isNumber(b)) k = num(a) - num(b);
    else if (typeof a === 'string' && typeof b === 'string')
      k = a < b ? -1 : a > b ? 1 : 0;
    else
      throw new Fault(
        'TypeError',
        `'${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`,
      );
    return op === '<'
      ? k < 0
      : op === '>'
        ? k > 0
        : op === '<='
          ? k <= 0
          : k >= 0;
  }
  if (op === '+') {
    if (typeof a === 'string' && typeof b === 'string') return a + b;
    if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
    if (typeof a === 'string')
      throw new Fault(
        'TypeError',
        `can only concatenate str (not "${typeName(b)}") to str`,
      );
    if (Array.isArray(a))
      throw new Fault(
        'TypeError',
        `can only concatenate list (not "${typeName(b)}") to list`,
      );
  }
  if (op === '*') {
    const [s, n] = isNumber(a) ? [b, a] : [a, b];
    if (typeof n === 'number' && typeof s === 'string')
      return s.repeat(Math.max(0, n));
    if (typeof n === 'number' && Array.isArray(s))
      return Array.from({ length: Math.max(0, n) }, () => s).flat();
    if (!isNumber(s))
      throw new Fault(
        'TypeError',
        `can't multiply sequence by non-int of type '${typeName(n)}'`,
      );
  }
  if (!isNumber(a) || !isNumber(b)) throw wrongTypes(op, a, b);
  const x = num(a),
    y = num(b);
  const real = a instanceof Float || b instanceof Float;
  const out = (n: number) => (real ? new Float(n) : n);
  if (op === '+') return out(x + y);
  if (op === '-') return out(x - y);
  if (op === '*') return out(x * y);
  if (op === '**') return y < 0 ? new Float(x ** y) : out(x ** y);
  if (y === 0)
    throw new Fault(
      'ZeroDivisionError',
      op === '%' ? 'modulo by zero' : 'division by zero',
    );
  if (op === '/') return new Float(x / y);
  if (op === '//') return out(Math.floor(x / y));
  return out(x - Math.floor(x / y) * y);
}

// ----------------------------------------------------------------------- run

type Scope = Map<string, Value>;
class Back extends Error {
  constructor(readonly value: Value) {
    super();
  }
}

class Machine {
  readonly out: string[] = [];
  private open = '';
  private steps = 0;
  private readonly globals: Scope = new Map();
  private scope = this.globals;

  constructor(private readonly inputs: string[]) {}

  run(lines: readonly Line[]) {
    this.block(lines);
    if (this.open) this.out.push(this.open);
  }

  /** 'break' and 'continue' go up to the loop. */
  private block(lines: readonly Line[]): 'break' | 'continue' | undefined {
    /** An `if` before this one was true. */
    let done = false;
    for (const line of lines) {
      const o = check(line);
      if ((o.t === 'elif' || o.t === 'else') && done) continue;
      this.steps += 1;
      if (this.steps > PATIENCE) throw new Endless();
      try {
        if (o.t === 'if' || o.t === 'elif') {
          done = truth(this.value(o.test));
          if (!done) continue;
          const jump = this.block(line.body);
          if (jump) return jump;
        } else if (o.t === 'else') {
          const jump = this.block(line.body);
          if (jump) return jump;
        } else if (o.t === 'while') {
          while (truth(this.value(o.test))) {
            this.steps += 1;
            if (this.steps > PATIENCE) throw new Endless();
            if (this.block(line.body) === 'break') break;
          }
        } else if (o.t === 'for') {
          const list = this.value(o.list);
          if (!Array.isArray(list) && typeof list !== 'string')
            throw new Fault(
              'TypeError',
              `'${typeName(list)}' object is not iterable`,
            );
          for (const v of [...list]) {
            this.scope.set(o.name, v);
            if (this.block(line.body) === 'break') break;
          }
        } else if (o.t === 'def')
          this.scope.set(o.name, { params: o.params, body: line.body });
        else if (o.t === 'return')
          throw new Back(o.value ? this.value(o.value) : null);
        else if (o.t === 'break' || o.t === 'continue') return o.t;
        else if (o.t === 'set') {
          const v = this.value(o.value);
          this.set(o.to, o.op ? two(o.op, this.value(o.to), v) : v);
        } else if (o.t === 'do') this.value(o.value);
      } catch (e) {
        if (e instanceof Fault && !e.line) e.line = line.n;
        throw e;
      }
    }
    return undefined;
  }

  private set(to: Node, v: Value) {
    if (to.t === 'name') this.scope.set(to.name, v);
    else if (to.t === 'tuple') {
      if (!Array.isArray(v) || v.length !== to.items.length)
        throw new Fault('ValueError', 'not enough values to unpack');
      to.items.forEach((t, i) => this.set(t, v[i]!));
    } else if (to.t === 'at') {
      const list = this.value(to.a);
      if (!Array.isArray(list))
        throw new Fault(
          'TypeError',
          `'${typeName(list)}' object does not support item assignment`,
        );
      list[this.place(list, this.value(to.i))] = v;
    }
  }

  private place(list: string | Value[], i: Value): number {
    const kind = typeof list === 'string' ? 'string' : 'list';
    if (typeof i !== 'number')
      throw new Fault(
        'TypeError',
        `${kind} indices must be integers, not '${typeName(i)}'`,
      );
    const at = i < 0 ? i + list.length : i;
    if (at < 0 || at >= list.length)
      throw new Fault('IndexError', `${kind} index out of range`);
    return at;
  }

  private value(e: Node): Value {
    switch (e.t) {
      case 'value':
        return e.v;
      case 'name': {
        const v = this.scope.get(e.name) ?? this.globals.get(e.name);
        if (v === undefined)
          throw new Fault('NameError', `name '${e.name}' is not defined`);
        return v;
      }
      case 'list':
      case 'tuple':
        return e.items.map((i) => this.value(i));
      case 'not':
        return !truth(this.value(e.a));
      case 'minus': {
        const v = this.value(e.a);
        if (!isNumber(v))
          throw new Fault(
            'TypeError',
            `bad operand type for unary -: '${typeName(v)}'`,
          );
        return v instanceof Float ? new Float(-v.n) : -num(v);
      }
      case 'two': {
        const a = this.value(e.a);
        if (e.op === 'or') return truth(a) ? a : this.value(e.b);
        if (e.op === 'and') return truth(a) ? this.value(e.b) : a;
        return two(e.op, a, this.value(e.b));
      }
      case 'at': {
        const list = this.value(e.a);
        if (typeof list !== 'string' && !Array.isArray(list))
          throw new Fault(
            'TypeError',
            `'${typeName(list)}' object is not subscriptable`,
          );
        return list[this.place(list, this.value(e.i))]!;
      }
      case 'dot':
        throw new Fault(
          'AttributeError',
          `'${typeName(this.value(e.a))}' object has no attribute '${e.name}'`,
        );
      case 'call':
        return this.call(e);
    }
  }

  private call(e: Extract<Node, { t: 'call' }>): Value {
    if (e.f.t === 'dot') {
      const on = this.value(e.f.a),
        args = e.args.map((a) => this.value(a));
      return this.method(on, e.f.name, args);
    }
    if (e.f.t === 'name' && !this.scope.has(e.f.name)) {
      const own = this.globals.get(e.f.name);
      if (own === undefined) {
        const args = e.args.map((a) => this.value(a));
        return this.builtin(e.f.name, args, e.end && show(this.value(e.end)));
      }
    }
    const f = this.value(e.f);
    if (f === null || typeof f !== 'object' || !('params' in f))
      throw new Fault('TypeError', `'${typeName(f)}' object is not callable`);
    const args = e.args.map((a) => this.value(a));
    if (args.length !== f.params.length)
      throw new Fault(
        'TypeError',
        `${show(f)} takes ${f.params.length} arguments but ${args.length} were given`,
      );
    const before = this.scope;
    this.scope = new Map(f.params.map((p, i) => [p, args[i]!]));
    try {
      this.block(f.body);
      return null;
    } catch (back) {
      if (back instanceof Back) return back.value;
      throw back;
    } finally {
      this.scope = before;
    }
  }

  private method(on: Value, name: string, args: Value[]): Value {
    if (Array.isArray(on)) {
      if (name === 'append') {
        on.push(args[0]!);
        return null;
      }
      if (name === 'reverse') {
        on.reverse();
        return null;
      }
      if (name === 'pop') return on.pop() ?? null;
    }
    if (typeof on === 'string') {
      if (name === 'upper') return on.toUpperCase();
      if (name === 'lower') return on.toLowerCase();
    }
    throw new Fault(
      'AttributeError',
      `'${typeName(on)}' object has no attribute '${name}'`,
    );
  }

  private builtin(name: string, args: Value[], end = '\n'): Value {
    const [a = null] = args;
    switch (name) {
      case 'print': {
        const text = this.open + args.map((v) => show(v)).join(' ') + end;
        const lines = text.split('\n');
        this.open = lines.pop()!;
        this.out.push(...lines);
        return null;
      }
      case 'input':
        return this.inputs.shift() ?? '';
      case 'len':
        if (typeof a === 'string' || Array.isArray(a)) return a.length;
        throw new Fault(
          'TypeError',
          `object of type '${typeName(a)}' has no len()`,
        );
      case 'str':
        return show(a);
      case 'int': {
        if (isNumber(a)) return Math.trunc(num(a));
        if (typeof a === 'string' && /^\s*-?\d+\s*$/.test(a)) return Number(a);
        throw new Fault(
          'ValueError',
          `invalid literal for int() with base 10: ${show(a, true)}`,
        );
      }
      case 'range': {
        const [from, to, step = 1] = (
          args.length < 2 ? [0, ...args] : args
        ) as number[];
        if (![from, to, step].every((x) => typeof x === 'number'))
          throw new Fault(
            'TypeError',
            `'${typeName(a)}' object cannot be interpreted as an integer`,
          );
        const out: number[] = [];
        for (
          let i = from!;
          (step > 0 ? i < to! : i > to!) && out.length < PATIENCE;
          i += step
        )
          out.push(i);
        return out;
      }
      case 'sum':
      case 'max':
      case 'min': {
        const list = Array.isArray(a) ? a : args;
        if (name === 'sum') return list.reduce((x, y) => two('+', x, y), 0);
        return list.reduce((x, y) =>
          truth(two(name === 'max' ? '>' : '<', y, x)) ? y : x,
        );
      }
      default:
        throw new Fault('NameError', `name '${name}' is not defined`);
    }
  }
}

/** Runs a program from its lines. `inputs`: what the user types. */
export function runPython(
  code: readonly string[],
  inputs: readonly string[] = [],
): Run {
  const machine = new Machine([...inputs]);
  try {
    machine.run(blocks(code));
    return { out: machine.out };
  } catch (e) {
    if (e instanceof Endless) return { out: machine.out, endless: true };
    if (e instanceof Fault)
      return {
        out: machine.out,
        error: `${e.kind}: ${e.message}`,
        line: e.line,
      };
    throw e;
  }
}
