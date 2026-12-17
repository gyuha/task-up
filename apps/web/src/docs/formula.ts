// 수식: eval 없이 직접 만든 파서와 평가기. 값은 숫자 · 글자 · 참/거짓 · 날짜(Date) · 목록 · 빈 값(null) · 행(FxRow)이다.
// 문법은 Notion 수식을 따른다: prop("이름") · if(조건, a, b) · 조건 ? a : b · [1, 2] · map(목록, current * 2) · 목록.map(...) 처럼 점으로 이어 쓰기.
export class FormulaError extends Error {}
const fail = (msg: string): never => { throw new FormulaError(msg); };

/** 관계형의 행. prop("이름")으로 그 행의 속성을 읽는다. */
export class FxRow { constructor(public id: number, public title: string, public read: (name: string) => unknown) {} }

type Node =
  | ['lit', unknown] | ['name', string] | ['list', Node[]] | ['call', string, Node[]]
  | ['bin', string, Node, Node] | ['neg' | 'not', Node] | ['if', Node, Node, Node];
type Tok = { t: 'num' | 'str' | 'id' | 'op'; v: string | number; at: number };

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) fail('Unclosed comment'); i = e + 2; continue; }
    const num = /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
    if (num && (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? '')))) { out.push({ t: 'num', v: parseFloat(num[0]), at: i }); i += num[0].length; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      for (;;) {
        if (j >= src.length) fail('Unclosed quote');
        if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
        if (src[j] === c) break;
        s += src[j++];
      }
      out.push({ t: 'str', v: s, at: i }); i = j + 1; continue;
    }
    const id = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(src.slice(i));
    if (id) { out.push({ t: 'id', v: id[0], at: i }); i += id[0].length; continue; }
    const two = src.slice(i, i + 2), three = src.slice(i, i + 3);
    if (three === '===' || three === '!==') { out.push({ t: 'op', v: two, at: i }); i += 3; continue; }
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two, at: i }); i += 2; continue; }
    if ('+-*/%^<>!(),.?:[]'.includes(c)) { out.push({ t: 'op', v: c, at: i }); i++; continue; }
    fail(c === '=' ? 'Use == to compare' : `Unexpected character “${c}” at ${i + 1}`);
  }
  return out;
}

export function parse(src: string): Node {
  const toks = tokens(src);
  let k = 0;
  const isOp = (v: string) => toks[k]?.t === 'op' && toks[k].v === v;
  const eat = (v: string) => { if (!isOp(v)) fail(`Expected “${v}”${toks[k] ? ` near “${toks[k].v}”` : ' at the end'}`); k++; };
  const args = (): Node[] => {
    const a: Node[] = [];
    eat('(');
    if (!isOp(')')) for (;;) { a.push(cond()); if (isOp(',')) k++; else break; }
    eat(')');
    return a;
  };
  function primary(): Node {
    const t = toks[k++];
    if (!t) return fail('The formula ends too early');
    if (t.t === 'num' || t.t === 'str') return ['lit', t.v];
    if (t.t === 'op' && t.v === '(') { const a = cond(); eat(')'); return a; }
    if (t.t === 'op' && t.v === '[') {
      const items: Node[] = [];
      if (!isOp(']')) for (;;) { items.push(cond()); if (isOp(',')) k++; else break; }
      eat(']');
      return ['list', items];
    }
    if (t.t === 'id') {
      if (isOp('(')) return ['call', String(t.v), args()];
      const low = String(t.v).toLowerCase();
      if (low === 'true') return ['lit', true];
      if (low === 'false') return ['lit', false];
      return ['name', String(t.v)];
    }
    return fail(`Unexpected “${t.v}”`);
  }
  function postfix(): Node {
    let a = primary();
    while (isOp('.')) {
      k++;
      const id = toks[k++];
      if (id?.t !== 'id') fail('A function name is needed after “.”');
      a = ['call', String(id.v), [a, ...(isOp('(') ? args() : [])]];
    }
    return a;
  }
  function unary(): Node {
    if (isOp('-')) { k++; return ['neg', unary()]; }
    if (isOp('!')) { k++; return ['not', unary()]; }
    return postfix();
  }
  function pow(): Node { const a = unary(); if (isOp('^')) { k++; return ['bin', '^', a, pow()]; } return a; }
  const level = (ops: string[], next: () => Node) => (): Node => {
    let a = next();
    while (toks[k]?.t === 'op' && ops.includes(String(toks[k].v))) { const op = String(toks[k++].v); a = ['bin', op, a, next()]; }
    return a;
  };
  const mul = level(['*', '/', '%'], pow);
  const add = level(['+', '-'], mul);
  const cmp = level(['<', '>', '<=', '>='], add);
  const eq = level(['==', '!='], cmp);
  const and = level(['&&'], eq);
  const or = level(['||'], and);
  function cond(): Node {
    const c = or();
    if (isOp('?')) { k++; const a = cond(); eat(':'); return ['if', c, a, cond()]; }
    return c;
  }
  const ast = cond();
  if (k < toks.length) fail(`Unexpected “${toks[k].v}”`);
  return ast;
}

export type Scope = { prop: (name: string) => unknown; now: Date; vars?: Record<string, unknown> };

const isDate = (v: unknown): v is Date => v instanceof Date;
const text = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (isDate(v)) return v.toISOString().slice(0, 10);
  if (v instanceof FxRow) return v.title;
  if (Array.isArray(v)) return v.map(text).join(', ');
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e10) / 1e10);
  return String(v);
};
const num = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isDate(v)) return v.getTime();
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isNaN(n) ? fail(`“${text(v)}” is not a number`) : n;
};
const truthy = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v && v !== 0);
const same = (a: unknown, b: unknown) => {
  if (isDate(a) && isDate(b)) return a.getTime() === b.getTime();
  if (a instanceof FxRow && b instanceof FxRow) return a.id === b.id;
  return a === b || (a == null && b == null) || (typeof a !== typeof b && text(a) === text(b) && a != null && b != null);
};
const UNIT_MS: Record<string, number> = { seconds: 1e3, minutes: 6e4, hours: 36e5, days: 864e5, weeks: 6048e5 };
const unit = (u: unknown) => { const s = text(u).toLowerCase().replace(/s?$/, 's'); return s; };
function shift(d: Date, n: number, u: string) {
  const r = new Date(d);
  if (u === 'months') r.setMonth(r.getMonth() + n);
  else if (u === 'years') r.setFullYear(r.getFullYear() + n);
  else r.setTime(r.getTime() + n * (UNIT_MS[u] ?? fail(`Unknown unit “${u}”`)));
  return r;
}
const toDate = (v: unknown): Date => {
  if (isDate(v)) return v;
  const d = new Date(`${text(v).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? fail(`“${text(v)}” is not a date`) : d;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const pad = (n: number) => String(n).padStart(2, '0');

/** 목록을 도는 함수들은 둘째 인자를 항목마다 current · index를 두고 다시 계산한다. */
const EACH = new Set(['map', 'filter', 'find', 'findindex', 'some', 'every']);

export function evaluate(node: Node, scope: Scope): unknown {
  const ev = (n: Node, s: Scope = scope): unknown => evaluate(n, s);
  switch (node[0]) {
    case 'lit': return node[1];
    case 'name': {
      const low = node[1].toLowerCase();
      if (scope.vars && low in scope.vars) return scope.vars[low];
      if (low === 'pi') return Math.PI;
      if (low === 'e') return Math.E;
      return fail(`Unknown name “${node[1]}”. Use prop("${node[1]}") to read a property`);
    }
    case 'list': return node[1].map((x) => ev(x));
    case 'neg': return -num(ev(node[1]));
    case 'not': return !truthy(ev(node[1]));
    case 'if': return truthy(ev(node[1])) ? ev(node[2]) : ev(node[3]);
    case 'bin': {
      const [, op, an, bn] = node;
      if (op === '&&') { const a = ev(an); return truthy(a) ? ev(bn) : a; }
      if (op === '||') { const a = ev(an); return truthy(a) ? a : ev(bn); }
      const a = ev(an), b = ev(bn);
      switch (op) {
        case '+': return typeof a === 'string' || typeof b === 'string' || Array.isArray(a) ? (Array.isArray(a) ? [...a, ...list(b)] : text(a) + text(b)) : isDate(a) ? new Date(a.getTime() + num(b)) : num(a) + num(b);
        case '-': return isDate(a) && isDate(b) ? a.getTime() - b.getTime() : isDate(a) ? new Date(a.getTime() - num(b)) : num(a) - num(b);
        case '*': return num(a) * num(b);
        case '/': return num(b) === 0 ? fail('Division by zero') : num(a) / num(b);
        case '%': return num(b) === 0 ? fail('Division by zero') : num(a) % num(b);
        case '^': return num(a) ** num(b);
        case '==': return same(a, b);
        case '!=': return !same(a, b);
        default: {
          const x = typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : num(a) - num(b);
          return op === '<' ? x < 0 : op === '>' ? x > 0 : op === '<=' ? x <= 0 : x >= 0;
        }
      }
    }
    case 'call': {
      const name = node[1].toLowerCase();
      const argn = node[2];
      if (EACH.has(name)) {
        const items = list(ev(argn[0]));
        const f = argn[1] ?? fail(`${node[1]} needs a second argument`);
        const run = (item: unknown, index: number) => ev(f, { ...scope, vars: { ...scope.vars, current: item, index } });
        switch (name) {
          case 'map': return items.map(run);
          case 'filter': return items.filter((x, i) => truthy(run(x, i)));
          case 'find': return items.find((x, i) => truthy(run(x, i))) ?? null;
          case 'findindex': return items.findIndex((x, i) => truthy(run(x, i)));
          case 'some': return items.some((x, i) => truthy(run(x, i)));
          default: return items.every((x, i) => truthy(run(x, i)));
        }
      }
      if (name === 'ifs') { for (let i = 0; i + 1 < argn.length; i += 2) if (truthy(ev(argn[i]))) return ev(argn[i + 1]); return argn.length % 2 ? ev(argn[argn.length - 1]) : null; }
      const a = argn.map((x) => ev(x));
      const need = (n: number) => { if (a.length < n) fail(`${node[1]} needs ${n} argument${n > 1 ? 's' : ''}`); };
      switch (name) {
        case 'prop':
          if (a[0] instanceof FxRow) return a[0].read(text(a[1]));
          need(1);
          return scope.prop(text(a[0]));
        case 'now': return scope.now;
        case 'today': return new Date(scope.now.getFullYear(), scope.now.getMonth(), scope.now.getDate());
        case 'not': return !truthy(a[0]);
        case 'and': return a.every(truthy);
        case 'or': return a.some(truthy);
        case 'empty': return a[0] == null || a[0] === '' || (Array.isArray(a[0]) && a[0].length === 0);
        case 'concat': return a.map((x) => (Array.isArray(x) ? text(x) : text(x))).join('');
        case 'join': return list(a[0]).map(text).join(a[1] === undefined ? ', ' : text(a[1]));
        case 'length': return Array.isArray(a[0]) ? a[0].length : text(a[0]).length;
        case 'lower': return text(a[0]).toLowerCase();
        case 'upper': return text(a[0]).toUpperCase();
        case 'trim': return text(a[0]).trim();
        case 'contains': return Array.isArray(a[0]) ? a[0].some((x) => same(x, a[1])) : text(a[0]).includes(text(a[1]));
        case 'includes': return list(a[0]).some((x) => same(x, a[1]));
        case 'startswith': return text(a[0]).startsWith(text(a[1]));
        case 'endswith': return text(a[0]).endsWith(text(a[1]));
        case 'replace': return text(a[0]).replace(text(a[1]), text(a[2]));
        case 'replaceall': return text(a[0]).split(text(a[1])).join(text(a[2]));
        case 'slice': return Array.isArray(a[0]) ? a[0].slice(num(a[1]), a[2] === undefined ? undefined : num(a[2])) : text(a[0]).slice(num(a[1]), a[2] === undefined ? undefined : num(a[2]));
        case 'split': return text(a[0]).split(text(a[1]));
        case 'test': { try { return new RegExp(text(a[1])).test(text(a[0])); } catch { return fail('Invalid pattern'); } }
        case 'tonumber': { const n = parseFloat(text(a[0]).replace(/,/g, '')); return Number.isNaN(n) ? 0 : n; }
        case 'format': case 'text': return text(a[0]);
        case 'abs': return Math.abs(num(a[0]));
        case 'round': { const p = 10 ** (a[1] === undefined ? 0 : num(a[1])); return Math.round(num(a[0]) * p) / p; }
        case 'floor': return Math.floor(num(a[0]));
        case 'ceil': return Math.ceil(num(a[0]));
        case 'sqrt': return Math.sqrt(num(a[0]));
        case 'pow': return num(a[0]) ** num(a[1]);
        case 'mod': return num(a[1]) === 0 ? fail('Division by zero') : num(a[0]) % num(a[1]);
        case 'sign': return Math.sign(num(a[0]));
        case 'min': return Math.min(...a.flatMap(list).map(num));
        case 'max': return Math.max(...a.flatMap(list).map(num));
        case 'sum': return a.flatMap(list).map(num).reduce((x, y) => x + y, 0);
        case 'mean': case 'average': { const v = a.flatMap(list).map(num); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0; }
        case 'median': { const v = a.flatMap(list).map(num).sort((x, y) => x - y); return v.length ? (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2 : 0; }
        case 'first': return list(a[0])[0] ?? null;
        case 'last': return list(a[0]).at(-1) ?? null;
        case 'at': return list(a[0]).at(num(a[1])) ?? null;
        case 'reverse': return [...list(a[0])].reverse();
        case 'unique': return list(a[0]).filter((x, i, all) => all.findIndex((y) => same(x, y)) === i);
        case 'sort': return [...list(a[0])].sort((x, y) => (typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y) : num(x) - num(y)));
        case 'dateadd': return shift(toDate(a[0]), num(a[1]), unit(a[2]));
        case 'datesubtract': return shift(toDate(a[0]), -num(a[1]), unit(a[2]));
        case 'datebetween': {
          const d1 = toDate(a[0]), d2 = toDate(a[1]), u = unit(a[2]);
          if (u === 'months') return (d1.getFullYear() - d2.getFullYear()) * 12 + d1.getMonth() - d2.getMonth();
          if (u === 'years') return d1.getFullYear() - d2.getFullYear();
          return Math.trunc((d1.getTime() - d2.getTime()) / (UNIT_MS[u] ?? fail(`Unknown unit “${u}”`)));
        }
        case 'year': return toDate(a[0]).getFullYear();
        case 'month': return toDate(a[0]).getMonth() + 1;
        case 'day': case 'date': return toDate(a[0]).getDate();
        case 'weekday': return toDate(a[0]).getDay();
        case 'formatdate': {
          const d = toDate(a[0]);
          return text(a[1] ?? 'YYYY-MM-DD').replace(/YYYY|MM|DD|HH|mm/g, (m) => ({ YYYY: String(d.getFullYear()), MM: pad(d.getMonth() + 1), DD: pad(d.getDate()), HH: pad(d.getHours()), mm: pad(d.getMinutes()) })[m]!);
        }
        default: return fail(`Unknown function “${node[1]}”`);
      }
    }
  }
}

export type FormulaResult = { value: unknown } | { error: string };

/** 식을 계산해 저장·표시할 값으로 바꾼다. 날짜는 {start}, 행 목록은 제목 글자 목록이 된다. */
export function runFormula(expr: string, scope: Scope): FormulaResult {
  try {
    if (!expr.trim()) return { value: null };
    const raw = evaluate(parse(expr), scope);
    const plain = (v: unknown): unknown => {
      if (isDate(v)) return { start: `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}` };
      if (v instanceof FxRow) return v.title;
      if (Array.isArray(v)) return v.map(plain);
      if (typeof v === 'number' && !Number.isFinite(v)) return fail('The result is not a finite number');
      return v;
    };
    const value = plain(raw);
    return { value: Array.isArray(value) && value.every((x) => typeof x === 'string' || typeof x === 'number') ? value.join(', ') : value };
  } catch (e) {
    return { error: e instanceof FormulaError ? e.message : e instanceof RangeError ? 'The formula is too deep' : String(e) };
  }
}
