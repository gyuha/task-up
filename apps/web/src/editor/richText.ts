import type { JSONContent } from '@tiptap/core';

const URL_PATTERN = /(https?:\/\/[^\s<>"]+)/g;

/** 설명은 TipTap 문서(JSON 문자열)다. 예전에 쓴 일반 텍스트는 줄마다 단락으로 읽는다. */
export function parseDescription(text: string): JSONContent {
  if (text.startsWith('{"type":"doc"')) {
    try { return JSON.parse(text) as JSONContent; } catch { /* 일반 텍스트로 취급 */ }
  }
  return {
    type: 'doc',
    content: text.split('\n').map((line): JSONContent => {
      const content = line.split(URL_PATTERN).flatMap((part, i): JSONContent[] => {
        if (!part) return [];
        return [i % 2 ? { type: 'text', text: part, marks: [{ type: 'link', attrs: { href: part } }] } : { type: 'text', text: part }];
      });
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
    }),
  };
}

/** 충돌 대화상자처럼 글만 보여 줄 곳에 쓴다. */
export function plainText(text: string): string {
  const lines: string[] = [];
  const walk = (node: JSONContent): string => {
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'button') return String(node.attrs?.label ?? '');
    if (node.type === 'mention') return `${node.attrs?.kind === 'user' ? '@' : ''}${node.attrs?.label ?? ''}`;
    if (node.type === 'image') return `[image ${node.attrs?.alt ?? ''}]`.replace(' ]', ']');
    const inner = (node.content ?? []).map(walk);
    const isInline = (node.content ?? []).every((c) => c.type === 'text' || c.type === 'button' || c.type === 'mention' || c.type === 'hardBreak');
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'doc') { lines.push(...inner); return ''; }
    return isInline ? inner.join('') : inner.join('\n');
  };
  walk(parseDescription(text));
  return lines.join('\n');
}
