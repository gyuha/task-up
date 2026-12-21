// Task Up의 댓글·설명은 TipTap 문서(JSON 문자열)다. 마크다운 글을 그 문서로 바꾸고(mdToDoc),
// 읽을 때는 문서를 마크다운 글로 되돌린다(docToText). 외부 패키지 없이 쓰려고 쓰는 문법만 다룬다.
//   블록: # 제목(1~3단계), - / * 목록, 1. 번호 목록, - [ ] / - [x] 체크리스트(들여쓰기로 중첩), > 인용, ``` 코드, ---, | 표 |
//   인라인: **굵게**, *기울임*, ~~취소선~~, `코드`, [글](주소), 그냥 주소

const text = (value, marks) => (marks.length ? { type: 'text', text: value, marks } : { type: 'text', text: value });

// 앞에서부터 가장 먼저 나오는 서식을 찾는다. 같은 위치면 위에 있는 것이 이긴다.
const INLINE = [
  { re: /`([^`\n]+)`/, mark: () => ({ type: 'code' }), raw: true },
  { re: /\*\*([^\n]+?)\*\*/, mark: () => ({ type: 'bold' }) },
  { re: /~~([^\n]+?)~~/, mark: () => ({ type: 'strike' }) },
  { re: /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/, link: true },
  { re: /(?<![\w*])\*([^*\s][^*\n]*?)\*(?![\w*])/, mark: () => ({ type: 'italic' }) },
  { re: /(?<![\w_])_([^_\s][^_\n]*?)_(?![\w_])/, mark: () => ({ type: 'italic' }) },
  { re: /(https?:\/\/[^\s<>)\]]*[^\s<>)\].,;:!?'"])/, bare: true },
];

export function inline(source, marks = []) {
  if (!source) return [];
  let best = null;
  for (const rule of INLINE) {
    const match = rule.re.exec(source);
    if (match && (!best || match.index < best.match.index)) best = { rule, match };
  }
  if (!best) return [text(source, marks)];
  const { rule, match } = best;
  const before = source.slice(0, match.index);
  const after = source.slice(match.index + match[0].length);
  let middle;
  if (rule.link) middle = inline(match[1], [...marks, { type: 'link', attrs: { href: match[2] } }]);
  else if (rule.bare) middle = [text(match[1], [...marks, { type: 'link', attrs: { href: match[1] } }])];
  else if (rule.raw) middle = [text(match[1], [...marks, rule.mark()])];
  else middle = inline(match[1], [...marks, rule.mark()]);
  return [...(before ? [text(before, marks)] : []), ...middle, ...inline(after, marks)];
}

const paragraph = (lines) => {
  const content = lines.flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...inline(line)]);
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};

const LIST_LINE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const FENCE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
// 표: 머리글 줄 바로 아래에 | --- | --- | 구분 줄이 있어야 표다.
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
const isTableAt = (lines, i) => TABLE_ROW.test(lines[i]) && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]) && lines[i + 1].includes('-');

function tableNode(rows) {
  const width = Math.max(...rows.map((r) => r.length));
  const cell = (type, text) => ({ type, content: [paragraph([text])] });
  return {
    type: 'table',
    content: rows.map((cells, r) => ({
      type: 'tableRow',
      content: Array.from({ length: width }, (_, c) => cell(r === 0 ? 'tableHeader' : 'tableCell', cells[c] ?? '')),
    })),
  };
}

const startsBlock = (line) => FENCE.test(line) || HEADING.test(line) || RULE.test(line) || line.startsWith('>') || LIST_LINE.test(line);

function listItem(line) {
  const [, indent, marker, rest] = LIST_LINE.exec(line);
  const task = /^\[([ xX])\]\s+(.*)$/.exec(rest);
  return {
    indent: indent.replace(/\t/g, '  ').length,
    ordered: /\d/.test(marker),
    start: /\d/.test(marker) ? Number.parseInt(marker, 10) : 1,
    checked: task ? task[1] !== ' ' : null,
    text: task ? task[2] : rest,
    children: [],
  };
}

function listNodes(items) {
  const groups = [];
  for (const item of items) {
    const kind = item.checked !== null ? 'task' : item.ordered ? 'ordered' : 'bullet';
    const last = groups.at(-1);
    if (last && last.kind === kind) last.items.push(item);
    else groups.push({ kind, items: [item] });
  }
  return groups.map(({ kind, items: group }) => ({
    type: kind === 'task' ? 'taskList' : kind === 'ordered' ? 'orderedList' : 'bulletList',
    ...(kind === 'ordered' && group[0].start !== 1 ? { attrs: { start: group[0].start } } : {}),
    content: group.map((item) => ({
      type: kind === 'task' ? 'taskItem' : 'listItem',
      ...(kind === 'task' ? { attrs: { checked: item.checked } } : {}),
      content: [paragraph([item.text]), ...listNodes(item.children)],
    })),
  }));
}

function buildList(lines) {
  const root = { indent: -1, children: [] };
  const stack = [root];
  for (const line of lines) {
    const item = listItem(line);
    while (stack.at(-1).indent >= item.indent) stack.pop();
    stack.at(-1).children.push(item);
    stack.push(item);
  }
  return listNodes(root.children);
}

function blocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const fence = FENCE.exec(line);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
      i += 1;
      out.push({ type: 'codeBlock', ...(fence[1] ? { attrs: { language: fence[1] } } : {}), ...(code.length ? { content: [{ type: 'text', text: code.join('\n') }] } : {}) });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      out.push({ type: 'heading', attrs: { level: Math.min(3, heading[1].length) }, content: inline(heading[2].trim()) });
      i += 1;
      continue;
    }
    if (RULE.test(line)) { out.push({ type: 'horizontalRule' }); i += 1; continue; }
    if (line.startsWith('>')) {
      const quoted = [];
      while (i < lines.length && lines[i].startsWith('>')) quoted.push(lines[i++].replace(/^>\s?/, ''));
      out.push({ type: 'blockquote', content: blocks(quoted) });
      continue;
    }
    if (isTableAt(lines, i)) {
      const rows = [splitRow(line)];
      i += 2; // 머리글과 구분 줄
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(splitRow(lines[i++]));
      out.push(tableNode(rows));
      continue;
    }
    if (LIST_LINE.test(line)) {
      const list = [];
      while (i < lines.length && LIST_LINE.test(lines[i])) list.push(lines[i++]);
      out.push(...buildList(list));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i]) && !isTableAt(lines, i)) para.push(lines[i++]);
    out.push(paragraph(para));
  }
  return out;
}

/** 마크다운 글을 Task Up 문서(JSON 문자열)로 바꾼다. 앱이 문서로 알아보려면 `{"type":"doc"`로 시작해야 한다. */
export function mdToDoc(markdown) {
  const content = blocks(markdown.replace(/\r\n?/g, '\n').split('\n'));
  return JSON.stringify({ type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
}

const wrapMarks = (value, marks = []) => marks.reduce((acc, mark) => {
  if (mark.type === 'bold') return `**${acc}**`;
  if (mark.type === 'italic') return `*${acc}*`;
  if (mark.type === 'strike') return `~~${acc}~~`;
  if (mark.type === 'code') return `\`${acc}\``;
  if (mark.type === 'link') return mark.attrs?.href === acc ? acc : `[${acc}](${mark.attrs?.href})`;
  return acc;
}, value);

function inlineText(node) {
  if (node.type === 'text') return wrapMarks(node.text ?? '', node.marks);
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return `${node.attrs?.kind === 'user' ? '@' : ''}${node.attrs?.label ?? ''}`;
  if (node.type === 'button') return String(node.attrs?.label ?? '');
  if (node.type === 'image') return `[image${node.attrs?.alt ? ` ${node.attrs.alt}` : ''}]`;
  return (node.content ?? []).map(inlineText).join('');
}

function blockText(node, depth = 0) {
  const pad = '  '.repeat(depth);
  const kids = node.content ?? [];
  switch (node.type) {
    case 'paragraph': return inlineText(node);
    case 'heading': return `${'#'.repeat(node.attrs?.level ?? 1)} ${inlineText(node)}`;
    case 'codeBlock': return `\`\`\`${node.attrs?.language ?? ''}\n${kids.map((k) => k.text ?? '').join('')}\n\`\`\``;
    case 'horizontalRule': return '---';
    case 'table': {
      const rows = kids.map((row) => (row.content ?? []).map((cell) => (cell.content ?? []).map((k) => blockText(k)).join(' ').replace(/\n/g, ' ').replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const line = (cells) => `| ${cells.join(' | ')} |`;
      return [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n');
    }
    case 'blockquote': return kids.map((k) => blockText(k)).join('\n\n').split('\n').map((l) => `> ${l}`).join('\n');
    case 'bulletList': case 'orderedList': case 'taskList':
      return kids.map((item, i) => {
        const marker = node.type === 'orderedList' ? `${(node.attrs?.start ?? 1) + i}.` : '-';
        const box = node.type === 'taskList' ? `[${item.attrs?.checked ? 'x' : ' '}] ` : '';
        const [first, ...rest] = item.content ?? [];
        const nested = rest.map((k) => blockText(k, depth + 1)).join('\n');
        return `${pad}${marker} ${box}${first ? blockText(first, depth) : ''}${nested ? `\n${nested}` : ''}`;
      }).join('\n');
    default: return kids.map((k) => blockText(k, depth)).join('\n');
  }
}

/** Task Up 문서(JSON 문자열)를 읽기 쉬운 마크다운 글로 되돌린다. 문서가 아니면 그대로 돌려준다. */
export function docToText(value) {
  if (typeof value !== 'string' || !value.startsWith('{"type":"doc"')) return value;
  try {
    return (JSON.parse(value).content ?? []).map((n) => blockText(n)).join('\n\n').trim();
  } catch {
    return value;
  }
}
