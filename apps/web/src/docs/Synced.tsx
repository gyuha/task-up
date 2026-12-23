import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type InputHTMLAttributes, type RefObject } from 'react';
import * as Y from 'yjs';
import { textOps } from '../../../api/src/docs-sync';
import { useDocs } from './store';

type Rect = { left: number; top: number; width: number; height: number };

/** 입력칸의 종류별로 글을 읽고 쓰고 커서를 다루는 방법. 위치는 모두 read()가 준 글의 위치다. */
interface FieldKind<T extends HTMLElement> {
  read: (el: T) => string;
  write: (el: T, value: string) => void;
  selection: (el: T) => [anchor: number, head: number] | null;
  select: (el: T, anchor: number, head: number) => void;
  /** 범위가 화면에서 차지하는 자리(뷰포트 기준). 마지막 것이 끝 위치의 커서다. */
  rects: (el: T, from: number, to: number, head: number) => { ranges: Rect[]; caret: Rect };
}

// ---- contentEditable ----
// HTML 위치와 화면 위치를 "글자 수"로 잇는다. <br>은 한 글자, 다른 태그는 0글자로 센다.

const HTML_PIECE = /<br[^>]*>|<[a-z/!](?:"[^"]*"|[^>"])*>|&(?:[a-z]+|#\d+);|[^]/gi;
const width = (piece: string) => (piece.length > 1 && piece[0] === '<' && !/^<br/i.test(piece) ? 0 : 1);

function htmlToUnits(html: string, index: number) {
  let units = 0;
  for (const m of html.matchAll(HTML_PIECE)) {
    if (m.index + m[0].length > index) break;
    units += width(m[0]);
  }
  return units;
}

function unitsToHtml(html: string, units: number) {
  if (!units) return 0;
  for (const m of html.matchAll(HTML_PIECE)) {
    units -= width(m[0]);
    if (!units) return m.index + m[0].length;
  }
  return html.length;
}

function domToUnits(el: HTMLElement, node: Node, offset: number) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.setEnd(node, offset);
  const before = range.cloneContents();
  return (before.textContent ?? '').length + before.querySelectorAll('br').length;
}

function unitsToDom(el: HTMLElement, units: number): [Node, number] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) {
      if (units <= node.length) return [node, units];
      units -= node.length;
    } else if (node.nodeName === 'BR') {
      if (!units) return [node.parentNode!, [...node.parentNode!.childNodes].indexOf(node as ChildNode)];
      units--;
    }
  }
  return [el, el.childNodes.length];
}

export const richField: FieldKind<HTMLDivElement> = {
  read: (el) => el.innerHTML,
  write: (el, value) => { el.innerHTML = value; },
  selection: (el) => {
    const sel = window.getSelection();
    if (!sel?.anchorNode || !sel.focusNode || !el.contains(sel.anchorNode) || !el.contains(sel.focusNode)) return null;
    const html = el.innerHTML;
    return [unitsToHtml(html, domToUnits(el, sel.anchorNode, sel.anchorOffset)), unitsToHtml(html, domToUnits(el, sel.focusNode, sel.focusOffset))];
  },
  select: (el, anchor, head) => {
    const html = el.innerHTML;
    window.getSelection()?.setBaseAndExtent(...unitsToDom(el, htmlToUnits(html, anchor)), ...unitsToDom(el, htmlToUnits(html, head)));
  },
  rects: (el, from, to, head) => {
    const html = el.innerHTML;
    const range = document.createRange();
    range.setStart(...unitsToDom(el, htmlToUnits(html, from)));
    range.setEnd(...unitsToDom(el, htmlToUnits(html, to)));
    const ranges = from === to ? [] : [...range.getClientRects()];
    const at = unitsToDom(el, htmlToUnits(html, head));
    range.setStart(...at);
    range.collapse(true);
    const box = el.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
    // 빈 블록이나 줄바꿈 바로 뒤는 자리가 나오지 않는다.
    return { ranges, caret: range.getClientRects()[0] ?? { left: box.left, top: head ? box.bottom - line : box.top, width: 0, height: line } };
  },
};

// ---- input / textarea ----

type PlainElement = HTMLInputElement | HTMLTextAreaElement;
const COPIED = [
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textAlign', 'tabSize', 'boxSizing',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
] as const;

const plainField: FieldKind<PlainElement> = {
  read: (el) => el.value,
  write: (el, value) => { el.value = value; },
  selection: (el) => {
    if (document.activeElement !== el) return null;
    const [start, end] = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
    return el.selectionDirection === 'backward' ? [end, start] : [start, end];
  },
  select: (el, anchor, head) => el.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? 'backward' : 'forward'),
  // 입력칸 안의 글자 위치는 알 수 없으므로, 같은 모양의 상자에 글을 넣어 잰다.
  rects: (el, from, to, head) => {
    const copy = document.createElement('div');
    const style = getComputedStyle(el);
    for (const key of COPIED) copy.style[key] = style[key];
    const single = el instanceof HTMLInputElement;
    const box = el.getBoundingClientRect();
    Object.assign(copy.style, {
      position: 'fixed', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, visibility: 'hidden',
      borderStyle: 'solid', whiteSpace: single ? 'pre' : 'pre-wrap', overflowWrap: 'break-word',
    });
    const node = document.createTextNode(`${el.value}\u200b`);
    copy.append(node);
    document.body.append(copy);
    const range = document.createRange();
    const place = (r: DOMRect): Rect => ({ left: r.left - el.scrollLeft, top: r.top - el.scrollTop, width: r.width, height: r.height });
    range.setStart(node, from);
    range.setEnd(node, to);
    const ranges = from === to ? [] : [...range.getClientRects()].map(place);
    range.setStart(node, head);
    range.setEnd(node, head + 1);
    const caret = place(range.getClientRects()[0] ?? copy.getBoundingClientRect());
    copy.remove();
    return { ranges, caret };
  },
};

// ---- 공유 글과 입력칸 맞추기 ----

/**
 * 화면에 보이는 글(shown)의 글자마다 공유 글에서의 위치를 기억한다.
 * 한글을 조합하는 중에는 입력칸을 건드릴 수 없어 남의 변경을 미뤄 두는데, 그동안 쓴 글자도 제자리에 들어가게 한다.
 */
class Mirror {
  source = '';
  shown = '';
  /** null이면 shown과 공유 글이 같다. 남이 지운 글자는 -1이다. */
  private at: number[] | null = null;
  behind = false;
  pushing = false;

  reset(source: string, shown: string) {
    Object.assign(this, { source, shown, at: null, behind: false });
  }

  remote(delta: Y.YTextEvent['delta']) {
    this.behind = true;
    let at = this.at ?? [...Array(this.shown.length).keys()];
    let index = 0;
    for (const op of delta) {
      if (op.retain) index += op.retain;
      else if (op.delete) {
        const end = index + op.delete;
        at = at.map((p) => (p < index ? p : p < end ? -1 : p - op.delete!));
      } else if (op.insert) {
        const { length } = op.insert as string;
        at = at.map((p) => (p < index ? p : p + length));
        index += length;
      }
    }
    this.at = at;
  }

  /** 화면 위치에 해당하는 공유 글의 위치 */
  toShared(index: number) {
    if (!this.at) return index;
    for (let i = index - 1; i >= 0; i--) if (this.at[i] >= 0) return this.at[i] + 1;
    return 0;
  }

  /** 화면의 글이 next가 됐을 때 공유 글이 될 값 */
  local(next: string, shared: string) {
    if (!this.at) {
      this.reset(next, next);
      return next;
    }
    let map = this.at;
    for (const { at, del, ins } of textOps(this.shown, next).reverse()) {
      for (let i = at + del - 1; i >= at; i--) {
        const p = map[i];
        if (p < 0) continue;
        shared = shared.slice(0, p) + shared.slice(p + 1);
        map = map.map((q, j) => (j === i ? -1 : q > p ? q - 1 : q));
      }
      const start = (map.slice(0, at).findLast((p) => p >= 0) ?? -1) + 1;
      shared = shared.slice(0, start) + ins + shared.slice(start);
      const moved = map.map((q) => (q >= start ? q + ins.length : q));
      map = [...moved.slice(0, at), ...Array.from({ length: ins.length }, (_, i) => start + i), ...moved.slice(at + del)];
    }
    this.at = map;
    this.shown = next;
    this.source = shared;
    return shared;
  }
}

/**
 * 입력칸을 공유 글에 묶는다. 돌려주는 함수를 입력 때 부르면 남의 변경과 합친 값을 준다.
 * 남이 고치면 입력칸을 새로 쓰되 내 커서는 같은 글자 옆에 둔다.
 */
export function useSynced<T extends HTMLElement>(field: RefObject<T | null>, kind: FieldKind<T>, text: Y.Text | undefined, value: string) {
  const { collab } = useDocs();
  const [mirror] = useState(() => new Mirror());
  const composing = useRef(false);

  const pull = () => {
    const el = field.current;
    const shared = text?.toString() ?? value;
    if (!el || composing.current || (!mirror.behind && mirror.source === shared && mirror.shown === kind.read(el))) return;
    const sel = document.activeElement === el ? kind.selection(el) : null;
    const [anchor, head] = sel?.map((i) => mirror.toShared(i)) ?? [];
    if (kind.read(el) !== shared) kind.write(el, shared);
    mirror.reset(shared, kind.read(el));
    if (sel) kind.select(el, Math.min(anchor!, mirror.shown.length), Math.min(head!, mirror.shown.length));
  };
  const latest = useRef(pull);
  latest.current = pull;

  const report = () => {
    const el = field.current;
    const sel = el && text && document.activeElement === el ? kind.selection(el) : null;
    if (!sel || !text) return;
    const at = (index: number) => Y.createRelativePositionFromTypeIndex(text, Math.min(mirror.toShared(index), text.length), -1);
    collab.setCursor(field, { anchor: at(sel[0]), head: at(sel[1]) });
  };
  const latestReport = useRef(report);
  latestReport.current = report;

  useLayoutEffect(() => {
    if (!text) return;
    const observe = (event: Y.YTextEvent) => { if (!mirror.pushing) mirror.remote(event.delta); };
    text.observe(observe);
    return () => text.unobserve(observe);
  }, [text, mirror]);

  useLayoutEffect(() => { latest.current(); });

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const onSelection = () => latestReport.current();
    const onFocus = () => { document.addEventListener('selectionchange', onSelection); onSelection(); };
    const onBlur = () => { document.removeEventListener('selectionchange', onSelection); collab.setCursor(field, null); };
    const onStart = () => { composing.current = true; };
    // 다음 글자의 조합이 바로 이어질 수 있어 한 박자 뒤에 미룬 변경을 보여 준다.
    const onEnd = () => { composing.current = false; setTimeout(() => latest.current()); };
    // 남의 변경으로 새로 쓴 입력칸에서는 브라우저의 되돌리기가 맞지 않는다.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || composing.current) return;
      e.preventDefault();
      if (e.shiftKey) collab.redo(); else collab.undo();
    };
    el.addEventListener('focus', onFocus);
    el.addEventListener('blur', onBlur);
    el.addEventListener('compositionstart', onStart);
    el.addEventListener('compositionend', onEnd);
    el.addEventListener('keydown', onKey);
    return () => {
      onBlur();
      el.removeEventListener('focus', onFocus);
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('compositionstart', onStart);
      el.removeEventListener('compositionend', onEnd);
      el.removeEventListener('keydown', onKey);
    };
  }, [collab, field]);

  return (save: (merged: string) => void) => {
    const merged = mirror.local(kind.read(field.current!), text?.toString() ?? value);
    mirror.pushing = true;
    try { save(merged); } finally { mirror.pushing = false; }
    report();
  };
}

/** 이 글에 커서를 둔 다른 사용자를 이름과 함께 보여 준다. 놓을 곳에는 위치 기준(position)이 있어야 한다. */
export function Carets<T extends HTMLElement>({ field, kind, text }: { field: RefObject<T | null>; kind: FieldKind<T>; text: Y.Text | undefined }) {
  const { collab } = useDocs();
  const peers = useSyncExternalStore(collab.subscribe, () => collab.peers);
  const layer = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);

  const here = !text ? [] : peers.flatMap(({ id, user, cursor }) => {
    const anchor = Y.createAbsolutePositionFromRelativePosition(cursor.anchor, collab.doc);
    const head = Y.createAbsolutePositionFromRelativePosition(cursor.head, collab.doc);
    return anchor?.type === text && head?.type === text ? [{ id, user, anchor: anchor.index, head: head.index }] : [];
  });
  const shown = here.length > 0;

  useEffect(() => {
    if (!shown || !field.current) return;
    const el = field.current;
    const again = () => redraw((n) => n + 1);
    const observer = new ResizeObserver(again);
    observer.observe(el);
    el.addEventListener('scroll', again);
    return () => { observer.disconnect(); el.removeEventListener('scroll', again); };
  }, [shown, field]);

  useLayoutEffect(() => {
    const el = field.current;
    if (!layer.current || !el) return;
    const origin = layer.current.getBoundingClientRect();
    const max = kind.read(el).length;
    layer.current.replaceChildren(...here.flatMap(({ user, anchor, head }) => {
      const at = Math.min(head, max);
      const other = Math.min(anchor, max);
      const { ranges, caret } = kind.rects(el, Math.min(at, other), Math.max(at, other), at);
      const box = (className: string, r: Rect) => {
        const node = document.createElement('div');
        node.className = className;
        node.style.cssText = `left:${r.left - origin.left}px;top:${r.top - origin.top}px;height:${r.height}px;`;
        node.style.setProperty('--user', user.color);
        return node;
      };
      const mark = box('of-caret', caret);
      const name = document.createElement('span');
      name.textContent = user.name;
      mark.append(name);
      return [...ranges.map((r) => { const node = box('of-caret-range', r); node.style.width = `${r.width}px`; return node; }), mark];
    }));
  });

  return shown ? <div ref={layer} className="of-carets" aria-hidden="true" /> : null;
}

type SyncedInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  text: Y.Text | undefined;
  value: string;
  onValue: (value: string) => void;
  multiline?: boolean;
  inputRef?: (el: HTMLInputElement | null) => void;
};

/** 여럿이 함께 쓰는 한 줄(또는 multiline) 입력칸 */
export function SyncedInput({ text, value, onValue, multiline, inputRef, ...props }: SyncedInputProps) {
  const field = useRef<PlainElement | null>(null);
  const push = useSynced(field, plainField, text, value);
  const Tag = (multiline ? 'textarea' : 'input') as 'input';
  return (
    <>
      <Tag {...props} ref={(el) => { field.current = el; inputRef?.(el); }} onInput={() => push(onValue)} />
      <Carets field={field} kind={plainField} text={text} />
    </>
  );
}
