import * as Y from 'yjs';

/**
 * Docs JSON과 공동 편집용 Yjs 문서를 잇는다. 서버와 화면(apps/web/src/docs)이 함께 쓴다.
 *
 * - id가 있는 항목의 목록(페이지, 블록 등)은 `이름[]` 맵에 id별로 넣고 순서는 항목의 `$o`로 정한다.
 *   그래서 한 사람이 블록을 옮기는 동안 다른 사람이 그 안을 고쳐도 둘 다 남는다.
 * - 글(TEXTS)은 글자 단위로 합치고, 나머지 값은 마지막 저장이 이긴다.
 */
export type Json = Record<string, unknown>;
export type TextOp = { at: number; del: number; ins: string };

const TEXTS = new Set(['html', 'text', 'tex', 'title']);
const LISTS = new Set(['pages', 'blocks', 'props', 'views', 'options', 'comments', 'items', 'trash', 'templates', 'history']);
/** 보관용 사본이라 항목 안을 함께 고칠 일이 없다. */
const FROZEN = new Set(['trash', 'templates', 'history']);
/** 단순 표: 칸마다 따로 합친다. */
const GRIDS = new Set(['rows', 'bg', 'colW']);
const ORDER = '$o';

export const docRoot = (doc: Y.Doc) => doc.getMap<unknown>('doc');

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isList = (key: string, v: unknown): v is Json[] => LISTS.has(key) && Array.isArray(v) && v.every((x) => isObject(x) && typeof x.id === 'string');
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

// ---- 순서 키 ----

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
/** a와 b 사이에 오는 문자열. b가 비어 있으면 a 뒤다. 같은 자리에 동시에 넣어도 겹치지 않게 무작위 꼬리를 붙인다. */
export function orderBetween(a: string, b: string) {
  let key = '';
  for (let i = 0; ; i++) {
    const low = i < a.length ? DIGITS.indexOf(a[i]) : 0;
    const high = b && i < b.length ? DIGITS.indexOf(b[i]) : DIGITS.length;
    if (high - low > 1) {
      key += DIGITS[b ? (low + high) >> 1 : low + 1];
      break;
    }
    key += DIGITS[low];
    if (high > low) b = '';
  }
  // 0으로 끝나면 바로 앞에 넣을 자리가 없어진다.
  return key + DIGITS[1 + Math.floor(Math.random() * 35)] + DIGITS[1 + Math.floor(Math.random() * 35)];
}

// ---- 글 ----

const TAG = /<[a-z/!](?:"[^"]*"|[^>"])*>/gi;

/** 태그 묶음과 글자를 번갈아 나눈다. tags[i]는 i번째 글자 앞의 태그다. */
function splitTags(html: string) {
  const tags = [''];
  let text = '';
  let from = 0;
  const add = (part: string) => { for (const ch of part.split('')) { text += ch; tags.push(''); } };
  for (const m of html.matchAll(TAG)) {
    add(html.slice(from, m.index));
    tags[tags.length - 1] += m[0];
    from = m.index + m[0].length;
  }
  add(html.slice(from));
  return { text, tags };
}

/** a를 b로 바꾸는 편집. 앞에서부터의 순서이고 위치는 모두 a 기준이다. */
export function textOps(a: string, b: string): TextOp[] {
  if (a === b) return [];
  // 서식만 바꿨으면 태그만 넣고 뺀다. 통째로 바꾸면 그 사이 남이 쓴 글자가 서식 밖으로 밀린다.
  if (a.includes('<') || b.includes('<')) {
    const [x, y] = [splitTags(a), splitTags(b)];
    if (x.text && x.text === y.text) {
      const ops: TextOp[] = [];
      let at = 0;
      x.tags.forEach((tags, i) => {
        if (tags !== y.tags[i]) ops.push({ at, del: tags.length, ins: y.tags[i] });
        at += tags.length + 1;
      });
      return ops;
    }
  }
  const max = Math.min(a.length, b.length);
  let start = 0;
  while (start < max && a[start] === b[start]) start++;
  // 이모지처럼 두 칸짜리 글자를 가르지 않는다.
  if (start && /[\uD800-\uDBFF]/.test(a[start - 1])) start--;
  let end = 0;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  if (end && /[\uDC00-\uDFFF]/.test(a[a.length - end])) end--;
  return [{ at: start, del: a.length - start - end, ins: b.slice(start, b.length - end) }];
}

function editText(text: Y.Text, prev: string, next: string) {
  for (const { at, del, ins } of textOps(prev, next).reverse()) {
    if (del) text.delete(at, del);
    if (ins) text.insert(at, ins);
  }
}

// ---- JSON → Yjs ----

const toCell = (v: unknown, texts: boolean): unknown =>
  Array.isArray(v) ? Y.Array.from<any>(v.map((x) => toCell(x, texts)))
    : typeof v === 'string' && texts ? new Y.Text(v)
      : v ?? null;

function editGrid(grid: Y.Array<unknown>, prev: unknown[], next: unknown[], texts: boolean) {
  if (prev.length === next.length) {
    next.forEach((value, i) => {
      const before = prev[i];
      const cell = grid.get(i);
      if (cell instanceof Y.Array && Array.isArray(value)) editGrid(cell, before as unknown[], value, texts);
      else if (cell instanceof Y.Text && typeof value === 'string') editText(cell, before as string, value);
      else if (!same(before, value ?? null)) {
        grid.delete(i, 1);
        grid.insert(i, [toCell(value, texts)]);
      }
    });
    return;
  }
  const max = Math.min(prev.length, next.length);
  let start = 0;
  while (start < max && same(prev[start], next[start])) start++;
  let end = 0;
  while (end < max - start && same(prev[prev.length - 1 - end], next[next.length - 1 - end])) end++;
  if (prev.length - start - end) grid.delete(start, prev.length - start - end);
  if (next.length - start - end) grid.insert(start, next.slice(start, next.length - end).map((v) => toCell(v, texts)));
}

function editList(list: Y.Map<unknown>, prev: Json[], next: Json[], frozen: boolean) {
  const before = new Map(prev.map((item) => [item.id as string, item]));
  // 가져온 파일 등에서 id가 겹치면 하나가 사라지므로 새 id를 준다.
  const seen = new Set<string>();
  const items = next.map((item) => {
    let id = String(item.id);
    while (seen.has(id)) id += '_';
    seen.add(id);
    return { ...item, id } as Json & { id: string };
  });
  for (const id of before.keys()) if (!seen.has(id)) list.delete(id);

  const orderOf = (id: string) => (list.get(id) as Y.Map<unknown> | undefined)?.get(ORDER) as string | undefined;
  // 순서가 그대로인 항목은 키를 지키고, 옮기거나 새로 넣은 것만 새 키를 받는다.
  const old = prev.map((p) => p.id as string).filter((id) => seen.has(id));
  const now = items.map((i) => i.id).filter((id) => before.has(id));
  let a = 0;
  while (a < old.length && old[a] === now[a]) a++;
  let z = old.length - 1;
  while (z > a && old[z] === now[z]) z--;
  // 뒤에서 앞으로 옮긴 하나 때문에 사이의 모두가 바뀌지 않게 한다.
  const moved = a < z && old[z] === now[a] ? now[a] : null;
  const kept = new Set<string>();
  let last = '';
  for (const id of now) {
    const order = orderOf(id);
    if (id !== moved && order && order > last) { kept.add(id); last = order; }
  }
  last = '';
  items.forEach((item, i) => {
    let entry = list.get(item.id) as Y.Map<unknown> | undefined;
    if (!entry) { entry = new Y.Map(); list.set(item.id, entry); }
    if (!kept.has(item.id)) {
      const after = items.slice(i + 1).find((x) => kept.has(x.id));
      entry.set(ORDER, orderBetween(last, after ? orderOf(after.id)! : ''));
    }
    last = entry.get(ORDER) as string;
    const { id: _, ...fields } = item;
    const { id: __, ...was } = before.get(item.id) ?? { id: '' };
    editMap(entry, was, fields, frozen);
  });
}

/** map의 내용은 prev와 같아야 한다. next와 다른 곳만 고친다. */
export function editMap(map: Y.Map<unknown>, prev: Json, next: Json, frozen = false) {
  const nested = <T extends Y.AbstractType<any>>(key: string, type: new () => T): [T, boolean] => {
    const found = map.get(key);
    if (found instanceof type) return [found, false];
    const made = new type();
    map.set(key, made);
    return [made, true];
  };
  for (const key of Object.keys(prev)) {
    if (next[key] === undefined) { map.delete(key); map.delete(`${key}[]`); }
  }
  for (const [key, value] of Object.entries(next)) {
    const before = prev[key];
    if (value === undefined) continue;
    if (!frozen && typeof value === 'string' && TEXTS.has(key)) {
      if (before === value) continue;
      const [text, made] = nested(key, Y.Text);
      editText(text, made ? '' : (before as string), value);
    } else if (!frozen && isList(key, value)) {
      map.delete(key);
      const [list, made] = nested(`${key}[]`, Y.Map<unknown>);
      editList(list, made ? [] : (before as Json[]), value, FROZEN.has(key));
    } else if (!frozen && Array.isArray(value) && GRIDS.has(key)) {
      const [grid, made] = nested(key, Y.Array<unknown>);
      editGrid(grid, made ? [] : (before as unknown[]), value, key === 'rows');
    } else if (!frozen && isObject(value)) {
      map.delete(`${key}[]`);
      const [child, made] = nested(key, Y.Map<unknown>);
      editMap(child, made ? {} : (before as Json), value);
    } else if (!same(before, value)) {
      map.delete(`${key}[]`);
      map.set(key, value);
    }
  }
}

// ---- Yjs → JSON ----

function toValue(value: unknown): unknown {
  if (value instanceof Y.Text) return value.toString();
  if (value instanceof Y.Array) return value.map(toValue);
  if (value instanceof Y.Map) return toJson(value);
  return value;
}

export function toJson(map: Y.Map<unknown>): Json {
  const out: Json = {};
  map.forEach((value, key) => {
    if (key === ORDER) return;
    if (!key.endsWith('[]')) { out[key] = toValue(value); return; }
    const entries = [...(value as Y.Map<Y.Map<unknown>>).entries()];
    const orders = new Map(entries.map(([id, item]) => [id, (item.get(ORDER) as string) ?? '']));
    out[key.slice(0, -2)] = entries
      .sort(([x], [y]) => (orders.get(x)! < orders.get(y)! ? -1 : orders.get(x)! > orders.get(y)! ? 1 : x < y ? -1 : 1))
      .map(([id, item]) => ({ id, ...toJson(item) }));
  });
  return out;
}
